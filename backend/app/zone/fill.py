"""ZONE 빈 구간 채우기: 실시간(적합한 것만)을 놓고 남는 시간을 LG채널·유튜브 영상으로 개인화해 채운다.

- 영상 후보: video_pool.json 유튜브 (그 테마가 없으면 demo_videos.json) + LG채널 (lg_contents·lgch_samples.json, 전부 가상 샘플
  → sample=True, 채널 번호 없음)
- 영상 점수(그분 기준) = 기본 + 즐겨 본 세부 주제 + 즐겨 본 프로그램 + 고른 더 깊게·새롭게 − 최근 편성 감점 + 사람·날 흔들기
- 구간마다 Σ(점수+FILL_PER_MIN)×분 − 개수·출처 전환 벌점 이 큰 조합 (개수는 구간 길이에 비례, max_items). 큰 구간부터
- 한 구간 안에서 같은 채널 영상은 이어 붙이지 않는다 (그럴 수밖에 없으면 비워 둠)
- LG채널은 남는 시간의 LG_SHARE_MAX 까지. 하루 같은 영상 한 번. 모자라면 비워 둠 (되풀이하지 않음)
- 반복 피하기 (저장·기억 없음): ① 영상을 묶음으로 나눠 날마다 다른 묶음을 먼저 ② 지난 날 편성을 같은 방식으로
  다시 계산해 나온 영상을 감점 (service.recent_videos). 지난 날의 지난 날까지는 안 따라가므로 가끔 겹칠 수 있음
광고는 ads.py 가 영상 사이·실시간 직전에 넣는다.
"""

import hashlib
import json
import threading
from collections import Counter, defaultdict
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from functools import lru_cache
from math import ceil
from pathlib import Path

from . import ads, config, coop, demo_video, limits, seed_taste, taste, topic
from .planner import Signal, Slot, keys_of_slot, signal_boost, signal_weight
from .reader import DayView
from .themes import FACETS, Theme, facets_of, norm, themes_of, title_of
from .video_filter import masked

POOL_FILE = Path(__file__).parent / "video_pool.json"
EXTRA_FILE = (
    Path(__file__).parent / "video_pool_extra.json"
)  # 12/17 더한 영상 (팀 목록 video_pool.json 은 안 고침)
LG_SAMPLE_FILE = Path(__file__).parent / "lgch_samples.json"


@dataclass(frozen=True)
class Video:
    id: str  # "yt:<영상 ID>" 또는 lg_contents.id
    source: str  # youtube | lgch
    title: str
    channel: str
    program: str
    facets: tuple[str, ...]
    themes: tuple[str, ...]
    minutes: float
    embed_url: str | None = None
    watch_url: str | None = None
    sample: bool = False


@dataclass
class Block:
    """편성표의 영상·광고 칸 (실시간 칸은 planner.Slot)."""

    start: datetime
    end: datetime
    source: str  # youtube | lgch | ad
    ref_id: str
    title: str
    channel: str
    themes: list[str]
    score: float
    why: str
    embed_url: str | None = None
    watch_url: str | None = None
    sample: bool = False

    @property
    def minutes(self) -> float:
        return (self.end - self.start).total_seconds() / 60


def _video(row: dict, theme: str) -> Video:
    vid = row["id"]
    return Video(
        id=f"yt:{vid}",
        source="youtube",
        title=row["title"],
        channel=row.get("channel", ""),
        program=row.get("program", ""),
        facets=tuple(row.get("facets", ())),
        themes=(theme,),
        minutes=row["duration_sec"] / 60,
        embed_url=row.get("embed_url") or f"https://www.youtube.com/embed/{vid}?rel=0",
        watch_url=row.get("watch_url") or f"https://www.youtube.com/watch?v={vid}",
    )


def eatout(r: dict) -> bool:
    """맛집 모음·식당 소개 영상 (12/17 사용자: "맛집 모음은 최대한 피해" — 요리 칸은 만들 수 있는 음식 위주)."""
    return r.get("zone") == "food" and (
        "맛집" in r.get("title", "") or list(r.get("facets") or []) == ["맛집"]
    )


@lru_cache(maxsize=1)
def extra_ids() -> frozenset[str]:
    """12/17 더한 요리 영상 ID (칸을 채울 때 먼저 씀)."""
    if not EXTRA_FILE.exists():
        return frozenset()
    return frozenset(f"yt:{r['id']}" for r in json.loads(EXTRA_FILE.read_text(encoding="utf-8"))["videos"])


@lru_cache(maxsize=1)
def youtube_pool() -> dict[str, tuple[Video, ...]]:
    """테마 → 영상. video_pool.json 이 먼저, 거기 없는 테마(또는 파일이 없을 때)는 demo_videos.json."""
    out: dict[str, list[Video]] = defaultdict(list)
    for file in (POOL_FILE, EXTRA_FILE):
        if not file.exists():
            continue
        for r in json.loads(file.read_text(encoding="utf-8"))["videos"]:
            if (
                r.get("checked")
                and r.get("duration_sec")
                and not topic.is_off(r["zone"], r["id"])
                and not masked(r.get("title"))
                and not eatout(r)
            ):
                out[r["zone"]].append(_video(r, r["zone"]))  # 주제 밖으로 고른 영상(topic_off.json)은 뺌
    for theme, rows in demo_video.by_zone().items():
        if theme not in out:
            out[theme] = [
                _video(v.model_dump(), theme) for v in rows if v.duration_sec and not masked(v.title)
            ]
    return {k: tuple(v) for k, v in out.items()}


@lru_cache(maxsize=1)
def lg_samples() -> tuple[Video, ...]:
    """지어낸 LG채널 샘플 (lgch_samples.json). 실제 콘텐츠가 아니다."""
    if not LG_SAMPLE_FILE.exists():
        return ()
    return tuple(
        Video(
            id=r["id"],
            source="lgch",
            title=r["title"],
            channel="LG채널",
            program="",
            facets=tuple(r.get("facets", ())),
            themes=(r["zone"],),
            minutes=float(r["duration_min"]),
            sample=True,
        )
        for r in json.loads(LG_SAMPLE_FILE.read_text(encoding="utf-8"))["items"]
    )


def sample_title(title: str) -> str:
    """lg_contents 는 가상 샘플 → 화면 제목 앞에 표시 (DB 는 안 고침)."""
    return title if title.startswith("[샘플]") else f"[샘플] {title}"


def lg_videos(rows: list) -> list[Video]:
    """lg_contents(가상 샘플). 재생 경로·채널 번호는 모르므로 비움."""
    return [
        Video(
            id=r.id,
            source="lgch",
            title=sample_title(r.title),
            channel=r.source,
            program="",
            facets=facets_of(r),
            themes=tuple(themes_of(r)),
            minutes=float(r.duration_min),
            sample=True,
        )
        for r in rows
        if r.duration_min
    ]


def candidates(parts: list[Theme], lg_rows: list) -> list[Video]:
    keys = [t.key for t in parts]
    out: dict[str, Video] = {}
    for k in keys:
        for v in youtube_pool().get(k, ()):
            out.setdefault(v.id, v)
    for v in [*lg_videos(lg_rows), *lg_samples()]:
        if set(v.themes) & set(keys):
            out[v.id] = v
    return list(out.values())


# ── 영상 점수 ──


def _jitter(*parts: str) -> float:
    return int(hashlib.sha1("|".join(parts).encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


def scorer(view: DayView, parts: list[Theme], signals: list[Signal], recent: set[str]):
    """영상 → (그분 점수, 들어온 이유 한 줄)."""
    facet_w: dict[str, float] = defaultdict(float)
    seen: list[tuple[str, str, float]] = []  # (제목, 보여 줄 제목, 무게)
    for lg, w in taste.weights(taste.usable(view.logs, view.day, config.TASTE_DAYS)):
        seen.append((norm(title_of(lg)), title_of(lg), w))
        for f in facets_of(lg):
            facet_w[f] += w
    top = max(facet_w.values(), default=0.0)
    seed_w, seed_strength = seed_taste.facet_weights(
        view
    )  # 기록이 없는 신규 사용자만: 초기 선택 → 약한 세부 주제 가중치
    name = parts[0].short or parts[0].name
    memory = any(t.key == "memory" for t in parts)

    def liked_program(v: Video) -> tuple[str, float]:
        """즐겨 본 프로그램의 영상인가 → (프로그램 이름, 0~1). 영상의 program 칸, 없으면 제목에 본 프로그램 이름이 있는지."""
        got: dict[str, float] = defaultdict(float)
        p, title = norm(v.program), norm(v.title)
        for key, shown, w in seen:
            if p and p in key:
                got[v.program] += w
            elif len(key) >= 4 and key in title:
                got[shown] += w
        if not got:
            return "", 0.0
        best = max(got, key=lambda k: got[k])
        return best, min(1.0, got[best] / config.SERIES_FULL)

    def score(v: Video) -> tuple[float, str]:
        """이유는 실제로 점수를 올린 것 순서: 고른 세부 주제 → 즐겨 본 프로그램 → 자주 본 세부 주제 → 테마."""
        s = config.VIDEO_BASE
        chosen = often = ""
        facet = max(v.facets, key=lambda f: facet_w.get(f, 0.0), default=None)
        if facet and top and facet_w.get(facet):
            s += config.VIDEO_FACET_W * facet_w[facet] / top
            often = FACETS[facet]["say"] if facet in FACETS else ""
        seeded = max(v.facets, key=lambda f: seed_w.get(f, 0.0), default=None) if seed_w else None
        if seeded and seed_w.get(seeded):
            s += seed_strength * seed_w[seeded]
        else:
            seeded = None
        program, liked = liked_program(v)
        s += config.VIDEO_SERIES_W * liked
        for sig in signals:
            weight = signal_weight(sig, view.day)
            if sig.facet in v.facets and weight > 0:
                s += config.VIDEO_SIGNAL_W * signal_boost(sig) * weight
                if sig.direction != "saved":
                    chosen = FACETS[sig.facet]["say"] if sig.facet in FACETS else ""
        if memory and limits.is_old(
            v.title, v.program, v.channel, " ".join(f for f in v.facets if f == "옛드라마")
        ):
            s += config.VIDEO_OLD_BONUS  # 추억 ZONE 은 옛 가요·드라마 먼저
        if v.source == "lgch":
            s += config.VIDEO_LG_BONUS
        if chosen:
            why = f"고르신 ‘{chosen}’ 영상이에요"
        elif liked:
            why = f"즐겨 보시는 ‘{program}’ 영상이에요"
        elif seeded:
            why = (
                f"처음에 고르신 ‘{FACETS[seeded]['say']}’ 영상이에요"
                if seeded in FACETS
                else f"{name} 주제 영상이에요"
            )
        elif often:
            why = f"자주 보신 ‘{often}’ 영상이에요"
        elif v.source == "lgch":
            why = "LG채널에서 골랐어요 (샘플)"
        else:
            why = f"{name} 주제 영상이에요"
        s += config.VIDEO_PERSON_JITTER * _jitter(view.senior.id, v.id)
        s += config.VIDEO_DAY_JITTER * _jitter(view.day.isoformat(), v.id)
        groups = config.VIDEO_REPEAT_DAYS + 1
        today = (
            view.day.toordinal() + int(_jitter(view.senior.id) * 0xFFFFFFFF)
        ) % groups  # 사람마다 다른 순서
        if int(_jitter("group", v.id) * 0xFFFFFFFF) % groups != today:
            s -= config.VIDEO_ROTATE_PENALTY
        if v.id in recent:
            s -= config.VIDEO_REPEAT_PENALTY
        return max(s, 0.01), why

    return score


# ── 빈 구간 ──


def gaps(live: list[Slot], start: datetime, end: datetime) -> list[tuple[datetime, datetime, bool]]:
    """[(시작, 끝, 바로 뒤가 실시간 방송인가)]."""
    out, t = [], start
    for x in live:
        a, b = max(x.program.start, start), min(x.program.end, end)
        if b <= a:
            continue
        if a > t:
            out.append((t, a, True))
        t = max(t, b)
    if end > t:
        out.append((t, end, False))
    return out


def _value(combo: tuple, scores: dict) -> float:
    v = sum((scores[x.id][0] + config.FILL_PER_MIN) * x.minutes for x in combo)
    sources = len({x.source for x in combo})
    return v - config.SWITCH_PENALTY * (len(combo) - 1) - config.SOURCE_PENALTY * (sources - 1)


@lru_cache(maxsize=65536)
def keys_of(
    v: Video,
) -> list[tuple[str, str]]:  # 조합마다 다시 물어 기억해 둠 (12/11 첫 편성 속도, 결과는 같음)
    channel = "LG채널" if v.source == "lgch" else v.channel
    return limits.keys(v.program, channel, limits.is_stage(v.title, v.program, v.channel), v.facets)


def _within(combo: tuple, left) -> bool:
    """조합을 넣어도 프로그램·채널·무대 상한을 안 넘는가 (left: 묶음 → 남은 분)."""
    if left is None:
        return True
    used: dict[tuple[str, str], float] = defaultdict(float)
    for v in combo:
        for k in keys_of(v):
            used[k] += v.minutes
    return all(m <= left(k) for k, m in used.items())


def max_items(minutes: float) -> int:
    """구간 길이에 비례한 영상 최대 개수: ceil(분/30), 최소 GAP_MAX_ITEMS ~ 최대 GAP_MAX_ITEMS_CAP."""
    by_length = ceil(minutes / config.GAP_MIN_PER_ITEM)
    return min(config.GAP_MAX_ITEMS_CAP, max(config.GAP_MAX_ITEMS, by_length))


def channel_of(v: Video) -> str:
    return "LG채널" if v.source == "lgch" else v.channel


def _alternates(combo) -> bool:
    """같은 채널이 붙지 않게 늘어놓을 수 있는가 (한 채널이 절반(올림)을 넘으면 불가)."""
    return not combo or max(Counter(channel_of(v) for v in combo).values()) <= (len(combo) + 1) // 2


def arrange(combo, scores: dict) -> tuple[Video, ...]:
    """같은 채널이 이어지지 않게 번갈아. 남은 편수가 많은 채널부터(막히지 않게), 같으면 점수 높은 것."""
    left = sorted(combo, key=lambda v: (-scores[v.id][0], v.id))
    out: list[Video] = []
    while left:
        counts = Counter(channel_of(v) for v in left)
        last = channel_of(out[-1]) if out else None
        free = [v for v in left if channel_of(v) != last] or left
        pick = max(free, key=lambda v: (counts[channel_of(v)], scores[v.id][0], v.id))
        out.append(pick)
        left.remove(pick)
    return tuple(out)


def _over(spent: dict, room: dict, ks, m: float) -> bool:
    for k in ks:
        if spent.get(k, 0.0) + m > room[k]:
            return True
    return False


def best_combo(
    pool: list[Video], scores: dict, minutes: float, lg_left: float, left=None
) -> tuple[Video, ...]:
    """구간(minutes)에 들어가는 조합 중 값이 큰 것. 영상 사이 광고 자리를 빼고 잰다.
    개수가 GAP_MAX_ITEMS 이하면 전부 따지고, 긴 구간은 길이 칸마다 좋은 조합만 남기며 늘려 간다(조합 폭발 방지)."""
    limit = max_items(minutes)
    fit = [
        v
        for v in pool
        if v.minutes <= minutes and (v.source != "lgch" or v.minutes <= lg_left) and _within((v,), left)
    ]
    fit.sort(key=lambda v: (-(scores[v.id][0] + config.FILL_PER_MIN) * v.minutes, v.id))
    size = max(config.GAP_POOL, limit * 10)
    short = sorted(fit, key=lambda v: (-scores[v.id][0], v.id))[: size // 3]  # 짧아도 점수 높은 것
    top = list({v.id: v for v in [*fit[:size], *short]}.values())
    if limit > config.GAP_MAX_ITEMS:  # 긴 구간: 채널이 번갈아 나올 수 있게 채널마다 좋은 것도 후보에
        per: dict[str, int] = Counter()
        for v in fit:
            if per[channel_of(v)] < limit and v not in top:
                top.append(v)
            per[channel_of(v)] += 1

    # 후보마다 한 번만 계산해 두고 (조합마다 다시 계산하면 느림) 조합 값은 앞 조합에 이어서 더한다
    mins = [v.minutes for v in top]
    gain = [(scores[v.id][0] + config.FILL_PER_MIN) * v.minutes for v in top]
    lg = [v.minutes if v.source == "lgch" else 0.0 for v in top]
    keys = [keys_of(v) for v in top] if left is not None else [[]] * len(top)
    room = {k: left(k) for ks in keys for k in ks}
    best_ids: tuple[int, ...] = ()
    best_value = 0.0
    pad = config.AD_RESERVE_SEC / 60

    # 상태 = (고른 번호들, 분, LG 분, 값 합, 출처들, 묶음 → 분)
    frontier = [((), 0.0, 0.0, 0.0, frozenset(), {})]
    exhaustive = limit <= config.GAP_MAX_ITEMS
    seen: set[frozenset[int]] = set()
    for n in range(1, limit + 1):
        buckets: dict[int, list] = defaultdict(list)
        cap = minutes - (n - 1) * pad  # 이번 개수에서 쓸 수 있는 분 (후보마다 다시 계산하지 않음)
        for chosen, used, lg_used, total, sources, spent in frontier:
            start = chosen[-1] + 1 if exhaustive and chosen else 0  # 전부 따질 때는 순서만 다른 것을 건너뜀
            for j in range(start, len(top)):
                m = mins[j]
                if used + m > cap or lg_used + lg[j] > lg_left:
                    continue
                if not exhaustive:
                    if j in chosen or (key := frozenset((*chosen, j))) in seen:
                        continue
                    seen.add(key)
                kj = keys[j]
                if kj and _over(spent, room, kj, m):  # 묶음 한도 (없으면 건너뜀: 가장 자주 도는 줄)
                    continue
                srcs = sources | {top[j].source}
                value = total + gain[j]
                score = value - config.SWITCH_PENALTY * (n - 1) - config.SOURCE_PENALTY * (len(srcs) - 1)
                ids = (*chosen, j)
                if score > best_value and _alternates([top[i] for i in ids]):
                    best_ids, best_value = ids, score
                if n < limit:
                    bucket = int((used + mins[j]) // config.GAP_BEAM_BUCKET_MIN)
                    buckets[bucket].append(
                        (score, ids, used + mins[j], lg_used + lg[j], value, srcs, spent, j)
                    )
        frontier = []
        for states in buckets.values():
            if not exhaustive:  # 긴 구간: 길이 칸마다 값이 큰 것만 남김
                states = sorted(states, key=lambda x: (-x[0], x[1]))[: config.GAP_BEAM]
            for _score, ids, used, lg_used, value, srcs, spent, j in states:
                got = dict(spent)
                for k in keys[j]:
                    got[k] = got.get(k, 0.0) + mins[j]
                frontier.append((ids, used, lg_used, value, srcs, got))
        if not frontier:
            break
    best = [top[i] for i in best_ids]
    # 마무리 채움: 조합 값이 벌점(개수·출처 전환) 때문에 남긴 시간에, 규칙(묶음 상한·같은 채널 연속 금지·LG 몫·광고 자리)을
    # 그대로 지키면서 들어가는 영상을 값이 큰 순으로 더 붙인다 (개수는 limit 까지)
    while len(best) < limit:
        room = minutes - sum(v.minutes for v in best) - len(best) * pad
        lg_used = sum(v.minutes for v in best if v.source == "lgch")
        more = [
            v for v in pool
            if v not in best and v.minutes <= room and (v.source != "lgch" or lg_used + v.minutes <= lg_left)
            and _within((*best, v), left) and _alternates([*best, v])
        ]  # fmt: skip
        if not more:
            break
        best.append(max(more, key=lambda v: ((scores[v.id][0] + config.FILL_PER_MIN) * v.minutes, v.id)))
    return arrange(tuple(best), scores)


def video_ids(entries: list) -> set[str]:
    return {x.ref_id for x in entries if isinstance(x, Block) and x.source != "ad"}


def compose(
    view: DayView,
    parts: list[Theme],
    live: list[Slot],
    lg_rows: list,
    signals: list[Signal] = (),
    recent: frozenset[str] | set[str] = frozenset(),
) -> list[Slot | Block]:
    """하루 전체 편성 = 실시간 칸 + 영상 칸 + 광고 칸 (시작 순).
    같은 입력이면 답이 같아서 잠깐 기억해 둠 (12/14 사용자: 편성 기다림 최소). 지금 시각은 입력이 아니라
    5분 뒤·다른 장르를 고른 분도 같은 ZONE 실시간 칸이면 다시 계산하지 않음."""
    coop.pause()
    pool = candidates(parts, lg_rows)
    key = _compose_key(view, parts, live, lg_rows, signals, recent, pool)
    with _memo_lock:
        hit = _memo.get(key)
    if hit is None:
        hit = tuple(_compose(view, parts, live, lg_rows, signals, recent, pool))
        with _memo_lock:
            if len(_memo) >= MEMO_MAX:
                _memo.clear()
            _memo[key] = hit
    blocks = [replace(b) for b in hit]  # 칸마다 새 사본 (기억한 것을 밖에서 못 바꾸게)
    return sorted([*live, *blocks], key=lambda x: x.program.start if isinstance(x, Slot) else x.start)


MEMO_MAX = 2048
_memo: dict[tuple, tuple] = {}
_memo_lock = threading.Lock()


def _seed_key(view) -> tuple:
    """초기 선택이 영상 점수에 준 가중치 (바뀌면 기억한 편성을 다시 계산)."""
    w, strength = seed_taste.facet_weights(view)
    return (tuple(sorted(w.items())), strength)


def _compose_key(view, parts, live, lg_rows, signals, recent, pool) -> tuple:
    conf = tuple((k, repr(v)) for k, v in sorted(vars(config).items()) if k.isupper())
    return (
        conf,
        view.senior.id,
        view.day,
        view.wake,
        view.sleep,
        tuple(
            (
                lg.series_key,
                lg.title,
                lg.started_at,
                lg.watched_min,
                tuple(lg.genres),
                lg.how_started,
                lg.cancelled,
            )
            for lg in view.logs
        ),
        tuple(t.key for t in parts),
        _seed_key(view),
        tuple((x.program.id, x.program.start, x.program.end, tuple(keys_of_slot(x))) for x in live),
        tuple(getattr(r, "id", None) for r in lg_rows),
        tuple((g.facet, g.direction, g.day) for g in signals),
        frozenset(recent),
        tuple(v.id for v in pool),
    )


def _compose(
    view: DayView,
    parts: list[Theme],
    live: list[Slot],
    lg_rows: list,
    signals,
    recent,
    pool: list[Video],
) -> list[Block]:
    keys = [t.key for t in parts]
    free = [
        g
        for g in gaps(live, view.wake, view.sleep)
        if (g[1] - g[0]).total_seconds() / 60 >= config.GAP_MIN_MIN
    ]
    score = scorer(view, parts, list(signals), set(recent))
    scores = {v.id: score(v) for v in pool}
    lg_left = config.LG_SHARE_MAX * sum((b - a).total_seconds() / 60 for a, b, _ in free)
    cap = limits.caps(view.wake, view.sleep, {t.key for t in parts})
    spent: dict[tuple[str, str], float] = defaultdict(float)  # 실시간이 먼저 쓴 몫
    for x in live:
        inside = (min(x.program.end, view.sleep) - max(x.program.start, view.wake)).total_seconds() / 60
        for k in keys_of_slot(x):
            spent[k] += max(inside, 0.0)

    def left(k: tuple[str, str]) -> float:
        return cap(k) - spent[k]

    used: set[str] = set()
    picked: dict[datetime, tuple[Video, ...]] = {}
    for a, b, _ in sorted(free, key=lambda g: (-(g[1] - g[0]), g[0])):  # 긴 구간부터
        rest = [v for v in pool if v.id not in used]
        combo = best_combo(rest, scores, (b - a).total_seconds() / 60, lg_left, left)
        picked[a] = combo
        used |= {v.id for v in combo}
        for v in combo:
            for k in keys_of(v):
                spent[k] += v.minutes
        lg_left -= sum(v.minutes for v in combo if v.source == "lgch")
    breaks = ads.Breaks(view.senior.id, view.day, keys)
    blocks: list[Block] = []
    for a, b, live_after in free:
        cursor = a
        combo = picked.get(a, ())
        for i, v in enumerate(combo):
            end = cursor + timedelta(seconds=round(v.minutes * 60))
            s, why = scores[v.id]
            blocks.append(
                Block(
                    cursor, end, v.source, v.id, v.title, v.channel, [t for t in v.themes if t in keys],
                    round(s, 3), why, v.embed_url, v.watch_url, v.sample,
                )
            )  # fmt: skip
            cursor = end
            if i + 1 < len(combo):  # 영상 ↔ 영상
                rest = sum(round(x.minutes * 60) for x in combo[i + 1 :])
                room = (b - cursor).total_seconds() - rest
                got = breaks.take(cursor, min(room, config.AD_RESERVE_SEC))
                blocks += got
                cursor = got[-1].end if got else cursor
            elif live_after:  # 영상 → 실시간 직전
                idle = (b - cursor).total_seconds()
                got = breaks.take(cursor, idle)
                if got and idle <= config.AD_SNAP_MIN * 60:
                    shift = b - got[-1].end
                    for x in got:
                        x.start, x.end = x.start + shift, x.end + shift
                blocks += got
    return blocks

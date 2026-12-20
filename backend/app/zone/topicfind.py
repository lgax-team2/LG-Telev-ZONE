"""말로 찾기에서 '주제·장르형' 요청 ("축구 관련 영상", "요리 영상", "골프")을 볼거리로 바꿈 (12/20 사용자).

제목 일치 검색(tvflow.tv_search)이 비었을 때만 쓴다. 순서 (사용자 12/20):
 1) 낱말까지 맞는 것: 오늘 편성표 방송(제목·장르·주제) → LG 채널·유튜브 영상(제목)
 2) 낱말은 없어도 같은 주제인 것: 지금 하는 방송 → LG 채널·유튜브 영상
 3) 주제도 못 알아들으면 영상 제목에 그 낱말이 든 것
지어내지 않음: 방송은 오늘 편성표·영상은 fill.youtube_pool / LG 샘플에 있는 것만. 못 찾는 낱말은 못 찾았다고 말함.
"""

import re
from datetime import datetime, time, timedelta
from types import SimpleNamespace

from . import fill
from .themes import BY_KEY, in_theme
from .tvplan import Screen, TvItem, _item
from .voice import compact

FIND_MAX = 3
SOON = timedelta(
    hours=3
)  # 아직 안 한 편성 방송은 이 안에 시작하는 것만 (그 뒤 방송은 '그때 다시' 해야 해서 볼거리로 안 침)

# 말끝·군더더기 (띄어쓰기를 뺀 글자에서 지움) → 남는 것이 찾는 낱말
_FILLER = re.compile(
    r"관련|관한|대한|동영상|영상|비디오|방송|프로그램|콘텐츠|컨텐츠"
    r"|(?:보여줘요?|보여주세요|틀어줘요?|틀어주세요|찾아줘요?|찾아주세요|보고싶어요?|보고싶다|볼래요?|보자|나오는|하는|있는|해줘요?"
    r"|주세요|줘요?|경기|중계|프로|이랑|하고|랑|좀|거|것|을|를|은|는)$"  # 말끝만 (낱말 가운데 '은행'·'프로야구'는 안 건드림)
)
# 낱말 → 같은 뜻의 제목 말 (영상 제목엔 '축구' 대신 대회·리그 이름이 많음)
TOPIC_NOUN = {  # 안내 문구에 쓸 주제 이름 (화면 ZONE 이름 말고 알아듣기 쉬운 말)
    "food": "요리",
    "travel": "여행",
    "memory": "추억",
    "culture": "교양",
    "animal": "동물",
    "sports": "스포츠",
    "exercise": "운동",
    "drama": "드라마",
    "variety": "예능",
    "love": "연애",
    "news": "뉴스",
}
SUB: dict[str, str] = {
    "축구": r"축구|K리그|프리미어리그|월드컵|풋살",
    "야구": r"야구|KBO|프로야구",
    "농구": r"농구|KBL|NBA",
    "배구": r"배구|V리그|AVC",
    "골프": r"골프|KLPGA|PGA",
    "씨름": r"씨름",
    "노래": r"노래|가요|트로트|트롯|무대|콘서트",
    "옛날노래": r"노래|가요|트로트|트롯|무대|콘서트|가요무대",
    "트로트": r"트로트|트롯",
}


def core_of(q: str) -> str:
    """ "축구 관련 영상" → "축구". 군더더기를 다 지우고도 두 글자 이상 남을 때만 (아니면 빈 글자)."""
    c = compact(q)
    for _ in range(3):
        n = _FILLER.sub("", c)
        if n == c:
            break
        c = n
    return c if len(c) >= 2 else ""


def _rx(core: str) -> re.Pattern[str] | None:
    if not core:
        return None
    return re.compile(SUB.get(core) or re.escape(core), re.IGNORECASE)


def _video_item(v: fill.Video, start: datetime, key: str, screen: Screen) -> TvItem | None:
    x = TvItem(
        program_id=v.id,
        title=v.title,
        series_key=f"{v.source}:{v.id}",
        channel_id=v.channel,
        start=start,
        end=start + timedelta(seconds=round(v.minutes * 60)),
        kind="fill",
        reason="같은 주제의 영상이에요",
        themes=[key],
        source=v.source,
        label="LG 채널" if v.source == "lgch" else "유튜브",
        sample=v.sample,
        embed_url=v.embed_url,
        watch_url=v.watch_url,
    )
    if v.source == "lgch":  # 틀 영상이 짝 지어진 LG 채널 칸만 (없으면 까만 화면)
        x = x.model_copy(update={"video": screen.video(x)})
        return x if x.video else None
    return x if v.embed_url else None


def find(ctx: SimpleNamespace, q: str, keys: list[str]) -> tuple[list[TvItem], str]:
    """(볼거리 최대 3개, 어떻게 찾았나 exact | topic | word | none). keys = wish.topics(q)."""
    core = core_of(q)
    rx = _rx(core)
    at = ctx.at or datetime.combine(ctx.day, time(9))
    screen = Screen(ctx.day, [])
    pool = fill.youtube_pool()
    lg = [v for v in fill.lg_samples()]
    keys = [k for k in keys if k in BY_KEY][:2]

    def videos(ks: list[str]) -> list[tuple[fill.Video, str]]:
        out, seen = [], set()
        for k in ks:  # LG 채널 먼저 (사용자 12/11: 대표 추천은 실시간·LG 채널), 그다음 유튜브
            for v in [*(v for v in lg if k in v.themes), *pool.get(k, ())]:
                if v.id not in seen:
                    seen.add(v.id)
                    out.append((v, k))
        return sorted(out, key=lambda t: t[0].source != "lgch")

    def live(ks: list[str] | None) -> list[TvItem]:
        out, seen = [], set()
        for p in sorted(ctx.x.programs, key=lambda p: (p.start, p.title)):
            if p.end <= at or p.start > at + SOON or ctx.x.numbers.get(p.channel_id) is None:
                continue
            if p.series_key in seen:
                continue
            if ks is not None and not any(in_theme(BY_KEY[k], p) for k in ks):
                continue
            x = _item(p, ctx.x.numbers.get(p.channel_id), "live", "")
            x = x.model_copy(update={"video": screen.video(x)})
            if x.video is None:  # 틀 영상이 없는 방송은 볼거리로 안 침
                continue
            seen.add(p.series_key)
            out.append(x)
        return out

    def word_hit(x: TvItem) -> bool:
        return bool(rx and rx.search(" ".join([x.title, *x.genres])))

    def pick(cands: list[TvItem], taken: list[TvItem]) -> list[TvItem]:
        seen = {x.series_key or x.title for x in taken}
        out = list(taken)
        for x in cands:
            if len(out) >= FIND_MAX:
                break
            if (x.series_key or x.title) not in seen:
                seen.add(x.series_key or x.title)
                out.append(x)
        return out

    def vid_items(rows: list[tuple[fill.Video, str]]) -> list[TvItem]:
        return [x for v, k in rows if (x := _video_item(v, at, k, screen))]

    if keys:
        exact = [x for x in live(keys) if word_hit(x)] if rx else []
        vids = videos(keys)
        exact += vid_items([(v, k) for v, k in vids if rx and rx.search(v.title)])
        got = pick(exact, [])
        if got:
            return got, "exact"
        # 낱말은 없어도 같은 주제: 지금 하는 방송 먼저, 그다음 LG 채널·유튜브
        now = [x for x in live(keys) if x.start <= at]
        got = pick(vid_items(vids[: FIND_MAX * 4]), pick(now, []))
        return got, "topic" if got else "none"
    if rx:  # 주제를 못 알아들었어도 영상 제목에 그 낱말이 든 것
        allv = videos(list(pool))
        got = pick(vid_items([(v, k) for v, k in allv if rx.search(v.title)]), [])
        return got, "word" if got else "none"
    return [], "none"

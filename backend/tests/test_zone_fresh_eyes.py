"""12/16 처음 보는 사람 점검에서 나온 자잘한 오류 (영화 채널·가린 제목·조사)."""

from app.zone.flowtalk import _josa
from app.zone.themes import BY_KEY, _match
from app.zone.video_filter import masked, unfit


def test_movie_channel_not_in_travel():
    # 씨네프 '위대한 유산'(장르가 교양으로 잘못 붙음)이 제목 '유산'으로 여행 ZONE 에 들어가던 것
    assert not _match(BY_KEY["travel"], "위대한 유산", "씨네프", ("교양",))
    assert _match(BY_KEY["travel"], "세계테마기행", "EBS1", ("교양",))


def test_masked_title_dropped():
    assert masked("쿠⚫, 배⚫ 없는 동네 찾아다니는 만물트럭")
    assert not masked("○○ 없이도 즐거운 동네 한 바퀴")
    assert unfit("travel", "쿠⚫, 배⚫ 없는 동네", "KBS") == "가린 글자"


def test_josa():
    assert _josa("트로트 무대", "을", "를") == "를"
    assert _josa("시장 이야기", "을", "를") == "를"
    assert _josa("고장의 맛", "을", "를") == "을"

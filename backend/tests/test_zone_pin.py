from datetime import date

from app.zone import vmatch


def test_shoot_day_pins_hangukgihaeng_to_cheongnyangsan():
    assert vmatch.for_title("한국기행", date(2026, 12, 11)).id == "rFcYK_WjAug"


def test_pin_only_that_day_and_program():
    assert vmatch.for_title("한국기행", date(2026, 12, 12)).id != "rFcYK_WjAug"
    assert vmatch.for_title("걸어서 세계속으로", date(2026, 12, 11)).id != "rFcYK_WjAug"

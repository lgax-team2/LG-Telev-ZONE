from datetime import date

from app.zone import vmatch


def test_shoot_day_pins_walking_the_world_to_italian_coast():
    assert vmatch.for_title("걸어서 세계속으로", date(2026, 12, 11)).id == "xGAfHE1NDpA"


def test_pin_only_that_day_and_program():
    assert vmatch.for_title("걸어서 세계속으로", date(2026, 12, 12)).id != "xGAfHE1NDpA"
    assert vmatch.for_title("한국기행", date(2026, 12, 11)).id != "xGAfHE1NDpA"

from app.zone import features


class _S:
    def __init__(self, ids):
        self.ids = ids

    def get(self, _m, sid):
        return next((x for x in self.ids if x.id == sid), None)

    def scalars(self, _q):
        ids = self.ids

        class R:
            def all(self):
                return ids

        return R()


class _P:
    def __init__(self, i):
        self.id, self.name = i, i


def test_demo_n_maps_to_nth_senior():
    s = _S([_P("s1"), _P("s2"), _P("s3")])
    assert features.who(s, "demo1")["senior_id"] == "s1"
    assert features.who(s, "demo2")["senior_id"] == "s2"
    assert features.who(s, "s3")["senior_id"] == "s3"
    assert features.who(s, "x")["senior_id"] == "s1"

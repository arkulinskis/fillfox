"""Results -> Compare: two groups of people side by side, and which differences are real rather than luck; plus answers
per week, the days people answer, and how long each question takes. Computed here, not in the browser, because this is
the part lifetime access unlocks (Lifetime.unlocked(owner)). The example forms always show it.

A group = {"by": "answer", "q": block id, "v": answer key} | {"by": "device", "v": "phone"} | {"by": "days", "v": 7} |
{"by": "all"} | {"by": "rest"} (everyone who isn't in the other group).
Answer keys are the filter's: an option id, "other:", "yes"/"no", or a number as text.
"""
import datetime as dt
import math

import anvil.server
from anvil.tables import app_tables

from . import common as C
from . import Logic as L
from . import Forms
from . import Lifetime

FIXED = ("choice", "dropdown", "multi", "yesno")
NUMBERS = ("rating", "scale", "number", "calc")
MIN_GROUP = 5     # below this nothing is called a difference
DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _key(v):
    if isinstance(v, str) and v.startswith("other:"):
        return "other:"
    if isinstance(v, float) and v == int(v):
        v = int(v)
    return str(v)


def _keys(v):
    return [] if L.is_empty(v) else [_key(x) for x in (v if isinstance(v, list) else [v])]


def _choices(b):
    if b["type"] == "yesno":
        return [("yes", "Yes"), ("no", "No")]
    out = [(o["id"], o["label"]) for o in b.get("options") or []]
    return out + ([("other:", "Other (typed)")] if (b.get("props") or {}).get("other") else [])


def _match(row, g):
    by = g.get("by")
    if by == "all":
        return True
    if by == "device":
        return ((row["meta"] or {}).get("device") or "") == g.get("v")
    if by == "days":
        return bool(row["submitted"]) and row["submitted"] >= C.now() - dt.timedelta(days=L._num(g.get("v"), 7, 1, 3650))
    if by == "answer":
        return str(g.get("v")) in _keys((row["answers"] or {}).get(g.get("q")))
    return False


def _name(g, blocks):
    by = g.get("by")
    if by == "rest":
        return "Everyone else"
    if by == "device":
        return {"phone": "On a phone", "desktop": "On a computer", "tablet": "On a tablet"}.get(str(g.get("v")), "Other devices")
    if by == "days":
        return "Last %s days" % g.get("v")
    if by == "answer":
        b = next((x for x in blocks if x["id"] == g.get("q")), None)
        if b is not None:
            return dict(_choices(b)).get(str(g.get("v")), str(g.get("v")))
    return "Everyone"


def _sure(z, na, nb):
    """How much a difference can be trusted, in words the page explains."""
    if min(na, nb) < MIN_GROUP:
        return "few"
    return "real" if abs(z) >= 2.58 else "likely" if abs(z) >= 1.96 else "luck"


def _z_share(ka, na, kb, nb):
    p = (ka + kb) / float(na + nb)
    se = math.sqrt(p * (1 - p) * (1.0 / na + 1.0 / nb))
    return (ka / float(na) - kb / float(nb)) / se if se else 0


def _mean(xs):
    return sum(xs) / float(len(xs)) if xs else 0


def _z_mean(a, b):
    if len(a) < 2 or len(b) < 2:
        return 0
    va = sum((x - _mean(a)) ** 2 for x in a) / (len(a) - 1)
    vb = sum((x - _mean(b)) ** 2 for x in b) / (len(b) - 1)
    se = math.sqrt(va / len(a) + vb / len(b))
    return (_mean(a) - _mean(b)) / se if se else 0


def _short(x):
    return ("%.1f" % x).rstrip("0").rstrip(".") if x < 100 else "%d" % round(x)


def compare_question(b, ra, rb):
    """One question for both groups: rows of shares (choices) or two averages (numbers). None if nobody answered it."""
    a = [r[b["id"]] for r in ra if not L.is_empty(r.get(b["id"]))]
    z = [r[b["id"]] for r in rb if not L.is_empty(r.get(b["id"]))]
    if not a and not z:
        return None
    na, nb = len(a), len(z)
    card = {"id": b["id"], "title": b.get("label") or b.get("key") or "", "na": na, "nb": nb, "rows": [], "sure": "few", "gap": 0.0, "say": ""}
    if b["type"] in FIXED:
        ka, kb = [_keys(v) for v in a], [_keys(v) for v in z]
        best = None
        for key, label in _choices(b):
            ca, cb = len([1 for v in ka if key in v]), len([1 for v in kb if key in v])
            pa, pb = 100.0 * ca / na if na else 0, 100.0 * cb / nb if nb else 0
            zz = _z_share(ca, na, cb, nb) if na and nb else 0
            card["rows"].append({"t": label, "a": "%d%%" % round(pa), "b": "%d%%" % round(pb), "wa": round(pa, 1), "wb": round(pb, 1),
                                 "sure": _sure(zz, na, nb)})
            if best is None or abs(zz) > abs(best[0]):
                best = (zz, label, pa, pb)
        if best is not None:
            card["gap"], card["sure"] = abs(best[0]), _sure(best[0], na, nb)
            card["say"] = "%s: %d%% against %d%%" % (best[1], round(best[2]), round(best[3]))
        card["rows"].sort(key=lambda r: -(r["wa"] + r["wb"]))
        card["rows"] = card["rows"][:8]
    else:
        xa, xb = [float(L._num(v, 0)) for v in a], [float(L._num(v, 0)) for v in z]
        ma, mb = _mean(xa), _mean(xb)
        p = b.get("props") or {}
        top = float(p.get("max") or 5) if b["type"] == "rating" else float(10 if p.get("max") is None else p["max"]) if b["type"] == "scale" \
            else max([abs(ma), abs(mb), 0.0001])
        zz = _z_mean(xa, xb)
        card["rows"] = [{"t": "Average", "a": _short(ma) if na else "–", "b": _short(mb) if nb else "–",
                         "wa": round(max(0, min(100, 100 * ma / top)), 1), "wb": round(max(0, min(100, 100 * mb / top)), 1), "sure": _sure(zz, na, nb)}]
        card["gap"], card["sure"] = abs(zz), _sure(zz, na, nb)
        card["say"] = "Average %s against %s" % (_short(ma) if na else "no answers", _short(mb) if nb else "no answers")
    return card


def _median(xs):
    a = sorted(xs)
    m = len(a) // 2
    return 0 if not a else a[m] if len(a) % 2 else (a[m - 1] + a[m]) / 2.0


def rhythm(rows, started, blocks, tz):
    """Weeks (answers + finish rate), weekdays, and the time each question takes."""
    shift, today = dt.timedelta(minutes=tz), (C.now() + dt.timedelta(minutes=tz)).date()
    weeks = [{"n": 0, "s": 0} for _ in range(8)]
    days = [0] * 7

    def week(d):
        return 7 - (today - (d + shift).date()).days // 7
    for r in started:
        if r["started"]:
            i = week(r["started"])
            if 0 <= i < 8:
                weeks[i]["s"] += 1
                weeks[i]["n"] += 1 if r["status"] == "complete" else 0
    for r in rows:
        if r["submitted"]:
            days[(r["submitted"] + shift).weekday()] += 1
    top, dtop = max([w["s"] for w in weeks] + [1]), max(days + [1])
    out = {"weeks": [{"t": (today - dt.timedelta(days=7 * (7 - i) + 6)).strftime("%b %d").replace(" 0", " "), "n": w["n"], "s": w["s"],
                      "w": round(100.0 * w["n"] / top, 1), "ws": round(100.0 * w["s"] / top, 1),
                      "rate": "%d%%" % round(100.0 * w["n"] / w["s"]) if w["s"] else "–"} for i, w in enumerate(weeks)],
           "days": [{"label": DAYS[i], "h": int(round(100.0 * n / dtop)), "title": "%s: %d" % (DAYS[i], n), "cls": "top" if n == dtop else ""}
                    for i, n in enumerate(days)], "times": []}
    spent = {}
    for r in rows:
        for k, v in ((r["meta"] or {}).get("times") or {}).items():
            spent.setdefault(k, []).append(v)
    slow = [(b.get("label") or b.get("key"), _median(spent[b["id"]]), len(spent[b["id"]])) for b in blocks
            if b["type"] in L.INPUTS and len(spent.get(b["id"], [])) >= 3]
    most = max([m for _, m, _ in slow] + [1])
    out["times"] = [{"t": t, "v": "%d s" % round(m), "w": round(100.0 * m / most, 1), "cls": "top" if m == most else ""}
                    for t, m, _ in sorted(slow, key=lambda x: -x[1])[:10]]
    return out


@anvil.server.callable(require_user=True)
def get_insights(form_id, a=None, b=None, tz=0):
    f, role = Forms.get_form(form_id, "viewer")
    if not f["is_demo"] and not Lifetime.unlocked(f["owner"]):
        return {"ok": False, "locked": True, "error": Lifetime.LOCKED_MESSAGE}
    blocks = f["blocks"] or []
    everyone = [r for r in app_tables.responses.search(form=f) if r["status"] in ("complete", "partial")]
    rows = [r for r in everyone if r["status"] == "complete"]
    a, b = a if isinstance(a, dict) else {"by": "all"}, b if isinstance(b, dict) else {"by": "rest"}
    if a.get("by") == "rest":
        a = {"by": "all"}
    ga = [r for r in rows if _match(r, a)]
    gb = [r for r in rows if not _match(r, a)] if b.get("by") == "rest" else [r for r in rows if _match(r, b)]
    aa, ab = [r["answers"] or {} for r in ga], [r["answers"] or {} for r in gb]
    cards = []
    for bl in blocks:
        if bl["type"] not in FIXED + NUMBERS or (a.get("by") == "answer" and bl["id"] == a.get("q")) \
                or (b.get("by") == "answer" and bl["id"] == b.get("q")):
            continue
        c = compare_question(bl, aa, ab)
        if c:
            cards.append(c)
    order = {"real": 0, "likely": 1, "luck": 2, "few": 3}
    cards.sort(key=lambda c: (order[c["sure"]], -c["gap"]))
    secs = [[(r["meta"] or {}).get("seconds") for r in g if (r["meta"] or {}).get("seconds")] for g in (ga, gb)]
    both = len({r.get_id() for r in ga} & {r.get_id() for r in gb})
    return C.ok(a={"name": _name(a, blocks), "n": len(ga), "min": _short(_median(secs[0]) / 60.0) if secs[0] else "–"},
                b={"name": _name(b, blocks), "n": len(gb), "min": _short(_median(secs[1]) / 60.0) if secs[1] else "–"},
                both=both, cards=cards, rhythm=rhythm(rows, everyone, blocks, int(L._num(tz, 0, -840, 840))))

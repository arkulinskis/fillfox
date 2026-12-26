"""Fix-it suggestions, measured: did the change help?

A suggestion (rules in ff-results.js, FF.results.coach) never changes a form. "Measure this change" writes down how the
question looks now; the measuring starts by itself with the save that really changes it. Then everybody who started before
is compared with everybody who started after. forms.trials = [{id, key, title, block, was, planned, at, before: {s, c}}]
(s started, c finished; the before numbers are kept, so deleting old answers doesn't change them).
"""
import datetime as dt
import json

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Logic as L

MAX = 8
DAYS = 90


def look(f_blocks, settings, block_id):
    """What a change to this question (or, without one, to the whole form) would alter."""
    s = settings or {}
    if not block_id:
        core = [[b["type"], b.get("label"), b.get("help"), bool(b.get("required"))] for b in f_blocks if b["type"] != "divider"]
        return json.dumps([core, s.get("layout"), s.get("button"), s.get("progress")], sort_keys=True)
    asked = [b for b in f_blocks if b["type"] in L.INPUTS]
    i = next((k for k, b in enumerate(asked) if b["id"] == block_id), None)
    if i is None:
        return "removed"
    b = asked[i]
    return json.dumps([b["type"], b.get("label"), b.get("help"), bool(b.get("required")), len(b.get("options") or []), i, len(asked) - i], sort_keys=True)


def _count(f, since, until=None):
    s = c = 0
    for r in app_tables.responses.search(form=f):
        at = r["started"]
        if at is None or r["status"] == "spam" or at < since or (until is not None and at >= until):
            continue
        s += 1
        c += 1 if r["status"] == "complete" else 0
    return {"s": s, "c": c}


def noticed(f, blocks, settings):
    """Called by save_form with the new version: starts the trials whose question was changed. -> the new list or None"""
    trials, hit = [dict(t) for t in f["trials"] or []], False
    for t in trials:
        if not t.get("at") and look(blocks, settings, t.get("block")) != t.get("was"):
            now, hit = C.now(), True
            last = max([x["at"] for x in trials if x.get("at")] or [""])
            since = max(now - dt.timedelta(days=DAYS), dt.datetime.fromisoformat(last) if last else now - dt.timedelta(days=DAYS))
            t.update(at=C.iso(now), before=_count(f, since, now))
    return trials if hit else None


def view(f):
    """Before and after, in words the page shows as they are."""
    from . import Insights
    trials, out = f["trials"] or [], []
    starts = sorted(t["at"] for t in trials if t.get("at"))
    for t in trials:
        x = {"id": t["id"], "key": t["key"], "title": t["title"], "block": t.get("block") or "", "at": t.get("at") or "", "state": "planned", "say": "", "before": "", "after": "",
             "wb": 0, "wa": 0}
        if t.get("at"):
            later = next((s for s in starts if s > t["at"]), None)
            b, a = t["before"], _count(f, dt.datetime.fromisoformat(t["at"]), dt.datetime.fromisoformat(later) if later else None)
            pb, pa = 100.0 * b["c"] / b["s"] if b["s"] else 0, 100.0 * a["c"] / a["s"] if a["s"] else 0
            x.update(before="%d of %d finished" % (b["c"], b["s"]), after="%d of %d finished" % (a["c"], a["s"]), wb=round(pb), wa=round(pa))
            if min(a["s"], b["s"]) < 20:
                x.update(state="few", say="Too few answers to tell yet. It takes at least 20 people who started before and 20 after.")
            else:
                sure = Insights._sure(Insights._z_share(a["c"], a["s"], b["c"], b["s"]), a["s"], b["s"])
                up = pa >= pb
                x.update(state=sure, say={"real": "A real difference: %s." % ("more people finish" if up else "fewer people finish. Consider changing it back"),
                                          "likely": "Probably real: %s." % ("more people finish" if up else "fewer people finish")}.get(sure, "Could be luck. Nothing you can count on yet."))
            if later:
                x["say"] += " Counted until your next change."
        out.append(x)
    return out


@tables.in_transaction
def _plan(form_id, key, title, block):
    f = app_tables.forms.get_by_id(form_id)
    if f is None:
        return
    trials = list(f["trials"] or [])
    if any(t["key"] == key and not t.get("at") for t in trials):
        return
    trials.append({"id": L.uid(8), "key": key, "title": title, "block": block, "was": look(f["blocks"] or [], f["settings"], block),
                   "planned": C.iso(C.now()), "at": "", "before": None})
    f["trials"] = trials[-MAX:]


@tables.in_transaction
def _drop(form_id, trial_id):
    f = app_tables.forms.get_by_id(form_id)
    if f is None:
        return
    f["trials"] = [t for t in f["trials"] or [] if t["id"] != trial_id]


@anvil.server.callable(require_user=True)
def plan_trial(form_id, key, title, block=""):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    block = C.text(block, 16)
    if block and block not in [b["id"] for b in f["blocks"] or []]:
        return C.fail("That question isn't in the form any more.")
    _plan(f.get_id(), C.text(key, 40) or "change", C.text(title, 140) or "A change", block)
    return C.ok(trials=view(f))


@anvil.server.callable(require_user=True)
def drop_trial(form_id, trial_id):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    _drop(f.get_id(), C.text(trial_id, 12))
    return C.ok(trials=view(f))

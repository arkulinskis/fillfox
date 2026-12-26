"""Why a form asks, what people agreed to, and deleting answers on time.

A notice is what the form says about its data: the reason, how many days answers are kept, who to contact, whether people
have to tick that they agree, and the wording of its consent boxes. forms.notices keeps every version somebody was shown:
[{v, at, shown, purpose, days, contact, agree, consents: [{id, text}]}]. An answer remembers its version in
meta["agreed"] = {v, at, ticked, days}, so the owner can prove which words a person saw, also after they were changed.

Deleting has no background job: due answers and their files go when somebody next opens the form, its results or the
owner's dashboard. The days a person was promised can only get shorter for them, never longer.
"""
import datetime as dt

from anvil.tables import app_tables
import anvil.tables as tables
import anvil.tables.query as q

from . import common as C
from . import Logic as L

FIELDS = ("purpose", "days", "contact", "agree", "consents")
BATCH = 300


def snapshot(f):
    """The notice as the form is now, or None when it says nothing about its data."""
    s = f["settings"] or {}
    n = {"purpose": s.get("purpose") or "", "days": s.get("retention_days"), "contact": s.get("privacy_contact") or "",
         "agree": bool(s.get("agree")),
         "consents": [{"id": b["id"], "text": b.get("label") or ""} for b in f["blocks"] or [] if b["type"] == "consent"]}
    return n if n["purpose"] or n["days"] or n["consents"] else None


@tables.in_transaction
def _shown(form_id):
    f = app_tables.forms.get_by_id(form_id)
    now = snapshot(f) if f is not None else None
    if f is None or now is None:
        return None
    versions = list(f["notices"] or [])
    last = versions[-1] if versions else None
    if last is None or any(last.get(k) != now[k] for k in FIELDS):
        last = dict(now, v=(last["v"] + 1 if last else 1), at=C.iso(C.now()))
        f["notices"] = versions + [last]
    return last


def current(f):
    """The version people see now (a new one is written down the first time somebody is shown it)."""
    now = snapshot(f)
    if now is None:
        return None
    last = (f["notices"] or [None])[-1]
    if last is not None and all(last.get(k) == now[k] for k in FIELDS):
        return last
    return _shown(f.get_id())


def version(f, v):
    return next((n for n in f["notices"] or [] if n["v"] == v), None)


def public(n):
    """What the form page needs: the consent boxes are questions of the form already."""
    return {k: n[k] for k in ("v", "at", "purpose", "days", "contact", "agree")} if n else None


def agreed(f, meta):
    """The proof kept with an answer, or (None, error)."""
    if not (f["notices"] or snapshot(f)):
        return None, None
    n = version(f, L._num(meta.get("notice"), 0)) or current(f)
    if n is None:
        return None, None
    ticked = meta.get("agreed") is True
    if n["agree"] and not ticked:
        return None, "agree"
    return {"v": n["v"], "at": C.iso(C.now()), "ticked": ticked, "days": n["days"]}, None


def proof(f, r):
    """The full text behind an answer's version, for the owner and the person's own page."""
    a = (r["meta"] or {}).get("agreed")
    n = version(f, a.get("v")) if a else None
    if a is None or n is None:
        return None
    said = r["answers"] or {}
    return {"v": n["v"], "since": n["at"], "at": a.get("at"), "ticked": bool(a.get("ticked")), "asked": n["agree"], "purpose": n["purpose"],
            "days": n["days"], "contact": n["contact"], "consents": [c["text"] for c in n["consents"] if said.get(c["id"]) is True]}


def delete_on(f, r):
    """When this answer is due, as a datetime, or None."""
    days = [d for d in ((f["settings"] or {}).get("retention_days"), ((r["meta"] or {}).get("agreed") or {}).get("days")) if d]
    when = r["submitted"] or r["started"]
    return when + dt.timedelta(days=min(days)) if days and when else None


def sweep(f):
    """Delete what is due (answers, unfinished ones too, and their files). Returns how many answers went."""
    from . import Results
    days = [d for d in [(f["settings"] or {}).get("retention_days")] + [n.get("days") for n in f["notices"] or []] if d]
    if not days or f["is_demo"]:
        return 0
    cut, gone = C.now() - dt.timedelta(days=min(days)), 0
    for r in list(app_tables.responses.search(form=f, started=q.less_than(cut)))[:BATCH]:
        due = delete_on(f, r)
        if due is not None and due < C.now():
            Results.delete_response_row(r, keep_place=True)
            gone += 1
    for fl in list(app_tables.files.search(form=f, response=None, created=q.less_than(cut)))[:BATCH]:   # sent up, never handed in
        fl.delete()
    if gone:
        f["responses_n"] = len(app_tables.responses.search(form=f, status="complete"))
    return gone

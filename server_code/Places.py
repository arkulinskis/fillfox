"""Sessions with a limited number of places (the "session" question): who has one, who waits, who moves up.

One row in `seats` per person and session question. status:
    hold       kept for someone who opened the payment page, until `until` (paid=True: Stripe confirmed, kept for good)
    booked     has the place      waiting  on the waiting list, first come first served
    check      the answer went to the Spam folder: the owner decides      cancelled
Everything that gives out or frees a place runs in a transaction and first writes forms.seats_rev, so two people who
press Send at the same second are handled one after the other and exactly one gets the last place.

A person who has paid is never left without a place: if their hold ran out and somebody else took it, they are booked
anyway (over=True) and the owner sees that the session is one over.
There is no background job: the next person moves up when somebody cancels, or opens the form, a private page or the results.
"""
import datetime as dt

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Logic as L

HOLD_MIN = 30       # minutes a place is kept while someone pays
HOLD_MAX = 90       # ... also when they keep pressing the button
TAKEN = ("booked", "hold")


def blocks_of(f):
    return [b for b in f["blocks"] or [] if b["type"] == "session"]


def option(b, sid):
    return next((o for o in b.get("options") or [] if o["id"] == sid), None)


def past(o):
    """Over, whatever the time zone: a session closes the day after its date at the latest."""
    return bool(o.get("date")) and o["date"] < (C.now() - dt.timedelta(hours=12)).date().isoformat()


def counts(seat):
    """Does this row take places right now?"""
    if seat["status"] == "booked":
        return True
    return seat["status"] == "hold" and (bool(seat["paid"]) or (seat["until"] is not None and seat["until"] > C.now()))


def _rows(f, bid=None):
    kw = {"form": f}
    if bid:
        kw["block_id"] = bid
    return list(app_tables.seats.search(tables.order_by("created"), **kw))


def _used(rows, sid, but=None):
    return sum(int(r["n"] or 1) for r in rows if r["session"] == sid and counts(r) and (but is None or r != but))


def left(f):
    """{question id: {session id: {left, waiting, past}}}: all that strangers may know."""
    out = {}
    for b in blocks_of(f):
        rows = _rows(f, b["id"])
        out[b["id"]] = {o["id"]: {"left": max(0, o["places"] - _used(rows, o["id"])), "past": past(o),
                                  "waiting": len([r for r in rows if r["session"] == o["id"] and r["status"] == "waiting"])}
                        for o in b.get("options") or []}
    return out


# ------------------------------------------------------------------ inside a transaction
def _lock(form_id):
    f = app_tables.forms.get_by_id(form_id)
    if f is not None:
        f["seats_rev"] = (f["seats_rev"] or 0) + 1
    return f


def _promote(f):
    """Give free places to the people waiting longest. A group too big for what is free keeps its turn. -> how many moved"""
    moved, old = 0, C.now() - dt.timedelta(days=1)
    for b in blocks_of(f):
        rows = _rows(f, b["id"])
        for r in [x for x in rows if x["status"] == "hold" and not x["paid"] and x["until"] and x["until"] < old]:
            rows.remove(r)
            r.delete()
        for o in b.get("options") or []:
            if past(o):
                continue
            free = o["places"] - _used(rows, o["id"])
            for r in rows:
                if free <= 0:
                    break
                n = int(r["n"] or 1)
                if r["session"] == o["id"] and r["status"] == "waiting" and n <= free:
                    r.update(status="booked", moved=C.now())
                    free -= n
                    moved += 1
    return moved


def paid_for(f, token):
    return any(p["status"] == "paid" for p in app_tables.payments.search(form=f, token=token))


def take(f, clean, token, wait_ok, r, spam, unpaid=None):
    """Book the sessions of one answer (called in submit's transaction, after _lock).
    unpaid = the payment question left out because the person expects to wait: with a place after all, they pay first.
    -> (errors {question id: code}, results [{q, s, n, status}]). Writes nothing when there are errors."""
    _promote(f)
    errors, plan = {}, []
    s = f["settings"] or {}
    pays = [b for b in f["blocks"] or [] if b["type"] == "payment"]
    claims = any(isinstance(clean.get(b["id"]), dict) and clean[b["id"]].get("confirmed") for b in pays)
    stripe_says = bool(pays) and paid_for(f, token)
    for b in blocks_of(f):
        rows = _rows(f, b["id"])
        mine = next((x for x in rows if x["token"] == token and x["status"] == "hold"), None)
        sid = clean.get(b["id"])
        if not sid:
            if mine is not None:
                plan.append((b, mine, None, 0, None, False))
            continue
        o, n = option(b, sid), L.group_size(b, f["blocks"], clean)
        if o is None or past(o):
            errors[b["id"]] = "option"
            continue
        free = o["places"] - _used(rows, sid, but=mine)
        same = mine is not None and mine["session"] == sid
        paid = stripe_says or (claims and not s.get("stripe_secret"))
        if n <= free:
            status, over = "booked", False
        elif same and n <= int(mine["n"] or 1) and (counts(mine) or paid):
            status, over = "booked", not counts(mine)
        elif stripe_says:      # Stripe has their money: they get their place, whatever happened in between
            status, over = "booked", True
        elif b["props"].get("waitlist") and (n <= o["places"]):
            if b["id"] not in wait_ok:
                errors[b["id"]] = "full_wait"
                continue
            status, over = "waiting", False
        else:
            errors[b["id"]] = "few" if free > 0 else "full"
            continue
        plan.append((b, mine, sid, n, status, over))
    if unpaid and not errors and not any(p[4] == "waiting" for p in plan):
        errors[unpaid] = "payment"
    if errors:
        return errors, []
    out = []
    for b, mine, sid, n, status, over in plan:
        if sid is None:
            mine.delete()
            continue
        if spam and not (mine is not None and status == "booked"):
            status = "check"   # not promised to the person either: the ending says the organiser confirms it
        data: dict = dict(session=sid, n=n, status=status, over=over, response=r, until=None, paid=stripe_says)
        if mine is not None:
            mine.update(**data)
        else:
            app_tables.seats.add_row(form=f, block_id=b["id"], token=token, created=C.now(), is_demo=bool(f["is_demo"]), **data)
        out.append({"q": b["id"], "s": sid, "n": n, "status": status})
    return {}, out


# ------------------------------------------------------------------ moving up
@tables.in_transaction
def _move(form_id):
    f = _lock(form_id)
    return _promote(f) if f is not None else 0


def move_up(f):
    """Run on every visit: cheap when nobody waits or nothing is free."""
    waiting = {(r["block_id"], r["session"]) for r in app_tables.seats.search(form=f, status="waiting")}
    if not waiting:
        return 0
    now = left(f)
    if any(now.get(b, {}).get(s, {}).get("left") for b, s in waiting):
        return _move(f.get_id())
    return 0


# ------------------------------------------------------------------ holding a place while paying
@tables.in_transaction
def _hold(form_id, token, clean):
    f = _lock(form_id)
    _promote(f)
    errors, plan = {}, []
    for b in blocks_of(f):
        sid = clean.get(b["id"])
        if not sid:
            continue
        rows = _rows(f, b["id"])
        mine = next((x for x in rows if x["token"] == token and x["status"] == "hold"), None)
        if any(x["token"] == token and x["status"] in ("booked", "waiting") for x in rows):
            return {"_": "sent"}, None
        o, n = option(b, sid), L.group_size(b, f["blocks"], clean)
        if o is None or past(o):
            errors[b["id"]] = "option"
            continue
        free = o["places"] - _used(rows, sid, but=mine)
        if n > free:
            errors[b["id"]] = "few" if free > 0 and n > o["places"] else "full_wait" if b["props"].get("waitlist") and n <= o["places"] else \
                "few" if free > 0 else "full"
            continue
        plan.append((b, mine, sid, n))
    if errors:
        return errors, None
    until = None
    for b, mine, sid, n in plan:
        born = mine["created"] if mine is not None else C.now()
        until = min(C.now() + dt.timedelta(minutes=HOLD_MIN), born + dt.timedelta(minutes=HOLD_MAX))
        if mine is not None:
            mine.update(session=sid, n=n, until=until)
        else:
            app_tables.seats.add_row(form=f, block_id=b["id"], session=sid, token=token, status="hold", n=n, created=born, until=until,
                                     paid=False, over=False, is_demo=bool(f["is_demo"]))
    return {}, until


@anvil.server.callable
def hold_place(slug, token, answers, meta=None):
    """Before the payment page opens: keep the chosen places for this visit, or say that they are gone."""
    from . import Fill, Forms, Guard
    f, token = Fill._form_by_slug(slug), Fill._token(token)
    meta = meta if isinstance(meta, dict) else {}
    if f is None or token is None or not Forms.is_open(f)[0]:
        return C.fail("This form isn't taking answers right now.")
    if C.rate_limited("hold", 40 if Fill.kiosk_ok(f, meta.get("kiosk")) else 12, 3600):
        return C.fail("Too many tries. Please try again later.")
    if not Guard.check_proof(f["slug"], token, meta.get("proof"))[0]:
        return C.fail("Please reload the page and try again.")
    clean, _ = L.check_answers(f["blocks"] or [], answers, files_ok=lambda k: True)
    errors, until = _hold(f.get_id(), token, clean)
    if "_" in errors:
        return C.fail("These answers were already sent.")
    if errors:
        return {"ok": False, "error": "That session just filled up.", "errors": errors, "places": left(f)}
    return C.ok(until=C.iso(until), minutes=int(round((until - C.now()).total_seconds() / 60)) if until else 0, places=left(f))


@tables.in_transaction
def _paid(form_id, token):
    f = _lock(form_id)
    for r in app_tables.seats.search(form=f, token=token):
        r["paid"] = True


def stripe_paid(f, token):
    """Stripe confirmed this visit's payment: their hold stops running out."""
    if token and len(app_tables.seats.search(form=f, token=token)):
        _paid(f.get_id(), token)


# ------------------------------------------------------------------ cancelling, and what the owner can do
@tables.in_transaction
def _set(form_id, seat_id, what):
    f = _lock(form_id)
    r = app_tables.seats.get_by_id(seat_id)
    if f is None or r is None or r["form"] != f:
        return None
    b = next((x for x in blocks_of(f) if x["id"] == r["block_id"]), None)
    o = option(b, r["session"]) if b else None
    if what == "cancel":
        r.update(status="cancelled", over=False)
    elif what == "book" and r["status"] != "booked":
        free = (o["places"] if o else 0) - _used(_rows(f, r["block_id"]), r["session"], but=r)
        r.update(status="booked", moved=C.now(), over=int(r["n"] or 1) > free)
    _promote(f)
    return r["status"]


def cancel(f, seat):
    return _set(f.get_id(), seat.get_id(), "cancel")


def release(f, r):
    """An answer was declined or deleted: its places are free again."""
    for seat in app_tables.seats.search(form=f, response=r):
        if seat["status"] != "cancelled":
            cancel(f, seat)


def settle(f, r):
    """"Not spam": the answer's places are booked if there is room, else it joins the waiting list."""
    for seat in app_tables.seats.search(form=f, response=r, status="check"):
        _settle(f.get_id(), seat.get_id())


@tables.in_transaction
def _settle(form_id, seat_id):
    f = _lock(form_id)
    r = app_tables.seats.get_by_id(seat_id)
    if r is not None and r["status"] == "check":
        r["status"] = "waiting"
        _promote(f)


def forget(r, keep_place):
    """The answer goes. keep_place: its days are over, but the session it was for still counts it, without a link to anybody."""
    for seat in app_tables.seats.search(form=r["form"], token=r["token"]):
        if keep_place and seat["status"] == "booked":
            seat.update(response=None, token="")
        else:
            seat.delete()


def name_in(f, r):
    """The name somebody typed, for the owner's list. Never made from an email address."""
    a = (r["answers"] or {}) if r is not None else {}
    shorts = [b for b in f["blocks"] or [] if b["type"] == "short" and a.get(b["id"])]
    first = next((b for b in shorts if "name" in (b.get("key") or "") or "nom" in (b.get("key") or "")), shorts[0] if shorts else None)
    return str(a[first["id"]])[:80] if first else ""


def for_owner(f):
    """Results -> Places: every session with its people."""
    out = []
    paid = {p["token"] for p in app_tables.payments.search(form=f, status="paid")}
    for b in blocks_of(f):
        rows = _rows(f, b["id"])
        known = {o["id"] for o in b.get("options") or []}
        gone = [{"id": x, "label": "Removed session", "places": 0} for x in sorted({r["session"] for r in rows if r["session"] not in known})]
        for o in (b.get("options") or []) + gone:
            here = [r for r in rows if r["session"] == o["id"] and r["status"] != "cancelled" and (r["status"] != "hold" or counts(r))]
            if not here and o["id"] not in known:
                continue
            order = {"booked": 0, "hold": 1, "check": 2, "waiting": 3}
            people = []
            for r in sorted(here, key=lambda x: order.get(x["status"], 9)):
                a = r["response"]
                people.append({"id": r.get_id(), "status": r["status"], "n": int(r["n"] or 1), "over": bool(r["over"]), "moved": C.iso(r["moved"]),
                               "until": C.iso(r["until"]), "paid": bool(r["paid"]) or r["token"] in paid, "since": C.iso(r["created"]),
                               "response": a.get_id() if a is not None else "", "name": name_in(f, a) if a is not None else "",
                               "email": next((str(a["answers"][x["id"]]) for x in f["blocks"] or [] if x["type"] == "email" and (a["answers"] or {}).get(x["id"])), "")
                               if a is not None else "", "page": a["code"] or "" if a is not None else ""})
            out.append({"q": b["id"], "id": o["id"], "label": o.get("label") or "", "date": o.get("date") or "", "time": o.get("time") or "",
                        "place": o.get("place") or "", "places": o["places"], "taken": _used(rows, o["id"]), "past": past(o) if o["id"] in known else True,
                        "waiting": sum(int(r["n"] or 1) for r in here if r["status"] == "waiting"), "people": people})
    return out


@anvil.server.callable(require_user=True)
def set_place(form_id, seat_id, what):
    """The owner or a teammate: "book" (from the waiting list or the Spam folder, also over the limit) or "cancel"."""
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    if what not in ("book", "cancel"):
        return C.fail("Unknown choice.")
    r = C.row_by_id(app_tables.seats, seat_id)
    if r is None or r["form"] != f or _set(f.get_id(), seat_id, what) is None:
        return C.fail("That place is already gone.")
    return C.ok(sessions=for_owner(f))

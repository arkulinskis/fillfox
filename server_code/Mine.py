"""The private page of one answer (#my/<code>): what somebody sent, their place, the decision, what they agreed to, their
document. The code is made when the answer is sent and only that person's ending shows it. Whoever has the link can see the
page, which it says. Everything here goes by the code: no account, no names of other people, no place numbers of others.
"""
import anvil.server
from anvil.tables import app_tables

from . import common as C
from . import Documents
from . import Logic as L
from . import Notice
from . import Places
from . import Reviews


def _find(code):
    code = str(code or "")
    if len(code) != 24 or not code.isalnum():
        return None
    r = app_tables.responses.get(code=code)
    return r if r is not None and r["status"] in ("complete", "spam") and r["form"] is not None else None


def useful(f):
    """Does this form's ending show the link?"""
    s = f["settings"] or {}
    return bool(Places.blocks_of(f) or Reviews.steps_of(f) or (s.get("doc") or {}).get("on") or s.get("receipt") or s.get("purpose"))


def _seats(f, r):
    out = []
    for b in Places.blocks_of(f):
        for seat in app_tables.seats.search(form=f, response=r, block_id=b["id"]):
            o = Places.option(b, seat["session"]) or {}
            ahead = 0
            if seat["status"] == "waiting":
                ahead = len([x for x in app_tables.seats.search(form=f, block_id=b["id"], session=seat["session"], status="waiting")
                             if x["created"] < seat["created"]])
            out.append({"id": seat.get_id(), "q": b.get("label") or "", "label": o.get("label") or "", "date": o.get("date") or "", "time": o.get("time") or "",
                        "minutes": o.get("minutes"), "place": o.get("place") or "", "n": int(seat["n"] or 1), "status": seat["status"],
                        "moved": seat["moved"] is not None and seat["status"] == "booked", "ahead": ahead, "past": Places.past(o)})
    return out


def _pay(f, r):
    """Somebody who moved up from the waiting list still has to pay: their Stripe link, or None."""
    a = r["answers"] or {}
    for b in f["blocks"] or []:
        if b["type"] == "payment" and not (a.get(b["id"]) or {}).get("confirmed") and not Places.paid_for(f, r["token"]):
            url = L.payment_link(b, a)
            if url and b["id"] in L.visible_ids(f["blocks"] or [], a):
                p = b.get("props") or {}
                return {"url": url + ("&" if "?" in url else "?") + "client_reference_id=" + r["token"], "button": p.get("button") or "",
                        "amount": (p.get("amounts") or {}).get(a.get(p.get("by"))) or p.get("amount") or ""}
    return None


def view(f, r):
    from . import Fill
    s = f["settings"] or {}
    seats = _seats(f, r)
    due = Notice.delete_on(f, r)
    return {"title": f["title"], "lang": s.get("lang") or "en", "accent": s.get("accent") or "#0a0a0a", "badge": Fill.public_view(f)["settings"]["badge"],
            "sent": C.iso(r["submitted"]), "ref": Fill.receipt_ref(r["token"]), "blocks": L.public_blocks(f["blocks"] or []), "answers": r["answers"] or {},
            "seats": seats, "pay": _pay(f, r) if any(x["status"] == "booked" for x in seats) else None,
            "review": {"status": r["review"], "log": Reviews.public_log(r)} if r["review"] else None,
            "agreed": Notice.proof(f, r), "contact": s.get("privacy_contact") or "", "delete_on": C.iso(due), "doc": Documents.ready(f, r)}


@anvil.server.callable
def get_mine(code):
    if C.rate_limited("mine", 200, 3600):
        return C.fail("Too many tries. Please try again later.")
    r = _find(code)
    if r is None:
        return C.fail("gone")
    f = r["form"]
    Notice.sweep(f)
    if _find(code) is None:
        return C.fail("gone")
    Places.move_up(f)
    return C.ok(page=view(f, r))


@anvil.server.callable
def cancel_place(code, seat_id):
    r = _find(code)
    seat = C.row_by_id(app_tables.seats, seat_id) if r is not None else None
    if seat is None or seat["response"] != r:
        return C.fail("gone")
    if r["is_demo"]:
        return C.fail("This is an example: its places can't be cancelled.")
    if seat["status"] != "cancelled":
        Places.cancel(r["form"], seat)
    return C.ok(page=view(r["form"], r))


@anvil.server.callable
def answer_review(code, text):
    r = _find(code)
    if r is None:
        return C.fail("gone")
    text = C.text(text, 2000, multiline=True)
    if not text:
        return C.fail("empty")
    if C.rate_limited("answer_review", 20, 3600):
        return C.fail("Too many tries. Please try again later.")
    if not Reviews.reply(r["form"].get_id(), r.get_id(), text):
        return C.fail("gone")
    return C.ok(page=view(r["form"], r))


@anvil.server.callable
def my_document(code):
    r = _find(code)
    if r is None or not Documents.ready(r["form"], r):
        return C.fail("gone")
    return C.ok(doc=Documents.for_filling(r["form"], r))

"""Results for form owners and teammates (and anyone, read-only, for the demo examples):
every answer, unfinished answers, the drop-off funnel, deleting, and erasing one person's answers.
Charts and CSV are built in the browser from what get_results returns."""
import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Logic as L
from . import Forms
from . import Payments
from . import Drafts
from . import Fill
from . import Guard
from . import Documents
from . import Links
from . import Notice
from . import Places
from . import Reviews
from . import Trials

MAX_ROWS = 5000


def apply_retention(f):
    """Answers past their days (also run on the dashboard, the form's page and private pages: Notice.sweep)."""
    return Notice.sweep(f)


def delete_response_row(r, keep_place=False):
    """An answer with everything that hangs on it. keep_place: see Places.forget."""
    f = r["form"]
    if r["token"] and Places.blocks_of(f):
        Places.forget(r, keep_place)
    Links.reopen(r)
    for fl in app_tables.files.search(form=r["form"], token=r["token"]):
        fl.delete()
    if r["token"]:
        Payments.delete_for(f, r["token"])
    r.delete()


def _delete_response(r):
    f = r["form"]
    delete_response_row(r)
    if Places.blocks_of(f):
        Places.move_up(f)


def review_view(r):
    """What an approver sees of an answer: nothing about the visit itself."""
    return {"id": r.get_id(), "status": r["status"], "answers": r["answers"] or {}, "submitted": C.iso(r["submitted"]), "ref": Fill.receipt_ref(r["token"])}


def _resp(r, paid=None):
    return {"id": r.get_id(), "status": r["status"], "answers": r["answers"] or {}, "score": r["score"],
            "paid": (paid or {}).get(r["token"]),
            "reached": r["reached"] or 0, "started": C.iso(r["started"]), "submitted": C.iso(r["submitted"]),
            "seconds": (r["meta"] or {}).get("seconds"), "device": (r["meta"] or {}).get("device"),
            "ref": Fill.receipt_ref(r["token"]), "why": (r["meta"] or {}).get("why") or [], "demo": bool(r["is_demo"]),
            "review": r["review"] or "", "kiosk": bool((r["meta"] or {}).get("kiosk")), "agreed": bool((r["meta"] or {}).get("agreed"))}


@anvil.server.callable(require_user=True)
def get_answer_extra(form_id, response_id):
    """Beside one answer: what the person agreed to, the approval history, their place, their private page."""
    f, role = Forms.get_form(form_id, "viewer")
    r = C.row_by_id(app_tables.responses, response_id)
    if r is None or r["form"] != f:
        return C.fail("That answer is already gone.")
    team = role != "viewer"
    link = app_tables.links.get(form=f, response=r, kind="member") if team else None
    step = Reviews.step_of(f, r) if r["review"] else None
    return C.ok(proof=Notice.proof(f, r), delete_on=C.iso(Notice.delete_on(f, r)), review=r["review"] or "", step=step["name"] if step else "",
                log=r["review_log"] or [], doc=Documents.usable(f) is not None and team, code=(r["code"] or "") if team else "",
                member=link["name"] if link is not None else "")


@anvil.server.callable(require_user=True)
def get_results(form_id):
    f, role = Forms.get_form(form_id, "viewer")
    if role != "viewer":
        apply_retention(f)
        Places.move_up(f)
        for r in Guard.sweep(f):
            _delete_response(r)
    everything = list(app_tables.responses.search(tables.order_by("started", ascending=False), form=f))
    spam = [r for r in everything if r["status"] == "spam"] if role != "viewer" else []
    rows = [r for r in everything if r["status"] != "spam"]
    complete = [r for r in rows if r["status"] == "complete"]
    partial = [r for r in rows if r["status"] == "partial"]
    blocks = f["blocks"] or []
    inputs = [b for b in blocks if b["type"] in L.INPUTS]
    # funnel: how many visits reached each question (in form order)
    steps = []
    reached = [r["reached"] or 0 for r in rows]
    for i, b in enumerate(inputs):
        if b["type"] in ("hidden", "calc"):
            continue
        steps.append({"id": b["id"], "label": b["label"] or b["key"], "reached": len([x for x in reached if x >= i])})
    s = f["settings"] or {}
    paid = Payments.for_form(f)
    example = app_tables.forms.get(slug="democafe", is_demo=True)   # "Try it on an example" on the Compare tab
    return {"form": Forms.editor_view(f, role), "role": role,
            "responses": [_resp(r, paid) for r in complete[:MAX_ROWS]],
            "partial": [_resp(r, paid) for r in partial[:MAX_ROWS]] if s.get("save_partial") or f["is_demo"] else [],
            "unmatched_payments": Payments.unmatched(f, {r["token"] for r in everything}) if role != "viewer" else [],
            "stripe_url": anvil.server.get_api_origin() + "/stripe?form=" + f["slug"],
            "partial_count": len(partial), "spam": [_resp(r) for r in spam[:500]], "spam_reasons": Guard.REASONS,
            "spam_days": Guard.KEEP_DAYS, "example": example.get_id() if example else "",
            "funnel": {"views": f["views"] or 0, "starts": f["starts"] or 0, "complete": len(complete), "steps": steps},
            "file_base": anvil.server.get_api_origin() + "/file",
            "sessions": Places.for_owner(f), "reviews": Reviews.for_owner(f), "steps": Reviews.steps_of(f),
            "members": Links.for_owner(f, "member") if role != "viewer" else [], "trials": Trials.view(f),
            "quiz_max": L.score(blocks, {})[1] if s.get("quiz") else None}


@anvil.server.callable(require_user=True)
def delete_response(form_id, response_id):
    f, role = Forms.get_form(form_id, "editor")
    r = C.row_by_id(app_tables.responses, response_id)
    if r is None or r["form"] != f:
        return C.fail("That answer is already gone.")
    _delete_response(r)
    f["responses_n"] = len(app_tables.responses.search(form=f, status="complete"))
    return C.ok()


@anvil.server.callable(require_user=True)
def set_spam(form_id, response_id, spam):
    """Move one answer into the Spam folder, or back into the results (it counts again, and the webhook hears of it)."""
    f, role = Forms.get_form(form_id, "editor")
    r = C.row_by_id(app_tables.responses, response_id)
    if r is None or r["form"] != f or r["status"] not in ("complete", "spam"):
        return C.fail("That answer is already gone.")
    if (r["status"] == "spam") == bool(spam):
        return C.ok()
    r["meta"] = dict(r["meta"] or {}, why=["owner"] if spam else [])
    r["status"] = "spam" if spam else "complete"
    step = -1 if spam else 1
    f.update(responses_n=len(app_tables.responses.search(form=f, status="complete")), starts=max(0, (f["starts"] or 0) + step))
    if spam:
        Places.release(f, r)
    else:
        if not r["review"]:
            r.update(**Reviews.start(f))
        Places.settle(f, r)
        Fill.send_webhook(f, Fill.payload(f, r))
    return C.ok()


@anvil.server.callable(require_user=True)
def delete_all_responses(form_id, which="all"):
    f, role = Forms.get_form(form_id, "owner")
    n = 0
    for r in app_tables.responses.search(form=f):
        if which == "all" or r["status"] == which:
            _delete_response(r)
            n += 1
    f["responses_n"] = len(app_tables.responses.search(form=f, status="complete"))
    if which == "all":
        f.update(views=0, starts=0)
        Payments.delete_for(f)
        Drafts.delete_for(f)
    return C.ok(deleted=n)


@anvil.server.callable(require_user=True)
def erase_respondent(form_id, text):
    """Privacy requests: delete every answer that contains this email address (or other exact text)."""
    f, role = Forms.get_form(form_id, "editor")
    text = C.text(text, 200).lower()
    if len(text) < 3:
        return C.fail("Type the email address (or other exact answer) to look for.")
    n = 0
    for r in app_tables.responses.search(form=f):
        vals = [str(v).lower() for v in (r["answers"] or {}).values() if isinstance(v, (str, int, float))]
        if text in vals:
            _delete_response(r)
            n += 1
    f["responses_n"] = len(app_tables.responses.search(form=f, status="complete"))
    return C.ok(deleted=n)

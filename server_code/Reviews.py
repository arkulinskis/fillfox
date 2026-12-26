"""Approval steps: an answer waits until somebody says yes, no, or asks for more.

settings.approval = {on, steps: [{id, name}]}, up to three steps in order. An answer carries review ("waiting", "more",
"accepted", "declined"), review_step (the step it waits at) and review_log: [{at, by, how, step, what, note}].
Who decides: a teammate with an account (Results -> Approvals) or anybody with a step's private link (#review/<code>).
The applicant reads the outcome, the step's name and the note on their own page (#my/<code>), never the approver's name.
Nothing is emailed: the pages say where to look.
"""
import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Forms
from . import Lifetime
from . import Links
from . import Logic as L
from . import Places

WHAT = {"accept": "accepted", "decline": "declined", "more": "more", "reopen": "reopened"}


def steps_of(f):
    a = (f["settings"] or {}).get("approval") or {}
    return a.get("steps") or [] if a.get("on") else []


def allowed(f):
    """Approval steps on one form are free; on more they come with lifetime access."""
    if f["owner"] is None or Lifetime.unlocked(f["owner"]):
        return True
    return not [x for x in app_tables.forms.search(owner=f["owner"], is_demo=False) if x != f and steps_of(x)]


def start(f):
    """The columns of a new answer."""
    steps = steps_of(f)
    return dict(review="waiting", review_step=steps[0]["id"], review_log=[]) if steps else {}


def step_of(f, r):
    """The step an answer waits at (the first one if its own step was removed since)."""
    steps = steps_of(f)
    return next((s for s in steps if s["id"] == r["review_step"]), steps[0] if steps else None)


def public_log(r):
    """What the applicant may read."""
    return [{"at": e["at"], "step": e["step"], "what": e["what"], "note": e.get("note") or ""} for e in r["review_log"] or []
            if e["what"] in ("accepted", "declined", "more", "reply", "reopened", "passed")]


@tables.in_transaction
def _decide(form_id, response_id, step_id, what, note, by, how, seen):
    f, r = app_tables.forms.get_by_id(form_id), app_tables.responses.get_by_id(response_id)
    if f is None or r is None or r["form"] != f or r["status"] != "complete":
        return "That answer is already gone."
    log, steps = list(r["review_log"] or []), steps_of(f)
    here = step_of(f, r)
    if not steps:
        return "This form has no approval steps any more."
    if len(log) != seen:
        return "Somebody else just handled this answer. Here is where it stands now."
    if what == "reopen":
        if r["review"] not in ("accepted", "declined"):
            return "That answer is still open."
        r.update(review="waiting", review_step=steps[-1]["id"])
        log.append({"at": C.iso(C.now()), "by": by, "how": how, "step": steps[-1]["name"], "what": "reopened", "note": note})
        r["review_log"] = log
        return ""
    if r["review"] not in ("waiting", "more"):
        return "That answer was already decided."
    if step_id and here["id"] != step_id:
        return "That answer is at another step now."
    i = [s["id"] for s in steps].index(here["id"])
    done = WHAT[what]
    if what == "accept" and i + 1 < len(steps):
        done = "passed"
        r.update(review="waiting", review_step=steps[i + 1]["id"])
    else:
        r.update(review=done, review_step=here["id"])
    log.append({"at": C.iso(C.now()), "by": by, "how": how, "step": here["name"], "what": done, "note": note})
    r["review_log"] = log
    return ""


def decide(f, response_id, step_id, what, note, by, how, seen):
    if what not in WHAT:
        return "Unknown choice."
    note = C.text(note, 1000, multiline=True)
    if what == "more" and not note:
        return "Say what you still need: the applicant reads it on their page."
    if L.safety_problems("", [], {"purpose": note}):
        return "Notes can't ask for passwords, card numbers or codes."
    r = C.row_by_id(app_tables.responses, response_id)
    if r is None or r["form"] != f:
        return "That answer is already gone."
    error = _decide(f.get_id(), response_id, step_id, what, note, by, how, seen)
    if not error and what == "decline":
        Places.release(f, r)
    return error


def rows(f):
    return list(app_tables.responses.search(tables.order_by("submitted"), form=f, status="complete"))


def _item(f, r, names=True):
    step = step_of(f, r)
    return {"id": r.get_id(), "answers": r["answers"] or {}, "review": r["review"], "step": step["id"] if step else "", "step_name": step["name"] if step else "",
            "log": r["review_log"] or [] if names else [dict(e, by="") for e in r["review_log"] or []], "submitted": C.iso(r["submitted"])}


# ------------------------------------------------------------------ the approver's private link
def _by_code(code):
    row = Links.find("review", code)
    if row is None or row["ended"] or row["step"] not in [s["id"] for s in steps_of(row["form"])]:
        return None
    return row


@anvil.server.callable
def get_review(code):
    """What waits at this link's step, and what this step decided lately. Only the answers that got this far."""
    if C.rate_limited("review", 300, 3600):
        return C.fail("Too many tries. Please try again later.")
    link = _by_code(code)
    if link is None:
        return C.fail("This approval link has ended. Ask the person who runs the form for a new one.")
    f = link["form"]
    if link["opened"] is None:
        link["opened"] = C.now()
    step = next(s for s in steps_of(f) if s["id"] == link["step"])
    from . import Fill, Results
    waiting, done = [], []
    for r in rows(f):
        if r["review"] in ("waiting", "more") and step_of(f, r)["id"] == step["id"]:
            waiting.append(r)
        elif any(e["step"] == step["name"] for e in r["review_log"] or []):
            done.append(r)
    blocks = f["blocks"] or []
    return C.ok(form={"title": f["title"], "blocks": L.public_blocks(blocks), "settings": {"accent": (f["settings"] or {}).get("accent"), "lang": (f["settings"] or {}).get("lang"), "quiz": False}},
                step=step["name"], who=link["name"], last=step["id"] == steps_of(f)[-1]["id"],
                waiting=[dict(Results.review_view(r), **_item(f, r)) for r in waiting[:200]],
                done=[dict(Results.review_view(r), **_item(f, r)) for r in done[-50:][::-1]], file_base=anvil.server.get_api_origin() + "/file")


@anvil.server.callable
def review_decide(code, response_id, what, note="", seen=0):
    link = _by_code(code)
    if link is None:
        return C.fail("This approval link has ended.")
    if C.rate_limited("review_decide", 200, 3600):
        return C.fail("Too many decisions in one hour. Please try again later.")
    if what == "reopen":
        return C.fail("Only the form's team can open a decided answer again.")
    error = decide(link["form"], response_id, link["step"], what, note, link["name"], "link", int(L._num(seen, 0)))
    return C.fail(error) if error else C.ok()


# ------------------------------------------------------------------ the team, in Results
@anvil.server.callable(require_user=True)
def team_decide(form_id, response_id, what, note="", seen=0):
    f, role = Forms.get_form(form_id, "editor")
    me = C.require_user()
    error = decide(f, response_id, "", what, note, me["display_name"] or "A teammate", "account", int(L._num(seen, 0)))
    return C.fail(error) if error else C.ok()


def for_owner(f):
    return [_item(f, r) for r in rows(f) if r["review"]]


def waiting(f):
    """How many answers wait for a decision (the dashboard)."""
    return len(app_tables.responses.search(form=f, status="complete", review="waiting")) if steps_of(f) else 0


# ------------------------------------------------------------------ the applicant answers "more"
@tables.in_transaction
def reply(form_id, response_id, text):
    f, r = app_tables.forms.get_by_id(form_id), app_tables.responses.get_by_id(response_id)
    if f is None or r is None or r["review"] != "more":
        return False
    step = step_of(f, r)
    r["review_log"] = (r["review_log"] or []) + [{"at": C.iso(C.now()), "by": "", "how": "page", "step": step["name"] if step else "", "what": "reply", "note": text}]
    r["review"] = "waiting"
    return True

"""Private links a form's owner hands out: one per member ("we haven't heard from you yet") and one per approver.

links: kind "member" (#f/<form>?m=<code>) or "review" (#review/<code>), name (only the owner sees it whole), step (the
approval step a review link belongs to), ended, opened, answered, response. Whoever has a link can use it: the pages say so.
A member link gives the opener nothing but the first word of its own name. No addresses are stored and nothing is sent.
"""
import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Logic as L

MAX_MEMBERS = 500
MAX_REVIEW = 12


def find(kind, code):
    code = str(code or "")
    return app_tables.links.get(kind=kind, code=code) if len(code) == 24 and code.isalnum() else None


def first_name(name):
    return (name or "").split(" ")[0][:40]


def member(f, code):
    """(the link row or None, what to tell the opener when it can't be used)."""
    row = find("member", code)
    if row is None or row["form"] != f:
        return None, "This link doesn't belong to this form. Ask the organiser for a new one."
    if row["ended"]:
        return None, "The organiser has ended this link. Ask them for a new one."
    if row["answered"] is not None:
        return None, "This link was already used to answer. Thank you!"
    return row, ""


def _view(r):
    return {"id": r.get_id(), "name": r["name"] or "", "code": r["code"], "step": r["step"] or "", "ended": bool(r["ended"]),
            "created": C.iso(r["created"]), "opened": C.iso(r["opened"]), "answered": C.iso(r["answered"]),
            "response": r["response"].get_id() if r["response"] is not None else ""}


def for_owner(f, kind):
    return [_view(r) for r in app_tables.links.search(tables.order_by("created"), form=f, kind=kind)]


def reopen(r):
    """An answer was deleted: its member can answer again."""
    for row in app_tables.links.search(form=r["form"], response=r):
        row.update(response=None, answered=None)


@anvil.server.callable(require_user=True)
def add_members(form_id, names):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    clean = [C.text(n, 40) for n in (names if isinstance(names, list) else [])]
    clean = [n for n in clean if n]
    if not clean:
        return C.fail("Type at least one name, one per line.")
    if any("@" in n for n in clean):
        return C.fail("First names only, please: Fillfox doesn't need the addresses. You send the links yourself.")
    have = len(app_tables.links.search(form=f, kind="member"))
    if have + len(clean) > MAX_MEMBERS:
        return C.fail("A form can have %d personal links. This one has %d already." % (MAX_MEMBERS, have))
    now = C.now()
    app_tables.links.add_rows([dict(form=f, kind="member", code=L.uid(24), name=n, step="", ended=False, created=now, is_demo=False)
                               for n in clean])
    return C.ok(members=for_owner(f, "member"), added=len(clean))


@anvil.server.callable(require_user=True)
def get_links(form_id, kind="member"):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    return C.ok(links=for_owner(f, "review" if kind == "review" else "member"))


@anvil.server.callable(require_user=True)
def add_approver(form_id, step, name):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    steps = ((f["settings"] or {}).get("approval") or {}).get("steps") or []
    if step not in [s["id"] for s in steps]:
        return C.fail("Save the approval step first.")
    name = C.text(name, 60)
    if not name:
        return C.fail("Who is this link for? The history shows this name.")
    if len(app_tables.links.search(form=f, kind="review", ended=False)) >= MAX_REVIEW:
        return C.fail("That's the most approver links one form can have. End one first.")
    app_tables.links.add_row(form=f, kind="review", code=L.uid(24), name=name, step=step, ended=False, created=C.now(), is_demo=False)
    return C.ok(links=for_owner(f, "review"))


@anvil.server.callable(require_user=True)
def end_link(form_id, link_id, ended=True):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    row = C.row_by_id(app_tables.links, link_id)
    if row is None or row["form"] != f:
        return C.fail("That link is already gone.")
    row["ended"] = bool(ended)
    return C.ok(links=for_owner(f, row["kind"]))


@anvil.server.callable(require_user=True)
def delete_link(form_id, link_id):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    row = C.row_by_id(app_tables.links, link_id)
    if row is None or row["form"] != f:
        return C.fail("That link is already gone.")
    kind = row["kind"]
    row.delete()
    return C.ok(links=for_owner(f, kind))

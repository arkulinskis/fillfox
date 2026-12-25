"""Finish later: a half-filled form that opens again on any device.

The browser encrypts the answers (AES-GCM) before they leave it. The server keeps the locked text under a random code;
the key lives only in the link the person keeps: #f/<form>?resume=<code>.<key>, after the # sign, which browsers never
send to a server. So neither Fillfox nor the form's owner can read a saved draft. Drafts are deleted when the form is
sent and after KEEP_DAYS at the latest.
"""
import datetime as dt
import re

import anvil.server
from anvil.tables import app_tables
import anvil.tables.query as q

from . import common as C
from . import Logic as L
from . import Forms

KEEP_DAYS = 30
MAX_LEN = 600000     # room for a drawn signature or two
CODE = re.compile(r"^[a-z0-9]{24}$")
BLOB = re.compile(r"^[A-Za-z0-9+/=.]+$")


def _form(slug):
    slug = C.text(slug, 20)
    return app_tables.forms.get(slug=slug) if slug else None


def _row(f, code):
    code = str(code or "")
    return app_tables.drafts.get(form=f, code=code) if CODE.match(code) else None


def forget(f, code):
    row = _row(f, code)
    if row is not None:
        row.delete()


def delete_for(f):
    for r in app_tables.drafts.search(form=f):
        r.delete()


@anvil.server.callable
def save_draft(slug, blob, old_code=None):
    f = _form(slug)
    if f is None or not Forms.is_open(f)[0]:
        return C.fail("This form isn't taking answers right now.")
    if (f["settings"] or {}).get("resume") is False:
        return C.fail("This form doesn't offer finishing later.")
    if not isinstance(blob, str) or not BLOB.match(blob):
        return C.fail("That couldn't be saved. Please try again.")
    if len(blob) > MAX_LEN:
        return C.fail("Your answers are too large to save for later. Please send them now.")
    if C.rate_limited("save_draft", 12, 3600):
        return C.fail("You saved this many times already. Please try again in an hour.")
    for r in list(app_tables.drafts.search(expires=q.less_than(C.now())))[:50]:
        r.delete()
    forget(f, old_code)
    code, until = L.uid(24), C.now() + dt.timedelta(days=KEEP_DAYS)
    app_tables.drafts.add_row(form=f, code=code, data=blob, created=C.now(), expires=until)
    return C.ok(code=code, days=KEEP_DAYS)


@anvil.server.callable
def get_draft(slug, code):
    f = _form(slug)
    if C.rate_limited("get_draft", 40, 3600):
        return C.fail("Too many tries. Please try again later.")
    row = _row(f, code) if f is not None else None
    if row is None or row["expires"] < C.now():
        return C.fail("gone")
    return C.ok(blob=row["data"])

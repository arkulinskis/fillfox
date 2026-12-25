"""Spam protection without a third party and without puzzles for people.

1. get_public_form hands every visit a signed ticket: when the form was opened, on the server's clock (ticket()).
2. The browser quietly solves a small sum while the person types (ffr.js, FF.proof): about 30,000 tries, well under a
   second on a phone. It is tied to the ticket and to the visit, so every single answer costs a bot the work again.
3. judge() adds up a few plain signals. An answer that scores SPAM_AT or more goes to the form's Spam folder
   (responses.status = "spam"), with its reasons. Nothing is thrown away: the owner sees it and can move it back.

No IP addresses, no cookies, no outside service.
"""
import datetime as dt
import hashlib
import hmac
import re
import time

from anvil.tables import app_tables
import anvil.tables as tables
import anvil.tables.query as q

from . import common as C
from . import Logic as L

SECRET = "guard_secret"      # app_settings key (made on first use)
BITS = 15                    # leading zero bits the browser must find
MAX_AGE = 14 * 86400         # a form left open longer than this gets a fresh look, not a pass
SPAM_AT = 3
KEEP_DAYS = 30               # the Spam folder empties itself after this many days
REASONS = {"proof": "Sent without the browser check a real visit does", "trap": "Filled a field only bots can see",
           "fast": "Answered faster than anyone can read", "links": "Full of links",
           "copies": "The same answers arrived several times in a few minutes", "owner": "Moved here by hand"}
LINK = re.compile(r"https?://|www\.|\[url", re.I)


@tables.in_transaction
def _make_secret():
    row = app_tables.app_settings.get(key=SECRET)
    if row is None:
        row = app_tables.app_settings.add_row(key=SECRET, value=L.uid(40))
    return row["value"]


def secret():
    return C.get_setting(SECRET) or _make_secret()


def _sign(slug, stamp):
    return hmac.new(secret().encode(), ("%s|%s" % (slug, stamp)).encode(), hashlib.sha256).hexdigest()


def ticket(slug):
    stamp = "%d.%s" % (int(time.time()), L.uid(8))
    return {"t": stamp, "sig": _sign(slug, stamp), "bits": BITS}


def zero_bits(digest):
    n = 0
    for byte in digest:
        if byte == 0:
            n += 8
            continue
        return n + 8 - byte.bit_length()
    return n


def check_proof(slug, token, proof):
    """(is it valid?, seconds since the form was opened or None)"""
    p = proof if isinstance(proof, dict) else {}
    stamp, sig, n = str(p.get("t") or "")[:40], str(p.get("sig") or "")[:80], str(p.get("n"))[:12]
    if not stamp or not n.isdigit() or not hmac.compare_digest(_sign(slug, stamp).encode(), sig.encode("utf-8")):
        return False, None
    age = time.time() - L._num(stamp.split(".")[0], 0)
    good = zero_bits(hashlib.sha256(("%s:%s:%s" % (sig, token, n)).encode()).digest()) >= BITS
    return good and 0 <= age <= MAX_AGE, age


def judge(f, token, blocks, clean, meta):
    """The reasons (codes of REASONS) if this answer belongs in the Spam folder, else []."""
    if (f["settings"] or {}).get("spam_filter") is False:
        return []
    score, why = 0, []

    def add(points, code):
        why.append(code)
        return points
    good, age = check_proof(f["slug"], token, meta.get("proof"))
    if not good:
        score += add(3, "proof")
    if meta.get("hp"):        # browser autofill sometimes fills it too, so alone it isn't enough
        score += add(2, "trap")
    typed = [b for b in blocks if b["type"] in ("short", "long") and clean.get(b["id"])]
    if age is not None and age < 2 + 0.7 * len(typed) and not meta.get("resumed"):
        score += add(2, "fast")
    links = sum(len(LINK.findall(str(clean[b["id"]]))) for b in typed)
    in_name = any(b["type"] == "short" and len(LINK.findall(str(clean[b["id"]]))) for b in typed)
    if links >= 3 or (in_name and links >= 2):
        score += add(3 if links >= 5 else 2, "links")
    if typed:
        since = C.now() - dt.timedelta(minutes=10)
        text = [clean[b["id"]] for b in typed]
        if sum(len(str(t)) for t in text) >= 12:
            same = 0
            for r in app_tables.responses.search(form=f, submitted=q.greater_than(since)):
                if r["token"] != token and [(r["answers"] or {}).get(b["id"]) for b in typed] == text:
                    same += 1
            if same >= 2:
                score += add(3, "copies")
    return why if score >= SPAM_AT else []


def sweep(f):
    """Empty what has been in the Spam folder for KEEP_DAYS. Returns the rows to delete."""
    cut = C.now() - dt.timedelta(days=KEEP_DAYS)
    return [r for r in app_tables.responses.search(form=f, status="spam") if (r["submitted"] or r["started"] or C.now()) < cut]

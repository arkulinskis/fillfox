"""Answer to document: the owner's own PDF (a waiver, a certificate) filled with one answer.

The server keeps the empty PDF and where the answers go (docs.map); the browser fills it in (theme/assets/ff-doc.js) for
the person who answered, on their private page, and for the owner beside the answer. Nothing is emailed and the filled
document is never stored. One document per form; free on one form per owner, more with lifetime access.

A PDF that runs scripts, starts programs or carries other files is refused, and so is one that asks for passwords, card
numbers or codes (its text is read here as far as a simple reader can, plus what the browser read).
"""
import re
import zlib

import anvil.server
from anvil.tables import app_tables

from . import common as C
from . import Lifetime
from . import Logic as L

MAX = 5 * 1024 * 1024
UNSAFE = re.compile(rb"/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|SubmitForm|ImportData|XFA)\b")
EXTRA = {"_sent", "_ref", "_decided"}       # besides answers: the date sent, the reference, the date it was accepted


def of(f):
    return app_tables.docs.get(form=f)


def allowed(f):
    """Documents on one form are free; on more they come with lifetime access."""
    if f["owner"] is None or Lifetime.unlocked(f["owner"]):
        return True
    others = [d for d in app_tables.docs.search(is_demo=False) if d["form"] is not None and d["form"] != f and d["form"]["owner"] == f["owner"]]
    return not others


def _streams(raw):
    """The PDF's own bytes plus every compressed part, unpacked (at most 40 MB in all)."""
    yield raw
    room = 40 * 1024 * 1024
    for m in re.finditer(rb"stream\r?\n", raw):
        try:
            d = zlib.decompressobj()
            part = d.decompress(raw[m.end():], min(room, 8 * 1024 * 1024))
        except zlib.error:
            continue
        room -= len(part)
        yield part
        if room <= 0:
            return


def _text(part):
    """The readable text of a page's drawing commands (simple fonts only)."""
    if b"Tj" not in part and b"TJ" not in part and b"/T" not in part:
        return ""
    out = []
    for m in re.finditer(rb"\[((?:[^\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)", part):
        bit = m.group(2) if m.group(2) is not None else b"".join(re.findall(rb"\(((?:[^()\\]|\\.)*)\)", m.group(1)))
        out.append(re.sub(rb"\\([()\\])", rb"\1", bit).decode("cp1252", "replace"))
    return " ".join(out)


def problem(raw, seen_text=""):
    """Why this PDF can't be used, or ""."""
    if not raw.startswith(b"%PDF-") and b"%PDF-" not in raw[:1024]:
        return "That isn't a PDF file."
    if re.search(rb"/Encrypt\b", raw[-4096:] if len(raw) > 4096 else raw) or re.search(rb"trailer.{0,400}/Encrypt\b", raw, re.S):
        return "This PDF is locked with a password. Save a copy without one first."
    texts = [str(seen_text or "")[:60000]]
    for part in _streams(raw):
        if UNSAFE.search(part[:8 * 1024 * 1024]):
            return "This PDF contains scripts, attached files or buttons that send data. Print it to a new PDF and use that one."
        texts.append(_text(part))
    found = L.safety_problems("", [], {"purpose": " ".join(texts)[:400000]})
    if found:
        return "This document asks for %s. Fillfox won't hand out documents that collect these." % found[0]["what"]
    return ""


def clean_map(raw, blocks):
    """{fields: {pdf field name: question id}, marks: [{id, q, page, x, y, w, size}]}: x, y, w as parts of the page (0 to 1)."""
    known = {b["id"] for b in blocks if b["type"] in L.INPUTS} | EXTRA
    raw = raw if isinstance(raw, dict) else {}
    fields = raw["fields"] if isinstance(raw.get("fields"), dict) else {}
    marks = []
    for m in (raw["marks"] if isinstance(raw.get("marks"), list) else [])[:120]:
        if isinstance(m, dict) and m.get("q") in known:
            marks.append({"id": C.text(m.get("id"), 12) or L.uid(6), "q": m["q"], "page": int(L._num(m.get("page"), 0, 0, 200)),
                          "x": L._num(m.get("x"), 0.1, 0, 1), "y": L._num(m.get("y"), 0.1, 0, 1), "w": L._num(m.get("w"), 0.4, 0.03, 1),
                          "size": L._num(m.get("size"), 11, 6, 48)})
    return {"fields": {C.text(k, 200): v for k, v in list(fields.items())[:300] if v in known}, "marks": marks}


def owner_view(f):
    d = of(f)
    if d is None:
        return None
    return {"key": d["key"], "name": d["name"], "size": d["size"], "map": d["map"] or {"fields": {}, "marks": []},
            "url": anvil.server.get_api_origin() + "/doc?key=" + d["key"]}


def usable(f):
    s = (f["settings"] or {}).get("doc") or {}
    d = of(f) if s.get("on") else None
    return d if d is not None and ((d["map"] or {}).get("fields") or (d["map"] or {}).get("marks")) else None


def ready(f, r):
    """May this person download theirs now? "yes", "later" (once accepted) or ""."""
    if usable(f) is None or r["status"] != "complete":
        return ""
    s = f["settings"]["doc"]
    if s.get("when") == "accepted" and ((f["settings"].get("approval") or {}).get("on") or r["review"]):
        return "yes" if r["review"] == "accepted" else "later" if r["review"] in ("waiting", "more") else ""
    return "" if r["review"] == "declined" else "yes"


def for_filling(f, r):
    from . import Fill
    decided = next((e["at"] for e in reversed(r["review_log"] or []) if e["what"] == "accepted"), "")
    return dict(owner_view(f), title=f["title"], lang=(f["settings"] or {}).get("lang") or "en", blocks=L.public_blocks(f["blocks"] or []),
                answers=r["answers"] or {}, extra={"_sent": C.iso(r["submitted"]), "_ref": Fill.receipt_ref(r["token"]), "_decided": decided})


@anvil.server.callable(require_user=True)
def upload_doc(media, form_id, seen_text=""):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    if not allowed(f):
        return {"ok": False, "locked": True, "error": "Documents on one form are free. On every form they come with lifetime access."}
    if C.rate_limited("upload_doc", 20, 3600):
        return C.fail("Too many uploads. Please try again later.")
    raw = media.get_bytes() or b""
    if len(raw) > MAX:
        return C.fail("The PDF can be up to 5 MB. This one is %.1f MB." % (len(raw) / 1048576.0))
    why = problem(raw, seen_text)
    if why:
        return C.fail(why)
    old = of(f)
    if old is not None:
        old.delete()
    name = re.sub(r"[^\w.\- ()]", "_", C.text(getattr(media, "name", None) or "document.pdf", 100))
    app_tables.docs.add_row(form=f, key=L.uid(32), media=media, name=name, size=len(raw), map={"fields": {}, "marks": []}, created=C.now(), is_demo=False)
    return C.ok(doc=owner_view(f))


@anvil.server.callable(require_user=True)
def save_doc_map(form_id, places):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    d = of(f)
    if d is None:
        return C.fail("Upload the PDF first.")
    d["map"] = clean_map(places, f["blocks"] or [])
    return C.ok(doc=owner_view(f))


@anvil.server.callable(require_user=True)
def remove_doc(form_id):
    from . import Forms
    f, role = Forms.get_form(form_id, "editor")
    d = of(f)
    if d is not None:
        d.delete()
    return C.ok()


@anvil.server.callable(require_user=True)
def answer_document(form_id, response_id):
    """The owner's copy, beside the answer."""
    from . import Forms
    f, role = Forms.get_form(form_id, "viewer")
    r = C.row_by_id(app_tables.responses, response_id)
    if r is None or r["form"] != f or usable(f) is None:
        return C.fail("There is no document for that answer.")
    return C.ok(doc=for_filling(f, r))


@anvil.server.http_endpoint("/doc")
def serve_doc(key=None, **kw):
    """The empty PDF. Its key is only given to the form's team and to people whose document is ready."""
    d = app_tables.docs.get(key=C.text(key, 40)) if key else None
    if d is None or not d["media"]:
        return anvil.server.HttpResponse(404, "Not found")
    return anvil.server.HttpResponse(200, d["media"], headers={"Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff",
                                                               "Content-Disposition": 'attachment; filename="%s"' % (d["name"] or "document.pdf")})

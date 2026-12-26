"""The respondent side (no account needed): open a form, progress events (for drop-off charts and unfinished
answers), file uploads, submit, report abuse. Plus the /file endpoint that serves uploads to form owners.

Respondents are identified only by a random token their browser makes per visit. No IP addresses are stored.
"""
import hashlib
import hmac
import json
import re

import anvil.server
import anvil.http
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Logic as L
from . import Forms
from . import Guard
from . import Drafts
from . import Links
from . import Notice
from . import Places
from . import Reviews

FILE_TYPES = {"pdf", "png", "jpg", "jpeg", "gif", "webp", "heic", "txt", "csv", "doc", "docx", "xls", "xlsx", "ppt",
              "pptx", "odt", "ods", "zip", "mp3", "m4a", "wav", "mp4", "mov", "svg", "md", "rtf", "json"}
MAX_FILE = 10 * 1024 * 1024
REPORT_PAUSE = 3   # open reports that pause a form until an admin looks


def _token(t):
    t = C.text(t, 40)
    return t if re.match(r"^[a-z0-9]{12,40}$", t) else None


def _form_by_slug(slug):
    slug = C.text(slug, 20)
    return app_tables.forms.get(slug=slug) if slug else None


def kiosk_ok(f, key):
    """Is this the form's own tablet (its private kiosk link)? Then many people answer from one browser."""
    mine = f["kiosk_key"] or ""
    return bool(mine) and hmac.compare_digest(mine.encode(), str(key or "")[:60].encode())


def public_view(f):
    s = dict(f["settings"] or {})
    s["approval"] = bool((s.get("approval") or {}).get("on"))       # never the steps: they name people
    s["doc"] = bool((s.get("doc") or {}).get("on"))
    s["member_block"] = s.get("member_block") or ""
    for k in ("webhook", "webhook_secret", "notify", "copy_to_respondent", "retention_days", "stripe_secret"):
        s.pop(k, None)
    endings = s.get("endings") or []
    s["badge"] = not (s.pop("hide_badge", False) and Forms.badge_off_allowed(f))
    return {"id": f.get_id(), "slug": f["slug"], "title": f["title"], "blocks": L.public_blocks(f["blocks"] or []),
            "settings": s, "endings": endings, "demo": bool(f["is_demo"])}


@anvil.server.callable
def get_public_form(slug, preview=False, member=None, kiosk=None):
    f = _form_by_slug(slug)
    if f is None:
        return C.fail("This form doesn't exist (or was deleted).")
    me = C.me()
    role = Forms.access(f, me) if me is not None else None
    open_, why = Forms.is_open(f)
    if why == "suspended":
        return {"ok": True, "closed": True, "message": "This form was paused after people reported it. It's being reviewed."}
    if not open_ and not (preview and role in ("owner", "editor")):
        if why == "draft":
            return {"ok": True, "closed": True, "message": "This form isn't published yet."}
        return {"ok": True, "closed": True, "title": f["title"], "message": (f["settings"] or {}).get("closed_message") or
                "This form isn't taking answers right now."}
    preview = bool(preview)
    if kiosk and not kiosk_ok(f, kiosk):
        return {"ok": True, "closed": True, "title": f["title"], "message": "This tablet link has ended. Make a new one under Share."}
    link = None
    if not preview:
        link, why = Links.member(f, member) if member else (None, "")
        if why or (link is None and not kiosk and (f["settings"] or {}).get("members_only")):
            return {"ok": True, "closed": True, "title": f["title"], "message": why or
                    "This form opens with a personal link. Ask the organiser for yours."}
        if link is not None and link["opened"] is None:
            link["opened"] = C.now()
        f["views"] = (f["views"] or 0) + 1
        Notice.sweep(f)
        Places.move_up(f)
    notice = Notice.snapshot(f) if preview else Notice.current(f)
    return C.ok(form=public_view(f), preview=bool(preview and role), role=role, ticket=Guard.ticket(f["slug"]), places=Places.left(f),
                notice=Notice.public(dict({"v": 0, "at": ""}, **notice)) if notice else None,
                member=Links.first_name(link["name"]) if link is not None else "", kiosk=bool(kiosk))


def _response_for(f, token, create=True):
    r = app_tables.responses.get(form=f, token=token)
    if r is None and create:
        r = app_tables.responses.add_row(form=f, token=token, status="partial", answers={}, reached=0, meta={},
                                         started=C.now(), is_demo=False)
        f["starts"] = (f["starts"] or 0) + 1
    return r


@anvil.server.callable
def fill_progress(slug, token, reached, answers=None, kiosk=None):
    """Quiet call while someone fills a form: how far they got (and their answers if the owner saves unfinished ones)."""
    f, token = _form_by_slug(slug), _token(token)
    if f is None or token is None or not Forms.is_open(f)[0]:
        return {"ok": False}
    if C.rate_limited("progress", 2400 if kiosk_ok(f, kiosk) else 240, 3600):
        return {"ok": False}
    r = _response_for(f, token)
    if r["status"] != "partial":
        return {"ok": True}
    r["reached"] = max(r["reached"] or 0, int(L._num(reached, 0, 0, 1000)))
    if (f["settings"] or {}).get("save_partial") and isinstance(answers, dict):
        clean, _ = L.check_answers(f["blocks"] or [], answers, files_ok=lambda k: _files_ok(f, token, k))
        r["answers"] = clean
    r["meta"] = dict(r["meta"] or {}, last=C.iso(C.now()))
    return {"ok": True}


def _files_ok(f, token, keys):
    for k in keys:
        row = app_tables.files.get(key=k)
        if row is None or row["form"] != f or row["token"] != token:
            return False
    return True


@anvil.server.callable
def upload_file(media, slug, token, block_id, kiosk=None):
    f, token = _form_by_slug(slug), _token(token)
    if f is None or token is None or not Forms.is_open(f)[0]:
        return C.fail("This form isn't taking answers right now.")
    if not any(b["id"] == block_id and b["type"] == "file" for b in f["blocks"] or []):
        return C.fail("That question doesn't take files.")
    if C.rate_limited("upload", 200 if kiosk_ok(f, kiosk) else 20, 3600):
        return C.fail("Too many uploads. Please try again later.")
    name = C.text(getattr(media, "name", None) or "file", 120)
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext not in FILE_TYPES:
        return C.fail("Files of type .%s can't be uploaded here. Try a PDF, an image, an office document or a zip." % (ext or "?"))
    size = len(media.get_bytes() or b"")
    if size == 0:
        return C.fail("That file is empty.")
    if size > MAX_FILE:
        return C.fail("Files can be up to 10 MB. This one is %.1f MB." % (size / 1048576.0))
    key = L.uid(28)
    app_tables.files.add_row(form=f, token=token, block_id=block_id, key=key, name=name, size=size, media=media,
                             created=C.now(), is_demo=False)
    return C.ok(file={"key": key, "name": name, "size": size})


@anvil.server.http_endpoint("/file")
def serve_file(key=None, **kw):
    row = app_tables.files.get(key=C.text(key, 40)) if key else None
    if row is None or not row["media"]:
        return anvil.server.HttpResponse(404, "Not found")
    return anvil.server.HttpResponse(200, row["media"], headers={
        "Cache-Control": "private, max-age=3600",
        "Content-Disposition": 'attachment; filename="%s"' % re.sub(r'[^\w.\- ]', "_", row["name"] or "file")})


@anvil.server.callable
def submit_response(slug, token, answers, meta=None):
    f, token = _form_by_slug(slug), _token(token)
    if f is None:
        return C.fail("This form doesn't exist anymore.")
    if token is None:
        return C.fail("Please reload the page and try again.")
    open_, why = Forms.is_open(f)
    if not open_:
        return C.fail((f["settings"] or {}).get("closed_message") or "This form isn't taking answers right now.")
    meta = meta if isinstance(meta, dict) else {}
    if L._num(meta.get("ms"), 0) < 1500:
        return C.fail("That was very fast. Please check your answers and send again.")
    tablet = kiosk_ok(f, meta.get("kiosk"))
    if C.rate_limited("submit_" + f["slug"], 60 if tablet else 6, 600) or C.rate_limited("submit", 300 if tablet else 30, 3600):
        return C.fail("Too many answers from this browser. Please try again later.")
    done = app_tables.responses.get(form=f, token=token)
    if done is not None and done["status"] != "partial":
        return ALREADY
    link = None
    if meta.get("member") or ((f["settings"] or {}).get("members_only") and not tablet):
        link, why = Links.member(f, meta.get("member"))
        if link is None:
            return C.fail(why)
    blocks = f["blocks"] or []
    # sessions the person said they would wait for: nobody pays for a waiting list
    wait_ok = {b["id"] for b in Places.blocks_of(f) if isinstance(meta.get("wait"), list) and b["id"] in meta["wait"]}
    files = lambda k: _files_ok(f, token, k)  # noqa: E731
    clean, errors = L.check_answers(blocks, answers, files_ok=files)
    unpaid = None
    if wait_ok and errors:
        pays = [k for k in errors if any(b["id"] == k and b["type"] == "payment" for b in blocks)]
        if pays and len(pays) == len(errors):
            clean, errors = L.check_answers(blocks, answers, files_ok=files, no_pay=True)
            unpaid = pays[0]
    if errors:
        return {"ok": False, "error": "Some answers need another look.", "errors": errors}
    agreed, why = Notice.agreed(f, meta)
    if why:
        return {"ok": False, "error": "Please confirm that you have read why these answers are asked for.", "errors": {"_agree": "required"}}
    s = f["settings"] or {}
    vis = L.visible_ids(blocks, clean)
    got, best = L.score(blocks, clean, vis)
    has_quiz = bool(s.get("quiz")) and best > 0
    for bid, v in L.calc_values(blocks, clean, got).items():
        if bid in vis:
            clean[bid] = v
    for b in blocks:   # the visit token is the reference Stripe sends back (client_reference_id)
        if b["type"] == "payment" and isinstance(clean.get(b["id"]), dict):
            clean[b["id"]]["ref"] = token
    why = Guard.judge(f, token, blocks, clean, meta)
    info = {"seconds": int(L._num(meta.get("ms"), 0) / 1000), "device": C.text(meta.get("device"), 12),
            "lang": C.text(meta.get("lang"), 8), "embed": bool(meta.get("embed")), "times": _times(meta.get("times"), blocks), "why": why}
    if agreed:
        info["agreed"] = agreed
    if tablet:
        info["kiosk"] = True
    error, r, seats = _store(f.get_id(), token, clean, info, got if has_quiz else None, wait_ok, unpaid, link.get_id() if link is not None else None)
    if error is not None:
        return dict(error, places=Places.left(f)) if error.get("errors") else error
    ending = L.pick_ending(s, got, has_quiz, blocks, clean)
    Drafts.forget(f, meta.get("draft"))
    if not why:
        _after_submit(f, r, clean)
    from . import Mine
    return C.ok(ending=ending, score=({"got": got, "max": best} if has_quiz and s.get("show_score") else None),
                answers=clean, ref=receipt_ref(token), sent=C.iso(r["submitted"]), seats=seats, places=Places.left(f),
                code=r["code"] if Mine.useful(f) else "", review=r["review"] or "")


ALREADY = {"ok": False, "error": "These answers were already sent.", "already": True}


@tables.in_transaction
def _store(form_id, token, clean, info, score, wait_ok, unpaid, link_id):
    """Everything that must happen together or not at all: one answer per visit, the form's limit, a personal link used
    once, and the places. Anvil runs it again when somebody else wrote the same rows. -> (error or None, row, seats)"""
    f = app_tables.forms.get_by_id(form_id)
    if f is None:
        return C.fail("This form doesn't exist anymore."), None, []
    s, spam = f["settings"] or {}, bool(info["why"])
    if s.get("limit") or Places.blocks_of(f):
        Places._lock(form_id)      # one after the other
    r = app_tables.responses.get(form=f, token=token)
    if r is not None and r["status"] != "partial":
        return dict(ALREADY), None, []
    if s.get("limit") and len(app_tables.responses.search(form=f, status="complete")) >= s["limit"]:
        return C.fail(s.get("closed_message") or "This form isn't taking answers right now."), None, []
    link = app_tables.links.get_by_id(link_id) if link_id else None
    if link_id and (link is None or link["ended"] or link["answered"] is not None):
        return C.fail("This link was already used to answer. Thank you!"), None, []
    r = r if r is not None else _response_for(f, token)
    seats = []
    if Places.blocks_of(f):
        errors, seats = Places.take(f, clean, token, wait_ok, r, spam, unpaid)
        if errors:
            return {"ok": False, "error": "Some answers need another look.", "errors": errors}, None, []
    total_inputs = len([b for b in f["blocks"] or [] if b["type"] in L.INPUTS])
    r.update(status="spam" if spam else "complete", answers=clean, score=score, reached=max(r["reached"] or 0, total_inputs),
             submitted=C.now(), meta=info, code=L.uid(24), **({} if spam else Reviews.start(f)))
    if link is not None:
        link.update(answered=C.now(), response=r)
    if spam:   # out of the numbers, but never lost: Results -> Spam shows it and can move it back
        f["starts"] = max(0, (f["starts"] or 0) - 1)
    else:
        f.update(responses_n=(f["responses_n"] or 0) + 1, last_response=C.now())
    for row in app_tables.files.search(form=f, token=token):
        row["response"] = r
    return None, r, seats


def receipt_ref(token):
    """A short reference both sides can quote (the visit token itself stays secret)."""
    return hashlib.sha256(("receipt:" + (token or "")).encode()).hexdigest()[:8].upper()


def _times(raw, blocks):
    """Seconds spent on each question, from the browser: {block id: 0..1800}."""
    ids = {b["id"] for b in blocks if b["type"] in L.INPUTS}
    raw = raw if isinstance(raw, dict) else {}
    return {k: int(L._num(v, 0, 0, 1800)) for k, v in raw.items() if k in ids}


def payload(f, r):
    out = {}
    for b in f["blocks"] or []:
        if b["type"] in L.INPUTS:
            out[b["key"]] = L.display(b, (r["answers"] or {}).get(b["id"]))
    return {"event": "response", "form": {"id": f.get_id(), "title": f["title"], "slug": f["slug"]},
            "response": {"id": r.get_id(), "submitted": C.iso(r["submitted"]), "score": r["score"]}, "answers": out}


def send_webhook(f, data):
    s = f["settings"] or {}
    url = s.get("webhook")
    if not url:
        return None
    body = json.dumps(data)
    headers = {"Content-Type": "application/json", "User-Agent": "Fillfox-Webhook/1"}
    if s.get("webhook_secret"):
        headers["X-Fillfox-Signature"] = "sha256=" + hmac.new(s["webhook_secret"].encode(), body.encode(), hashlib.sha256).hexdigest()
    entry = {"at": C.iso(C.now()), "event": data.get("event")}
    try:
        anvil.http.request(url, method="POST", data=body, headers=headers, timeout=6)
        entry["ok"], entry["status"] = True, 200
    except anvil.http.HttpError as e:
        entry["ok"], entry["status"] = False, getattr(e, "status", 0)
    except Exception as e:
        entry["ok"], entry["status"], entry["error"] = False, 0, str(e)[:120]
    f["webhook_log"] = ((f["webhook_log"] or []) + [entry])[-20:]
    return entry


def _after_submit(f, r, clean):
    s = f["settings"] or {}
    try:
        send_webhook(f, payload(f, r))
    except Exception as e:
        print("webhook failed: %r" % e)
    lines = []
    for b in f["blocks"] or []:
        if b["type"] in L.INPUTS and b["type"] != "hidden":
            lines.append("%s\n  %s" % (b["label"] or b["key"], L.display(b, clean.get(b["id"])) or "-"))
    try:
        import anvil.email
        if s.get("notify", True) and f["owner"] is not None and f["owner"]["email"] and not f["is_demo"]:
            anvil.email.send(to=f["owner"]["email"], subject="New answer: %s" % (f["title"] or "your form"),
                             text="Someone answered \"%s\".\n\n%s\n\nSee every answer in Fillfox." % (f["title"], "\n".join(lines)))
        if s.get("copy_to_respondent"):
            email = next((clean.get(b["id"]) for b in f["blocks"] or [] if b["type"] == "email" and clean.get(b["id"])), None)
            if email:
                anvil.email.send(to=email, subject="Your answers: %s" % (f["title"] or "form"),
                                 text="Here is a copy of what you sent to \"%s\".\n\n%s\n\nSent with Fillfox. You got this "
                                      "email because you filled in this form." % (f["title"], "\n".join(lines)))
    except Exception as e:
        print("email failed: %r" % e)


REASONS = {"phishing": "Asks for passwords or bank details", "spam": "Spam or scam", "illegal": "Illegal or harmful",
           "impersonation": "Pretends to be someone else", "other": "Something else"}


@anvil.server.callable
def report_form(slug, reason, details="", email=None):
    f = _form_by_slug(slug)
    if f is None:
        return C.fail("That form no longer exists.")
    if C.rate_limited("report", 5, 3600):
        return C.fail("Thanks, we already have your reports.")
    reason = reason if reason in REASONS else "other"
    email = C.text(email, 120)
    app_tables.reports.add_row(form=f, reason=reason, details=C.text(details, 1000, multiline=True),
                               email=email if L.EMAIL_RE.match(email) else "", created=C.now(), status="open", is_demo=False)
    n = len(app_tables.reports.search(form=f, status="open"))
    f["reports_n"] = n
    if n >= REPORT_PAUSE and f["status"] == "live" and not f["is_demo"]:
        f["status"] = "suspended"
    return C.ok()

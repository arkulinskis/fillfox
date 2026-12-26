"""Form templates for Québec, each in English and in Québec French, with a plain page of its own for search engines.

This file is the one source: `python tools/qc_templates.py` writes theme/assets/ff-qc.js (the same templates for the gallery)
from it, and the server tests check that the two match.
Every form asks for as little as its purpose needs, says why, and deletes answers after a stated time. The consent wording
is an example (props.check): the pages and the form check both say to have it checked. Nothing here is legal advice.
Pages: /form-templates and /form-templates/<slug>, /fr/modeles-formulaires and /fr/modeles-formulaires/<slug>.
"""
import html
from typing import Any

from . import seo_routes as S

CHECKED = "2026-12-26"
SOURCES = [
    ("Commission d'accès à l'information, Lignes directrices 2023-1 sur les critères de validité du consentement",
     "https://www.cai.gouv.qc.ca/uploads/pdfs/CAI_Criteres_Validite_Consentement.pdf"),
    ("Loi sur la protection des renseignements personnels dans le secteur privé (P-39.1), art. 4.1, 5, 8, 14, 23",
     "https://www.legisquebec.gouv.qc.ca/fr/document/lc/p-39.1"),
]


def _q(kind, bid, label, help_=None, req=False, opts=None, show=None, **props):
    """label, help_: (English, French). opts: [(id, English, French)]. show: (question, answer) it depends on."""
    return {"type": kind, "id": bid, "label": label, "help": help_ or ("", ""), "required": req, "opts": opts or [], "show": show, "props": props}


ORG = ("[your organisation]", "[votre organisation]")
WHO = ("[Name of the person in charge], [email]", "[Nom de la personne responsable], [courriel]")

FORMS: list[dict[str, Any]] = [
    {"key": "camp", "slug": ("day-camp-registration", "inscription-camp-de-jour"), "accent": "#0f7a4f", "days": 120,
     "title": ("Day camp registration", "Inscription au camp de jour"),
     "desc": ("Weeks with a limited number of places, a waiting list, who may pick up the child, and a separate choice about photos.",
              "Des semaines avec un nombre de places limité, une liste d'attente, les personnes autorisées à venir chercher l'enfant et un choix distinct pour les photos."),
     "purpose": ("[your organisation] uses these answers to run the camp: to keep a place, reach you, and look after your child. Only the camp team sees them.",
                 "[votre organisation] utilise ces réponses pour organiser le camp : réserver une place, vous joindre et veiller sur votre enfant. Seule l'équipe du camp les voit."),
     "blocks": [
         _q("short", "name", ("Your name (parent or guardian)", "Votre nom (parent ou tuteur)"), req=True),
         _q("email", "mail", ("Your email", "Votre courriel"), req=True),
         _q("phone", "tel", ("A phone number for emergencies during the day", "Un numéro de téléphone en cas d'urgence pendant la journée"), req=True),
         _q("short", "child", ("Your child's first name", "Prénom de votre enfant"), ("The first name is enough.", "Le prénom suffit."), req=True),
         _q("choice", "age", ("Age group", "Groupe d'âge"), ("We don't need a birth date.", "La date de naissance n'est pas nécessaire."), req=True,
            opts=[("a57", "5 to 7", "5 à 7 ans"), ("a810", "8 to 10", "8 à 10 ans"), ("a1113", "11 to 13", "11 à 13 ans")]),
         _q("session", "week", ("Which week?", "Quelle semaine?"), req=True, waitlist=True,
            opts=[("w1", "Week 1", "Semaine 1"), ("w2", "Week 2", "Semaine 2"), ("w3", "Week 3", "Semaine 3")]),
         _q("long", "needs", ("Anything the team must know to keep your child safe", "Ce que l'équipe doit savoir pour la sécurité de votre enfant"),
            ("For example an allergy. Write only what is needed; you can also tell us in person.",
             "Par exemple une allergie. N'écrivez que le nécessaire; vous pouvez aussi nous en parler en personne.")),
         _q("short", "pickup", ("Who else may pick up your child?", "Qui d'autre peut venir chercher votre enfant?"), ("Names only.", "Les noms seulement.")),
         _q("choice", "photo", ("Photos of your child", "Photos de votre enfant"), ("Your answer changes nothing about the registration.", "Votre réponse ne change rien à l'inscription."), req=True,
            opts=[("no", "No photos", "Aucune photo"), ("in", "Only for the families of the camp", "Seulement pour les familles du camp"),
                  ("out", "Also on the camp's website", "Aussi sur le site Web du camp")]),
         _q("consent", "ok", ("I am the parent or guardian, and I agree that [your organisation] uses these answers to run the camp.",
                              "Je suis le parent ou le tuteur et j'accepte que [votre organisation] utilise ces réponses pour organiser le camp."), req=True, check=True)],
     "end": ("Thank you, {name}!", "Merci, {name}!"), "endtext": ("Your answers are in. Keep the private link below: it shows your place.",
                                                              "Vos réponses sont envoyées. Gardez le lien privé ci-dessous : il montre votre place.")},
    {"key": "photo-consent", "slug": ("photo-consent", "consentement-photo"), "accent": "#7a2fd0", "days": 730,
     "title": ("Photo and video consent", "Consentement photo et vidéo"),
     "desc": ("One question per use, a real no, an age question that asks for a parent under 14, and how to change your mind.",
              "Une question par utilisation, un vrai « non », une question d'âge qui demande un parent pour les moins de 14 ans et la façon de changer d'avis."),
     "purpose": ("[your organisation] asks so that it only publishes photos and videos of people who said yes. You can change your mind at any time by writing to the contact below.",
                 "[votre organisation] pose ces questions pour ne publier que les photos et vidéos des personnes qui ont dit oui. Vous pouvez changer d'avis en tout temps en écrivant au contact ci-dessous."),
     "blocks": [
         _q("short", "name", ("Name of the person in the photos", "Nom de la personne photographiée"), req=True),
         _q("choice", "age", ("How old is this person?", "Quel âge a cette personne?"), req=True,
            opts=[("u14", "Under 14", "Moins de 14 ans"), ("o14", "14 or older", "14 ans ou plus")]),
         _q("short", "parent", ("Your name (parent or guardian)", "Votre nom (parent ou tuteur)"),
            ("For a person under 14, a parent or guardian answers.", "Pour une personne de moins de 14 ans, un parent ou un tuteur répond."), req=True, show=("age", "u14")),
         _q("yesno", "web", ("On our website?", "Sur notre site Web?"), req=True),
         _q("yesno", "social", ("On our social media pages?", "Sur nos pages de médias sociaux?"), req=True),
         _q("yesno", "print", ("In printed material, such as a poster?", "Dans nos imprimés, comme une affiche?"), req=True),
         _q("consent", "ok", ("I have read why this is asked, and the answers above are my choices for [event or period].",
                              "J'ai lu pourquoi on me le demande, et les réponses ci-dessus sont mes choix pour [événement ou période]."), req=True, check=True)],
     "end": ("Thank you!", "Merci!"), "endtext": ("Your choices are recorded. Saying no has no consequence.", "Vos choix sont notés. Dire non n'a aucune conséquence.")},
    {"key": "event-qc", "slug": ("event-registration", "inscription-evenement"), "accent": "#1f5eff", "days": 60,
     "title": ("Event registration with sessions", "Inscription à un événement par séance"),
     "desc": ("Sessions that close when they are full, groups, access needs, and news only for people who ask for it.",
              "Des séances qui ferment quand elles sont pleines, les groupes, les besoins d'accessibilité et des nouvelles seulement pour qui en demande."),
     "purpose": ("[your organisation] uses these answers to keep your places and to reach you if something changes.",
                 "[votre organisation] utilise ces réponses pour réserver vos places et vous joindre si quelque chose change."),
     "blocks": [
         _q("short", "name", ("Your name", "Votre nom"), req=True),
         _q("email", "mail", ("Your email", "Votre courriel"), req=True),
         _q("number", "many", ("How many people, you included?", "Combien de personnes, vous compris?"), req=True, min=1, max=8),
         _q("session", "when", ("Which session?", "Quelle séance?"), req=True, waitlist=True, size_by="many",
            opts=[("s1", "Morning", "Matin"), ("s2", "Afternoon", "Après-midi")]),
         _q("long", "access", ("What would make it easier for you to take part?", "Qu'est-ce qui faciliterait votre participation?"),
            ("Optional. For example a seat near the front.", "Facultatif. Par exemple une place à l'avant.")),
         _q("consent", "news", ("I also want news about the next events from [your organisation]. I can stop at any time.",
                                "Je veux aussi recevoir des nouvelles des prochains événements de [votre organisation]. Je peux arrêter en tout temps."), check=True)],
     "end": ("See you there, {name}!", "À bientôt, {name}!"), "endtext": ("Can't come after all? Free your place with the private link below.",
                                                                    "Un empêchement? Libérez votre place avec le lien privé ci-dessous.")},
    {"key": "intake", "slug": ("client-intake", "fiche-accueil-client"), "accent": "#a63a10", "days": 180,
     "title": ("Client intake", "Fiche d'accueil client"),
     "desc": ("A first contact for a small practice or service: how to reach the person, what it is about in a few words, and good times to call.",
              "Un premier contact pour une petite clinique ou un service : comment joindre la personne, le sujet en quelques mots et les bons moments pour appeler."),
     "purpose": ("[your organisation] uses these answers to call you back and prepare the first meeting. Nothing else.",
                 "[votre organisation] utilise ces réponses pour vous rappeler et préparer la première rencontre. Rien d'autre."),
     "blocks": [
         _q("short", "name", ("Your name", "Votre nom"), req=True),
         _q("choice", "how", ("How should we reach you?", "Comment vous joindre?"), req=True, opts=[("tel", "By phone", "Par téléphone"), ("mail", "By email", "Par courriel")]),
         _q("phone", "phone", ("Your phone number", "Votre numéro de téléphone"), req=True, show=("how", "tel")),
         _q("email", "email", ("Your email", "Votre courriel"), req=True, show=("how", "mail")),
         _q("long", "about", ("What is it about, in a few words?", "De quoi s'agit-il, en quelques mots?"),
            ("Please leave out medical details, health card numbers and other private numbers. We will talk about it together.",
             "N'écrivez pas de détails médicaux, de numéro de carte santé ni d'autres numéros privés. Nous en parlerons ensemble."), req=True),
         _q("multi", "times", ("Good times to reach you", "Bons moments pour vous joindre"),
            opts=[("am", "Morning", "Matin"), ("pm", "Afternoon", "Après-midi"), ("eve", "Early evening", "Début de soirée")]),
         _q("consent", "ok", ("I agree that [your organisation] uses these answers to contact me and prepare our first meeting.",
                              "J'accepte que [votre organisation] utilise ces réponses pour communiquer avec moi et préparer notre première rencontre."), req=True, check=True)],
     "end": ("Thank you, {name}!", "Merci, {name}!"), "endtext": ("We will be in touch. In an emergency, call 911.", "Nous communiquerons avec vous. En cas d'urgence, appelez le 911.")},
]

W: dict[str, dict[str, Any]] = {
    "en": {"index": "Form templates for Québec", "lead": "Four free forms in English and French. Each one asks only for what it needs, says why, and deletes answers after a set time.",
           "asks": "What the form asks", "q": "Question", "why": "Note", "must": "Required", "opt": "Optional", "reason": "The reason people read", "keep": "Answers are deleted %d days after they are sent, the next time somebody opens the form or Fillfox. You can change this.",
           "check": "Have the wording checked", "checktext": "The consent sentence and the reason are examples, not legal advice. Replace everything in [square brackets], and have the text checked by the person responsible for personal information in your organisation or by a lawyer.",
           "law": "What the Québec rules say, in short", "laws": ["Consent must be clear, free, informed and given for a specific purpose, in simple words, and asked for separately from other information.",
                                                         "Collect only what the purpose needs, and say why when you ask.", "For a child under 14, a parent or guardian consents.",
                                                         "When the purpose is done, the information is destroyed or made anonymous."],
           "src": "Sources, checked on %s", "cta": "Use this template", "try": "Open it, try it, then copy it into a free account.", "other": "Cette page en français", "all": "All Québec templates", "one": "%s: free online form template (EN and FR)",
           "sess": "Has a number of places; closes by itself and offers a waiting list", "cons": "Example wording: have it checked", "foot": "No password, bank or card questions: Fillfox forms refuse them."},
    "fr": {"index": "Modèles de formulaires pour le Québec", "lead": "Quatre formulaires gratuits, en français et en anglais. Chacun ne demande que le nécessaire, dit pourquoi et efface les réponses après un délai choisi.",
           "asks": "Ce que le formulaire demande", "q": "Question", "why": "Note", "must": "Obligatoire", "opt": "Facultatif", "reason": "La raison que les gens lisent", "keep": "Les réponses sont effacées %d jours après l'envoi, dès que quelqu'un ouvre ensuite le formulaire ou Fillfox. Vous pouvez changer ce délai.",
           "check": "Faites vérifier le texte", "checktext": "La phrase de consentement et la raison sont des exemples, pas un avis juridique. Remplacez tout ce qui est entre [crochets] et faites vérifier le texte par la personne responsable des renseignements personnels de votre organisation ou par un avocat.",
           "law": "Ce que disent les règles du Québec, en bref", "laws": ["Le consentement est manifeste, libre, éclairé et donné à des fins précises, en termes simples, et il est demandé à part des autres informations.",
                                                                  "On ne recueille que ce qui est nécessaire et on dit pourquoi au moment de demander.", "Pour un enfant de moins de 14 ans, un parent ou un tuteur consent.",
                                                                  "Une fois le but atteint, les renseignements sont détruits ou rendus anonymes."],
           "src": "Sources, vérifiées le %s", "cta": "Utiliser ce modèle", "try": "Ouvrez-le, essayez-le, puis copiez-le dans un compte gratuit.", "other": "This page in English", "all": "Tous les modèles pour le Québec", "one": "%s : modèle de formulaire gratuit (FR et EN)",
           "sess": "Nombre de places limité; se ferme tout seul et propose une liste d'attente", "cons": "Texte d'exemple : à faire vérifier", "foot": "Aucune question sur un mot de passe, une banque ou une carte : Fillfox les refuse."},
}
BASE = {"en": "/form-templates", "fr": "/fr/modeles-formulaires"}


def build(t, lang):
    """One template as FF.TEMPLATES has them."""
    i = 1 if lang == "fr" else 0
    blocks = []
    for b in t["blocks"]:
        c = {"type": b["type"], "id": b["id"], "label": b["label"][i], "required": b["required"], "key": b["id"], "props": dict(b["props"])}
        if b["help"][i]:
            c["help"] = b["help"][i]
        if b["opts"]:
            c["options"] = [dict({"id": o[0], "label": o[1 + i]}, **({"places": 20} if b["type"] == "session" else {})) for o in b["opts"]]
        if b["show"]:
            c["logic"] = {"match": "all", "rules": [{"q": b["show"][0], "op": "eq", "v": b["show"][1]}]}
        blocks.append(c)
    return {"key": t["key"] + "-" + lang, "title": t["title"][i], "cat": "Québec", "lang": lang, "desc": t["desc"][i],
            "page": BASE[lang] + "/" + t["slug"][i],
            "settings": {"layout": "classic", "accent": t["accent"], "cover": "none", "lang": lang, "purpose": t["purpose"][i], "agree": False,
                         "retention_days": t["days"], "privacy_contact": WHO[i], "receipt": True,
                         "endings": [{"id": "end", "title": t["end"][i], "text": t["endtext"][i]}]},
            "blocks": blocks}


def templates():
    return [build(t, lang) for t in FORMS for lang in ("en", "fr")]


def _shell(o, lang, path, title, desc, body, alt):
    e = html.escape
    links = "".join('<link rel="alternate" hreflang="%s" href="%s%s">' % (h, e(o), e(p)) for h, p in (("en-CA", alt["en"]), ("fr-CA", alt["fr"]), ("x-default", alt["en"])))
    other = "en" if lang == "fr" else "fr"
    return """<!doctype html>
<html lang="%(lang)s-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>%(title)s | Fillfox</title><meta name="description" content="%(desc)s">
<link rel="canonical" href="%(o)s%(path)s">%(links)s
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="article"><meta property="og:site_name" content="Fillfox"><meta property="og:title" content="%(title)s">
<meta property="og:description" content="%(desc)s"><meta property="og:url" content="%(o)s%(path)s"><meta property="og:image" content="%(o)s/_/theme/og-image.png">
<link rel="icon" href="%(o)s/_/theme/%(icon)s">
%(style)s
<style>.tbl{overflow-x:auto;margin:14px 0}table{border-collapse:collapse;width:100%%;font-size:16px}th,td{text-align:left;vertical-align:top;padding:9px 10px;border-bottom:1px solid var(--line)}
thead th{font-size:14px;color:var(--muted)}blockquote{margin:14px 0;padding:12px 16px;border:1px solid var(--line);border-radius:10px}.tl li{margin:10px 0}</style></head>
<body><header><div class="wrap"><div class="brand"><img src="%(o)s/_/theme/%(icon)s" alt="" width="52" height="52">Fillfox</div>
<h1>%(h1)s</h1><p class="lead">%(desc)s</p></div></header>
<main><div class="wrap"><p><a href="%(o)s%(alturl)s" hreflang="%(altlang)s-CA" lang="%(altlang)s">%(other)s</a></p>
%(body)s</div></main>
<footer><div class="wrap"><a href="%(o)s/">Fillfox</a>. %(foot)s</div></footer></body></html>
""" % {"lang": lang, "title": e(title), "desc": e(desc), "o": e(o), "path": e(path), "links": links, "icon": e(str(S.SEO.get("icon", "og-image.png"))), "style": S._style(),
       "h1": e(title.split(":")[0].strip()), "alturl": e(alt[other]), "altlang": other, "other": W[lang]["other"], "body": body, "foot": e(str(W[lang]["foot"]))}


def page_html(o, t, lang):
    e, w, i = html.escape, W[lang], 1 if lang == "fr" else 0
    rows = ""
    for b in t["blocks"]:
        note = [w["must"] if b["required"] else w["opt"]]
        if b["type"] == "session":
            note.append(w["sess"])
        if b["props"].get("check"):
            note.append(w["cons"])
        if b["help"][i]:
            note.append(b["help"][i])
        answers = "<br>" + e(" / ".join(x[1 + i] for x in b["opts"])) if b["opts"] else ""
        rows += "<tr><td><strong>%s</strong>%s</td><td>%s</td></tr>" % (e(b["label"][i]), answers, e(". ".join(x.rstrip(".") for x in note)))
    cta = '<p><a class="cta" style="color:#0b0b0b" href="%s/#templates/%s-%s">%s</a></p><p>%s</p>' % (e(o), t["key"], lang, e(w["cta"]), e(w["try"]))
    body = (cta + "<h2>%s</h2><div class=\"tbl\"><table><thead><tr><th scope=\"col\">%s</th><th scope=\"col\">%s</th></tr></thead><tbody>%s</tbody></table></div>"
            % (e(w["asks"]), e(w["q"]), e(w["why"]), rows)
            + "<h2>%s</h2><blockquote>%s</blockquote><p>%s</p>" % (e(w["reason"]), e(t["purpose"][i]), e(w["keep"] % t["days"]))
            + "<h2>%s</h2><p>%s</p>" % (e(w["check"]), e(w["checktext"]))
            + "<h2>%s</h2><ul>%s</ul>" % (e(w["law"]), "".join("<li>%s</li>" % e(x) for x in w["laws"]))
            + "<p>%s:</p><ul>%s</ul>" % (e(w["src"] % CHECKED), "".join('<li><a href="%s">%s</a></li>' % (e(u), e(n)) for n, u in SOURCES))
            + '<p><a href="%s%s">%s</a></p>' % (e(o), BASE[lang], e(w["all"])))
    alt = {"en": BASE["en"] + "/" + t["slug"][0], "fr": BASE["fr"] + "/" + t["slug"][1]}
    return _shell(o, lang, alt[lang], w["one"] % t["title"][i], t["desc"][i], body, alt)


def index_html(o, lang):
    e, w, i = html.escape, W[lang], 1 if lang == "fr" else 0
    body = '<ul class="tl">%s</ul>' % "".join('<li><a href="%s%s/%s"><strong>%s</strong></a><br>%s</li>' % (e(o), BASE[lang], t["slug"][i], e(t["title"][i]), e(t["desc"][i])) for t in FORMS)
    return _shell(o, lang, BASE[lang], w["index"], w["lead"], body + "<h2>%s</h2><p>%s</p>" % (e(w["check"]), e(w["checktext"])), BASE)


def paths():
    out = [(BASE[lang], lang, None) for lang in ("en", "fr")]
    return out + [(BASE[lang] + "/" + t["slug"][1 if lang == "fr" else 0], lang, t) for t in FORMS for lang in ("en", "fr")]


def _add(i, path, lang, t):
    if S.ROUTE:
        def qc_page(**params):
            o = S.origin()
            return S._file(page_html(o, t, lang) if t else index_html(o, lang), "text/html; charset=utf-8")
        qc_page.__name__ = "qc_page_%d" % i
        S.ROUTE(path)(qc_page)


for _i, (_path, _lang, _t) in enumerate(paths()):
    _add(_i, _path, _lang, _t)
    _all: dict = S.SEO
    if _path not in _all.setdefault("sitemap_extra", []):
        _all["sitemap_extra"].append(_path)
        _all.setdefault("pages", []).append([_t["title"][1 if _lang == "fr" else 0] if _t else W[_lang]["index"], _path])

# Fillfox

A free form builder: write a form like a document, share one link (or embed it), and see every answer plus exactly
where people stopped. Everything is free, including the things other builders charge for: drop-off per question,
unfinished answers, automatic deletion, teammates, quiz endings, answer copies by email. Made for small businesses,
clubs, teachers and makers. Built on [Anvil](https://anvil.works).

- **App repo:** github.com/arkulinskis/fillfox (branch `master`). Anvil pulls `master`.
- **Live:** https://fillfox.arvioffice.com

## What it does

**For people filling in a form** (`#f/<code>`, no account): classic pages or one question at a time (Enter to continue,
letter keys to pick, auto-advance), 20 question types, logic that hides questions and pages, live calculations,
answer piping (`{name}` in any text), quiz scores and endings by score, file uploads (10 MB), typed or drawn signatures,
answers kept on the device if the page reloads, accessible labels, errors and keyboard use, 6 languages
(EN, FR, ES, DE, PT, LV), pre-filled answers and hidden fields from the link (`#f/code?name=Ana&source=ig`), a
"Report this form" link and "Never submit passwords" on every form, embed mode that resizes its iframe.

**For creators (members):**
- **Forms dashboard** (`#forms`): your forms with answers, finish rate and a 14-day sparkline; forms shared with you;
  read-only example forms with realistic made-up results ("Use a copy").
- **New form:** blank, from 20 templates, from a photo or PDF of a paper form (`#paper`, read on the device), from pasted questions (types guessed: email, phone, date, number, rating,
  NPS, yes/no, choices in `(A / B)` or `- option` lines, `*` = required, `---` = page), **from a Google Form's public
  link** (questions, choices with "Other", required marks, scales with labels, star ratings, grids as one question per
  row, sections, descriptions, dates, times, file uploads; images/videos skipped and listed), or a Fillfox JSON file.
- **Payments (Stripe Payment Links):** a Payment block with one Stripe link, or a link and amount per answer of an
  earlier choice ("price depends on the ticket"). The button opens Stripe with `client_reference_id` = the visit's
  reference (and the typed email pre-filled); the person ticks "I've paid". Optional verification: a Stripe webhook
  (Settings → Payments: endpoint `/_/api/stripe?form=<code>` + signing secret) marks answers "Paid, checked by Stripe"
  with the amount; results show totals, self-reported vs checked, and payments with no answer. Only Stripe-hosted
  links are accepted; Fillfox never sees card details.
- **Editor** (`#edit/<id>`): type a question + Enter (type guessed), `/` block menu with ready-made lists (countries,
  provinces, US states, languages, currencies, weekdays, months, agree scale), options with bulk paste, values for
  calculations and correct answers for quizzes, logic written as sentences, drag or Alt+↑/↓ to move, Ctrl+D duplicate,
  undo/redo (Ctrl+Z / Ctrl+Shift+Z), autosave, a **form check** (phishing words block publishing, missing labels,
  image alt text, broken formulas, rules pointing at later questions, all-required warning) and a time estimate.
- **Design:** layout, accent colour (text on buttons switches black/white for contrast), 4 fonts, cover, alignment,
  language, button text, progress bar, with a live preview.
- **Settings:** endings (with minimum scores in quiz mode, redirects), quiz mode + show score, close date, answer
  limit, closed message, one answer per device, keep unfinished answers, auto-delete after 30 days to 2 years,
  privacy contact (Law 25 / GDPR), email me each answer, send respondents a copy.
- **Share:** publish / stop / unpublish, link + QR code, embed code with auto-resize, pre-filled link builder,
  webhook (signed `X-Fillfox-Signature: sha256=...`, test button, delivery log), teammates by email, JSON export.
- **Results** (`#results/<id>`): KPIs (views, started, finished, finish rate, median minutes, phone share); a summary
  card per question (bars, NPS with promoters/detractors, star averages, number stats, ranking positions, latest text
  answers, files); quiz score histogram and % correct per question; every answer (search, open, delete); the drop-off
  funnel with "most people leave at…"; unfinished answers; CSV export (Excel-friendly, formula-injection safe);
  "Erase a person's answers" for privacy requests.
  **"Only people who…" filter**: pick a question and an answer and the KPIs, summary cards, answers table and CSV
  show only those people; **Possible duplicates** (same email, or the same answers sent twice within 10 minutes).
  **Finish-rate coach** on the Drop-off tab: up to 4 tips from the form's own numbers (make the question people quit
  on optional, move contact questions to the end, one question at a time for phone-heavy forms, too long, too many
  required…), each with a link to the editor tab that fixes it (after 10 visits).
- **Live results page** (`#r/<code>`, opt-in in Share): totals as charts for choice, dropdown, multi, yes/no, rating
  and scale questions only; never typed answers, emails, files or correct quiz answers; nothing until 5 answers;
  optional "See what others answered" link on the thank-you screen; in the form's language; "Made with Fillfox" footer.
- **Templates** (`#templates`, public): try any template in place, then "Use this template" (visitors sign up first).

**Places, approvals, kiosk and documents (December 2026):**
- **Sessions with places** (question type): date, place and number of places, closes when full, waiting list, group size.
  A person cancels on their private page (`#my/<code>`); the next one moves up when anybody opens the form, its results or
  a private page. With a payment block the place is held for 15 minutes before the Stripe link opens.
- **Approval steps** (After tab): decided under Results, Approvals, or through a private link (`#review/<code>`) for
  somebody without an account. The applicant reads the answer on their private page. Fillfox emails nobody about it.
- **Fill a PDF with each answer** (After tab): the owner's own PDF, by its fields or by placing text on it. Filled in the
  browser. A typed name prints as "(typed name)", not as a signature.
- **Personal links** (Share tab): one link per first name, see who hasn't answered, end a link.
- **Kiosk** (Share tab, `#kiosk/<code>.<key>`): starts again after each person and after a quiet time, leaving needs a code,
  answers wait on the tablet when the network drops and arrive once.
- **Data and privacy** (Settings): why you ask, a tick that people read it, which version each person saw, and deletion
  after a chosen time. Deleting runs when somebody opens the form, its results or the dashboard; there is no timer.
- **Did the change help?** (Drop-off): before and after for a tip you followed. It needs 20 people on each side.
- **Québec templates** in English and French, also as plain pages: `/form-templates` and `/fr/modeles-formulaires`
  (in the sitemap). Edit `server_code/QcTemplates.py`, then run `tools/qc_templates.py`.

**Safety:** forms asking for passwords, PINs, card numbers, one-time codes, SSN/SIN, wallet phrases, "verify your
account" wording or "sign in to Microsoft/Google/bank…" can't be published; new accounts can publish 5 forms a day;
3 open reports pause a form; honeypot + minimum fill time + rate limits on answers; upload type allow-list.

**For everyone:** a landing page, sign-up with email and password or Google, a feedback form ("Send feedback" in the footer and
menu), and the Privacy & Terms page (footer link, `#legal`).

**For admins** (`#admin`; your admin email (App Secret `admin_emails`) becomes an admin on first sign-in):
- **Overview:** people, forms (live), answers, open reports, paused forms.
- **Reports:** reported forms with the reason; pause, restore, or dismiss the reports.
- **Forms:** search every form by title, code or owner email; pause or restore.
- **Feedback inbox:** New / Read / Done, private notes.
- **Users:** search, make admin, disable an account.
- **Demo data:** six example forms with made-up answers; remove or reload it.

## Setting it up in Anvil (once)

1. In the Anvil editor: **Create app → Clone from GitHub**, and paste `https://github.com/arkulinskis/fillfox`.
2. **Users** service: email + password and "Continue with Google", sign-up allowed (already set in `anvil.yaml`; check it).
3. **Email** service: check it's there (new-answer emails and respondent copies).
4. Open the app in the editor. If it shows a **Schema Mismatch** alert, choose **"The schema of the source code is correct"** so Anvil creates the tables.
5. **Run** it and sign up with **your admin email** (App Secret `admin_emails`) straight away (that account becomes the admin).
6. **Publish** (Publish → public URL, or your own domain). Embedding is allowed (`allow_embedding: true`), so forms work inside other websites.

<!-- libraries:start -->
## Libraries and outside services

What this project uses besides its own code. Generated by `APP_MAKER/tools/libraries.py`; to change it, edit `APP_MAKER/libraries/catalog.py` and re-run the script.

| Name | How it gets in | Used here for |
|---|---|---|
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | Loaded from a CDN | Makes QR codes from a piece of text or a link. |
| [YouTube embeds](https://developers.google.com/youtube/player_parameters) | Outside web service | Plays a YouTube video inside the page (the privacy-friendlier youtube-nocookie address). |
| [Stripe Payment Links](https://stripe.com/payments/payment-links) | Outside web service | A ready-made Stripe checkout page for one product or price, shared as a link. |
| [Google Forms (public page)](https://www.google.com/forms/about/) | Outside web service | Google's form builder. A shared form's public page carries its questions in a data block. |
| [Google Fonts](https://fonts.google.com) | Loaded from a CDN | Fraunces, IBM Plex Mono, IBM Plex Sans, Space Grotesk |

**Built into the browser:** Canvas 2D, localStorage, Clipboard, File downloads (Blob), Web Animations.

**Anvil platform:** Anvil, Anvil Data Tables, Anvil JS bridge (anvil.js), Anvil Secrets, Anvil Users, Anvil Email, Anvil Google service, Anvil HTTP, Anvil timezones (anvil.tz).

**Build and test tools (not shipped):** axe-core, Node.js, Headless Chrome (DevTools Protocol), PyYAML.

<!-- libraries:end -->

**Shipped in `theme/assets`, loaded only on the pages that need them:** pdf-lib and @pdf-lib/fontkit (MIT), pdf.js
(Apache 2.0), Tesseract.js with its English and French data (Apache 2.0), IBM Plex Sans (SIL OFL 1.1).

## Working on it

See `.claude/skills/fillfox/SKILL.md`. In short:

```
python -I tools/check.py --ui                    # syntax, server tests, headless UI tests → ALL CHECKS PASSED
python -I tools/preview/devserver.py 8765        # the app on in-memory data: http://localhost:8765/  (?as=ana#forms, ?as=admin#admin, #f/democafe)
python tools/deploy.py                           # dry run (needs PyYAML, so no -I)
python tools/deploy.py --push "Message"          # deploy: commit + push to GitHub, Anvil pulls it
```

## Project layout

```
web/            the interface: core.js/core.css (shared engine + design tokens), app.js (header, footer), pages/*.html
  pages/_ff.html         FF: block types, logic, formulas, piping, paste parser, form check, lists (mirrors Logic.py)
  pages/_ffr.html        FF.render: the fill-in experience (public form, previews, templates)
  pages/_templates.html  the templates
client_code/    Main.py (the only Anvil form: bridge to the server, uploads, sign-in), legal.py
server_code/    common.py, Accounts.py, Feedback.py, Admin.py (+ moderation), DemoData.py, legal_server.py,
                Logic.py (form model), Forms.py, Fill.py (public side, /file endpoint), Results.py
assets/         icon.svg + generated PNG icons, qrcode.min.js (QR codes, MIT) (served at _/theme/<name>)
tools/          sync_to_anvil.py (settings + table schema), deploy.py, check.py, preview/ (dev server, UI tests, screenshots), testing/
```

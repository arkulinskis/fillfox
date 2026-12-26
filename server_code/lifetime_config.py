"""What lifetime access means in THIS app (Lifetime.py is the same in every app; this file is the app's own).

    APP_NAME   shown on the offer and on the Stripe receipt
    FREE       what everyone gets (shown on the offer, so people see what they keep)
    PAID       what the one-time price unlocks (shown on the offer); keep each line short
    PRICE      the one-time price in US dollars
    CAPS       fair-use limits for lifetime buyers per month, e.g. {"scans": 20} (check with Lifetime.within_cap)
    FREE_CAPS  the same limits for free users, e.g. {"scans": 3}
Checked on the server: the badge in Forms.badge_off_allowed (save_form + every public view), Compare in
Insights.get_insights, more than one form with approvals (Reviews.allowed) or a document (Documents.allowed). All look at the form's OWNER, so teammates work with whatever the owner has.
"""
APP_NAME = "Fillfox"
FREE = [
    "Unlimited forms and unlimited answers",
    "Logic, quizzes, endings, finish later, spam folder",
    "Sessions with waiting lists, a link per member, kiosk, templates",
    "Approval steps and a filled PDF on one form",
    "Summary, every answer, drop-off path, CSV, webhooks, teammates",
]
PAID = [
    "Take the Made with Fillfox line off every form you own",
    "Compare two groups side by side, with real differences marked",
    "Weekly trend, best days, and the time each question takes",
    "Approval steps and filled PDFs on every form",
]
PRICE = 49
CAPS = {}
FREE_CAPS = {}

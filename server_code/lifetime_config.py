"""What lifetime access means in THIS app (Lifetime.py is the same in every app; this file is the app's own).

    APP_NAME   shown on the offer and on the Stripe receipt
    FREE       what everyone gets (shown on the offer, so people see what they keep)
    PAID       what $34 unlocks (shown on the offer); keep each line short
    CAPS       fair-use limits for lifetime buyers per month, e.g. {"scans": 20} (check with Lifetime.within_cap)
    FREE_CAPS  the same limits for free users, e.g. {"scans": 3}
Written by tools/lifetime_rollout.py from APP_MAKER/money/lifetime/plan.json; edit freely afterwards.
"""
APP_NAME = "Fillfox"
FREE = [
    "Unlimited forms and responses",
    "Results, answers and CSV export",
    "A small 'Made with Fillfox' badge on your forms",
]
PAID = [
    "No badge on your forms",
    "File upload questions (fair use: 5 GB of files)",
    "Drop-off analytics and the finish-rate coach",
    "Payment fields (your Stripe Payment Links)",
]
# upload_mb = megabytes of files stored across all of an owner's forms (files.size), checked in Fill.upload_file
CAPS = {"upload_mb": 5120}
FREE_CAPS = {"upload_mb": 0}

from anvil import *

from ._anvil_designer import ReviewTemplate


class Review(ReviewTemplate):
    """#review/<code>: the approver's queue behind a private link (no account). FF.review (ff-mine.js), Reviews.py."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.view.open("review.mount", args[0] if args else "")

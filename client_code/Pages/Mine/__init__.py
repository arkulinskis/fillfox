from anvil import *

from ._anvil_designer import MineTemplate


class Mine(MineTemplate):
    """#my/<code>: the private page of somebody who answered (no account): their place, the decision, their document, what they
    were told, and cancelling. Drawn by FF.mine (ff-mine.js) in the form's language; the server is Mine.py."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.view.open("mine.mount", args[0] if args else "")

from anvil import *

from ._anvil_designer import PaperTemplate
from ... import ff, router, state


class Paper(PaperTemplate):
    """#paper: a photo of a paper form becomes a draft (ff-paper.js). The letters are read on the device; the picture is never
    sent. "Make the draft" saves it with create_form and opens the editor."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        state.heading(self.heading, 1)
        self.view.open("paper.mount", self._save)

    def _save(self, title, blocks, settings, *args):
        r = state.call("create_form", str(title), ff.py(blocks), ff.py(settings))
        if r:
            router.go("edit", r["id"])

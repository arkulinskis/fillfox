from anvil import *

from ._anvil_designer import SpamRowTemplate


class SpamRow(SpamRowTemplate):
    """One answer in the Spam folder. item = {id, why, text, when}. Buttons -> x-spam(what, response_id) on the panel."""

    def _tell(self, what):
        self.parent.raise_event("x-spam", what=what, response_id=self.item["id"])

    @handle("keep_button", "click")
    def keep_button_click(self, **event_args):
        self._tell("keep")

    @handle("open_button", "click")
    def open_button_click(self, **event_args):
        self._tell("open")

    @handle("del_button", "click")
    def del_button_click(self, **event_args):
        self._tell("delete")

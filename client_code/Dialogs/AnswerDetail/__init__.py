from anvil import *

from ._anvil_designer import AnswerDetailTemplate
from ... import state


class AnswerDetail(AnswerDetailTemplate):
    """One answer, every question (FF.results.detail): signatures, files, emails, Stripe payments; under it the decision, what the
    person agreed to and their document (FF.desk.answer). Closes with
    "delete", "print", "spam" or "keep" (the page does it) or None."""

    def __init__(self, detail=None, form_id="", response_id="", **properties):
        super().__init__(**properties)
        d = detail or {}
        self.title.text = d.get("title") or "Answer"
        state.heading(self.title, 2)
        self.sub.text = " · ".join([x for x in (d.get("sub"), "reference " + d["ref"] if d.get("ref") else "") if x])
        spam = d.get("status") == "spam"
        self.why.text = "In the Spam folder: " + ". ".join(d.get("why") or []) if spam else ""
        self.why.visible = spam
        self.fields_panel.items = d.get("fields") or []
        self.delete_button.visible = bool(d.get("can_delete"))
        self.spam_button.visible = bool(d.get("can_delete")) and d.get("status") != "partial"
        self.spam_button.text = "Not spam" if spam else "This is spam"
        self._spam = "keep" if spam else "spam"
        if d.get("can_delete") and form_id and d.get("status") == "complete":  # the decision, what they agreed to, their document
            self.more_view.open("desk.answer", form_id, response_id)

    @handle("print_button", "click")
    def print_button_click(self, **event_args):
        self.raise_event("x-close-alert", value="print")

    @handle("spam_button", "click")
    def spam_button_click(self, **event_args):
        self.raise_event("x-close-alert", value=self._spam)

    @handle("close_button", "click")
    def close_button_click(self, **event_args):
        self.raise_event("x-close-alert", value=None)

    @handle("delete_button", "click")
    def delete_button_click(self, **event_args):
        self.raise_event("x-close-alert", value="delete")

from anvil import *

from ._anvil_designer import CompareCardTemplate
from ... import state

SURE = {"real": "A real difference", "likely": "Probably real", "luck": "Could be luck", "few": "Too few answers to tell"}


class CompareCard(CompareCardTemplate):
    """One question compared between two groups. item = a card of Insights.get_insights: {title, say, sure, rows, na, nb}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        c = self.item
        state.heading(self.title, 3)
        self.dom_nodes["sure"].textContent = SURE[c["sure"]]
        self.dom_nodes["sure"].classList.add(c["sure"])
        self.rows_panel.items = c["rows"]

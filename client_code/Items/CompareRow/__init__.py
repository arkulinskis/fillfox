from anvil import *

from ._anvil_designer import CompareRowTemplate


class CompareRow(CompareRowTemplate):
    """One answer for both groups: two bars. item = {t, a, b (texts), wa, wb (widths in %), sure}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        r = self.item
        for k in ("a", "b"):
            self.dom_nodes[k + "_bar"].style.width = "%s%%" % r["w" + k]
            self.dom_nodes[k + "_val"].textContent = r[k]
        if r.get("sure") in ("real", "likely"):
            self.dom_nodes["row"].classList.add("sure")

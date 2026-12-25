import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import CompareViewTemplate
from ... import lifetime, state


class CompareView(CompareViewTemplate):
    """Results -> Compare (part of lifetime access): two groups side by side with "real or luck", answers per week, days
    and time per question. The numbers come from the server (Insights.get_insights), which also checks the access of the
    form's owner. load(data, questions): get_results' dict and ff.results_filterable's list."""

    def __init__(self, **properties):
        super().__init__(**properties)
        self._id = ""
        self._groups = {}
        self.locked_box.visible = self.none_box.visible = self.body.visible = False
        state.set_attr(self.example_link, "href", "#results/democafe/compare")
        state.set_control_attr(self.a_drop, "aria-label", "Group A")
        state.set_control_attr(self.b_drop, "aria-label", "Group B")

    def load(self, data, questions, example_id=""):
        self._id = data["form"]["id"]
        if example_id:
            state.set_attr(self.example_link, "href", "#results/%s/compare" % example_id)
        self.example_link.visible = bool(example_id)
        rows = data["responses"]
        opts = [("Everyone", {"by": "all"}), ("People on a phone", {"by": "device", "v": "phone"}), ("People on a computer", {"by": "device", "v": "desktop"}),
                ("The last 7 days", {"by": "days", "v": 7}), ("The last 30 days", {"by": "days", "v": 30})]
        best = None
        for q in questions:
            for o in q["opts"]:
                g = {"by": "answer", "q": q["id"], "v": o["id"]}
                opts.append(("%s · %s" % (q["label"][:48], o["label"][:40]), g))
                n = len([r for r in rows if o["id"] in _keys((r.get("answers") or {}).get(q["id"]))])
                off = abs(n - len(rows) / 2.0)
                if n and (best is None or off <= best[0]):   # start with the split that is closest to half and half
                    best = (off, len(opts) - 1)
        self._groups = {str(i): g for i, (_, g) in enumerate(opts)}
        self._groups["rest"] = {"by": "rest"}
        items = [(t, str(i)) for i, (t, _) in enumerate(opts)]
        self.a_drop.items = items
        self.b_drop.items = [("Everyone else", "rest")] + items
        self.a_drop.selected_value = str(best[1]) if best else "1"
        self.b_drop.selected_value = "rest"
        if not rows:
            self.none_box.visible = True
            return
        self._ask()

    def _ask(self):
        d = anvil.server.call("get_insights", self._id, self._groups[self.a_drop.selected_value], self._groups[self.b_drop.selected_value],
                              -int(window.FF.tzOffset()))
        self.locked_box.visible = bool(d.get("locked"))
        self.body.visible = bool(d.get("ok"))
        if not d.get("ok"):
            if not d.get("locked"):
                state.toast(d.get("error") or "That didn't work.", "error")
            return
        a, b, cards = d["a"], d["b"], d["cards"]
        self.a_info.text = "%s, about %s min each" % (state.plural(a["n"], "answer"), a["min"])
        self.b_info.text = "%s, about %s min each" % (state.plural(b["n"], "answer"), b["min"])
        real = [c for c in cards if c["sure"] in ("real", "likely")]
        if not a["n"] or not b["n"]:
            text = "One of these groups is empty. Pick another one."
        elif min(a["n"], b["n"]) < 5:
            text = "One group has fewer than 5 answers, so read this as a hint only."
        elif real:
            text = "They differ most on “%s”. %s." % (real[0]["title"], real[0]["say"])
        else:
            text = "No clear difference: these two groups answer alike."
        if d["both"]:
            text += " %s in both groups." % ("1 person is" if d["both"] == 1 else "%d people are" % d["both"])
        self.verdict.text = text
        self.cards_panel.items = cards if a["n"] and b["n"] else []
        r = d["rhythm"]
        self.weeks_panel.items = [{"t": "Week of " + w["t"], "v": "%d of %d · %s" % (w["n"], w["s"], w["rate"]), "w": w["w"], "cls": ""} for w in r["weeks"]]
        self.days_panel.items = r["days"]
        self.times_panel.items = r["times"]
        self.times_box.visible = bool(r["times"])

    @handle("a_drop", "change")
    def a_drop_change(self, **event_args):
        self._ask()

    @handle("b_drop", "change")
    def b_drop_change(self, **event_args):
        self._ask()

    @handle("offer_button", "click")
    def offer_button_click(self, **event_args):
        lifetime.offer("Compare two groups")


def _keys(v):
    """An answer as the option keys it holds (same as Insights._keys)."""
    out = []
    for x in v if isinstance(v, list) else [v]:
        if isinstance(x, str) and x.startswith("other:"):
            x = "other:"
        if isinstance(x, float) and x == int(x):
            x = int(x)
        out.append(str(x))
    return out

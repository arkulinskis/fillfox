from anvil import *
from anvil.js import window

from ._anvil_designer import PathViewTemplate
from ... import ff


class PathView(PathViewTemplate):
    """The form as a folded paper path (FF.path, theme/assets/ff-path.js): one fold per question, rules on raised strips,
    the paper cut where people leave. show_form(data) draws get_results' data; show_example() the landing page's made-up
    form. Everything in the scene is also a real button and text under it."""

    def __init__(self, **properties):
        self._example = False
        self._data = None      # get_results' dict
        self._can_edit = False
        self._ctl = None
        self._shown = False
        super().__init__(**properties)

    def show_form(self, data, can_edit=True):
        self._data, self._can_edit = data, can_edit
        self._mount()

    def show_example(self):
        self._example = True
        self._mount()

    def _mount(self):
        if not self._shown or not (self._example or self._data):
            return
        self._drop()
        path = window.FF.path
        if self._data is None:
            self._ctl = path.mount(self.dom_nodes["host"], path.example(), ff.js({}))
            return
        d = self._data
        form = d["form"]
        self._ctl = path.mount(self.dom_nodes["host"], path.model(ff.js(form), ff.js(d)),
                               ff.js({"editForm": form["id"] if self._can_edit else ""}))

    def _drop(self):
        if self._ctl is not None:
            self._ctl.destroy()
            self._ctl = None

    @handle("", "show")
    def form_show(self, **event_args):
        self._shown = True
        if self._ctl is None:
            self._mount()

    @handle("", "hide")
    def form_hide(self, **event_args):
        self._shown = False
        self._drop()

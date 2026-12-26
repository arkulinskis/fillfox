from anvil import *
from anvil.js import window

from ._anvil_designer import EngineViewTemplate


class EngineView(EngineViewTemplate):
    """A place on the page for one of the JavaScript engines: open("desk.places", *args) calls FF.desk.places(host, *args)
    once this is on the page and its destroy() when it leaves. Used by the private pages (ff-mine.js), the kiosk
    (ff-kiosk.js), the paper reader (ff-paper.js) and the owner's lists (ff-desk.js)."""

    def __init__(self, **properties):
        self._todo = None
        self._ctl = None
        self._shown = False
        super().__init__(**properties)

    def open(self, engine, *args):
        self._todo = (engine, args)
        self._mount()

    def close(self):
        self._todo = None
        self._drop()

    def _mount(self):
        if not self._shown or self._todo is None:
            return
        self._drop()
        engine, args = self._todo
        group, name = engine.split(".")
        self._ctl = getattr(getattr(window.FF, group), name)(self.dom_nodes["host"], *args)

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

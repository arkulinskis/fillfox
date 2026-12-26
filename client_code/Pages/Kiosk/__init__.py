from anvil import *

from ._anvil_designer import KioskTemplate
from ... import auth, ff, router, state


class Kiosk(KioskTemplate):
    """#kiosk/<form>.<key>: one tablet, many people (ff-kiosk.js). While it runs, router.show() keeps the device on this page.
    Starting signs the account out on this device, so nobody at the tablet can reach the answers."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        slug, _, key = (args[0] if args else "").partition(".")
        self.view.open("kiosk.mount", slug, key, ff.js({}), self._start, self._leave)

    def _start(self):
        if state.me():
            auth.sign_out()
            state.set_me(None)

    def _leave(self):
        router.go("landing")

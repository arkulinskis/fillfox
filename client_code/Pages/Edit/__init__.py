from anvil import *

from ._anvil_designer import EditTemplate
from ... import router, state

TABS = ("build", "path", "design", "after", "settings", "share")


class Edit(EditTemplate):
    """#edit/<id>[/path|design|after|settings|share]: the form editor for owners and teammates (Components/Editor wraps the engine).
    Build: write the form like a document (type + Enter, "/" for blocks), logic in sentences, form checker. Path: the form as folded paper (ff-path.js) with every rule in one
    list. Design:
    layout, colour, font, cover, language, live preview. After: endings, approval steps with private links, the owner's PDF filled with each answer. Settings: quiz, limits, privacy, notifications.
    Share: publish, link, QR, prefill links, a link per member, the kiosk link, embed code, webhook, team, JSON export. Examples (viewers) are sent to
    their results by the engine."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        if not args:
            router.go("forms")
            return
        tab = args[1] if len(args) > 1 and args[1] in TABS else "build"
        self.editor.open(args[0], tab)

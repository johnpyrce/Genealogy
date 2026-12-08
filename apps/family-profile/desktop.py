"""Show Family Profile in a native macOS window."""

from pathlib import Path
from threading import Lock, Thread

from AppKit import NSAlert
from PyObjCTools import AppHelper
import webview
from webview.menu import Menu, MenuAction

from desktop_chrome import BUNDLED_TREE, OPEN_GEDCOM, DesktopChrome
from scripts.build_family_profile import build_profile_html
from scripts.lib.genealogy_data import ROOT


def show_error(message: str, error: Exception) -> None:
    alert = NSAlert.alloc().init()
    alert.setMessageText_(message)
    alert.setInformativeText_(str(error))
    alert.runModal()


def main() -> None:
    try:
        cytoscape = (ROOT / "cytoscape.min.js").read_text(encoding="utf-8")
        html = build_profile_html([], cytoscape_source=cytoscape, desktop=True)
    except (OSError, ValueError) as error:
        show_error("Could not start Family Profile", error)
        return

    window = webview.create_window(BUNDLED_TREE, html=html, width=1300, height=900, min_size=(720, 530))
    file_action = Lock()
    chrome = None

    def mount_chrome() -> None:
        nonlocal chrome
        if chrome is None:
            chrome = DesktopChrome.alloc().init()
            chrome.attach(window.native, lambda: Thread(target=open_gedcom, daemon=True).start())
        chrome.show_selected_view()

    def open_gedcom() -> None:
        # pywebview runs menu actions on worker threads.
        if not file_action.acquire(blocking=False):
            return
        try:
            files = window.create_file_dialog(
                webview.FileDialog.OPEN, allow_multiple=True,
                file_types=("GEDCOM files (*.ged;*.gedcom)",),
            )
            if not files:
                return
            inputs = list(dict.fromkeys(Path(file).resolve() for file in files))
            profile = build_profile_html(inputs, cytoscape_source=cytoscape, desktop=True)
            window.title = ", ".join(path.name for path in inputs)
            window.load_html(profile)
        except (OSError, ValueError) as error:
            AppHelper.callAfter(show_error, "Could not open the selected GEDCOM files", error)
        finally:
            file_action.release()

    def open_registry() -> None:
        with file_action:
            window.title = BUNDLED_TREE
            window.load_html(html)

    def profile_loaded() -> None:
        AppHelper.callAfter(mount_chrome)

    window.events.loaded += profile_loaded
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.start(menu=[Menu("File", [
        MenuAction(OPEN_GEDCOM, open_gedcom),
        MenuAction("Open Bundled Family Tree", open_registry),
    ])])


if __name__ == "__main__":
    main()

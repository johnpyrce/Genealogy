"""Show Family Profile in a native macOS window."""

import argparse
import json
import re
from tempfile import NamedTemporaryFile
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
    parser = argparse.ArgumentParser(prog="Family Profile", description="Open or merge GEDCOM files in Family Profile.")
    parser.add_argument("files", metavar="GEDCOM", nargs="*", type=Path, help="UTF-8 GEDCOM files to open at launch")
    args = parser.parse_args()

    def load_profile(files: list[str | Path]) -> tuple[str, str]:
        inputs = list(dict.fromkeys(Path(file).expanduser().resolve() for file in files))
        title = ", ".join(path.name for path in inputs) if inputs else BUNDLED_TREE
        return title, build_profile_html(inputs, cytoscape_source=cytoscape, desktop=True)

    try:
        cytoscape = (ROOT / "cytoscape.min.js").read_text(encoding="utf-8")
        registry_title, registry_html = load_profile([])
        title, html = load_profile(args.files) if args.files else (registry_title, registry_html)
    except (OSError, ValueError) as error:
        if args.files:
            parser.exit(1, f"{parser.prog}: {error}\n")
        show_error("Could not start Family Profile", error)
        return

    window = webview.create_window(title, html=html, width=1300, height=900, min_size=(720, 530))
    file_action = Lock()
    chrome = None

    def mount_chrome() -> None:
        nonlocal chrome
        if chrome is None:
            chrome = DesktopChrome.alloc().init()
            chrome.attach(window.native, lambda: Thread(target=open_gedcom, daemon=True).start())
        chrome.show_selected_view()

    def select_people_tab():
        if chrome is not None:
            AppHelper.callAfter(chrome.select_people_tab)

    history_dir = Path.home() / "Library/Application Support/Family Profile/Extractions"

    def history_path(key):
        if not re.fullmatch(r"[0-9a-f]{64}", key):
            raise ValueError("Invalid GEDCOM fingerprint")
        return history_dir / f"{key}.json"

    def load_extractions(keys):
        result = {}
        for key in keys:
            path = history_path(key)
            if path.exists():
                result[key] = json.loads(path.read_text(encoding="utf-8"))
        return result

    def save_extraction(key, request):
        path = history_path(key)
        if request is None:
            path.unlink(missing_ok=True)
            return
        history_dir.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile("w", dir=history_dir, encoding="utf-8", delete=False) as output:
            json.dump(request, output)
        Path(output.name).replace(path)

    window.expose(select_people_tab, load_extractions, save_extraction)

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
            title, profile = load_profile(files)
            window.title = title
            window.load_html(profile)
        except (OSError, ValueError) as error:
            AppHelper.callAfter(show_error, "Could not open the selected GEDCOM files", error)
        finally:
            file_action.release()

    def open_registry() -> None:
        with file_action:
            window.title = registry_title
            window.load_html(registry_html)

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

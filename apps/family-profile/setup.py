# /// script
# requires-python = "==3.13.*"
# dependencies = ["py2app==0.28.10", "pywebview==6.2.1", "setuptools==84.2.1"]
# ///
"""Build the standalone Family Profile macOS app with py2app."""

import hashlib
import os
from pathlib import Path
import subprocess
import sys
import sysconfig
from urllib.request import urlopen

from setuptools import setup


APP_DIR = Path(__file__).resolve().parent
ROOT = APP_DIR.parents[1]
OUTPUT = ROOT / "artifacts/desktop"
TEMPLATES = ROOT / "scripts/templates"
REGISTRIES = ROOT / "data/registries"
CYTOSCAPE_SHA256 = "1bb5340e549511e111b31e5684872c949ad33d40ea5dba0ad8e7d90c62c7b3b9"


def cytoscape_asset() -> Path:
    from scripts.build_cytoscape_genealogy_graph import CYTOSCAPE_URL

    asset = OUTPUT / "build/cytoscape.min.js"
    if not asset.is_file() or hashlib.sha256(asset.read_bytes()).hexdigest() != CYTOSCAPE_SHA256:
        with urlopen(CYTOSCAPE_URL, timeout=30) as response:
            content = response.read()
        if hashlib.sha256(content).hexdigest() != CYTOSCAPE_SHA256:
            raise ValueError("Cytoscape download did not match the expected SHA-256")
        asset.parent.mkdir(parents=True, exist_ok=True)
        asset.write_bytes(content)
    return asset


if __name__ == "__main__":
    if sys.platform != "darwin":
        sys.exit("Family Profile desktop builds require macOS")
    if not sysconfig.get_config_var("PYTHONFRAMEWORK"):
        sys.exit("Use a macOS framework build of Python 3.13, such as Python from python.org or Homebrew")
    os.chdir(APP_DIR)
    sys.path.insert(0, str(ROOT))
    cytoscape = cytoscape_asset()
    icon = OUTPUT / "build/FamilyProfile.icns"
    subprocess.run(
        ["sips", "-z", "512", "512", "-s", "format", "icns", str(ROOT / "icon.png"), "--out", str(icon)],
        check=True,
    )
    setup(
        name="Family Profile",
        version="0.1.0",
        packages=[],
        app=[{"script": "desktop.py", "dest_base": "Family Profile"}],
        data_files=[
            ("", [str(cytoscape)]),
            ("data/registries", [str(path) for path in sorted(REGISTRIES.glob("*.csv"))]),
            ("scripts/templates", [str(TEMPLATES / name) for name in (
                "circular_tree.js",
                "cytoscape_genealogy_graph.html",
                "family_profile.html",
                "family_profile_analytics.js",
                "family_profile_coverage.js",
                "family_profile_desktop.css",
                "family_profile_export.js",
                "family_profile_geography.js",
                "family_profile_research.js",
                "family_profile_planner.js",
                "family_side_panel.css",
                "generation_layers.js",
                "surname_stream.html",
            )]),
        ],
        options={"py2app": {
            "argv_emulation": False,
            "no_chdir": True,
            "bdist_base": str(OUTPUT / "build"),
            "dist_dir": str(OUTPUT),
            "iconfile": str(icon),
            "includes": ["webview.platforms.cocoa"],
            "plist": {"CFBundleIdentifier": "org.pyrce.family-profile"},
        }},
    )

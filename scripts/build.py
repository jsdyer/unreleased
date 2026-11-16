#!/usr/bin/env python3
"""Build the static browser-local workbench. No CMF data is copied or downloaded."""

from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
DIST = ROOT / "dist"
REQUIRED = ("index.html", "style.css", "app.mjs", "import.mjs")


def main():
    for filename in REQUIRED:
        if not (WEB / filename).is_file():
            raise SystemExit(f"Missing required source: {filename}")
    with tempfile.TemporaryDirectory(dir=ROOT) as temporary:
        build = Path(temporary) / "site"
        build.mkdir()
        for filename in REQUIRED:
            shutil.copyfile(WEB / filename, build / filename)
        if DIST.exists():
            shutil.rmtree(DIST)
        build.replace(DIST)
    print(f"Built {len(REQUIRED)} browser assets in {DIST}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Verify runtime archive contents and basic safety constraints."""

import json
from pathlib import Path
import sys
import zipfile


ALLOWED_TOP_LEVEL = {"metadata.json", "extension.js", "prefs.js", "stylesheet.css", "LICENSE", "lib", "schemas", "assets"}


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("Usage: verify_zip.py EXTENSION_ZIP")
    archive_path = Path(sys.argv[1])
    with zipfile.ZipFile(archive_path) as archive:
        names = archive.namelist()
        assert archive.testzip() is None
        assert names, "Empty archive"
        assert all(not name.startswith("/") and ".." not in Path(name).parts for name in names)
        assert all(name.split("/")[0] in ALLOWED_TOP_LEVEL for name in names)
        assert not any("test" in name.lower() or name.endswith((".sh", ".py", ".map", ".ts")) for name in names)
        metadata = json.loads(archive.read("metadata.json"))
        assert metadata["shell-version"] == ["51"]
        assert "schemas/org.gnome.shell.extensions.agent-pulse.gschema.xml" in names
        assert "schemas/gschemas.compiled" not in names
        assert "lib/usage.js" in names
        assert "lib/secrets.js" in names
        assert "lib/cloud.js" in names
        assert "lib/card.js" in names
        assert "lib/todo-card.js" in names
        assert "lib/memo-store.js" in names
        assert "lib/memo.js" in names
        assert "assets/deepseek.svg" in names
        assert "assets/DEEPSEEK-LICENSE" in names
        assert "lib/local-data.js" not in names
        assert not any(name.startswith("packaging/") for name in names)
        assert "package.json" not in names
        assert len(names) == 15, f"Unexpected runtime file count: {len(names)}"
    print(f"ZIP verified: {archive_path} ({len(names)} files)")


if __name__ == "__main__":
    main()

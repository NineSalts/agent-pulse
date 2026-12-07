#!/usr/bin/env python3
"""Build the runtime extension ZIP without development-only files."""

import argparse
import json
from pathlib import Path
import re
import subprocess
import zipfile


def build(source: Path, uuid: str | None = None) -> Path:
    source = source.resolve()
    metadata = json.loads((source / "metadata.json").read_text(encoding="utf-8"))
    if uuid is not None:
        metadata["uuid"] = uuid
    else:
        uuid = metadata["uuid"]
    if metadata.get("shell-version") != ["51"]:
        raise SystemExit("metadata.json must target only GNOME Shell 51")
    if not re.fullmatch(r"[A-Za-z0-9._-]+@[A-Za-z0-9._-]+", uuid):
        raise SystemExit("Invalid extension UUID")
    if "@gnome.org" in uuid:
        raise SystemExit("gnome.org cannot be used as the UUID namespace")

    schema_dir = source / "schemas"
    subprocess.run(["glib-compile-schemas", "--strict", "--dry-run", str(schema_dir)], check=True)
    runtime_files = [
        source / "metadata.json",
        source / "extension.js",
        source / "prefs.js",
        source / "stylesheet.css",
        source / "LICENSE",
    ]
    runtime_files += sorted((source / "lib").glob("*.js"))
    runtime_files += sorted((source / "assets").glob("*"))
    runtime_files += sorted(schema_dir.glob("*.gschema.xml"))
    for path in runtime_files:
        if not path.is_file():
            raise SystemExit(f"Missing runtime file: {path}")

    output_dir = source / "dist"
    output_dir.mkdir(exist_ok=True)
    output = output_dir / f"{uuid}.shell-extension.zip"
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in runtime_files:
            if path.name == "metadata.json":
                archive.writestr(path.relative_to(source).as_posix(),
                                 json.dumps(metadata, ensure_ascii=False, indent=2) + "\n")
            else:
                archive.write(path, path.relative_to(source).as_posix())
    print(output)
    return output


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    args = parser.parse_args()
    build(args.source)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Create user-facing installer and minimal EGO archives."""

from pathlib import Path
import shutil
import stat
import zipfile

from build import build


def main() -> None:
    source = Path(__file__).resolve().parent.parent
    output = source.parent
    runtime = build(source)
    ego_runtime = build(source, uuid="agent-pulse@ninesalts")
    ego = output / "AgentPulse-EGO提交包.zip"
    shutil.copyfile(ego_runtime, ego)

    installer = output / "AgentPulse-Fedora45安装包.zip"
    excluded_dirs = {"dist", ".git", "__pycache__", "node_modules"}
    with zipfile.ZipFile(installer, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(source.rglob("*")):
            relative = path.relative_to(source)
            if any(part in excluded_dirs for part in relative.parts):
                continue
            if path.is_dir() or path.name == "gschemas.compiled" or path.suffix in {".pyc", ".log"}:
                continue
            archive_name = (Path("AgentPulse") / relative).as_posix()
            info = zipfile.ZipInfo.from_file(path, archive_name)
            info.compress_type = zipfile.ZIP_DEFLATED
            if path.suffix == ".sh":
                info.external_attr = (stat.S_IFREG | 0o755) << 16
            with path.open("rb") as stream:
                archive.writestr(info, stream.read())

    guide = output / "AgentPulse安装与使用说明.md"
    shutil.copyfile(source / "安装与使用说明.md", guide)
    print(installer)
    print(ego)
    print(guide)


if __name__ == "__main__":
    main()

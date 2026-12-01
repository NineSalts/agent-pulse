#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["uuid"])' "$SOURCE_DIR/metadata.json")"

if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions disable "$UUID" 2>/dev/null || true
    gnome-extensions uninstall "$UUID"
else
    rm -rf "$HOME/.local/share/gnome-shell/extensions/$UUID"
fi

printf '扩展已卸载。为完整结束当前 Shell 中的实例，请注销并重新登录。\n'
printf '系统 Secret Service 中由 Agent Pulse 保存的密钥未自动删除；可在卸载前通过偏好设置逐个删除。\n'

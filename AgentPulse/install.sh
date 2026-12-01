#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DEPS=0
DEPENDENCIES=(gjs glib2 gtk4 libadwaita libsecret libsoup3 gnome-shell python3)

if [[ "${1:-}" == "--install-deps" ]]; then
    INSTALL_DEPS=1
elif [[ $# -gt 0 ]]; then
    printf '用法：%s [--install-deps]\n' "$0" >&2
    exit 2
fi

if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    source /etc/os-release
    if [[ "${ID:-}" != "fedora" || "${VERSION_ID:-}" != "45" ]]; then
        printf '提示：此包针对 Fedora 45 / GNOME Shell 51；当前系统为 %s %s。\n' \
            "${ID:-未知}" "${VERSION_ID:-未知}" >&2
    fi
fi

if command -v gnome-shell >/dev/null 2>&1; then
    SHELL_MAJOR="$(gnome-shell --version | sed -nE 's/.* ([0-9]+).*/\1/p')"
    if [[ "$SHELL_MAJOR" != "51" ]]; then
        printf '提示：检测到 GNOME Shell %s，本扩展仅声明支持 51。\n' "$SHELL_MAJOR" >&2
    fi
fi

if [[ "$INSTALL_DEPS" == "1" ]]; then
    if ! command -v sudo >/dev/null 2>&1 || ! command -v dnf >/dev/null 2>&1; then
        printf '错误：--install-deps 需要 sudo 和 dnf。\n' >&2
        exit 1
    fi
    printf '即将通过 sudo dnf 安装：%s\n' "${DEPENDENCIES[*]}"
    sudo dnf install "${DEPENDENCIES[@]}"
fi

for command_name in python3 gjs gnome-extensions glib-compile-schemas; do
    if ! command -v "$command_name" >/dev/null 2>&1; then
        printf '错误：缺少命令 %s。\n' "$command_name" >&2
        printf 'Fedora 45 可运行：sudo dnf install %s\n' "${DEPENDENCIES[*]}" >&2
        printf '或重新运行：%s --install-deps\n' "$0" >&2
        exit 1
    fi
done

MISSING_MODULES=()
if ! SOUP_ERROR="$(gjs -m "$SOURCE_DIR/packaging/probe-soup.js" 2>&1)"; then
    MISSING_MODULES+=("Soup 3（Fedora 包：libsoup3）")
fi
if ! SECRET_ERROR="$(gjs -m "$SOURCE_DIR/packaging/probe-secret.js" 2>&1)"; then
    MISSING_MODULES+=("libsecret（Fedora 包：libsecret）")
fi
if [[ ${#MISSING_MODULES[@]} -gt 0 ]]; then
    printf '错误：GJS 缺少以下 GObject introspection 模块：\n' >&2
    printf '  - %s\n' "${MISSING_MODULES[@]}" >&2
    printf '\nFedora 45 修复命令：\n  sudo dnf install %s\n' "${DEPENDENCIES[*]}" >&2
    printf '或重新运行：%s --install-deps\n' "$0" >&2
    [[ -n "${SOUP_ERROR:-}" ]] && printf '\nSoup 检测详情：\n%s\n' "$SOUP_ERROR" >&2
    [[ -n "${SECRET_ERROR:-}" ]] && printf '\nSecret 检测详情：\n%s\n' "$SECRET_ERROR" >&2
    exit 1
fi

UUID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["uuid"])' "$SOURCE_DIR/metadata.json")"
python3 "$SOURCE_DIR/packaging/build.py" --source "$SOURCE_DIR"
ZIP_PATH="$SOURCE_DIR/dist/$UUID.shell-extension.zip"
gnome-extensions install --force "$ZIP_PATH"
TARGET="$HOME/.local/share/gnome-shell/extensions/$UUID"
glib-compile-schemas "$TARGET/schemas"

printf '\n安装完成：%s\n' "$TARGET"
printf '\n下一步（Wayland 必须这样做）：\n'
printf '  1. 注销当前 GNOME 会话，再重新登录。\n'
printf '  2. 执行：gnome-extensions enable %s\n' "$UUID"
printf '  3. 执行：gnome-extensions prefs %s\n' "$UUID"
printf '\n不要在 Wayland 下用 Alt+F2 → r 重启 Shell。账号、位置和尺寸均可在扩展偏好设置中调整。\n'

#!/usr/bin/env python3
"""Render a 1:1 mock of the Agent Pulse card for documentation previews."""

import math
from pathlib import Path

OUT = Path(__file__).resolve().parent

CARD_W, CARD_H = 724, 240
COL_W = 230
SPACING = 8
PAD = 9
PROV_PAD_X, PROV_PAD_Y = 9, 7
HEADER_H = 14
DIAL = 96
BLUE = "#4a90ff"
BLUE_DIM = "rgba(110,168,255,0.60)"
NEEDLE_AMBER = "#fab054"
NEEDLE_TEAL = "#4fd1c5"
FG = "#f0f0f1"
MUTED = "rgba(240,240,241,0.60)"
WHALE = "#4d6bfe"
GREEN = "#8cffb0"
AMBER = "#ffc46b"
MONO = "monospace"
SANS = "'Noto Sans CJK SC', 'DengXian', sans-serif"

WHALE_PATTERN = [
    "                          ###       #       ",
    "                          #####  #####      ",
    "          #########       ############      ",
    "        ###############     #########       ",
    "      ####################  ######          ",
    "      ##############################        ",
    "      ###############################       ",
    "      #####       ##############            ",
    "       ##             #########             ",
    "         ###           #########            ",
    "            ###########  #######            ",
]


def esc(text):
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def text(x, y, content, size, fill, family=SANS, weight="400", anchor="start", glow=None):
    filt = f' filter="url(#{glow})"' if glow else ""
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-family="{family}" font-size="{size}" '
            f'font-weight="{weight}" fill="{fill}" text-anchor="{anchor}"{filt}>'
            f'{esc(content)}</text>')


def dial(cx, cy, ratio, time_left, needle):
    r = DIAL / 2 - 8
    parts = ['<g>']
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" '
                 f'stroke="rgba(240,240,241,0.10)" stroke-width="7"/>')
    start = -math.pi / 2
    end = start + math.tau * ratio
    x1, y1 = cx + math.cos(start) * r, cy + math.sin(start) * r
    x2, y2 = cx + math.cos(end) * r, cy + math.sin(end) * r
    large = 1 if ratio > 0.5 else 0
    parts.append(f'<path d="M {x1:.2f} {y1:.2f} A {r} {r} 0 {large} 1 {x2:.2f} {y2:.2f}" '
                 f'fill="none" stroke="{BLUE}" stroke-width="7" stroke-linecap="round"/>')
    parts.append(f'<circle cx="{x2:.2f}" cy="{y2:.2f}" r="3" fill="{BLUE}"/>')
    a = -math.pi / 2 + math.tau * (1 - time_left)
    dx, dy = math.cos(a), math.sin(a)
    px, py = -dy, dx
    tip, base_half, tip_half = r - 3, 3.0, 0.5
    bx, by = cx + dx * 2.5, cy + dy * 2.5
    pts = [
        (bx + px * base_half, by + py * base_half),
        (cx + dx * tip + px * tip_half, cy + dy * tip + py * tip_half),
        (cx + dx * tip - px * tip_half, cy + dy * tip - py * tip_half),
        (bx - px * base_half, by - py * base_half),
    ]
    path = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    parts.append(f'<polygon points="{path}" fill="{needle}"/>')
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="4.5" fill="{needle}"/>')
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="2" fill="rgba(240,240,241,0.30)"/>')
    parts.append('</g>')
    return "\n".join(parts)


def whale(x, y):
    cols = max(len(row) for row in WHALE_PATTERN)
    rows = len(WHALE_PATTERN)
    width, height = 60, 23
    cw, ch = width / cols, height / rows
    rects = []
    for row_index, row in enumerate(WHALE_PATTERN):
        for col_index, cell in enumerate(row):
            if cell == "#":
                rects.append(f'<rect x="{x + col_index * cw:.2f}" y="{y + row_index * ch:.2f}" '
                             f'width="{cw * 0.92:.2f}" height="{ch * 0.92:.2f}" fill="{WHALE}"/>')
    return "\n".join(rects)


def kimi_blob(x, y):
    grid = 25
    width = height = 30
    cx, cy = x + width / 2, y + height / 2
    radius = min(width, height) / 2 - 1
    rects = [f'<circle cx="{cx}" cy="{cy}" r="{min(width, height) / 2}" fill="url(#blob-halo)"/>']
    cell = min(width, height) / grid

    def in_eye(nx, ny):
        ex = (abs(nx) - 0.14) / 0.045
        ey = (ny + 0.06) / 0.11
        return ex * ex + ey * ey <= 1

    for kind, color in (("body", BLUE), ("eyes", "#eaf7ff")):
        for gy in range(grid):
            for gx in range(grid):
                nx = (gx + 0.5) / grid - 0.5
                ny = (gy + 0.5) / grid - 0.5
                if math.hypot(nx, ny) > 0.46:
                    continue
                if (kind == "eyes") != in_eye(nx, ny):
                    continue
                rects.append(f'<rect x="{cx + nx * 2 * radius - cell / 2:.2f}" '
                             f'y="{cy + ny * 2 * radius - cell / 2:.2f}" '
                             f'width="{cell * 0.96:.2f}" height="{cell * 0.96:.2f}" '
                             f'fill="{color}"/>')
    return "\n".join(rects)


def led(x_right, center_y, value, color, glow):
    panel_w = 86
    px = x_right - panel_w
    top = center_y - 12
    return "\n".join([
        f'<rect x="{px:.1f}" y="{top}" width="{panel_w}" height="24" rx="5" '
        f'fill="rgba(6,10,9,0.55)"/>',
        text(px + panel_w - 9, center_y + 5, value, 15, color, MONO, "700", "end", glow),
    ])


def legacy_gauge(cx, cy, ratio):
    r = 48 - 5
    start = -math.pi / 2
    end = start + math.tau * ratio
    x1, y1 = cx + math.cos(start) * r, cy + math.sin(start) * r
    x2, y2 = cx + math.cos(end) * r, cy + math.sin(end) * r
    large = 1 if ratio > 0.5 else 0
    return "\n".join([
        f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" '
        f'stroke="rgba(240,240,241,0.14)" stroke-width="6"/>',
        f'<path d="M {x1:.2f} {y1:.2f} A {r} {r} 0 {large} 1 {x2:.2f} {y2:.2f}" '
        f'fill="none" stroke="rgba(240,240,241,0.88)" stroke-width="6"/>',
        text(cx, cy + 5, f"{round(ratio * 100)}%", 17, FG, SANS, "700", "middle"),
        text(cx, cy + 16, "已用", 8.5, "rgba(240,240,241,0.56)", SANS, "400", "middle"),
    ])


def progress(x, y, width, ratio):
    return "\n".join([
        f'<rect x="{x}" y="{y}" width="{width}" height="4" rx="2" '
        f'fill="rgba(240,240,241,0.12)"/>',
        f'<rect x="{x}" y="{y}" width="{width * ratio:.1f}" height="4" rx="2" '
        f'fill="rgba(240,240,241,0.76)"/>',
    ])


def build():
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="900" height="400" '
             'viewBox="0 0 900 400">']
    parts.append('''<defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#1b2233"/><stop offset="1" stop-color="#0c0f16"/>
      </linearGradient>
      <radialGradient id="glowbg" cx="0.35" cy="0.2" r="0.9">
        <stop offset="0" stop-color="rgba(74,144,255,0.18)"/>
        <stop offset="1" stop-color="rgba(74,144,255,0)"/>
      </radialGradient>
      <filter id="glow-green" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="1.6" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <filter id="glow-amber" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="1.6" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <filter id="glow-teal" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="1.6" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <filter id="glow-blue" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="1.4" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <radialGradient id="blob-halo" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0.79" stop-color="rgba(74,144,255,0.16)"/>
        <stop offset="1" stop-color="rgba(74,144,255,0)"/>
      </radialGradient>
    </defs>''')
    parts.append('<rect width="900" height="400" fill="url(#bg)"/>')
    parts.append('<rect width="900" height="400" fill="url(#glowbg)"/>')

    card_x, card_y = (900 - CARD_W) // 2, 80
    parts.append(f'<rect x="{card_x}" y="{card_y}" width="{CARD_W}" height="{CARD_H}" '
                 f'rx="16" fill="rgba(20,21,23,0.88)"/>')

    content_x, content_y = card_x + PAD, card_y + PAD
    content_h = CARD_H - 2 * PAD

    for index, (name, status) in enumerate([
            ("Kimi Code", "13:47"), ("DeepSeek", "13:47"), ("GLM", "13:48")]):
        col_x = content_x + index * (COL_W + SPACING)
        col_y = content_y
        parts.append(f'<rect x="{col_x}" y="{col_y}" width="{COL_W}" height="{content_h}" rx="12" '
                     f'fill="rgba(255,255,255,0.045)" stroke="rgba(255,255,255,0.07)"/>')
        name_x = col_x + PROV_PAD_X
        parts.append(text(name_x, col_y + PROV_PAD_Y + 9, name, 11, FG, SANS, "600"))
        parts.append(text(col_x + COL_W - PROV_PAD_X, col_y + PROV_PAD_Y + 9, status, 8.5,
                          "rgba(240,240,241,0.65)", SANS, "400", "end"))
        inner_x = col_x + PROV_PAD_X
        inner_w = COL_W - 2 * PROV_PAD_X
        cloud_y = col_y + PROV_PAD_Y + HEADER_H + 6
        cloud_h = content_h - PROV_PAD_Y * 2 - HEADER_H - 6

        if index == 0:
            row_w = DIAL * 2 + 6
            row_x = inner_x + (inner_w - row_w) / 2
            block_h = 30 + 4 + DIAL + 2 + 22 + 2 + 15 + 2 + 12
            top = cloud_y + (cloud_h - block_h) / 2
            parts.append(kimi_blob(inner_x, top))
            dial_top = top + 34
            for i, (ratio, left, needle, tag, reset, glow) in enumerate([
                    (0.64, 0.42, NEEDLE_AMBER, "5H", "8/19 13:48 重置", "glow-amber"),
                    (0.38, 0.61, NEEDLE_TEAL, "7D", "12/7 09:00 重置", "glow-teal")]):
                cx = row_x + i * (DIAL + 6) + DIAL / 2
                parts.append(dial(cx, dial_top + DIAL / 2, ratio, left, needle))
                parts.append(
                    f'<text x="{cx:.1f}" y="{dial_top + DIAL + 19:.1f}" text-anchor="middle" '
                    f'filter="url(#glow-blue)">'
                    f'<tspan font-family="{SANS}" font-size="8" fill="rgba(110,168,255,0.62)">已用 </tspan>'
                    f'<tspan font-family="{MONO}" font-size="19" font-weight="700" fill="{BLUE}">'
                    f'{round(ratio * 100)}%</tspan></text>')
                parts.append(
                    f'<text x="{cx:.1f}" y="{dial_top + DIAL + 34:.1f}" text-anchor="middle" '
                    f'filter="url(#{glow})">'
                    f'<tspan font-family="{SANS}" font-size="8" fill="rgba(110,168,255,0.62)">时间余 </tspan>'
                    f'<tspan font-family="{MONO}" font-size="12" font-weight="700" fill="{needle}">'
                    f'{round(left * 100)}%</tspan></text>')
                parts.append(text(cx, dial_top + DIAL + 47, f"{tag} · {reset}", 8,
                                  "rgba(240,240,241,0.55)", MONO, "400", "middle"))
        elif index == 1:
            parts.append(f'<rect x="{inner_x}" y="{cloud_y}" width="{inner_w}" height="{cloud_h}" '
                         f'rx="10" fill="rgba(255,255,255,0.03)"/>')
            pad_x, pad_y = 9, 7
            parts.append(whale(inner_x + pad_x, cloud_y + pad_y + 2))
            parts.append(f'<rect x="{inner_x + pad_x + 66}" y="{cloud_y + pad_y + 6}" '
                         f'width="36" height="14" rx="6" fill="none" '
                         f'stroke="rgba(120,170,255,0.5)"/>')
            parts.append(text(inner_x + pad_x + 66 + 18, cloud_y + pad_y + 16.5, "CNY",
                              8, "rgba(150,190,255,0.95)", MONO, "700", "middle"))
            rows_top = cloud_y + pad_y + 28
            row_h = (cloud_h - pad_y * 2 - 28) / 3
            for i, (title, value, color, glow) in enumerate([
                    ("充值余额", "12.30", GREEN, "glow-green"),
                    ("赠送余额", "5.00", GREEN, "glow-green"),
                    ("今日使用", "1.25", AMBER, "glow-amber")]):
                cy = rows_top + row_h * i + row_h / 2
                parts.append(f'<rect x="{inner_x + pad_x}" y="{cy - 3.5}" width="7" height="7" '
                             f'rx="3.5" fill="{color}"/>')
                parts.append(text(inner_x + pad_x + 13, cy + 4, title, 12,
                                  "rgba(240,240,241,0.85)", SANS, "600"))
                parts.append(led(inner_x + inner_w - pad_x, cy, value, color, glow))
        else:
            block_h = 140
            top = cloud_y + (cloud_h - block_h) / 2
            gx = inner_x + 52
            parts.append(legacy_gauge(gx, top + 48, 0.72))
            tx = gx + 58
            parts.append(text(tx, top + 28, "5 小时 Token", 11, FG, SANS, "600"))
            parts.append(text(tx, top + 43, "剩余 45.2K / 160K", 10, "rgba(240,240,241,0.70)",
                              SANS, "600"))
            parts.append(text(tx, top + 57, "12/7 09:00 重置", 9, MUTED, SANS))
            parts.append(text(inner_x, top + 112, "7 天 Token", 9.5,
                              "rgba(240,240,241,0.70)", SANS, "600"))
            parts.append(text(inner_x + inner_w, top + 112, "41%", 9.5,
                              "rgba(240,240,241,0.78)", SANS, "600", "end"))
            parts.append(progress(inner_x, top + 118, inner_w, 0.41))
            parts.append(text(inner_x, top + 132, "剩余 94K / 160K · 12/7 09:00 重置", 9,
                              MUTED, SANS))

    parts.append('</svg>')
    svg = "\n".join(parts)
    svg_path = OUT / "preview.svg"
    svg_path.write_text(svg, encoding="utf-8")
    print(svg_path)


if __name__ == "__main__":
    build()

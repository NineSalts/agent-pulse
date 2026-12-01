#!/usr/bin/env python3
"""Render a 1:1 mock of the Agent Pulse card for documentation previews."""

import math
from pathlib import Path

OUT = Path(__file__).resolve().parent

CARD_W, CARD_H = 716, 240
COL_W = 230
SPACING = 8
PAD = 5
PROV_PAD_X, PROV_PAD_Y = 9, 4
HEADER_H = 15
DIAL = 76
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
LOGO_H = 36
WHALE_FIELD_H = 32
WHALE_BASE_TOP = 3
WHALE_TAIL_SWING = 4
WHALE_JUMP = 5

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
WHALE_OFFSET = min(row.index("#") for row in WHALE_PATTERN if "#" in row)
WHALE_COLS = max(row.rindex("#") for row in WHALE_PATTERN) + 1 - WHALE_OFFSET
WHALE_TAIL_START = round(WHALE_COLS * 0.62)
WHALE_TAIL_ROWS = 4


def smooth_step(value):
    value = max(0.0, min(1.0, value))
    return value * value * (3 - 2 * value)


EYE_KEYS = [
    (0.00, 0, 0),
    (0.08, -2, 0),
    (0.20, -2, 0),
    (0.30, -2, -2),
    (0.40, -2, -2),
    (0.50, 2, -2),
    (0.60, 2, -2),
    (0.70, 2, 0),
    (0.80, 2, 0),
    (0.88, 0, 0),
    (1.00, 0, 0),
]


def eye_shift(phase):
    for (start, start_x, start_y), (end, end_x, end_y) in zip(EYE_KEYS, EYE_KEYS[1:]):
        if start <= phase <= end:
            progress = smooth_step((phase - start) / (end - start)) if end > start else 0
            return (round(start_x + (end_x - start_x) * progress),
                    round(start_y + (end_y - start_y) * progress))
    return (0, 0)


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
    # Blue outer arc = window time progress.
    elapsed = 1 - time_left
    if elapsed > 0:
        start = -math.pi / 2
        end = start + math.tau * elapsed
        large = 1 if elapsed > 0.5 else 0
        x1, y1 = cx + math.cos(start) * r, cy + math.sin(start) * r
        x2, y2 = cx + math.cos(end) * r, cy + math.sin(end) * r
        parts.append(f'<path d="M {x1:.2f} {y1:.2f} A {r} {r} 0 {large} 1 {x2:.2f} {y2:.2f}" '
                     f'fill="none" stroke="{BLUE}" stroke-width="7" stroke-linecap="round"/>')
        parts.append(f'<circle cx="{x2:.2f}" cy="{y2:.2f}" r="3" fill="{BLUE}"/>')
    # Used quota = coloured sector + needle, so its share is easy to read.
    used_end = -math.pi / 2 + math.tau * ratio
    if ratio > 0:
        ux1, uy1 = cx, cy
        ux2 = cx + math.cos(-math.pi / 2) * (r - 5)
        uy2 = cy + math.sin(-math.pi / 2) * (r - 5)
        ux3 = cx + math.cos(used_end) * (r - 5)
        uy3 = cy + math.sin(used_end) * (r - 5)
        large = 1 if ratio > 0.5 else 0
        parts.append(f'<path d="M {ux1:.2f} {uy1:.2f} L {ux2:.2f} {uy2:.2f} '
                     f'A {r - 5} {r - 5} 0 {large} 1 {ux3:.2f} {uy3:.2f} Z" '
                     f'fill="{needle}" fill-opacity="0.28"/>')
    a = used_end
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


def whale(x, y, phase=0.0):
    rows = len(WHALE_PATTERN)
    width, height = 52, WHALE_FIELD_H
    cw, ch = width / WHALE_COLS, height / rows
    wave = -math.sin(phase * math.tau * 2)
    lift = 0
    if 0.08 <= phase < 0.16:
        lift = -round(smooth_step((phase - 0.08) / 0.08))
    elif 0.16 <= phase < 0.52:
        progress = (phase - 0.16) / 0.36
        lift = round(-1 + (WHALE_JUMP + 1) * 4 * progress * (1 - progress))
    elif 0.52 <= phase < 0.60:
        lift = -round(1 - smooth_step((phase - 0.52) / 0.08))
    rects = []
    for row_index, row in enumerate(WHALE_PATTERN):
        for column in range(WHALE_OFFSET, len(row)):
            if row[column] != "#":
                continue
            offset = column - WHALE_OFFSET
            tail = 0
            if row_index <= WHALE_TAIL_ROWS and offset >= WHALE_TAIL_START:
                taper = (offset - WHALE_TAIL_START) / (WHALE_COLS - 1 - WHALE_TAIL_START)
                tail = round(wave * WHALE_TAIL_SWING * taper)
            rects.append(f'<rect x="{x + offset * cw:.2f}" '
                         f'y="{y + WHALE_BASE_TOP + row_index * ch + tail - lift:.2f}" '
                         f'width="{cw * 0.92:.2f}" height="{ch * 0.92:.2f}" fill="{WHALE}"/>')
    dust = max(0, 1 - abs(phase - 0.16) / 0.045, 1 - abs(phase - 0.54) / 0.045)
    if dust > 0:
        ground = WHALE_BASE_TOP + WHALE_FIELD_H + 1
        for index in range(3):
            rects.append(f'<rect x="{x + width / 2 - 8 + index * 8:.2f}" '
                         f'y="{y + ground - (index % 2) * 2:.2f}" width="2" height="2" '
                         f'fill="{WHALE}" fill-opacity="{0.4 * dust:.2f}"/>')
    return "\n".join(rects)


def kimi_blob(x, y, phase=0.0):
    grid = 25
    diameter = 30
    cx, cy = x + diameter / 2, y + LOGO_H / 2
    shift_x, shift_y = eye_shift(phase)
    blink = math.sin((phase - 0.88) / 0.08 * math.pi) if 0.88 < phase < 0.96 else 0
    rects = [f'<circle cx="{cx}" cy="{cy}" r="{diameter / 2}" fill="url(#blob-halo)"/>']
    cell = diameter / grid
    for gy in range(grid):
        for gx in range(grid):
            nx = (gx + 0.5) / grid - 0.5
            ny = (gy + 0.5) / grid - 0.5
            if math.hypot(nx, ny) > 0.46:
                continue
            rects.append(f'<rect x="{cx + nx * diameter - cell / 2:.2f}" '
                         f'y="{cy + ny * diameter - cell / 2:.2f}" '
                         f'width="{cell * 0.96:.2f}" height="{cell * 0.96:.2f}" '
                         f'fill="{BLUE}"/>')
    eye_rows = max(0, 5 - round(blink * 5))
    if eye_rows:
        eye_top = 9 + (5 - eye_rows) // 2 + shift_y
        for base_x in (8, 15):
            for row in range(eye_rows):
                for column in range(2):
                    gx = base_x + shift_x + column
                    gy = eye_top + row
                    rects.append(
                        f'<rect x="{cx + ((gx + 0.5) / grid - 0.5) * diameter - cell / 2:.2f}" '
                        f'y="{cy + ((gy + 0.5) / grid - 0.5) * diameter - cell / 2:.2f}" '
                        f'width="{cell * 0.96:.2f}" height="{cell * 0.96:.2f}" fill="#eaf7ff"/>')
    return "\n".join(rects)


def led(x_right, center_y, value, color, glow):
    panel_w = 86
    px = x_right - panel_w
    top = center_y - 14
    return "\n".join([
        f'<rect x="{px:.1f}" y="{top}" width="{panel_w}" height="28" rx="5" '
        f'fill="rgba(6,10,9,0.55)"/>',
        text(px + panel_w - 9, center_y + 6, value, 16, color, MONO, "700", "end", glow),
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


def build(phase=0.0):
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
        parts.append(text(name_x, col_y + PROV_PAD_Y + 11, name, 12, FG, SANS, "600"))
        parts.append(text(col_x + COL_W - PROV_PAD_X, col_y + PROV_PAD_Y + 11, status, 9,
                          "rgba(240,240,241,0.65)", SANS, "400", "end"))
        inner_x = col_x + PROV_PAD_X
        inner_w = COL_W - 2 * PROV_PAD_X
        cloud_y = col_y + PROV_PAD_Y + HEADER_H + 3
        cloud_h = content_h - PROV_PAD_Y * 2 - HEADER_H - 3

        if index == 0:
            col_w = inner_w / 2
            dial_block = DIAL + 2 + 30 + 2 + 22 + 2 + 15
            parts.append(kimi_blob(inner_x, cloud_y, phase))
            dial_top = cloud_y + max(0, (cloud_h - dial_block) / 2 + 6)
            for i, (ratio, left, needle, tag, reset, glow) in enumerate([
                    (0.64, 0.42, NEEDLE_AMBER, "5H", "8/19 13:48 重置", "glow-amber"),
                    (0.38, 0.61, NEEDLE_TEAL, "7D", "12/7 09:00 重置", "glow-teal")]):
                cx = inner_x + i * col_w + col_w / 2
                parts.append(dial(cx, dial_top + DIAL / 2, ratio, left, needle))
                parts.append(
                    f'<text x="{cx:.1f}" y="{dial_top + DIAL + 26:.1f}" text-anchor="middle" '
                    f'filter="url(#{glow})">'
                    f'<tspan font-family="{SANS}" font-size="11" fill="rgba(110,168,255,0.62)">已用 </tspan>'
                    f'<tspan font-family="{MONO}" font-size="24" font-weight="700" fill="{needle}">'
                    f'{round(ratio * 100)}%</tspan></text>')
                parts.append(
                    f'<text x="{cx:.1f}" y="{dial_top + DIAL + 48:.1f}" text-anchor="middle" '
                    f'filter="url(#glow-blue)">'
                    f'<tspan font-family="{SANS}" font-size="11" fill="rgba(110,168,255,0.62)">时间余 </tspan>'
                    f'<tspan font-family="{MONO}" font-size="16" font-weight="700" fill="{BLUE}">'
                    f'{round(left * 100)}%</tspan></text>')
                parts.append(text(cx, dial_top + DIAL + 64, f"{tag} {reset}", 10,
                                  "rgba(240,240,241,0.55)", MONO, "400", "middle"))
        elif index == 1:
            pad_x, pad_y = 9, 7
            parts.append(whale(inner_x, cloud_y, phase))
            pill_x = inner_x + 52 + 8
            pill_y = cloud_y + (LOGO_H - 14) / 2
            parts.append(f'<rect x="{pill_x}" y="{pill_y}" '
                         f'width="36" height="14" rx="6" fill="none" '
                         f'stroke="rgba(120,170,255,0.5)"/>')
            parts.append(text(pill_x + 18, pill_y + 10.5, "CNY",
                              9, "rgba(150,190,255,0.95)", MONO, "700", "middle"))
            card_y = cloud_y + LOGO_H + 2
            card_h = cloud_h - LOGO_H - 2
            parts.append(f'<rect x="{inner_x}" y="{card_y}" width="{inner_w}" height="{card_h}" '
                         f'rx="10" fill="rgba(255,255,255,0.03)"/>')
            rows_top = card_y + pad_y
            row_h = (card_h - pad_y * 2) / 3
            for i, (title, value, color, glow) in enumerate([
                    ("充值余额", "12.30", GREEN, "glow-green"),
                    ("赠送余额", "5.00", GREEN, "glow-green"),
                    ("今日使用", "1.25", AMBER, "glow-amber")]):
                cy = rows_top + row_h * i + row_h / 2
                parts.append(f'<rect x="{inner_x + pad_x}" y="{cy - 3.5}" width="7" height="7" '
                             f'rx="3.5" fill="{color}"/>')
                parts.append(text(inner_x + pad_x + 13, cy + 4, title, 13,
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
    return "\n".join(parts)


def main():
    svg_path = OUT / "preview.svg"
    svg_path.write_text(build(), encoding="utf-8")
    print(svg_path)


if __name__ == "__main__":
    main()

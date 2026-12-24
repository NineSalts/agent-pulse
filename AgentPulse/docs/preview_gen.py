#!/usr/bin/env python3
"""Render a 1:1 mock of the Agent Pulse card for documentation previews."""

import math
from pathlib import Path
import xml.etree.ElementTree as ET

OUT = Path(__file__).resolve().parent

CARD_H = 240
COL_W = 240
SPACING = 8
PAD = 5
CARD_W = COL_W * 2 + SPACING + PAD * 2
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
MONO = "'Maple Mono NF CN', monospace"
SANS = "'Maple Mono NF CN', 'Noto Sans CJK SC', sans-serif"
LOGO_H = 44
WHALE_JUMP = 5
TODO_H = 150
WHALE_ASSET = Path(__file__).resolve().parents[1] / "assets" / "deepseek.svg"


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


def dial(cx, cy, ratio, time_left, needle, size=DIAL, monthly=None):
    r = size / 2 - 8
    parts = ['<g>']
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r - 5}" '
                 f'fill="rgba(240,240,241,0.025)"/>')
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" '
                 f'stroke="rgba(240,240,241,0.10)" stroke-width="5"/>')
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r - 7}" fill="none" '
                 f'stroke="rgba(240,240,241,0.08)" stroke-width="2"/>')
    used_end = -math.pi / 2 + math.tau * ratio
    elapsed = 1 - time_left if time_left is not None else None
    if elapsed is not None and elapsed > 0:
        time_end = -math.pi / 2 + math.tau * elapsed
        tx1, ty1 = cx, cy - (r - 7)
        tx2 = cx + math.cos(time_end) * (r - 7)
        ty2 = cy + math.sin(time_end) * (r - 7)
        time_large = 1 if elapsed > 0.5 else 0
        time_sector = (f'M {cx:.2f} {cy:.2f} L {tx1:.2f} {ty1:.2f} '
                       f'A {r - 7} {r - 7} 0 {time_large} 1 {tx2:.2f} {ty2:.2f} Z')
        time_arc = (f'M {tx1:.2f} {ty1:.2f} A {r - 7} {r - 7} 0 {time_large} 1 '
                    f'{tx2:.2f} {ty2:.2f}')
        parts.append(f'<path d="{time_sector}" fill="{needle}" fill-opacity="0.08"/>')
        parts.append(f'<path d="{time_arc}" fill="none" stroke="{needle}" '
                     f'stroke-opacity="0.88" stroke-width="2.5"/>')
    markers = []
    if ratio > 0:
        coding = monthly if monthly is not None else ratio
        agent = ratio - coding
        segments = [(0, agent if monthly is not None else ratio,
                     FG if monthly is not None else BLUE)]
        if monthly is not None:
            segments.append((agent, coding, BLUE))
        for start_ratio, segment_ratio, color in segments:
            if segment_ratio <= 0:
                continue
            start = -math.pi / 2 + math.tau * start_ratio
            segment_end = start + math.tau * segment_ratio
            gap = 0.035 if monthly is not None else 0
            draw_start = start + gap / 2
            draw_end = segment_end - gap / 2
            large = 1 if segment_ratio > 0.5 else 0
            x1, y1 = cx + math.cos(draw_start) * r, cy + math.sin(draw_start) * r
            x2, y2 = cx + math.cos(draw_end) * r, cy + math.sin(draw_end) * r
            arc = f'M {x1:.2f} {y1:.2f} A {r} {r} 0 {large} 1 {x2:.2f} {y2:.2f}'
            line_cap = "butt" if monthly is not None else "round"
            parts.append(f'<path d="{arc}" fill="none" stroke="{color}" stroke-opacity="0.08" '
                         f'stroke-width="8" stroke-linecap="{line_cap}"/>')
            parts.append(f'<path d="{arc}" fill="none" stroke="{color}" stroke-opacity="0.96" '
                         f'stroke-width="5" stroke-linecap="{line_cap}"/>')
            if monthly is not None:
                markers.append((segment_end, segment_ratio, color))
        else:
            end_x = cx + math.cos(used_end) * r
            end_y = cy + math.sin(used_end) * r
            parts.append(f'<circle cx="{end_x:.2f}" cy="{end_y:.2f}" r="4.5" '
                         f'fill="{BLUE}" fill-opacity="0.16"/>')
            parts.append(f'<circle cx="{end_x:.2f}" cy="{end_y:.2f}" r="2.4" fill="{BLUE}"/>')
    pointer_end = -math.pi / 2 + math.tau * elapsed if elapsed is not None else used_end
    dx, dy = math.cos(pointer_end), math.sin(pointer_end)
    px, py = -dy, dx
    tip, base_half, tip_half = r - 7, 3.4, 1.2
    bx, by = cx - dx * 5, cy - dy * 5
    pts = [
        (bx + px * base_half, by + py * base_half),
        (cx + dx * tip + px * tip_half, cy + dy * tip + py * tip_half),
        (cx + dx * tip - px * tip_half, cy + dy * tip - py * tip_half),
        (bx - px * base_half, by - py * base_half),
    ]
    path = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    outline = "rgba(9,11,17,0.82)"
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="8" fill="{needle}" fill-opacity="0.14"/>')
    parts.append(f'<polygon points="{path}" fill="{needle}" stroke="{outline}" '
                 f'stroke-width="1.6" stroke-linejoin="round"/>')
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="5.8" fill="{outline}"/>')
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="4.6" fill="{needle}"/>')
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="2.1" fill="rgba(240,240,241,0.88)"/>')
    for angle, segment_ratio, color in markers:
        dx, dy = math.cos(angle), math.sin(angle)
        px, py = -dy, dx
        x1, y1 = cx + dx * (r - 3), cy + dy * (r - 3)
        x2, y2 = cx + dx * (r + 4), cy + dy * (r + 4)
        parts.append(f'<line x1="{x1:.2f}" y1="{y1:.2f}" x2="{x2:.2f}" y2="{y2:.2f}" '
                     f'stroke="rgba(9,11,17,0.92)" stroke-width="5" stroke-linecap="round"/>')
        parts.append(f'<line x1="{x1:.2f}" y1="{y1:.2f}" x2="{x2:.2f}" y2="{y2:.2f}" '
                     f'stroke="{color}" stroke-width="3" stroke-linecap="round"/>')
        content = f"{round(segment_ratio * 100)}%"
        font_size = max(8, min(10, r * 0.34))
        label_width = len(content) * font_size * 0.6
        clearance = abs(dx) * label_width / 2 + abs(dy) * font_size / 2
        label_distance = r + 4 + clearance
        label_x = cx + dx * label_distance - px * 7
        label_y = cy + dy * label_distance - py * 7 + font_size / 2
        half_width = size / 2 + (16 if monthly is not None else 0)
        half_height = size / 2 + 8
        label_x = max(cx - half_width + label_width / 2 + 2,
                      min(cx + half_width - label_width / 2 - 2, label_x))
        label_y = max(cy - half_height + font_size + 1,
                      min(cy + half_height - 2, label_y))
        parts.append(text(label_x, label_y, content, font_size, color, MONO, "700", "middle"))
    parts.append('</g>')
    return "\n".join(parts)


def whale(x, y, phase=0.0):
    lift = 0
    if 0.08 <= phase < 0.16:
        lift = -round(smooth_step((phase - 0.08) / 0.08))
    elif 0.16 <= phase < 0.52:
        progress = (phase - 0.16) / 0.36
        lift = round(-1 + (WHALE_JUMP + 1) * 4 * progress * (1 - progress))
    elif 0.52 <= phase < 0.60:
        lift = -round(1 - smooth_step((phase - 0.52) / 0.08))
    root = ET.parse(WHALE_ASSET).getroot()
    rects = []
    for rect in root.iter():
        if not rect.tag.endswith('rect'):
            continue
        rects.append(
            f'<rect x="{rect.attrib["x"]}" y="{rect.attrib["y"]}" '
            f'width="{rect.attrib["width"]}" height="{rect.attrib["height"]}"/>')
    return (f'<g transform="translate({x:.2f},{y + lift:.2f})" fill="{WHALE}" '
            f'shape-rendering="crispEdges">{"".join(rects)}</g>')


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


def build(phase=0.0, dialog_open=False):
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="900" height="480" '
             'viewBox="0 0 900 480">']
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
    parts.append('<rect width="900" height="480" fill="url(#bg)"/>')
    parts.append('<rect width="900" height="480" fill="url(#glowbg)"/>')

    card_x, card_y = (900 - CARD_W) // 2, 32
    parts.append(f'<rect x="{card_x}" y="{card_y}" width="{CARD_W}" height="{CARD_H}" '
                 f'rx="16" fill="rgba(20,21,23,0.88)"/>')

    content_x, content_y = card_x + PAD, card_y + PAD
    content_h = CARD_H - 2 * PAD

    for index, (name, status) in enumerate([
            ("Kimi Code", "13:47"), ("DeepSeek", "13:47")]):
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
            dial_size = DIAL
            dial_block = dial_size + 2 + 30 + 2 + 22 + 2 + 15
            parts.append(kimi_blob(inner_x, cloud_y, phase))
            dial_top = cloud_y + max(0, (cloud_h - dial_block) / 2 + 6)
            for i, (ratio, left, needle, reset, glow) in enumerate([
                    (0.42, 0.58, NEEDLE_AMBER, "1/1 00:00", "glow-amber"),
                    (0.64, 0.42, NEEDLE_TEAL, "12/23 18:00", "glow-teal")]):
                cx = inner_x + i * col_w + col_w / 2
                monthly = 0.17 if i == 0 else None
                parts.append(dial(cx, dial_top + dial_size / 2, ratio, left, needle,
                                  dial_size, monthly))
                caption = "月度已用 " if i == 0 else "5H已用 "
                parts.append(
                    f'<text x="{cx:.1f}" y="{dial_top + dial_size + 26:.1f}" text-anchor="middle" '
                    f'filter="url(#glow-blue)">'
                    f'<tspan font-family="{SANS}" font-size="11" fill="rgba(74,144,255,0.62)">{caption}</tspan>'
                    f'<tspan font-family="{MONO}" font-size="24" font-weight="700" fill="{BLUE}">'
                    f'{round(ratio * 100)}%</tspan></text>')
                needle_rgba = "250,176,84" if i == 0 else "79,209,197"
                parts.append(
                    f'<text x="{cx:.1f}" y="{dial_top + dial_size + 48:.1f}" text-anchor="middle" '
                    f'filter="url(#{glow})">'
                    f'<tspan font-family="{SANS}" font-size="11" fill="rgba({needle_rgba},0.62)">时间余 </tspan>'
                    f'<tspan font-family="{MONO}" font-size="16" font-weight="700" fill="{needle}">'
                    f'{round(left * 100)}%</tspan></text>')
                parts.append(text(cx, dial_top + dial_size + 70, f"{reset} 重置", 9,
                                  "rgba(240,240,241,0.55)", MONO, "400", "middle"))
        elif index == 1:
            pad_x, pad_y = 9, 7
            parts.append(whale(inner_x, cloud_y, phase))
            pill_x = inner_x + 44 + 8
            pill_y = cloud_y + (LOGO_H - 14) / 2
            parts.append(f'<rect x="{pill_x}" y="{pill_y}" '
                         f'width="36" height="14" rx="6" fill="none" '
                         f'stroke="rgba(120,170,255,0.5)"/>')
            parts.append(text(pill_x + 18, pill_y + 10.5, "CNY",
                              9, "rgba(150,190,255,0.95)", MONO, "700", "middle"))
            ledger_y = cloud_y + LOGO_H + 2
            ledger_h = cloud_h - LOGO_H - 2
            parts.append(f'<rect x="{inner_x}" y="{ledger_y}" width="{inner_w}" height="{ledger_h}" '
                         f'rx="10" fill="rgba(255,255,255,0.03)"/>')
            rows_top = ledger_y + pad_y
            row_h = (ledger_h - pad_y * 2) / 3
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

    todo_y = card_y + CARD_H + 8
    parts.append(f'<rect x="{card_x}" y="{todo_y}" width="{CARD_W}" height="{TODO_H}" '
                 f'rx="16" fill="rgba(20,21,23,0.88)"/>')
    count_x, count_y, count_w = card_x + 10, todo_y + 8, 72
    parts.append(f'<rect x="{count_x}" y="{count_y}" width="{count_w}" height="134" rx="10" '
                 f'fill="rgba(74,144,255,0.055)"/>')
    parts.append(text(count_x + count_w / 2 - 4, todo_y + 71, "2", 32, BLUE, MONO, "700", "middle", "glow-blue"))
    parts.append(text(count_x + count_w / 2 + 11, todo_y + 75, "项", 9,
                      "rgba(110,168,255,0.76)", SANS, "600", "middle"))
    parts.append(text(count_x + count_w / 2, todo_y + 104, "待办", 11,
                      "rgba(110,168,255,0.72)", SANS, "600", "middle"))
    main_x = count_x + count_w + 12 + 8
    main_w = card_x + CARD_W - 10 - main_x
    list_w = main_w - 42
    parts.append(f'<rect x="{main_x}" y="{todo_y + 8}" width="{list_w}" height="134" rx="8" '
                 f'fill="rgba(255,255,255,0.025)"/>')
    add_x = main_x + main_w - 26
    parts.append(f'<rect x="{add_x:.1f}" y="{todo_y + 8}" width="26" height="26" rx="8" '
                 f'fill="rgba(74,144,255,0.16)" stroke="rgba(74,144,255,0.30)"/>')
    parts.append(text(add_x + 13, todo_y + 27, "+", 18, "#8db8ff", MONO, "600", "middle"))
    for button_y, content in [(todo_y + 40, "×"), (todo_y + 72, "↻")]:
        parts.append(f'<rect x="{add_x:.1f}" y="{button_y}" width="26" height="26" rx="8" '
                     f'fill="rgba(74,144,255,0.16)" stroke="rgba(74,144,255,0.30)"/>')
        parts.append(text(add_x + 13, button_y + 19, content, 18, "#8db8ff", MONO, "600", "middle"))
    for index, (content, completed) in enumerate([
            ("在办公助手内添加 API 用量仪表、签名…", False),
            ("调优显示界面、测试文件记录路径", True),
            ("整理下周组会汇报与实验数据", False)]):
        row_y = todo_y + 8 + index * 28
        check_y = row_y + 5
        parts.append(f'<rect x="{main_x}" y="{row_y}" width="{list_w}" height="28" rx="6" '
                     f'fill="rgba(255,255,255,0.025)"/>')
        parts.append(f'<clipPath id="todo-row-{index}"><rect x="{main_x}" y="{row_y}" '
                     f'width="{list_w}" height="28" rx="6"/></clipPath>')
        parts.append(f'<g clip-path="url(#todo-row-{index})">')
        parts.append(f'<rect x="{main_x + 4}" y="{check_y}" width="18" height="18" rx="5" '
                     f'fill="{BLUE if completed else "rgba(255,255,255,0.025)"}" '
                     f'stroke="{BLUE if completed else "rgba(110,168,255,0.45)"}"/>')
        if completed:
            parts.append(text(main_x + 13, check_y + 14, "✓", 13, "#f4f8ff", MONO, "700", "middle"))
        color = "rgba(240,240,241,0.38)" if completed else "rgba(240,240,241,0.88)"
        parts.append(text(main_x + 32, row_y + 19, content, 14, color, SANS))
        if completed:
            parts.append(f'<line x1="{main_x + 32}" y1="{row_y + 14}" x2="{main_x + 196}" '
                         f'y2="{row_y + 14}" stroke="rgba(240,240,241,0.30)"/>')
        parts.append('</g>')
    if dialog_open:
        dialog_x = max(10, min(900 - 370, add_x + 26 - 360))
        dialog_y = todo_y + 42
        parts.append(f'<rect x="{dialog_x}" y="{dialog_y}" width="360" height="150" rx="14" '
                     f'fill="rgba(24,25,28,0.96)" stroke="rgba(255,255,255,0.08)"/>')
        parts.append(text(dialog_x + 16, dialog_y + 29, "添加待办", 14,
                          "rgba(240,240,241,0.92)", SANS, "650"))
        parts.append(f'<rect x="{dialog_x + 16}" y="{dialog_y + 44}" width="328" height="34" rx="7" '
                     f'fill="rgba(255,255,255,0.045)" stroke="rgba(74,144,255,0.55)"/>')
        parts.append(text(dialog_x + 25, dialog_y + 66, "输入待办内容", 13,
                          "rgba(240,240,241,0.42)", SANS))
        button_y = dialog_y + 92
        parts.append(f'<rect x="{dialog_x + 16}" y="{button_y}" width="160" height="32" rx="8" '
                     f'fill="rgba(255,255,255,0.045)" stroke="rgba(255,255,255,0.08)"/>')
        parts.append(text(dialog_x + 96, button_y + 21, "取消", 13,
                          "rgba(240,240,241,0.78)", SANS, "600", "middle"))
        parts.append(f'<rect x="{dialog_x + 184}" y="{button_y}" width="160" height="32" rx="8" '
                     f'fill="rgba(74,144,255,0.22)" stroke="rgba(74,144,255,0.42)"/>')
        parts.append(text(dialog_x + 264, button_y + 21, "添加", 13,
                          "#d9e8ff", SANS, "600", "middle"))

    parts.append('</svg>')
    return "\n".join(parts)


def main():
    svg_path = OUT / "preview.svg"
    dialog_path = OUT / "preview-dialog.svg"
    svg_path.write_text(build(), encoding="utf-8")
    dialog_path.write_text(build(dialog_open=True), encoding="utf-8")
    print(svg_path)
    print(dialog_path)


if __name__ == "__main__":
    main()

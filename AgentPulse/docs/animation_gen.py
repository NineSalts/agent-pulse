#!/usr/bin/env python3
"""Render looping GIF previews for the animated mascots."""

import subprocess
import tempfile
from pathlib import Path

import preview_gen

OUT = Path(__file__).resolve().parent
FRAMES = 100         # 4 s loop at 40 ms per frame, matching LOGO_CYCLE_MS
DELAY = 4            # ImageMagick delay in 1/100 s


def render_card(tmp):
    for index in range(FRAMES):
        phase = index / FRAMES
        svg_path = tmp / f"card_{index:03d}.svg"
        png_path = tmp / f"card_{index:03d}.png"
        svg = preview_gen.build(phase)
        # A solid backdrop avoids GIF palette banding in the soft radial glow.
        svg = svg.replace('<rect width="900" height="480" fill="url(#bg)"/>',
                          '<rect width="900" height="480" fill="#141720"/>')
        svg = svg.replace('<rect width="900" height="480" fill="url(#glowbg)"/>', '')
        svg_path.write_text(svg, encoding="utf-8")
        subprocess.run(["rsvg-convert", "-z", "2", str(svg_path), "-o", str(png_path)],
                       check=True)
    card_x = (900 - preview_gen.CARD_W) // 2
    crop = (f"{(preview_gen.CARD_W + 48) * 2}x"
            f"{(preview_gen.CARD_H + preview_gen.TODO_H + 40) * 2}+"
            f"{(card_x - 24) * 2}+40")
    subprocess.run([
        "magick", "-delay", str(DELAY), "-loop", "0", str(tmp / "card_*.png"),
        "-crop", crop, "+repage", "+dither", "-layers", "Optimize",
        str(OUT / "preview-animation.gif"),
    ], check=True)


def logo_sheet(phase):
    blob = preview_gen.kimi_blob(0, 0, phase)
    whale = preview_gen.whale(0, 0, phase)
    return "\n".join([
        '<svg xmlns="http://www.w3.org/2000/svg" width="520" height="180" '
        'viewBox="0 0 520 180">',
        '<defs>',
        '  <radialGradient id="blob-halo" cx="0.5" cy="0.5" r="0.5">',
        '    <stop offset="0.79" stop-color="rgba(74,144,255,0.16)"/>',
        '    <stop offset="1" stop-color="rgba(74,144,255,0)"/>',
        '  </radialGradient>',
        '</defs>',
        '<rect width="520" height="180" rx="14" fill="#141518"/>',
        f'<g transform="translate(64,38) scale(3)">{blob}</g>',
        f'<g transform="translate(300,38) scale(3)">{whale}</g>',
        '<text x="64" y="28" font-family="sans-serif" font-size="14" '
        'font-weight="600" fill="#f0f0f1">Kimi</text>',
        '<text x="300" y="28" font-family="sans-serif" font-size="14" '
        'font-weight="600" fill="#f0f0f1">DeepSeek</text>',
        '</svg>',
    ])


def render_logos(tmp):
    for index in range(FRAMES):
        phase = index / FRAMES
        svg_path = tmp / f"logo_{index:03d}.svg"
        png_path = tmp / f"logo_{index:03d}.png"
        svg_path.write_text(logo_sheet(phase), encoding="utf-8")
        subprocess.run(["rsvg-convert", "-z", "2", str(svg_path), "-o", str(png_path)],
                       check=True)
    subprocess.run([
        "magick", "-delay", str(DELAY), "-loop", "0", str(tmp / "logo_*.png"),
        "+dither", "-layers", "Optimize", str(OUT / "logos-animation.gif"),
    ], check=True)


def main():
    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory)
        render_card(tmp)
        render_logos(tmp)
    print(OUT / "preview-animation.gif")
    print(OUT / "logos-animation.gif")


if __name__ == "__main__":
    main()

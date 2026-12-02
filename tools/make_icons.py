"""Rebuild Puzzle Lab's flat grid icons: python tools/make_icons.py."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / 'icons'
OUT.mkdir(exist_ok=True)


def render(size, maskable=False):
    scale = size * 4
    image = Image.new('RGB', (scale, scale), '#ECEAE6')
    draw = ImageDraw.Draw(image)
    # Maskable corners sit inside the central 80%-diameter safe circle.
    margin = .23 if maskable else .19
    gap = .045
    cell = (1 - 2 * margin - 2 * gap) / 3
    for row in range(3):
        for col in range(3):
            x, y = margin + col * (cell + gap), margin + row * (cell + gap)
            draw.rounded_rectangle((x * scale, y * scale, (x + cell) * scale,
                                    (y + cell) * scale), radius=.025 * scale, fill='#111111')
    return image.resize((size, size), Image.Resampling.LANCZOS)


for name, size, maskable in [('icon-192.png', 192, False), ('icon-512.png', 512, False),
                             ('icon-maskable-512.png', 512, True),
                             ('apple-touch-icon.png', 180, False), ('favicon-32.png', 32, False)]:
    render(size, maskable).save(OUT / name)

rects = ''.join(f'<rect x="{19 + col * (53 / 3 + 4.5):.4f}" '
                f'y="{19 + row * (53 / 3 + 4.5):.4f}" width="17.6667" '
                'height="17.6667" rx="2.5"/>' for row in range(3) for col in range(3))
(OUT / 'favicon.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
                               '<path fill="#ECEAE6" d="M0 0h100v100H0z"/>'
                               f'<g fill="#111">{rects}</g></svg>\n', encoding='utf-8')

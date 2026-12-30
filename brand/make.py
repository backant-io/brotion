#!/usr/bin/env python3
"""Make every icon file from brand.json and the fonts. Needs Pillow and fontTools; the .icns file needs macOS.

    python3 brand/make.py              icons
    python3 brand/make.py --wordmark   also write wordmark.svg from the company name. It replaces the file.
"""
import json, pathlib, shutil, subprocess, sys, tempfile
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFont

HERE = pathlib.Path(__file__).parent
CFG = json.loads((HERE / 'brand.json').read_text())
OUT = HERE / 'out'
FG, BG = CFG['icon']['color'], CFG['icon']['background']
LETTER = CFG['icon']['letter']
S = 1024


def font(size):
    f = ImageFont.truetype(HERE / CFG['icon']['font'], size)
    f.set_variation_by_axes([CFG['icon']['weight']])
    return f


def letter(img, height):
    """Put the letter in the exact middle of the picture."""
    f = font(1000)
    l, t, r, b = f.getbbox(LETTER)
    f = font(round(1000 * height / (b - t)))
    l, t, r, b = f.getbbox(LETTER)
    d = ImageDraw.Draw(img)
    d.text(((img.width - (r - l)) / 2 - l, (img.height - (b - t)) / 2 - t), LETTER, font=f, fill=FG)


def icon(inset, radius, height):
    k = 4                                        # draw large, then make small: smooth edges
    big = Image.new('RGBA', (S * k, S * k), (0, 0, 0, 0))
    ImageDraw.Draw(big).rounded_rectangle([v * k for v in (inset, inset, S - inset, S - inset)], radius * k, fill=BG)
    letter(big, height * k)
    return big.resize((S, S), Image.LANCZOS)


def mark_svg():
    """The letter as one path in a 24 x 24 box, in the text colour of the page."""
    f = instantiateVariableFont(TTFont(HERE / CFG['icon']['font']), {'wght': CFG['icon']['weight']})
    gs, name = f.getGlyphSet(), f.getBestCmap()[ord(LETTER)]
    pen, box = SVGPathPen(gs, lambda v: f'{v:g}'), BoundsPen(gs)
    gs[name].draw(pen), gs[name].draw(box)
    x0, y0, x1, y1 = box.bounds
    k = 18 / (y1 - y0)
    tx, ty = 12 - k * (x0 + x1) / 2, 12 + k * (y0 + y1) / 2
    return {'d': pen.getCommands(), 'transform': f'matrix({k:.5f} 0 0 {-k:.5f} {tx:.3f} {ty:.3f})'}


def wordmark():
    """The company name as one path, for people who have no logo yet."""
    f = instantiateVariableFont(TTFont(HERE / CFG['icon']['font']), {'wght': CFG['icon']['weight']})
    gs, cmap, x, d = f.getGlyphSet(), f.getBestCmap(), 0, []
    for c in CFG['company']:
        pen = SVGPathPen(gs, lambda v: f'{v:g}')
        gs[cmap[ord(c)]].draw(TransformPen(pen, (1, 0, 0, 1, x, 0)))
        d.append(pen.getCommands())
        x += gs[cmap[ord(c)]].width
    up, down = f['hhea'].ascent, -f['hhea'].descent
    name = CFG['company'].replace('&', '&amp;').replace('"', '&quot;')
    (HERE / 'wordmark.svg').write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {x:g} {up + down:g}" role="img" aria-label="{name}">'
        f'<path fill="currentColor" transform="matrix(1 0 0 -1 0 {up:g})" d="{"".join(d)}"/></svg>\n')


def word_png():
    """The company name for emails, for people who have no logo yet. With a logo: put your own picture, 420 wide, into out/word.png."""
    f = font(60)
    l, t, r, b = f.getbbox(CFG['company'])
    im = Image.new('RGBA', (r - l, b - t), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((-l, -t), CFG['company'], font=f, fill=BG)
    im.resize((420, round(420 * im.height / im.width)), Image.LANCZOS).save(OUT / 'word.png')


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir()
    web = icon(0, 200, 620)                      # web and Windows: the full square
    mac = icon(100, 185, 500)                    # macOS: 824 px in a 1024 px picture
    for n in (32, 36, 48, 72, 96, 144, 192):
        web.resize((n, n), Image.LANCZOS).save(OUT / f'favicon-{n}.png')
    full = Image.new('RGBA', (S, S), BG)
    letter(full, 560)
    full.resize((180, 180), Image.LANCZOS).save(OUT / 'apple-touch-icon.png')
    full.convert('RGB').save(OUT / 'phone-icon.png')  # the phone makes the round corners itself
    web.save(OUT / 'icon.ico', sizes=[(n, n) for n in (16, 32, 48, 64, 128, 256)])
    web.save(OUT / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
    mac.save(OUT / 'icon.png')
    mac.resize((512, 512), Image.LANCZOS).save(OUT / 'icon_512x512.png')
    mac.resize((64, 64), Image.LANCZOS).save(OUT / 'icon_64x64.png')
    (OUT / 'mark.json').write_text(json.dumps(mark_svg()))
    if shutil.which('iconutil'):
        with tempfile.TemporaryDirectory() as t:
            s = pathlib.Path(t) / 'i.iconset'
            s.mkdir()
            for n in (16, 32, 128, 256, 512):
                mac.resize((n, n), Image.LANCZOS).save(s / f'icon_{n}x{n}.png')
                mac.resize((2 * n, 2 * n), Image.LANCZOS).save(s / f'icon_{n}x{n}@2x.png')
            subprocess.run(['iconutil', '-c', 'icns', '-o', OUT / 'icon.icns', s], check=True)
    # Menu bar: macOS colours a black picture with transparency by itself
    tray = Image.new('L', (256, 256), 0)
    f = font(280)
    l, t, r, b = f.getbbox(LETTER)
    ImageDraw.Draw(tray).text(((256 - r - l) / 2, (256 - b - t) / 2), LETTER, font=f, fill=255)
    black = Image.new('RGBA', (256, 256), (0, 0, 0, 255))
    black.putalpha(tray)
    black.resize((64, 64), Image.LANCZOS).save(OUT / 'tray-icon.png')


if __name__ == '__main__':
    main()
    if '--wordmark' in sys.argv:
        wordmark()
        word_png()

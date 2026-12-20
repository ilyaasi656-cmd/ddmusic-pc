# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw, ImageFilter
import os

def make(size):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # rounded dark background
    r = int(size * 0.22)
    d.rounded_rectangle((0, 0, size-1, size-1), radius=r, fill=(13, 13, 15, 255))
    # ambient glows
    glow = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((int(size*0.05), int(size*0.05), int(size*0.95), int(size*0.95)), fill=(255, 65, 54, 70))
    glow = glow.filter(ImageFilter.GaussianBlur(size*0.18))
    img = Image.alpha_composite(img, glow)
    d = ImageDraw.Draw(img)
    # equalizer bars forming a "D" silhouette
    cx, cy = size//2, size//2
    bars = 9
    bw = max(2, size // 16)
    gap = max(2, size // 24)
    total_w = bars * bw + (bars-1) * gap
    x0 = (size - total_w)//2
    heights = [0.22, 0.38, 0.55, 0.72, 0.88, 0.72, 0.55, 0.38, 0.22]
    # make middle taller and shape like D (right side tall)
    heights = [0.28, 0.42, 0.58, 0.74, 0.9, 0.9, 0.74, 0.58, 0.42]
    for i, h in enumerate(heights):
        x = x0 + i*(bw+gap)
        bh = int(size * h * 0.55)
        y1 = cy + bh//2
        y0 = cy - bh//2
        # gradient color per bar
        t = i / (bars-1)
        # orange -> red
        rr = int(255)
        gg = int(138 - 100*t)
        bb = int(42 - 30*t)
        d.rounded_rectangle((x, y0, x+bw, y1), radius=bw//2, fill=(rr, gg, bb, 255))
    # subtle highlight
    hl = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hl)
    hd.ellipse((int(size*0.2), int(size*0.1), int(size*0.8), int(size*0.45)), fill=(255, 255, 255, 40))
    hl = hl.filter(ImageFilter.GaussianBlur(size*0.08))
    img = Image.alpha_composite(img, hl)
    return img

base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
assets = os.path.join(base, 'assets')
img256 = make(256)
img256.save(os.path.join(assets, 'icon-256.png'))
img64 = make(64)
img64.save(os.path.join(assets, 'icon-64.png'))
img256.save(os.path.join(assets, 'icon.png'))
# ico with multiple sizes
ico = make(256)
ico.save(os.path.join(assets, 'icon.ico'), format='ICO', sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
print('done')

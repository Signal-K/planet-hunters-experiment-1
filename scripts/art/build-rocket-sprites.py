#!/usr/bin/env python3
"""Build the shared upper-stage cutout and eight-frame launch exhaust atlas.

The attachment point in each 32x96 exhaust cell is (16, 0). Keep transparent
padding around the stage so its centre and foot remain stable between scenes.
Requires Pillow; generated PNGs are committed and need no runtime dependency.
"""
from pathlib import Path
from math import sin, pi
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[2]
out = root / 'web/public/art/rocket'
out.mkdir(parents=True, exist_ok=True)
source = Image.open(root / 'web/public/art/scenes/launchpad/launchpad-rocket-multistage.png').convert('RGBA')
mask = Image.new('L', source.size)
ImageDraw.Draw(mask).polygon([(67,1),(79,1),(82,36),(96,77),(101,82),(101,123),(95,132),(94,164),(47,164),(48,132),(44,123),(44,82),(49,77),(62,36),(63,4)], fill=255)
stage = source.copy()
stage.putalpha(Image.composite(source.getchannel('A'), Image.new('L', source.size), mask))
stage.crop((44, 0, 102, 164)).save(out / 'upper-stage.png', optimize=True)

# Draw at 3x resolution and downsample. Frames share the exact same nozzle
# origin; only the body and tip vary, preventing the exhaust from drifting.
S, W, H, N = 3, 32, 96, 8
atlas = Image.new('RGBA', (W*N*S, H*S))
for i in range(N):
    frame = Image.new('RGBA', (W*S, H*S))
    d = ImageDraw.Draw(frame)
    phase = 2*pi*i/N
    def layer(width, length, color, phase_shift=0):
        points = [(16-width/2, 0)]
        for j in range(1, 13):
            u=j/12
            taper=(1-u)**0.7
            wave=sin(phase + phase_shift + u*11)*u*1.4
            points.append((16+width/2*taper+wave, length*u))
        for j in range(12, 0, -1):
            u=j/12
            taper=(1-u)**0.7
            wave=sin(phase + phase_shift + u*11)*u*1.4
            points.append((16-width/2*taper+wave, length*u))
        points.append((16-width/2, 0))
        d.polygon([(round(x*S), round(y*S)) for x,y in points], fill=color)
    variation=sin(phase)*3
    layer(26, 86+variation, (220,70,29,185))
    layer(21, 74+variation, (255,137,38,245), 0.5)
    layer(14, 57+variation, (255,213,83,255), 1)
    layer(7, 31+variation, (255,250,215,255), 1.5)
    atlas.alpha_composite(frame, (i*W*S, 0))
atlas.resize((W*N,H), Image.Resampling.LANCZOS).save(out / 'launch-exhaust.png', optimize=True)

"""Packs the frames from film.cpp into the sheets that the page plays.

Usage: pack.py <framedir> <outdir>. Needs numpy and Pillow.
"""
import json
import sys

import numpy as np
from PIL import Image

COLUMNS = 8
FRAMES = 64
FPS = 24
FLOW_TILE = 128  # pixels: the flow is smooth, so it can be small
QUALITY = 90

source, out = sys.argv[1:3]


def frame(kind, i):
    return Image.open(f'{source}/{kind}-{i:03}.ppm')


def sheet(kind, tile):
    side = Image.new('RGB', (tile * COLUMNS, tile * (FRAMES // COLUMNS)))
    for i in range(FRAMES):
        im = frame(kind, i)
        if im.width != tile:
            im = im.resize((tile, tile), Image.Resampling.BOX)
        side.paste(im, (i % COLUMNS * tile, i // COLUMNS * tile))
    return side


tile = frame('fire', 0).width
# Full colour detail: the channels of the smoke sheet are not a picture.
sheet('fire', tile).save(f'{out}/fire.jpg', quality=QUALITY, subsampling=0)
sheet('smoke', tile).save(f'{out}/smoke.jpg', quality=QUALITY, subsampling=0)
sheet('flow', FLOW_TILE).save(f'{out}/flow.png')

# How much light each frame throws on the things round it, for a lamp in the scene.
light = []
for i in range(FRAMES):
    c = np.minimum((np.asarray(frame('fire', i), np.float32) / 255) ** 2, 0.985)
    light.append([round(float(v), 4) for v in (c / (1 - c)).mean(axis=(0, 1))])
with open(f'{out}/film.json', 'w') as f:
    json.dump({'columns': COLUMNS, 'frames': FRAMES, 'fps': FPS, 'flowRange': 0.06, 'light': light}, f)

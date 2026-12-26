"""
Her skin: the scanned man's, with his beard, his brows and his moles taken out.
python skin.py ../faces/real/skin.jpg skin.jpg        (numpy, pillow, opencv)
The credit in ../faces/real/CREDITS.txt goes with this picture too.
"""
import sys

import cv2
import numpy as np

SIZE = 2048
# Where the beard is in the picture (of 900): from ear to ear below the cheekbones, and the lip.
BEARD = [(262, 300), (308, 300), (350, 362), (378, 412), (392, 384), (420, 366), (450, 372), (480, 366), (508, 384), (524, 412), (552, 362), (592, 300), (640, 318), (630, 470), (560, 640), (450, 700), (340, 640), (272, 470)]
BROWS = [(318, 205), (448, 215), (580, 205), (580, 262), (505, 252), (450, 250), (395, 252), (318, 268)]
LIPS = ((450, 420), (56, 24))


def soft(points, blur, size):
    m = np.zeros((size, size), np.float32)
    cv2.fillPoly(m, [np.int32(np.array(points) * size / 900)], 1)
    return cv2.GaussianBlur(m, (0, 0), blur)


def spread(img, w):
    """Colours that flow into the places where `w` is 0, from all sides."""
    out, seen = np.zeros_like(img), np.zeros(w.shape, np.float32)
    for s in (12, 25, 50, 100):
        a = cv2.GaussianBlur(w, (0, 0), s)
        c = cv2.GaussianBlur(img * w[..., None], (0, 0), s) / np.maximum(a, 1e-4)[..., None]
        k = np.clip(a / 0.25, 0, 1) * (1 - seen)
        out += c * k[..., None]
        seen += k
    return out + c * (1 - seen)[..., None]


if __name__ == "__main__":
    img = cv2.resize(cv2.imread(sys.argv[1]), (SIZE, SIZE), interpolation=cv2.INTER_AREA).astype(np.float32)
    lips = np.zeros((SIZE, SIZE), np.float32)
    (cx, cy), (rx, ry) = LIPS
    k = SIZE / 900
    cv2.ellipse(lips, (int(cx * k), int(cy * k)), (int(rx * k), int(ry * k)), 0, 0, 360, 1, -1)
    lips = cv2.GaussianBlur(lips, (0, 0), 4)
    hairy = np.maximum(soft(BEARD, 14, SIZE), soft(BROWS, 6, SIZE)) * (1 - lips)
    base = cv2.GaussianBlur(img, (0, 0), 7)
    clean = spread(base, (1 - np.clip(hairy * 3, 0, 1)) * (1 - np.clip(lips * 3, 0, 1)))
    low = base * (1 - hairy[..., None]) + clean * hairy[..., None]
    # Fine detail stays. Under the beard it is mostly hair, so little of it, and nowhere dark dots.
    fine = img - base
    fine = np.clip(fine, -9, 12) * (1 - 0.72 * hairy[..., None])
    low = low * (1 - lips[..., None]) + base * lips[..., None]
    cv2.imwrite(sys.argv[2], np.clip(low + fine, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])

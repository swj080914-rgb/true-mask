"""GOLD MASK 그림(png)에서 가면이 두 개로 보이게 하던 가는 줄을 지우고, 도톰한 가면 하나로 만든다.

금색 가면 모양을 읽어서 테두리와 아래 두께를 한 덩어리로 다시 칠하고 안쪽 아래에 음영을 넣는다. 바깥은 배지 배경으로 메운다.
원본(두 겹) 그림에 한 번만 쓰는 스크립트다. 실행: python3 design/fix-gold-mask.py   (opencv-python-headless, scipy 필요)
"""
import os
import cv2
import numpy as np
from scipy import ndimage as nd

A = os.path.join(os.path.dirname(__file__), '..', 'app', 'assets')
RING = 8.5            # 테두리 두께(px)
DEPTH = 11            # 아래로 도톰한 두께(px)
SHADE = 10            # 가면 안쪽 아래 음영(px)
Y0, Y1, X0, X1 = 60, 325, 140, 490   # 배지 안에서 가면이 있는 자리
OX, OY, IW, IH = 161, 71, 308, 230   # gold-mask-icon.png 가 배지에서 잘린 자리

read = lambda f: cv2.imread(os.path.join(A, f), cv2.IMREAD_UNCHANGED)
write = lambda f, im: cv2.imwrite(os.path.join(A, f), im, [cv2.IMWRITE_PNG_COMPRESSION, 9])

on = read('gold-mask.png')
bright = np.zeros(on.shape[:2], bool)
bright[Y0:Y1, X0:X1] = on[Y0:Y1, X0:X1, 2] > 150
bright = nd.binary_opening(bright, iterations=1)   # 가는 줄은 여기서 빠진다
lab, n = nd.label(bright)
sizes = nd.sum(bright, lab, range(1, n + 1))
gold = np.isin(lab, [i + 1 for i, v in enumerate(sizes) if v > 60])
solid = nd.binary_fill_holes(nd.binary_closing(gold, iterations=6))
dist = nd.distance_transform_edt(~solid)
dist = nd.gaussian_filter(dist, 0.8)
y = np.arange(on.shape[0])[:, None]
width = np.interp(y, [112, 118], [3, RING])         # 왕관 둘레는 얇게
cover = np.clip(width + 0.5 - dist, 0, 1)          # 새 테두리 안쪽 = 1 (가장자리는 부드럽게)
base = cover.copy()
for d in range(1, DEPTH + 1):                      # 아래로 밀어 두께를 만든다
    down = np.roll(base, d, axis=0)
    down[:125] = 0
    cover = np.maximum(cover, down)
up = np.roll(nd.gaussian_filter(solid.astype(float), 0.7), -SHADE, axis=0)
shade = np.clip(1 - up, 0, 1) * np.clip((y - 175) / 60, 0, 1) * solid
lower = np.zeros_like(gold); lower[215:] = True

for suffix in ('', '-off'):
    im = read(f'gold-mask{suffix}.png')
    bgr = im[..., :3]
    # 1) 가면 바깥(옛 테두리와 그림자)을 배경으로 메운다
    bg = cv2.inpaint(bgr, ((dist < 36) & (y < 322)).astype(np.uint8), 5, cv2.INPAINT_TELEA)
    # 2) 아래쪽 테두리는 한 가지 색으로 다시 칠한다 (가는 줄 제거)
    sel = (dist > 3) & (dist < 7) & ~lower
    color = np.median(bgr[sel], axis=0)
    art = bgr.astype(float)
    k = np.clip(nd.distance_transform_edt(~gold) - 1.5, 0, 1)[..., None] * (dist > 0)[..., None]
    art *= 1 - shade[..., None] * np.array([0.42, 0.24, 0.12] if not suffix else [0.24] * 3)
    fade = np.clip((np.arange(im.shape[0]) - 150) / 60, 0, 1)[:, None, None]
    art = art * (1 - k * fade) + color * (k * fade)
    c = np.maximum(cover, y < 112)[..., None]      # 배지에서 왕관 위쪽은 원본 그대로
    im[..., :3] = np.clip(art * c + bg * (1 - c), 0, 255).round()
    write(f'gold-mask{suffix}.png', im)
    # 3) 아이콘: 같은 가면만 투명 배경으로. 아래가 얇아진 만큼 가운데로 옮긴다
    a = np.zeros((IH, IW, 4), np.uint8)
    rows = np.where(cover[:, OX:OX + IW].max(1) > 0)[0]
    top = int(round((rows[0] + rows[-1] + 1) / 2 - IH / 2))
    a[..., :3] = np.clip(art[top:top + IH, OX:OX + IW], 0, 255).round()
    a[..., 3] = (cover[top:top + IH, OX:OX + IW] * 255).round()
    write(f'gold-mask-icon{suffix}.png', a)
    print(suffix or 'on', 'ring', color, 'icon rows', rows[0], rows[-1], 'top', top)

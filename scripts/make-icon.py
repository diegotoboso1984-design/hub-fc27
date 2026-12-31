#!/usr/bin/env python3
"""Icono del Hub FC 27: cuadrado oscuro morado estilo menú del juego, balón
blanco en el centro y acentos violeta/magenta (la gama del Hub)."""
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
size = 1024
scale = size / 108
img = Image.new('RGBA', (size, size), (13, 6, 24, 255))
d = ImageDraw.Draw(img)

def p(x, y):
    return (x * scale, y * scale)

def polygon(points, **kwargs):
    d.polygon([p(x, y) for x, y in points], **kwargs)

# Fondo con esquinas suaves y franjas geométricas en la gama del Hub.
d.rounded_rectangle((0, 0, size - 1, size - 1), radius=180, fill=(13, 6, 24, 255))
polygon([(0, 108), (0, 62), (46, 108)], fill=(42, 16, 82, 255))
polygon([(108, 0), (108, 40), (70, 0)], fill=(42, 16, 82, 255))
polygon([(0, 108), (30, 108), (0, 84)], fill=(124, 58, 237, 255))
polygon([(108, 0), (108, 26), (84, 0)], fill=(217, 70, 239, 255))

# Balón central.
d.ellipse((p(30, 30)[0], p(30, 30)[1], p(78, 78)[0], p(78, 78)[1]), fill=(255, 255, 255, 255))
polygon([(54, 45), (64, 52), (60, 63), (48, 63), (44, 52)], fill=(23, 10, 45, 255))
for a, b in [((54, 45), (54, 32)), ((64, 52), (76, 49)), ((60, 63), (66, 73)), ((48, 63), (42, 73)), ((44, 52), (32, 49))]:
    d.line([p(*a), p(*b)], fill=(23, 10, 45, 255), width=20)

# Barra inferior en degradado violeta -> magenta (la firma visual del Hub).
d.rounded_rectangle((p(24, 86)[0], p(86, 86)[1], p(84, 86)[0], p(91, 91)[1]), radius=22, fill=(168, 85, 247, 255))
d.rounded_rectangle((p(54, 86)[0], p(86, 86)[1], p(84, 86)[0], p(91, 91)[1]), radius=22, fill=(217, 70, 239, 255))

build = root / 'build'
build.mkdir(exist_ok=True)
img.save(build / 'icon.png')
img.save(build / 'icon.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print(build / 'icon.png', (build / 'icon.png').stat().st_size)
print(build / 'icon.ico', (build / 'icon.ico').stat().st_size)

#!/usr/bin/env python3
"""Make smaller copies of every photo for phones and small screens.

For each JPEG in media/<walk-slug>/, writes resized/<walk-slug>/<name>-<width>.jpg
at the widths below (only those smaller than the photo itself). build.mjs then adds a
srcset so each browser downloads the smallest copy that looks sharp on its screen.
Photos without copies still work: the page just uses the full-size photo.

Run after adding or changing photos:  python3 tools/resize_photos.py
(needs: pip install pillow). Copies that are already up to date are skipped.
"""
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
WIDTHS = (480, 800, 1200)  # keep in step with RESIZED_WIDTHS in build.mjs
QUALITY = 80

made = skipped = 0
for src in sorted((ROOT / 'media').rglob('*.jp*g')):
    rel = src.relative_to(ROOT / 'media')
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im).convert('RGB')
        for w in WIDTHS:
            if w >= im.width:
                continue
            out = ROOT / 'resized' / rel.parent / f'{src.stem}-{w}.jpg'
            if out.exists() and out.stat().st_mtime >= src.stat().st_mtime:
                skipped += 1
                continue
            out.parent.mkdir(parents=True, exist_ok=True)
            h = round(im.height * w / im.width)
            im.resize((w, h), Image.LANCZOS).save(out, 'JPEG', quality=QUALITY, optimize=True, progressive=True)
            made += 1
print(f'{made} copies made, {skipped} already up to date, in resized/')

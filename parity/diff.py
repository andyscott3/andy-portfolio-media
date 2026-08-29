import pathlib
import sys

from PIL import Image, ImageChops

ROOT = pathlib.Path(__file__).parent / "screens"
OUT = ROOT / "diffs"
OUT.mkdir(exist_ok=True)

rows = []

for mockup in sorted(ROOT.glob("*-mockup.png")):
    name = mockup.name[: -len("-mockup.png")]
    real = ROOT / f"{name}-real.png"
    if not real.exists():
        continue

    a = Image.open(mockup).convert("RGB")
    b = Image.open(real).convert("RGB")
    if a.size != b.size:
        b = b.resize(a.size)

    diff = ImageChops.difference(a, b)
    diff_rgb = diff.convert("RGB")
    highlighted = Image.new("RGB", a.size, (255, 255, 255))
    mask = diff.convert("L").point(lambda value: 255 if value > 24 else 0)
    highlighted.paste(a, (0, 0))
    highlighted.paste((255, 0, 255), (0, 0), mask)

    hist = diff.convert("L").histogram()
    changed = sum(hist[40:])
    total = a.size[0] * a.size[1]
    percent = 100.0 * changed / total if total else 0.0
    diff_file = OUT / f"{name}-diff.png"
    highlighted.save(diff_file)
    rows.append((name, f"{percent:.2f}", str(diff_file)))

print("name,changed_percent,diff_file")
for row in rows:
    print(",".join(row))

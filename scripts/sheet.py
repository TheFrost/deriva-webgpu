"""Contact sheet: sheet.py out.png cols width img..."""
import sys
from PIL import Image, ImageDraw
out, cols, w, *files = sys.argv[1:]; cols, w = int(cols), int(w)
ims = [Image.open(f).convert('RGB') for f in files]
ims = [i.resize((w, round(i.height*w/i.width)), Image.LANCZOS) for i in ims]
h = max(i.height for i in ims)
s = Image.new('RGB', (cols*w, -(-len(ims)//cols)*h))
d = ImageDraw.Draw(s)
for k, (i, f) in enumerate(zip(ims, files)):
    s.paste(i, (k%cols*w, k//cols*h)); d.text((k%cols*w+8, k//cols*h+6), '/'.join(f.split('/')[-2:]), fill=(255,220,90))
s.save(out)

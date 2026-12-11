from PIL import Image

for src, out in [
    ('src/assets/v5/fir-variant-a-raw.png', 'src/assets/v5/fir-alt-a.png'),
    ('src/assets/v5/fir-variant-b-raw.png', 'src/assets/v5/fir-alt-b.png'),
]:
    image = Image.open(src).convert('RGBA')
    bbox = image.getchannel('A').getbbox()
    pad = 8
    box = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
           min(image.width, bbox[2] + pad), min(image.height, bbox[3] + pad))
    crop = image.crop(box)
    crop = crop.resize((512, 768), Image.LANCZOS)
    crop.save(out)
    print(out, bbox, crop.size)

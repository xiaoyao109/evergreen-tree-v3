from PIL import Image, ImageEnhance, ImageOps

src = Image.open('src/assets/v5/fir-tuft-raw.png').convert('RGBA')
bbox = src.getchannel('A').getbbox()
pad = 10
box = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
       min(src.width, bbox[2] + pad), min(src.height, bbox[3] + pad))
crop = src.crop(box)
crop = crop.resize((720, 720), Image.LANCZOS)
crop.save('src/assets/v5/fir-tuft-a.png')

mirror = ImageOps.mirror(crop)
mirror = ImageEnhance.Brightness(mirror).enhance(0.82)
mirror.save('src/assets/v5/fir-tuft-b.png')
print(bbox, crop.size)

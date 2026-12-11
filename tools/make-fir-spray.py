from PIL import Image, ImageEnhance, ImageOps

src = Image.open('src/assets/v5/fir-tuft-raw.png').convert('RGBA')
# 从大簇里取出向上生长的一根主枝，保留短针叶和枝轴，作为可沿枝条平铺的卡片。
single = src.crop((612, 212, 948, 902))
bbox = single.getchannel('A').getbbox()
pad = 6
box = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
       min(single.width, bbox[2] + pad), min(single.height, bbox[3] + pad))
crop = single.crop(box)
crop = crop.resize((400, 800), Image.LANCZOS)
crop.save('src/assets/v5/fir-spray-a.png')

mirror = ImageOps.mirror(crop)
mirror = ImageEnhance.Brightness(mirror).enhance(0.86)
mirror.save('src/assets/v5/fir-spray-b.png')
print(bbox, crop.size)

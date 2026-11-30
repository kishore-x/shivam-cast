"""Screenshot pre-processing for OCR: upscale small captures (cubic) so glyphs reach ~25 px height.
Usage: python3 preprocess.py <in> <out> <factor>
Uses OpenCV when available, else Pillow. Exits 2 if neither is installed (caller then OCRs the original)."""
import sys

src, dst, factor = sys.argv[1], sys.argv[2], float(sys.argv[3])
try:
    import cv2
    img = cv2.imread(src, cv2.IMREAD_GRAYSCALE)
    img = cv2.resize(img, None, fx=factor, fy=factor, interpolation=cv2.INTER_CUBIC)
    cv2.imwrite(dst, img)
except ImportError:
    try:
        from PIL import Image
        im = Image.open(src).convert('L')
        im.resize((int(im.width * factor), int(im.height * factor)), Image.BICUBIC).save(dst)
    except ImportError:
        sys.exit(2)

"""Tạo bộ icon ngoài app (Android + iOS) từ một ảnh gốc.

Cách dùng (chạy ở gốc repository, cần Python + Pillow):
    python scripts/make-app-icon.py src/assets/noel/app-icon-noel.png   # đổi sang icon Noel
    python scripts/make-app-icon.py src/assets/logo.png                 # trả về icon gốc

Ảnh gốc: PNG vuông, nên ≥ 1024×1024, logo tròn với góc trong suốt (giống src/assets/logo.png).
Sau khi chạy phải build lại app (npm run android / npm run ios); icon không đổi khi chỉ reload JS.

Cách ghép giống bộ icon gốc:
- Android ic_launcher: ô vuông bo góc 20% nền đặc, logo chiếm 98%.
- Android ic_launcher_round: logo đầy khung, góc trong suốt.
- Android ic_launcher_foreground (icon thích ứng): logo chiếm 2/3 khung giữa (vùng an toàn), nền lấy từ
  @color/ic_launcher_background trong values/ic_launcher_background.xml.
- iOS: logo chiếm 96% trên nền đặc (App Store không nhận ảnh trong suốt; iOS tự bo góc).
"""

import argparse
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ANDROID_RES = Path('android/app/src/main/res')
IOS_ICONS = Path('ios/studyspace/Images.xcassets/AppIcon.appiconset')
BG_XML = ANDROID_RES / 'values/ic_launcher_background.xml'

# mật độ: (cỡ icon thường, cỡ foreground 108dp)
ANDROID = {'mdpi': (48, 108), 'hdpi': (72, 162), 'xhdpi': (96, 216), 'xxhdpi': (144, 324), 'xxxhdpi': (192, 432)}
IOS = [40, 58, 60, 80, 87, 120, 180, 1024]


def fit(img: Image.Image, size: int) -> Image.Image:
    return img.resize((size, size), Image.LANCZOS)


def on_background(img: Image.Image, size: int, scale: float, bg: tuple[int, int, int]) -> Image.Image:
    canvas = Image.new('RGBA', (size, size), bg + (255,))
    inner = round(size * scale)
    offset = (size - inner) // 2
    canvas.alpha_composite(fit(img, inner), (offset, offset))
    return canvas


def hex_color(value: str) -> tuple[int, int, int]:
    value = value.lstrip('#')
    if not re.fullmatch(r'[0-9A-Fa-f]{6}', value):
        sys.exit(f'Màu nền không hợp lệ: #{value}')
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def main() -> None:
    # Console Windows mặc định cp1252, không in được tiếng Việt.
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('source', help='ảnh gốc PNG vuông')
    parser.add_argument('--bg', help='màu nền icon thích ứng Android + iOS, ví dụ #165742 (mặc định: giữ màu hiện tại)')
    parser.add_argument('--out', default=str(ROOT), help='thư mục gốc để ghi (mặc định: repository); dùng để xem thử')
    args = parser.parse_args()

    src = Image.open(args.source).convert('RGBA')
    if src.width != src.height:
        sys.exit(f'Ảnh phải vuông, đang là {src.width}×{src.height}')
    if src.width < 1024:
        print(f'Cảnh báo: ảnh {src.width}px, nên ≥ 1024px để icon 1024 của iOS không bị mờ')

    out = Path(args.out)
    bg_xml_in = ROOT / BG_XML
    current = re.search(r'#([0-9A-Fa-f]{6})', bg_xml_in.read_text(encoding='utf-8')).group(1)
    bg = args.bg or f'#{current}'
    bg_rgb = hex_color(bg)

    for density, (size, fg_size) in ANDROID.items():
        folder = out / ANDROID_RES / f'mipmap-{density}'
        folder.mkdir(parents=True, exist_ok=True)
        square = on_background(src, size, 0.98, bg_rgb)
        mask = Image.new('L', (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=round(size * 0.2), fill=255)
        square.putalpha(mask)
        square.save(folder / 'ic_launcher.png')
        fit(src, size).save(folder / 'ic_launcher_round.png')
        fg = Image.new('RGBA', (fg_size, fg_size), (0, 0, 0, 0))
        inner = round(fg_size * 2 / 3)
        offset = (fg_size - inner) // 2
        fg.alpha_composite(fit(src, inner), (offset, offset))
        fg.save(folder / 'ic_launcher_foreground.png')

    xml_out = out / BG_XML
    xml_out.parent.mkdir(parents=True, exist_ok=True)
    xml_out.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
        f'    <color name="ic_launcher_background">{bg.upper()}</color>\n</resources>\n',
        encoding='utf-8',
    )

    ios_dir = out / IOS_ICONS
    ios_dir.mkdir(parents=True, exist_ok=True)
    for size in IOS:
        on_background(src, size, 0.96, bg_rgb).convert('RGB').save(ios_dir / f'icon-{size}.png')

    print(f'Đã tạo icon từ {args.source} (nền {bg.upper()}) vào {out}')
    print('Build lại app để thấy icon mới: npm run android / npm run ios')


if __name__ == '__main__':
    main()

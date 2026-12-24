"""Sinh ảnh GIF động cho phần đầu email từ logo trong assets/mail.

    python scripts/generate-mail-banners.py

Ra assets/mail/banner.gif (thường: logo + đốm sáng bay lên + vệt sáng lướt qua)
và assets/mail/banner-noel.gif (Noel: logo mũ Noel + tuyết rơi + sao lấp lánh).
Khung đầu tiên là ảnh hoàn chỉnh, vì Outlook bản desktop chỉ hiện khung đầu.
Cần Pillow (pip install pillow).
"""

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / "assets" / "mail"
W, H = 780, 240  # hiển thị 520x160 (1.5x cho màn hình nét)
FRAMES = 30
FRAME_MS = 70
LOGO = 132


def rounded_logo(path: Path) -> Image.Image:
    logo = Image.open(path).convert("RGBA").resize((LOGO, LOGO), Image.LANCZOS)
    card = Image.new("RGBA", (LOGO + 16, LOGO + 16), (255, 255, 255, 0))
    mask = Image.new("L", card.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, *card.size), radius=34, fill=255)
    white = Image.new("RGBA", card.size, (255, 255, 255, 255))
    card.paste(white, (0, 0), mask)
    card.alpha_composite(logo, (8, 8))
    return card


def shadow(size, radius=34, blur=10, alpha=70):
    pad = blur * 3
    img = Image.new("RGBA", (size[0] + pad * 2, size[1] + pad * 2), (0, 0, 0, 0))
    ImageDraw.Draw(img).rounded_rectangle(
        (pad, pad + 6, pad + size[0], pad + size[1] + 6), radius=radius, fill=(0, 0, 0, alpha)
    )
    return img.filter(ImageFilter.GaussianBlur(blur)), pad


def star(draw, cx, cy, r, color):
    pts = []
    for i in range(8):
        rr = r if i % 2 == 0 else r * 0.28
        a = i * math.pi / 4 - math.pi / 2
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    draw.polygon(pts, fill=color)


def compose(bg, logo, overlay_fn, bob=True):
    frames = []
    sh, pad = shadow(logo.size)
    for f in range(FRAMES):
        t = f / FRAMES
        frame = Image.new("RGBA", (W, H), bg)
        overlay_fn(frame, t, behind=True)
        dy = round(math.sin(t * 2 * math.pi) * 4) if bob else 0
        x = (W - logo.width) // 2
        y = (H - logo.height) // 2 + dy
        frame.alpha_composite(sh, (x - pad, y - pad))
        frame.alpha_composite(logo, (x, y))
        overlay_fn(frame, t, behind=False, logo_box=(x, y, logo.width, logo.height))
        frames.append(frame.convert("RGB"))
    return frames


def save(frames, name):
    # Bảng màu chung cho mọi khung để màu nền không nhấp nháy giữa các khung.
    palette_src = frames[0].quantize(colors=128, method=Image.MEDIANCUT)
    out = [fr.quantize(palette=palette_src, dither=Image.NONE) for fr in frames]
    path = ROOT / name
    out[0].save(path, save_all=True, append_images=out[1:], duration=FRAME_MS, loop=0, optimize=True, disposal=1)
    print(f"{path.name}: {path.stat().st_size // 1024} KB")


def default_banner():
    rnd = random.Random(7)
    logo = rounded_logo(ROOT / "logo-mark.png")
    dots = [
        (rnd.uniform(0, W), rnd.uniform(0, 1), rnd.uniform(2, 5), rnd.uniform(0, 1))
        for _ in range(26)
    ]

    def overlay(frame, t, behind, logo_box=None):
        d = ImageDraw.Draw(frame, "RGBA")
        if behind:
            # Vầng sáng nhịp nhàng sau logo.
            r = 96 + 8 * math.sin(t * 2 * math.pi)
            glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            ImageDraw.Draw(glow).ellipse((W / 2 - r, H / 2 - r, W / 2 + r, H / 2 + r), fill=(207, 229, 218, 60))
            frame.alpha_composite(glow.filter(ImageFilter.GaussianBlur(18)))
            # Đốm sáng bay lên, lặp liền mạch.
            for x, y0, s, ph in dots:
                y = ((y0 - t) % 1) * (H + 20) - 10
                a = int(110 + 80 * math.sin((t + ph) * 2 * math.pi))
                d.ellipse((x - s, y - s, x + s, y + s), fill=(207, 229, 218, max(40, a)))
            return
        # Vệt sáng lướt qua logo trong nửa đầu chu kỳ.
        x, y, w, h = logo_box
        if t < 0.5:
            p = t / 0.5
            band = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            bx = -w + p * 2.2 * w
            ImageDraw.Draw(band).polygon(
                [(bx, 0), (bx + 26, 0), (bx + 26 - h * 0.4, h), (bx - h * 0.4, h)], fill=(255, 255, 255, 110)
            )
            mask = Image.new("L", (w, h), 0)
            ImageDraw.Draw(mask).rounded_rectangle((0, 0, w, h), radius=34, fill=255)
            clipped = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            clipped.paste(band, (0, 0), mask)
            frame.alpha_composite(clipped.filter(ImageFilter.GaussianBlur(3)), (x, y))

    save(compose((40, 92, 73, 255), logo, overlay), "banner.gif")


def noel_banner():
    rnd = random.Random(12)
    logo = rounded_logo(ROOT / "logo-mark-noel.png")
    flakes = [
        (rnd.uniform(0, W), rnd.uniform(0, 1), rnd.uniform(2, 5.5), rnd.uniform(0, 1), rnd.choice([1, 2]))
        for _ in range(55)
    ]
    stars = [(70, 60, 13, 0.0), (150, 175, 9, 0.35), (640, 55, 11, 0.6), (715, 170, 14, 0.15), (250, 40, 7, 0.8), (540, 195, 8, 0.5)]

    def overlay(frame, t, behind, logo_box=None):
        d = ImageDraw.Draw(frame, "RGBA")
        if behind:
            r = 98 + 8 * math.sin(t * 2 * math.pi)
            glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            ImageDraw.Draw(glow).ellipse((W / 2 - r, H / 2 - r, W / 2 + r, H / 2 + r), fill=(255, 201, 77, 70))
            frame.alpha_composite(glow.filter(ImageFilter.GaussianBlur(20)))
            for cx, cy, s, ph in stars:
                k = 0.5 + 0.5 * math.sin((t + ph) * 2 * math.pi)
                star(d, cx, cy, s * (0.6 + 0.5 * k), (255, 231, 163, int(90 + 165 * k)))
        # Tuyết: lớp xa sau logo, lớp gần trước logo. Rơi đúng `speed` vòng mỗi chu kỳ để lặp liền mạch.
        for x, y0, s, ph, speed in flakes:
            near = s > 4
            if near == behind:
                continue
            y = ((y0 + t * speed) % 1) * (H + 20) - 10
            xx = x + 8 * math.sin((t * speed + ph) * 2 * math.pi)
            d.ellipse((xx - s, y - s, xx + s, y + s), fill=(255, 255, 255, 230 if near else 150))

    save(compose((179, 38, 45, 255), logo, overlay), "banner-noel.gif")


def tet_banner():
    rnd = random.Random(26)
    logo = rounded_logo(ROOT / "logo-mark-tet.png")
    petals = [
        (
            rnd.uniform(0, W),
            rnd.uniform(0, 1),
            rnd.uniform(3, 6.5),
            rnd.uniform(0, 1),
            rnd.choice([1, 2]),
            rnd.choice([(247, 201, 72), (244, 143, 177), (255, 231, 153)]),
        )
        for _ in range(48)
    ]
    stars = [
        (72, 58, 13, 0.0),
        (158, 176, 10, 0.35),
        (638, 52, 12, 0.6),
        (714, 172, 14, 0.15),
        (246, 42, 8, 0.8),
        (542, 194, 9, 0.5),
    ]

    def overlay(frame, t, behind, logo_box=None):
        d = ImageDraw.Draw(frame, "RGBA")
        if behind:
            r = 100 + 8 * math.sin(t * 2 * math.pi)
            glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            ImageDraw.Draw(glow).ellipse(
                (W / 2 - r, H / 2 - r, W / 2 + r, H / 2 + r), fill=(247, 201, 72, 85)
            )
            frame.alpha_composite(glow.filter(ImageFilter.GaussianBlur(20)))
            for cx, cy, s, ph in stars:
                k = 0.5 + 0.5 * math.sin((t + ph) * 2 * math.pi)
                star(d, cx, cy, s * (0.6 + 0.5 * k), (255, 231, 153, int(100 + 155 * k)))
        for x, y0, s, ph, speed, rgb in petals:
            near = s > 4.6
            if near == behind:
                continue
            y = ((y0 + t * speed) % 1) * (H + 20) - 10
            xx = x + 10 * math.sin((t * speed + ph) * 2 * math.pi)
            alpha = 235 if near else 160
            d.ellipse((xx - s, y - s * 0.72, xx + s, y + s * 0.72), fill=(*rgb, alpha))

    save(compose((196, 30, 36, 255), logo, overlay), "banner-tet.gif")


if __name__ == "__main__":
    default_banner()
    noel_banner()
    tet_banner()

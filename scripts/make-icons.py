"""Draws the Buzzdare icons (app icon, Android adaptive layers, splash, favicon) with cairo."""
import math, sys
import cairocffi as cairo

OUT = sys.argv[1]
BG = (0x0B/255, 0x0B/255, 0x12/255)
YELLOW = (0xFF/255, 0xD6/255, 0x0A/255)
PINK = (0xFF/255, 0x2E/255, 0x93/255)
INK = (0x12/255, 0x12/255, 0x12/255)

# Lightning bolt in a unit box (x right, y down).
BOLT = [(0.60, 0.00), (0.16, 0.56), (0.47, 0.56), (0.34, 1.00), (0.84, 0.40), (0.53, 0.40), (0.72, 0.00)]

def bolt_path(ctx, cx, cy, size, angle_deg):
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(math.radians(angle_deg))
    ctx.translate(-size * 0.5, -size * 0.5)
    ctx.move_to(BOLT[0][0] * size, BOLT[0][1] * size)
    for x, y in BOLT[1:]:
        ctx.line_to(x * size, y * size)
    ctx.close_path()
    ctx.restore()

def badge(ctx, cx, cy, r, *, shadow=True, bolt_color=INK):
    if shadow:  # pink offset disc behind: a playful "pop" shadow
        ctx.set_source_rgb(*PINK)
        ctx.arc(cx + r * 0.10, cy + r * 0.10, r, 0, 2 * math.pi)
        ctx.fill()
    ctx.set_source_rgb(*YELLOW)
    ctx.arc(cx, cy, r, 0, 2 * math.pi)
    ctx.fill()
    ctx.set_source_rgb(*bolt_color)
    bolt_path(ctx, cx, cy + r * 0.02, r * 1.18, -8)
    ctx.fill()

def surface(size, bg=None):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(s)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)
    if bg:
        ctx.set_source_rgb(*bg)
        ctx.paint()
    return s, ctx

# 1. App icon (iOS + default): opaque, 1024 px.
s, ctx = surface(1024, BG)
badge(ctx, 490, 490, 330)
s.write_to_png(f"{OUT}/icon.png")

# 2. Android adaptive foreground: transparent, content inside the 66% safe zone.
s, ctx = surface(1024)
badge(ctx, 500, 500, 230)
s.write_to_png(f"{OUT}/android-icon-foreground.png")

# 3. Android monochrome (themed icons): white disc with the bolt cut out.
s, ctx = surface(1024)
ctx.set_source_rgb(1, 1, 1)
ctx.arc(512, 512, 250, 0, 2 * math.pi)
ctx.fill()
ctx.set_operator(cairo.OPERATOR_CLEAR)
bolt_path(ctx, 512, 517, 250 * 1.18, -8)
ctx.fill()
s.write_to_png(f"{OUT}/android-icon-monochrome.png")

# 4. Splash icon: transparent, shown centered on the dark splash background.
s, ctx = surface(512)
badge(ctx, 246, 246, 200)
s.write_to_png(f"{OUT}/splash-icon.png")

# 5. Favicon for the web build.
s, ctx = surface(64, BG)
badge(ctx, 31, 31, 24, shadow=False)
s.write_to_png(f"{OUT}/favicon.png")
print("ok")

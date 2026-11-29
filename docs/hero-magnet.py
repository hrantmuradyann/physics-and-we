"""Draws images/hero-magnet.svg: two of the logo's horseshoe magnets lying
on their sides, their poles facing each other (N opposite S), with the
field lines of both together, worked out from the physics (not drawn by
hand).

Run it again after a change:  python3 docs/hero-magnet.py
It needs only Python 3, no packages.

The model: each pole face is a row of magnetic "charges" (positive on
the north face, negative on the south one). In the plane of the picture a
line charge's field falls off as 1/r, so the field at a point is the sum
of q * (r / |r|^2) over the charges. A field line starts just outside the
north face and follows the field (Runge-Kutta, 4th order) until it reaches
the south face or leaves the picture.
"""
import math

W, H = 900, 600
NAVY = "#304a6b"       # the logo's navy: the magnet, and its south pole
RED = "#d40000"        # the site's red: the north pole, the magnet's right half
LINE = "#8a9db4"       # the field lines: a quiet steel blue

# The magnet standing up, as in the logo: an arch on two legs, S on the left,
# N on the right.
CX, TOP = 280, 40      # the middle of the arch, its top
R_OUT, R_IN = 110, 42  # the arch's outer and inner radius
ARCH_Y = TOP + R_OUT   # where the arch meets the legs
FOOT = 320             # the bottom of the legs: the pole faces
S_X = (CX - R_OUT, CX - R_IN)   # the south leg, left to right
N_X = (CX + R_IN, CX + R_OUT)   # the north leg

# The two magnets on the page. Each: where the middle of its pole faces goes,
# and its turn in degrees (as SVG's rotate(): clockwise on the screen).
# -90 points the poles right with N on top; 90 points them left with N below.
GAP = 120              # between the two magnets' pole faces
MAGNETS = [
    {"face": (W / 2 - GAP / 2, H / 2), "turn": -90},
    {"face": (W / 2 + GAP / 2, H / 2), "turn": 90},
]

def to_page(magnet, x, y):
    """A point of the standing magnet, on the page."""
    a = math.radians(magnet["turn"])
    dx, dy = x - CX, y - FOOT
    fx, fy = magnet["face"]
    return (fx + dx * math.cos(a) - dy * math.sin(a),
            fy + dx * math.sin(a) + dy * math.cos(a))

def to_magnet(magnet, x, y):
    """A point of the page, in the standing magnet's own place."""
    a = math.radians(magnet["turn"])
    fx, fy = magnet["face"]
    dx, dy = x - fx, y - fy
    return (CX + dx * math.cos(a) + dy * math.sin(a),
            FOOT - dx * math.sin(a) + dy * math.cos(a))

def charges(magnet, x0, x1, q, n=15):
    out = []
    for i in range(n):
        px, py = to_page(magnet, x0 + (x1 - x0) * (i + 0.5) / n, FOOT)
        out.append((px, py, q / n))
    return out

CHARGES = []
for m in MAGNETS:
    CHARGES += charges(m, *N_X, +1.0) + charges(m, *S_X, -1.0)

def field(x, y):
    ex = ey = 0.0
    for cx, cy, q in CHARGES:
        dx, dy = x - cx, y - cy
        r2 = dx * dx + dy * dy + 1e-9
        ex += q * dx / r2
        ey += q * dy / r2
    return ex, ey

def direction(x, y, sign):
    """The field's direction (sign 1), or against it (sign -1)."""
    ex, ey = field(x, y)
    m = math.hypot(ex, ey) or 1.0
    return sign * ex / m, sign * ey / m

def reached_face(x, y, leg):
    """Whether the point is at a pole face: leg is S_X or N_X."""
    for m in MAGNETS:
        u, v = to_magnet(m, x, y)
        if leg[0] - 2 <= u <= leg[1] + 2 and FOOT - 2 <= v <= FOOT + 4:
            return True
    return False

def inside_magnet(x, y):
    for m in MAGNETS:
        if inside_standing_magnet(*to_magnet(m, x, y)):
            return True
    return False

def inside_standing_magnet(x, y):
    if y >= FOOT:
        return False
    if y >= ARCH_Y:
        return S_X[0] < x < S_X[1] or N_X[0] < x < N_X[1]
    r = math.hypot(x - CX, y - ARCH_Y)
    return R_IN < r < R_OUT

def trace(x, y, sign=1, step=2.0, limit=6000):
    """A field line from (x, y): along the field to a south face (sign 1), or
    against it back to a north face (sign -1)."""
    end = S_X if sign > 0 else N_X
    points = [(x, y)]
    for _ in range(limit):
        k1 = direction(x, y, sign)
        k2 = direction(x + step / 2 * k1[0], y + step / 2 * k1[1], sign)
        k3 = direction(x + step / 2 * k2[0], y + step / 2 * k2[1], sign)
        k4 = direction(x + step * k3[0], y + step * k3[1], sign)
        x += step / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])
        y += step / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])
        points.append((x, y))
        if reached_face(x, y, end):
            break
        # it may run outside the picture (the picture clips it) and come back
        if not (-W < x < 2 * W and -H < y < 2 * H):
            break
        if inside_magnet(x, y):
            break
    return points

def path(points):
    out = ["M%.1f %.1f" % points[0]]
    out += ["L%.1f %.1f" % p for p in points[1:]]
    return "".join(out)

def length(points):
    total = 0.0
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        total += math.hypot(x1 - x0, y1 - y0)
    return total

# Each line: its points, and whether it carries an arrow (N to S) at its middle.
lines = []
count = 15
for m in MAGNETS:
    for i in range(count):
        x = N_X[0] + (N_X[1] - N_X[0]) * (i + 0.5) / count
        lines.append((trace(*to_page(m, x, FOOT + 1.5)), i in (3, 11)))
    # more from the sides of each leg near its face: they swing wide round
    # the magnets and fill the picture. Those of the south leg are traced
    # backwards, so the field coming into it from afar shows too.
    for leg, sign in ((N_X, 1), (S_X, -1)):
        for dx in (-1.5, 1.5):
            x0 = leg[0] if dx < 0 else leg[1]
            for k in range(6):
                lines.append((trace(*to_page(m, x0 + dx, FOOT - 2 - 9 * k), sign=sign), False))

# the order they are drawn in: the inner, short loops first
lines.sort(key=lambda line: len(line[0]))

def strength(points):
    """How dark a line is: the short lines across the gap darkest, the long
    loops round the magnets paler, so the picture has some depth."""
    share = min(1.0, length(points) / 900.0)
    return 0.95 - 0.6 * share

def arrow(points):
    """A small arrowhead at the line's middle, pointing along it."""
    i = len(points) // 2
    (x0, y0), (x1, y1) = points[i - 2], points[i + 2]
    a = math.atan2(y1 - y0, x1 - x0)
    x, y = points[i]
    tip = (x + 8 * math.cos(a), y + 8 * math.sin(a))
    left = (x - 6 * math.cos(a) - 6 * math.sin(a), y - 6 * math.sin(a) + 6 * math.cos(a))
    right = (x - 6 * math.cos(a) + 6 * math.sin(a), y - 6 * math.sin(a) - 6 * math.cos(a))
    return "M%.1f %.1fL%.1f %.1fL%.1f %.1fZ" % (tip + left + right)

magnet = (
    "M{sl} {foot} V{ay} A{ro} {ro} 0 0 1 {nr} {ay} V{foot} H{nl} V{ay} "
    "A{ri} {ri} 0 0 0 {sr} {ay} V{foot} Z"
).format(sl=S_X[0], sr=S_X[1], nl=N_X[0], nr=N_X[1], foot=FOOT, ay=ARCH_Y,
         ro=R_OUT, ri=R_IN)

svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">' % (W, H, W, H)]
svg.append("""<style>
  .line { fill: none; stroke: %s; stroke-width: 2; stroke-linecap: round;
          stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1.6s ease-out forwards; }
  .arrow { fill: %s; opacity: 0; animation: show 0.6s ease-out 1.8s forwards; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  @keyframes show { to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) {
    .line { animation: none; stroke-dashoffset: 0; }
    .arrow { animation: none; opacity: 1; }
  }
</style>""" % (LINE, NAVY))
# The lines fade out towards the picture's edges, so the field seems to go on
# instead of stopping at a box.
svg.append('<defs><radialGradient id="fade" cx="50%%" cy="50%%" r="50%%">'
           '<stop offset="0.55" stop-color="#ffffff"/><stop offset="1" stop-color="#000000"/>'
           '</radialGradient><mask id="edges"><rect width="%d" height="%d" fill="url(#fade)"/></mask>' % (W, H))
# The whole right half of the standing magnet is the north pole.
svg.append('<clipPath id="north"><rect x="%d" y="0" width="%d" height="%d"/></clipPath></defs>' % (CX, CX, FOOT + 10))
svg.append('<g mask="url(#edges)">')
for i, (pts, _) in enumerate(lines):
    svg.append('<path class="line" pathLength="1" stroke-opacity="%.2f" style="animation-delay:%.2fs" d="%s"/>'
               % (strength(pts), 0.15 + 0.03 * i, path(pts)))
for pts, has_arrow in lines:
    if has_arrow:
        svg.append('<path class="arrow" d="%s"/>' % arrow(pts))
svg.append('</g>')
for m in MAGNETS:
    # the standing magnet, turned into its place on the page
    svg.append('<g transform="translate(%.1f %.1f) rotate(%d) translate(%d %d)">'
               % (m["face"][0], m["face"][1], m["turn"], -CX, -FOOT))
    svg.append('<path d="%s" fill="%s"/>' % (magnet, NAVY))
    # the slit at the top of the arch, as in the logo
    svg.append('<rect x="%d" y="%d" width="8" height="%d" fill="#ffffff"/>' % (CX - 4, TOP - 2, R_OUT - R_IN + 4))
    svg.append('<path d="%s" fill="%s" clip-path="url(#north)"/>' % (magnet, RED))
    svg.append('</g>')
    # the letters stay upright
    for (x0, x1), letter in ((S_X, "S"), (N_X, "N")):
        lx, ly = to_page(m, (x0 + x1) / 2, FOOT - 24)
        svg.append('<text x="%.1f" y="%.1f" text-anchor="middle" dominant-baseline="central" '
                   'font-family="\'Noto Sans\', Arial, sans-serif" '
                   'font-weight="700" font-size="34" fill="#ffffff">%s</text>' % (lx, ly, letter))
svg.append("</svg>")
open("images/hero-magnet.svg", "w").write("\n".join(svg) + "\n")
print(len(lines), "field lines")

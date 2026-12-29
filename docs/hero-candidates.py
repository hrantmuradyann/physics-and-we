"""Draws six candidate pictures for the home page's hero, beside the glass
fibres (images/hero-fibre.svg, made by docs/hero-fibre.py), so the owner
can compare them with the 1-7 buttons under the picture and keep one.

Run it again after a change:  python3 docs/hero-candidates.py
It needs only Python 3, no packages. It writes images/hero-2.svg ...
images/hero-15.svg (all but 12):

  2  bubble-chamber tracks: charged particles curling in a magnetic field
  3  Chladni figure: sand on the still lines of a vibrating square plate
  4  the Earth-Venus rose: a line from Earth to Venus every few days
  5  harmonograph: the trace of a pen moved by two damped pendulums
  6  two-source interference: two sets of ripples and their fringes
  7  gravitational lensing: a grid of light bent round an unseen mass
  8  a hydrogen atom: dots where its electron is likely to be (|psi|^2)
  9  double slit, one photon at a time: dots that build up the fringes
 10  a spiral galaxy: stars in logarithmic arms, seen tilted, turning slowly
 11  pendulum wave: fifteen pendulums of slightly different lengths
 12  (docs/hero-snowflake.py: a snowflake grown on a hexagonal grid)
 13  the Lorenz attractor: the path of a tiny weather model, never repeating
 14  a magnet cooling: little magnets turning to line up with their neighbours
 15  a soap film: thin-film interference in one colour of light

Every picture is worked out, not drawn by hand, in the site's navy on
white, fading at its edges like the fibres, and drawn in once on load
(still for a visitor who asked for less motion).
"""

import math
import random

W, H = 900, 470
NAVY = "#304a6b"
STEEL = "#8a9db4"


def svg_start(style):
    """The SVG's opening: its size, its style, and the masks that fade the
    picture out at its edges."""
    return ["""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">""" % (W, H, W, H),
            "<style>\n" + style + "\n</style>",
            """<defs>
<linearGradient id="across" x1="0" x2="1" y1="0" y2="0">
  <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.08" stop-color="#fff"/>
  <stop offset="0.92" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<linearGradient id="updown" x1="0" x2="0" y1="0" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.08" stop-color="#fff"/>
  <stop offset="0.92" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<mask id="fade" maskUnits="userSpaceOnUse" x="0" y="0" width="%d" height="%d"><rect width="%d" height="%d" fill="url(#across)"/></mask>
<mask id="fade-updown" maskUnits="userSpaceOnUse" x="0" y="0" width="%d" height="%d"><rect width="%d" height="%d" fill="url(#updown)"/></mask>
</defs>""" % (W, H, W, H, W, H, W, H),
            '<g mask="url(#fade)"><g mask="url(#fade-updown)">']


def crop(parts, width, fade=False):
    """Show only a box `width` wide round the middle, so on the page the
    picture fills the room beside the text instead of sitting small in a
    wide frame. A round picture needs no fading at its edges; one that runs
    off them (fade=True) fades out at the box's edges."""
    left = (W - width) / 2
    parts[0] = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="%g 0 %g %d" width="%g" height="%d">""" % (left, width, H, width, H)
    if fade:
        parts[2] = parts[2].replace('maskUnits="userSpaceOnUse" x="0"', 'maskUnits="userSpaceOnUse" x="%g"' % left)
        parts[2] = parts[2].replace('width="%d" height="%d"><rect width="%d"' % (W, H, W),
                                    'width="%g" height="%d"><rect x="%g" width="%g"' % (width, H, left, width))
    else:
        parts[2] = ""
        parts[3] = "<g><g>"


def svg_end(parts, name):
    parts.append("</g></g>")
    parts.append("</svg>")
    open("images/" + name, "w").write("\n".join(parts) + "\n")
    print("wrote images/" + name)


def polyline(points):
    return "M" + " L".join("%.1f %.1f" % p for p in points)


# Drawn in once: a line runs along its length (pathLength="1").
DRAW_STYLE = """  .draw { fill: none; stroke: %s; stroke-linecap: round; stroke-linejoin: round;
          stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw var(--t, 2.4s) ease-out forwards var(--d, 0s); }
  .on { opacity: 0; animation: on 0.6s ease-out forwards var(--d, 0s); }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  @keyframes on { to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) {
    .draw { animation: none; stroke-dashoffset: 0; }
    .on { animation: none; opacity: 1; }
  }""" % NAVY


# --------------------------------------------------------------------------
# 2  Bubble chamber
# --------------------------------------------------------------------------
# The magnetic field points out of the page. A particle of charge q and
# momentum p moves on a circle of radius r = p / (qB); as it ionises the
# liquid it loses momentum, so its circle shrinks and the track winds
# into a spiral. Each step of length ds turns the direction by ds / r and
# takes a little off p (more when p is small, as a slow particle ionises
# more: the Bethe-Bloch rise, here as loss = k / p^0.5).

def track(x, y, angle, p, charge, k, steps=4000, ds=1.0, p_end=4.0):
    points = [(x, y)]
    for _ in range(steps):
        r = p                      # B and the unit charge folded into p's scale
        angle += charge * ds / r
        x += ds * math.cos(angle)
        y += ds * math.sin(angle)
        points.append((x, y))
        p -= k * ds / math.sqrt(p)
        if p < p_end or not (-80 < x < W + 80 and -80 < y < H + 80):
            break
    return points


def bubble_chamber():
    rnd = random.Random(7)
    parts = svg_start(DRAW_STYLE + """
  .beam { stroke-width: 0.8; stroke-opacity: 0.28; }
  .track { stroke-width: 1.1; stroke-opacity: 0.75; }
  .curl { stroke-width: 0.8; stroke-opacity: 0.5; }""")
    crop(parts, 640, fade=True)
    # The beam: fast particles crossing from the left, barely bent.
    for i in range(9):
        y0 = 70 + i * 40 + rnd.uniform(-8, 8)
        pts = track(-60, y0, rnd.uniform(-0.01, 0.01), 9000, 1, 0.0, steps=1100)
        parts.append('<path class="draw beam" pathLength="1" style="--t:1.2s;--d:%.2fs" d="%s"/>'
                     % (0.05 * i, polyline(pts)))
    # One beam particle hits a proton at the vertex; a spray of charged
    # particles leaves it, positive ones turning one way, negative the other.
    vx, vy = 330, 230
    sprays = [  # angle, momentum, charge, loss
        (-0.55, 420, 1, 0.55), (-0.25, 900, -1, 0.35), (0.05, 2600, 1, 0.2),
        (0.32, 600, -1, 0.5), (0.7, 260, 1, 0.9), (-1.1, 180, -1, 1.1),
        (1.25, 140, 1, 1.3), (-0.05, 1500, -1, 0.25),
    ]
    for n, (a, p, q, k) in enumerate(sprays):
        pts = track(vx, vy, a, p, q, k)
        parts.append('<path class="draw track" pathLength="1" style="--t:2.6s;--d:%.2fs" d="%s"/>'
                     % (1.0 + 0.08 * n, polyline(pts)))
    # The incoming track up to the vertex.
    parts.append('<path class="draw track" pathLength="1" style="--t:1s;--d:0s" d="M-60 %.1f L%d %d"/>' % (vy, vx, vy))
    # A neutral photon (no track) converts further on into an electron and
    # a positron: two tight spirals turning opposite ways from one point.
    cx, cy = 610, 330
    for q in (1, -1):
        pts = track(cx, cy, 0.35, 120, q, 1.6, ds=0.6)
        parts.append('<path class="draw track" pathLength="1" style="--t:2.2s;--d:2.4s" d="%s"/>' % polyline(pts))
    # A second, quieter vertex top right: a V of two tracks (a neutral
    # particle decaying in flight into + and -).
    dx, dy = 640, 120
    for a, q in ((-0.35, 1), (0.25, -1)):
        pts = track(dx, dy, a, 700, q, 0.45)
        parts.append('<path class="draw track" pathLength="1" style="--t:2s;--d:2.8s" d="%s"/>' % polyline(pts))
    # Delta rays: electrons knocked out of the liquid by a passing track,
    # small curls sprouting from it.
    for n in range(14):
        x0 = rnd.uniform(40, 860)
        y0 = 70 + rnd.randrange(9) * 40
        pts = track(x0, y0, rnd.uniform(-1.6, 1.6), rnd.uniform(25, 55), rnd.choice((1, -1)), 1.4, ds=0.4)
        parts.append('<path class="draw curl" pathLength="1" style="--t:1s;--d:%.2fs" d="%s"/>'
                     % (1.2 + 0.15 * n, polyline(pts)))
    svg_end(parts, "hero-2.svg")


# --------------------------------------------------------------------------
# 3  Chladni figure
# --------------------------------------------------------------------------
# A square plate held at its middle and bowed rings in a mode whose
# still lines are, near enough (Rayleigh's approximation for a free plate),
#   cos(n pi x) cos(m pi y) - cos(m pi x) cos(n pi y) = 0,  0 <= x, y <= 1.
# Sand bounces off the moving parts and comes to rest on those lines, so
# a grain lands at a spot with a chance that falls off with how much the
# plate moves there.

def chladni():
    rnd = random.Random(3)
    side = 430
    x0, y0 = (W - side) / 2, (H - side) / 2
    n, m = 7, 3
    parts = svg_start("""  .grain { fill: %s; opacity: 0; animation: settle 1.6s ease-out forwards; }
  @keyframes settle { to { opacity: 0.75; } }
  @media (prefers-reduced-motion: reduce) { .grain { animation: none; opacity: 0.75; } }""" % NAVY)
    crop(parts, 450)
    # The plate's edge, faint.
    parts.append('<rect x="%.1f" y="%.1f" width="%d" height="%d" rx="4" fill="none" stroke="%s" stroke-width="1" stroke-opacity="0.35"/>'
                 % (x0, y0, side, side, STEEL))
    groups = [[] for _ in range(6)]
    placed = 0
    def plate(u, v):
        return (math.cos(n * math.pi * u) * math.cos(m * math.pi * v)
                - math.cos(m * math.pi * u) * math.cos(n * math.pi * v))

    # How far a spot is from the nearest still line, in pixels: the
    # plate's motion over its slope there. Grains gather within a pixel or
    # two of a line, so every line comes out the same width, even where
    # lines cross.
    while placed < 7000:
        u, v = rnd.random(), rnd.random()
        e = 1e-4
        gu = (plate(u + e, v) - plate(u - e, v)) / (2 * e)
        gv = (plate(u, v + e) - plate(u, v - e)) / (2 * e)
        slope = math.hypot(gu, gv) / side
        if slope < 1e-9:
            continue
        distance = abs(plate(u, v)) / slope
        if rnd.random() < math.exp(-(distance / 1.8) ** 2):
            groups[placed % 6].append((x0 + u * side, y0 + v * side))
            placed += 1
    for g, grains in enumerate(groups):
        parts.append('<g class="grain" style="animation-delay:%.2fs">' % (0.1 + 0.25 * g))
        for (x, y) in grains:
            parts.append('<circle cx="%.1f" cy="%.1f" r="0.9"/>' % (x, y))
        parts.append("</g>")
    svg_end(parts, "hero-3.svg")


# --------------------------------------------------------------------------
# 4  The Earth-Venus rose
# --------------------------------------------------------------------------
# Earth (radius 1 AU, period 1 year) and Venus (0.723 AU, 224.70 days).
# Eight Earth years are almost exactly thirteen Venus years, so a line
# joining the two planets every few days, for eight years, closes into a
# five-petalled rose round the Sun. Where a line crosses the letters YSO
# in the middle it is drawn thicker and darker, so they show through.

def letter_mask(cx, cy):
    """The letters YSO across the rose's middle, as a set of pixels: every
    pixel within HALF_STROKE of a letter's centre line. The rose's lines
    are drawn thicker and darker where they cross it, so the letters show
    through the lines themselves (the owner's wish, 2026-12-30)."""
    height, half_stroke = 130.0, 9.0
    top, bottom = cy - height / 2, cy + height / 2
    gap = 92.0                                  # from one letter's middle to the next
    strokes = []
    # Y: two arms meeting a little above the middle, then the stem.
    yx = cx - gap
    fork = (yx, cy - 2)
    strokes.append([(yx - 38, top), fork])
    strokes.append([(yx + 38, top), fork])
    strokes.append([fork, (yx, bottom)])
    # S: two half-turns, the upper bowl turning left, the lower one right.
    r = height / 4
    upper, lower = [], []
    for k in range(41):
        a = math.radians(35 + 235 * k / 40)       # from the upper right, over the top, round the left
        upper.append((cx + 1.15 * r * math.cos(a), top + r - r * math.sin(a)))
        a = math.radians(90 - 235 * k / 40)       # from the middle, round the right, along the bottom
        lower.append((cx + 1.15 * r * math.cos(a), top + 3 * r - r * math.sin(a)))
    strokes.append(upper)
    strokes.append(lower)
    # O: an oval.
    ox = cx + gap
    strokes.append([(ox + 36 * math.cos(2 * math.pi * k / 60), cy + (height / 2) * math.sin(2 * math.pi * k / 60))
                    for k in range(61)])

    def near(px, py, points):
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            ex, ey = bx - ax, by - ay
            length2 = ex * ex + ey * ey
            u = 0.0 if length2 == 0 else max(0.0, min(1.0, ((px - ax) * ex + (py - ay) * ey) / length2))
            if math.hypot(px - ax - u * ex, py - ay - u * ey) <= half_stroke:
                return True
        return False

    mask = set()
    for px in range(int(cx - gap - 60), int(cx + gap + 60)):
        for py in range(int(top - 15), int(bottom + 15)):
            if any(near(px + 0.5, py + 0.5, s) for s in strokes):
                mask.add((px, py))
    return mask


def venus_rose():
    cx, cy, scale = W / 2, H / 2, 212
    r_e, r_v = 1.0, 0.7233
    t_e, t_v = 365.256, 224.701
    days, every = 8 * 365.25, 2.5
    mask = letter_mask(cx, cy)
    parts = svg_start(DRAW_STYLE + """
  .orbit { fill: none; stroke: %s; stroke-width: 1; stroke-opacity: 0.45; }
  .chord { stroke: %s; stroke-width: 0.5; stroke-opacity: 0.25; }
  .letter { stroke: %s; stroke-width: 0.9; stroke-opacity: 0.55; stroke-linecap: round; }""" % (STEEL, NAVY, NAVY))
    crop(parts, 440)
    parts.append('<circle class="orbit" cx="%.1f" cy="%.1f" r="%.1f"/>' % (cx, cy, r_e * scale))
    parts.append('<circle class="orbit" cx="%.1f" cy="%.1f" r="%.1f"/>' % (cx, cy, r_v * scale))
    count = int(days / every)
    batch = 25                      # lines drawn in together, a batch at a time
    for start in range(0, count, batch):
        lines, bold = [], []
        for k in range(start, min(count, start + batch)):
            t = k * every
            ae, av = 2 * math.pi * t / t_e, 2 * math.pi * t / t_v
            ex, ey = cx + scale * r_e * math.cos(ae), cy - scale * r_e * math.sin(ae)
            vx, vy = cx + scale * r_v * math.cos(av), cy - scale * r_v * math.sin(av)
            lines.append("M%.1f %.1fL%.1f %.1f" % (ex, ey, vx, vy))
            # walk along the line a pixel at a time; each run inside the
            # letters becomes one thick piece
            steps = int(math.hypot(vx - ex, vy - ey))
            run = None
            for j in range(steps + 1):
                px = ex + (vx - ex) * j / steps
                py = ey + (vy - ey) * j / steps
                inside = (int(px), int(py)) in mask
                if inside and run is None:
                    run = (px, py)
                elif not inside and run is not None:
                    bold.append("M%.1f %.1fL%.1f %.1f" % (run + (px, py)))
                    run = None
            if run is not None:
                bold.append("M%.1f %.1fL%.1f %.1f" % (run + (vx, vy)))
        delay = 0.2 + 3.6 * start / count
        parts.append('<path class="on chord" style="--d:%.2fs" d="%s"/>' % (delay, "".join(lines)))
        if bold:
            parts.append('<path class="on letter" style="--d:%.2fs" d="%s"/>' % (delay, "".join(bold)))
    svg_end(parts, "hero-4.svg")


# --------------------------------------------------------------------------
# 5  Harmonograph
# --------------------------------------------------------------------------
# A pen held by two pendulums at right angles, each swinging at its own
# frequency and dying away slowly (a damped oscillation), with the paper
# on a third, rotary pendulum: x and y are each a sum of two decaying
# sines. Frequencies near 1:4, a little off, make the figure turn slowly.

def harmonograph():
    cx, cy = W / 2, H / 2
    terms_x = [(120, 1.0, 0.0, 0.008), (110, 4.006, 0.0, 0.010)]
    terms_y = [(120, 1.0, 1.5708, 0.008), (110, 4.0, 1.87, 0.010)]
    pts = []
    t, dt = 0.0, 0.015
    while t < 300:
        x = sum(a * math.sin(f * t + p) * math.exp(-d * t) for a, f, p, d in terms_x)
        y = sum(a * math.sin(f * t + p) * math.exp(-d * t) for a, f, p, d in terms_y)
        pts.append((cx + x, cy + y))
        t += dt
    parts = svg_start(DRAW_STYLE + """
  .pen { stroke-width: 0.6; stroke-opacity: 0.6; }""")
    crop(parts, 470)
    parts.append('<path class="draw pen" pathLength="1" style="--t:7s;--d:0.2s" d="%s"/>' % polyline(pts))
    svg_end(parts, "hero-5.svg")


# --------------------------------------------------------------------------
# 6  Two-source interference
# --------------------------------------------------------------------------
# Two points dip into still water in step; each sends out circular
# ripples of the same wavelength. Where crest meets crest the water rises
# twice as high, where crest meets trough it stays still: the overlapping
# rings show the still lines as pale hyperbolas, |r1 - r2| = (k + 1/2) lambda.

def interference():
    lam = 15.0
    sources = [(W / 2 - 52, H / 2), (W / 2 + 52, H / 2)]
    parts = svg_start("""  .ring { fill: none; stroke: %s; stroke-width: %.1f; stroke-opacity: 0.26;
          opacity: 0; animation: on 0.5s ease-out forwards; }
  @keyframes on { to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .ring { animation: none; opacity: 1; } }""" % (NAVY, lam * 0.32))
    crop(parts, 560, fade=True)
    rings = int(math.hypot(W, H) / lam) + 1
    for (sx, sy) in sources:
        parts.append('<circle cx="%.1f" cy="%.1f" r="3" fill="%s"/>' % (sx, sy, NAVY))
        for k in range(1, rings):
            parts.append('<circle class="ring" style="animation-delay:%.2fs" cx="%.1f" cy="%.1f" r="%.1f"/>'
                         % (0.04 * k, sx, sy, k * lam))
    svg_end(parts, "hero-6.svg")


# --------------------------------------------------------------------------
# 7  Gravitational lensing
# --------------------------------------------------------------------------
# A point mass bends light passing it. A ray that would reach us from a
# point beta (on the sky, from the mass) is seen at theta with the lens
# equation beta = theta - theta_E^2 / theta (theta_E the Einstein radius),
# so every point has two images, theta = (beta +- sqrt(beta^2 + 4 theta_E^2)) / 2,
# one outside the Einstein ring and one, small and turned over, inside.
# A square grid behind the mass is drawn as both its images; a small round
# source right behind it becomes a ring.

def lensing():
    cx, cy = W / 2, H / 2
    te = 85.0
    spacing = 34.0
    parts = svg_start(DRAW_STYLE + """
  .grid { stroke-width: 0.8; stroke-opacity: 0.5; }
  .inner { stroke-width: 0.5; stroke-opacity: 0.35; }
  .ring { fill: none; stroke: %s; stroke-width: 1.6; stroke-opacity: 0.75; }""" % NAVY)
    crop(parts, 600, fade=True)

    def images(bx, by):
        b = math.hypot(bx, by)
        root = math.sqrt(b * b + 4 * te * te)
        outer = (b + root) / 2 / b
        inner = (b - root) / 2 / b
        return (cx + bx * outer, cy + by * outer), (cx + bx * inner, cy + by * inner)

    def draw_line(points_src, delay):
        outer_pts, inner_pts = [], []
        for (bx, by) in points_src:
            o, i = images(bx, by)
            outer_pts.append(o)
            inner_pts.append(i)
        parts.append('<path class="draw grid" pathLength="1" style="--t:2.2s;--d:%.2fs" d="%s"/>'
                     % (delay, polyline(outer_pts)))
        parts.append('<path class="draw inner" pathLength="1" style="--t:2.2s;--d:%.2fs" d="%s"/>'
                     % (delay + 0.6, polyline(inner_pts)))

    reach = 16
    for k in range(-reach, reach + 1):
        c = (k + 0.5) * spacing          # half a step off, so no line runs through the mass
        steps = [s * 5.0 for s in range(-120, 121)]
        draw_line([(s, c) for s in steps], 0.1 + 0.03 * abs(k))
        draw_line([(c, s) for s in steps], 0.1 + 0.03 * abs(k))
    # A small round galaxy exactly behind the mass: its images are two
    # circles, the outer one just outside the Einstein radius.
    b = 6.0
    r_out = (b + math.sqrt(b * b + 4 * te * te)) / 2
    parts.append('<circle class="draw ring" pathLength="1" style="--t:1.6s;--d:1.6s" cx="%.1f" cy="%.1f" r="%.1f"/>'
                 % (cx, cy, r_out))
    parts.append('<circle cx="%.1f" cy="%.1f" r="2.5" fill="%s"/>' % (cx, cy, NAVY))
    svg_end(parts, "hero-7.svg")



def dots(points, radius=0.9):
    """Many round dots as one path: each a zero-length line with round caps
    (a fraction of the size of one <circle> each)."""
    return "".join("M%.1f %.1fh0" % p for p in points), radius * 2


# --------------------------------------------------------------------------
# 8  A hydrogen atom
# --------------------------------------------------------------------------
# The electron of hydrogen in the state n, l, m = 0 has the wavefunction
#   psi = R_nl(r) P_l(cos theta),  R_nl ~ rho^l e^(-rho/2) L_(n-l-1)^(2l+1)(rho),
# rho = 2r / (n a0), with L the associated Laguerre polynomial and P_l
# Legendre's. A slice through the atom (the z axis up) is sampled with
# dots placed with a chance |psi|^2 times the distance from the axis (a
# dot stands for a ring round it): the dark lobes are where the
# electron is most often found, the empty rings and cones its nodes.

def laguerre(k, alpha, x):
    if k == 0:
        return 1.0
    previous, current = 1.0, 1.0 + alpha - x
    for j in range(1, k):
        previous, current = current, ((2 * j + 1 + alpha - x) * current - (j + alpha) * previous) / (j + 1)
    return current


def legendre(l, x):
    if l == 0:
        return 1.0
    previous, current = 1.0, x
    for j in range(1, l):
        previous, current = current, ((2 * j + 1) * x * current - j * previous) / (j + 1)
    return current


def hydrogen():
    rnd = random.Random(11)
    n, l = 5, 2
    cx, cy = W / 2, H / 2
    reach = 2.0 * n * n + 8       # in Bohr radii, where |psi|^2 has died away

    def density(x, z):
        r = math.hypot(x, z)
        if r < 1e-9:
            return 0.0
        rho = 2 * r / n
        radial = rho ** l * math.exp(-rho / 2) * laguerre(n - l - 1, 2 * l + 1, rho)
        # times r: each dot of the slice stands for a ring round the z axis,
        # so the far lobes show as strongly as they weigh
        return (radial * legendre(l, z / r)) ** 2 * abs(x)

    scale = (H / 2 - 12) / reach            # pixels per Bohr radius
    biggest = max(density(reach * (i / 300.0 - 0.5) * 2, reach * (j / 300.0 - 0.5) * 2)
                  for i in range(301) for j in range(301))
    points = []
    while len(points) < 14000:
        x = rnd.uniform(-reach, reach) * 540.0 / H      # inside the cropped box
        z = rnd.uniform(-reach, reach)
        if rnd.random() * biggest < density(x, z):
            points.append((cx + x * scale, cy - z * scale))
    groups = [points[k::5] for k in range(5)]
    parts = svg_start("""  .cloud { fill: none; stroke: %s; stroke-linecap: round; stroke-opacity: 0.55;
           opacity: 0; animation: on 1.4s ease-out forwards; }
  @keyframes on { to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .cloud { animation: none; opacity: 1; } }""" % NAVY)
    crop(parts, 560)
    for k, group in enumerate(groups):
        d, width = dots(group, 0.75)
        parts.append('<path class="cloud" style="animation-delay:%.2fs" stroke-width="%.1f" d="%s"/>'
                     % (0.1 + 0.35 * k, width, d))
    parts.append('<circle cx="%.1f" cy="%.1f" r="1.8" fill="%s"/>' % (cx, cy, NAVY))
    svg_end(parts, "hero-8.svg")


# --------------------------------------------------------------------------
# 9  Double slit, one photon at a time
# --------------------------------------------------------------------------
# Light so faint that one photon at a time passes two slits a distance d
# apart, each a wide. Each lands on the screen at one spot, at random, but
# with the chance of the wave's intensity there,
#   I(x) ~ cos^2(pi d x / (lambda L)) * sinc^2(pi a x / (lambda L)),
# so the first dots look scattered and the fringes appear only as they add
# up. Drawn in batches, one after another, like a long exposure.

def double_slit():
    rnd = random.Random(5)
    cx, cy = W / 2, H / 2
    fringe = 36.0                     # lambda L / d on the screen, in pixels
    ratio = 0.16                      # a / d: the single slit's envelope
    def intensity(x):
        u = math.pi * x / fringe
        v = ratio * u
        envelope = 1.0 if abs(v) < 1e-9 else (math.sin(v) / v) ** 2
        return math.cos(u) ** 2 * envelope
    points = []
    while len(points) < 12000:
        x = rnd.uniform(-W / 2, W / 2)
        y = rnd.gauss(0, 140)
        if abs(y) < H / 2 - 6 and rnd.random() < intensity(x):
            points.append((cx + x, cy + y))
    batches = 40
    parts = svg_start("""  .hit { fill: none; stroke: %s; stroke-linecap: round; stroke-opacity: 0.6;
         opacity: 0; animation: on 0.4s ease-out forwards; }
  @keyframes on { to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .hit { animation: none; opacity: 1; } }""" % NAVY)
    crop(parts, 600, fade=True)
    # Few photons first, more and more later, so the start is sparse.
    for b in range(batches):
        start = int(len(points) * (b / batches) ** 2)
        end = int(len(points) * ((b + 1) / batches) ** 2)
        d, width = dots(points[start:end], 0.8)
        if d:
            parts.append('<path class="hit" style="animation-delay:%.2fs" stroke-width="%.1f" d="%s"/>'
                         % (0.2 + 0.15 * b, width, d))
    svg_end(parts, "hero-9.svg")


# --------------------------------------------------------------------------
# 10  A spiral galaxy
# --------------------------------------------------------------------------
# Stars crowd along two arms shaped as logarithmic spirals, r = a e^(b theta)
# (a density wave: the arms are a traffic jam the stars pass through,
# which keeps its shape and turns at one speed), round a bright bulge.
# Seen tilted, so it fits the picture's width. The pattern turns once in
# four minutes.

def galaxy():
    rnd = random.Random(2)
    pitch = math.radians(14)
    stars = []
    for _ in range(14000):                  # the disc, along the arms
        r = 18 + rnd.expovariate(1 / 120.0)
        if r > 330:
            continue
        arm = rnd.randrange(2)
        theta = math.log(r / 18) / math.tan(pitch) + math.pi * arm
        theta += rnd.gauss(0, 0.28 + 18 / r)
        stars.append((r * math.cos(theta), r * math.sin(theta), rnd.choice((0.5, 0.6, 0.7, 0.9, 1.3))))
    for _ in range(2500):                   # the disc between the arms
        r = rnd.expovariate(1 / 110.0)
        theta = rnd.uniform(0, 2 * math.pi)
        if r < 330:
            stars.append((r * math.cos(theta), r * math.sin(theta), 0.5))
    for _ in range(5000):                   # the bulge
        x, y = rnd.gauss(0, 30), rnd.gauss(0, 30)
        stars.append((x, y, rnd.choice((0.7, 0.9))))
    parts = svg_start("""  .spin { animation: spin 240s linear infinite; transform-box: fill-box; transform-origin: 50%% 50%%; }
  .stars { fill: none; stroke: %s; stroke-linecap: round; opacity: 0; animation: on 1.6s ease-out forwards; }
  @keyframes spin { to { transform: rotate(-360deg); } }
  @keyframes on { to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } .stars { animation: none; opacity: 1; } }""" % NAVY)
    crop(parts, 640, fade=True)
    parts.append('<g transform="translate(%.1f %.1f) rotate(-12) scale(0.95 0.68)"><g class="spin">' % (W / 2, H / 2))
    for k, size in enumerate((0.5, 0.6, 0.7, 0.9, 1.3)):
        group = [(x, y) for (x, y, s) in stars if s == size]
        d, width = dots(group, size)
        opacity = 0.35 + 0.4 * k / 4
        parts.append('<path class="stars" style="animation-delay:%.2fs" stroke-width="%.1f" stroke-opacity="%.2f" d="%s"/>'
                     % (0.1 + 0.2 * k, width, opacity, d))
    parts.append("</g></g>")
    svg_end(parts, "hero-10.svg")


# --------------------------------------------------------------------------
# 11  Pendulum wave
# --------------------------------------------------------------------------
# Fifteen pendulums in a row, seen from above. Pendulum k makes 51 + k
# swings in 60 seconds, so its length is l = g T^2 / (4 pi^2) with
# T = 60 / (51 + k) s. They start together; as they drift apart in phase
# they make travelling waves, braids and groups, and every 60 s they are
# all in line again. A small swing is a sine in time, so each bob moves
# with a sine-shaped ease (cubic-bezier(0.37, 0, 0.63, 1)) from one end
# of its swing to the other.

def pendulum_wave():
    cx, cy = W / 2, H / 2
    count, amplitude = 15, 175.0
    span = 470.0
    parts = svg_start("""  .bob { fill: %s; animation: swing var(--half) cubic-bezier(0.37, 0, 0.63, 1) infinite alternate; }
  .track { stroke: %s; stroke-width: 1; stroke-opacity: 0.35; stroke-linecap: round; }
  @keyframes swing { from { transform: translateY(-%gpx); } to { transform: translateY(%gpx); } }
  @media (prefers-reduced-motion: reduce) { .bob { animation: none; transform: translateY(var(--rest)); } }""" % (NAVY, STEEL, amplitude, amplitude))
    crop(parts, 560)
    parts.append('<line class="track" x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f"/>' % (cx - span / 2 - 20, cy, cx + span / 2 + 20, cy))
    for k in range(count):
        x = cx - span / 2 + span * k / (count - 1)
        period = 60.0 / (51 + k)
        # where it stands for a visitor who asked for less motion: the row
        # 9 s after the start, a wave
        rest = -amplitude * math.cos(2 * math.pi * 9.0 / period)
        parts.append('<line class="track" x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f"/>' % (x, cy - amplitude, x, cy + amplitude))
        parts.append('<circle class="bob" style="--half:%.5fs;--rest:%.1fpx" cx="%.1f" cy="%.1f" r="8"/>'
                     % (period / 2, rest, x, cy))
    svg_end(parts, "hero-11.svg")


# --------------------------------------------------------------------------
# 13  The Lorenz attractor
# --------------------------------------------------------------------------
# Lorenz's 1963 model of air rising in a heated layer:
#   dx/dt = sigma (y - x),  dy/dt = x (rho - z) - y,  dz/dt = x y - beta z,
# with sigma = 10, rho = 28, beta = 8/3. Its path never repeats and never
# settles, yet always stays on the same two-winged shape, and two paths
# that start a hair apart soon part completely (chaos). Integrated with
# the classical Runge-Kutta method and drawn seen from the side (x, z).

def lorenz():
    sigma, rho, beta = 10.0, 28.0, 8.0 / 3.0

    def f(p):
        x, y, z = p
        return (sigma * (y - x), x * (rho - z) - y, x * y - beta * z)

    p, dt = (1.0, 1.0, 1.0), 0.006
    points = []
    for step in range(13000):
        k1 = f(p)
        k2 = f(tuple(a + dt / 2 * b for a, b in zip(p, k1)))
        k3 = f(tuple(a + dt / 2 * b for a, b in zip(p, k2)))
        k4 = f(tuple(a + dt * b for a, b in zip(p, k3)))
        p = tuple(a + dt / 6 * (b1 + 2 * b2 + 2 * b3 + b4) for a, b1, b2, b3, b4 in zip(p, k1, k2, k3, k4))
        if step > 300:                      # past the start, on the attractor
            points.append((W / 2 + 9.0 * p[0], H / 2 + 8.6 * (25.0 - p[2])))
    parts = svg_start(DRAW_STYLE + """
  .path { stroke-width: 0.6; stroke-opacity: 0.6; }""")
    crop(parts, 470)
    parts.append('<path class="draw path" pathLength="1" style="--t:9s;--d:0.2s" d="%s"/>' % polyline(points))
    svg_end(parts, "hero-13.svg")


# --------------------------------------------------------------------------
# 14  A magnet cooling
# --------------------------------------------------------------------------
# A grid of little magnets, each free to turn in the plane, each pulled to
# point like its neighbours (the XY model: energy -cos(a_i - a_j) for each
# pair of neighbours). Hot, they point every way; cooled, they line up in
# patches that flow round a few whirls (vortices) where they cannot agree.
# Worked out by the Metropolis method at a low temperature; on the page
# every arrow turns from its random start to where it settled.

def magnet():
    rnd = random.Random(9)
    cols, rows, gap = 31, 24, 19.0
    temperature = 0.25
    angles = [[rnd.uniform(-math.pi, math.pi) for _ in range(cols)] for _ in range(rows)]
    start = [row[:] for row in angles]

    def energy(r, c, a):
        e = 0.0
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            rr, cc = r + dr, c + dc
            if 0 <= rr < rows and 0 <= cc < cols:
                e -= math.cos(a - angles[rr][cc])
        return e

    for sweep in range(160):
        for _ in range(rows * cols):
            r, c = rnd.randrange(rows), rnd.randrange(cols)
            old = angles[r][c]
            new = old + rnd.uniform(-1.0, 1.0)
            change = energy(r, c, new) - energy(r, c, old)
            if change < 0 or rnd.random() < math.exp(-change / temperature):
                angles[r][c] = new
    parts = svg_start("""  .magnet-arrow { fill: none; stroke: %s; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; stroke-opacity: 0.75;
           transform-box: fill-box; transform-origin: 50%% 50%%;
           transform: rotate(var(--a1)); animation: magnet-turn 2.6s cubic-bezier(0.2, 0.7, 0.2, 1) both var(--d); }
  @keyframes magnet-turn { from { transform: rotate(var(--a0)); } to { transform: rotate(var(--a1)); } }
  @media (prefers-reduced-motion: reduce) { .magnet-arrow { animation: none; } }""" % NAVY)
    crop(parts, 600, fade=True)
    x0 = W / 2 - gap * (cols - 1) / 2
    y0 = H / 2 - gap * (rows - 1) / 2
    for r in range(rows):
        for c in range(cols):
            a0 = math.degrees(start[r][c])
            a1 = math.degrees(angles[r][c])
            a1 = a0 + ((a1 - a0 + 180) % 360 - 180)        # turn the short way round
            x, y = x0 + c * gap, y0 + r * gap
            parts.append('<g transform="translate(%.1f %.1f)"><path class="magnet-arrow" data-x="%.1f" data-y="%.1f" data-angle="%.0f" style="--a0:%.0fdeg;--a1:%.0fdeg;--d:%.2fs" d="M-6.5 0H6.5M3 -3.2L6.5 0L3 3.2"/></g>'
                         % (x, y, x, y, a1, a0, a1, rnd.uniform(0.1, 0.9)))
    # On the page this picture is put into the document itself (not an
    # <img>), so js/home.js can turn the arrows towards the mouse; its
    # style and ids then reach the whole page, hence the magnet- names.
    for name in ("fade-updown", "fade", "across", "updown"):
        parts[2] = parts[2].replace('id="%s"' % name, 'id="magnet-%s"' % name).replace("url(#%s)" % name, "url(#magnet-%s)" % name)
        parts[3] = parts[3].replace("url(#%s)" % name, "url(#magnet-%s)" % name)
    svg_end(parts, "hero-14.svg")


# --------------------------------------------------------------------------
# 15  A soap film
# --------------------------------------------------------------------------
# A soap film in a wire ring, held upright, lit by the yellow light of a
# sodium lamp (589 nm). Light reflected from its front and back surfaces
# interferes; the back reflection is half a wave behind, so the film
# reflects R ~ sin^2(2 pi n d / lambda) with n = 1.33 and d its thickness.
# Water drains down, so the film is thin at the top (black: too thin to
# reflect) and thicker below, with swirls where it flows. Bright bands are
# drawn as dots, as many as the light reflected there.

def soap_film():
    rnd = random.Random(4)
    cx, cy, radius = W / 2, H / 2, 212.0
    lam, n_film = 589.0, 1.33
    swirls = [(-70, 40, 75, 2.2), (85, 95, 60, -2.6), (10, -60, 90, 1.4)]   # x, y, size, turn

    def thickness(x, y):
        for (sx, sy, size, turn) in swirls:
            dx, dy = x - sx, y - sy
            a = turn * math.exp(-(dx * dx + dy * dy) / (size * size))
            x, y = sx + dx * math.cos(a) - dy * math.sin(a), sy + dx * math.sin(a) + dy * math.cos(a)
        depth = (y + radius) / (2 * radius)            # 0 at the top, 1 at the bottom
        return 20 + 1500 * max(depth, 0.0) ** 1.6

    points = []
    while len(points) < 15000:
        x, y = rnd.uniform(-radius, radius), rnd.uniform(-radius, radius)
        if x * x + y * y > radius * radius:
            continue
        reflected = math.sin(2 * math.pi * n_film * thickness(x, y) / lam) ** 2
        if rnd.random() < reflected ** 1.5:
            points.append((cx + x, cy + y))
    parts = svg_start("""  .light { fill: none; stroke: %s; stroke-linecap: round; stroke-opacity: 0.6; opacity: 0; animation: on 1.2s ease-out forwards; }
  .ring { fill: none; stroke: %s; stroke-width: 2; stroke-opacity: 0.6; }
  @keyframes on { to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .light { animation: none; opacity: 1; } }""" % (NAVY, STEEL))
    crop(parts, 450)
    # from the top down, as the film drains
    points.sort(key=lambda p: p[1])
    batches = 6
    for b in range(batches):
        d, width = dots(points[b * len(points) // batches:(b + 1) * len(points) // batches], 0.8)
        parts.append('<path class="light" style="animation-delay:%.2fs" stroke-width="%.1f" d="%s"/>' % (0.1 + 0.3 * b, width, d))
    parts.append('<circle class="ring" cx="%.1f" cy="%.1f" r="%.1f"/>' % (cx, cy, radius + 2))
    svg_end(parts, "hero-15.svg")

bubble_chamber()
chladni()
venus_rose()
harmonograph()
interference()
lensing()
hydrogen()
double_slit()
galaxy()
pendulum_wave()
lorenz()
magnet()
soap_film()

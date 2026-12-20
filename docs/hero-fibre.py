"""Draws images/hero-fibre.svg: light carried by a bundle of glass fibres.

Run it again after a change:  python3 docs/hero-fibre.py
It needs only Python 3, no packages.

Three glass fibres leave a bundle on the left and sweep to the right in a
gentle S, fanning out. Light enters each fibre's end face; inside, every
ray goes straight until it meets the fibre's wall. There it is reflected
whole if it meets the wall at more than the critical angle,
sin(theta_c) = n_out / n_core (total internal reflection), so the light
follows the fibre's curve in zigzags. One fibre is bent too tightly: at
its sharpest bend some rays meet the wall too steeply, are not trapped,
and leave the glass (refracted by Snell's law) in a fine spray. At the far
end the light leaves each fibre through its flat end face.

All of it is traced, not drawn by hand: the walls are fine polylines, each
ray is followed bounce by bounce.
"""

import math

W, H = 900, 470
NAVY = "#304a6b"
STEEL = "#8a9db4"
GLASS = "#eef3f8"

N_CORE = 1.5
N_OUT = 1.2                    # the cladding round each fibre
CRITICAL = math.asin(N_OUT / N_CORE)

HALF = 19.0                     # the fibre's half-width
X_LEFT, X_RIGHT = 80.0, 790.0
LEFT_YS = [205 + 40 * i for i in range(3)]      # bundled, nearly touching
RIGHT_YS = [110 + 150 * i for i in range(3)]    # fanned out
LEAKY = 0                      # the fibre bent too tightly
STEP = 1.5                     # the walls' polyline step (px)
# the rays entering each fibre: their angle in the glass (radians) and
# where on the end face they enter (shares of HALF), mixed so the fibre
# fills evenly with light
RAY_ANGLES = (-0.24, -0.18, -0.12, -0.06, 0.0, 0.06, 0.12, 0.18, 0.24)
RAY_OFFSETS = (0.7, -0.35, 0.45, -0.7, 0.1, 0.6, -0.5, 0.25, -0.15)
OUT_LENGTH = 110               # how far the light is drawn after leaving


def smooth(t):
    return t * t * (3 - 2 * t)


def centre_y(i, x):
    """The middle line of fibre i: from the bundle to its place on the
    right in an S, plus, for the leaky fibre, a tight kink."""
    t = (x - X_LEFT) / (X_RIGHT - X_LEFT)
    y = LEFT_YS[i] + (RIGHT_YS[i] - LEFT_YS[i]) * smooth(t)
    y += 18 * math.sin(2 * math.pi * t)
    if i == LEAKY:
        y -= 38 * math.exp(-((x - 430) / 70) ** 2)
    return y


def walls(i):
    """The fibre's two walls, offset HALF either side of its middle line."""
    xs = [X_LEFT + STEP * k for k in range(int((X_RIGHT - X_LEFT) / STEP) + 1)]
    upper, lower, radius = [], [], float("inf")
    for x in xs:
        dy = (centre_y(i, x + 0.5) - centre_y(i, x - 0.5))
        d2 = centre_y(i, x + 0.5) - 2 * centre_y(i, x) + centre_y(i, x - 0.5)
        length = math.hypot(1, dy)
        nx, ny = -dy / length, 1 / length                   # the normal, pointing down
        y = centre_y(i, x)
        upper.append((x - nx * HALF, y - ny * HALF))
        lower.append((x + nx * HALF, y + ny * HALF))
        if abs(d2) > 1e-12:
            radius = min(radius, (1 + dy * dy) ** 1.5 / abs(d2 / 0.25))
    return upper, lower, radius


def cross(p, d, a, b):
    """How far along d the ray from p meets segment a-b, or None."""
    ex, ey = b[0] - a[0], b[1] - a[1]
    det = d[0] * ey - d[1] * ex
    if abs(det) < 1e-12:
        return None
    wx, wy = a[0] - p[0], a[1] - p[1]
    s = (wx * ey - wy * ex) / det
    u = (wx * d[1] - wy * d[0]) / det
    if s > 1e-6 and -1e-9 <= u <= 1 + 1e-9:
        return s
    return None


def refract_out(d, normal, n_after=N_OUT):
    """The direction leaving the glass (into index n_after) across a
    surface whose normal points out (Snell's law)."""
    cos_i = d[0] * normal[0] + d[1] * normal[1]
    ratio = N_CORE / n_after
    k = 1 - ratio ** 2 * (1 - cos_i ** 2)
    t = math.sqrt(k) - ratio * cos_i
    v = (ratio * d[0] + t * normal[0], ratio * d[1] + t * normal[1])
    length = math.hypot(*v)
    return (v[0] / length, v[1] / length)


def trace(i, offset, angle):
    """One ray through fibre i: its path inside, and how it leaves
    ('end' through the far face, or 'leak' through the wall)."""
    upper, lower, _ = walls(i)
    segments = [(upper[k], upper[k + 1], -1) for k in range(len(upper) - 1)]
    segments += [(lower[k], lower[k + 1], 1) for k in range(len(lower) - 1)]
    end_face = (upper[-1], lower[-1])
    # start on the left face, along the fibre's direction there, tilted
    x0 = X_LEFT
    slope = centre_y(i, x0 + 0.5) - centre_y(i, x0)
    base = math.atan2(slope, 0.5)
    p = (x0, centre_y(i, x0) + offset * HALF)
    d = (math.cos(base + angle), math.sin(base + angle))
    path = [p]
    for _ in range(400):
        best, hit_seg = None, None
        for a, b, side in segments:
            s = cross(p, d, a, b)
            if s is not None and (best is None or s < best):
                best, hit_seg = s, (a, b, side)
        s_end = cross(p, d, *end_face)
        if s_end is not None and (best is None or s_end < best):
            p = (p[0] + s_end * d[0], p[1] + s_end * d[1])
            path.append(p)
            # out through the flat end face into the air
            fx, fy = end_face[1][0] - end_face[0][0], end_face[1][1] - end_face[0][1]
            length = math.hypot(fx, fy)
            face_normal = (fy / length, -fx / length)
            if face_normal[0] * d[0] + face_normal[1] * d[1] < 0:
                face_normal = (-face_normal[0], -face_normal[1])
            return path, "end", refract_out(d, face_normal, 1.0)
        assert best is not None, "a ray left the fibre unseen"
        p = (p[0] + best * d[0], p[1] + best * d[1])
        path.append(p)
        a, b, side = hit_seg
        ex, ey = b[0] - a[0], b[1] - a[1]
        length = math.hypot(ex, ey)
        normal = (-ey / length * -side, ex / length * -side)   # pointing out of the glass
        if normal[0] * d[0] + normal[1] * d[1] < 0:
            normal = (-normal[0], -normal[1])
        cos_i = normal[0] * d[0] + normal[1] * d[1]
        if math.acos(min(1.0, cos_i)) < CRITICAL:
            return path, "leak", refract_out(d, normal)
        d = (d[0] - 2 * cos_i * normal[0], d[1] - 2 * cos_i * normal[1])
    raise AssertionError("a ray bounced too often")


svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">' % (W, H, W, H)]
svg.append("""<style>
  /* Drawn in once: the light runs along the fibres, then leaves them. */
  .ray { fill: none; stroke: %s; stroke-width: 1.1; stroke-opacity: 0.4; stroke-linejoin: round;
         stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 2.2s ease-in-out forwards 0.2s; }
  .out { opacity: 0; animation: on 0.8s ease-out forwards 2.1s; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  @keyframes on { to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) {
    .ray { animation: none; stroke-dashoffset: 0; }
    .out { animation: none; opacity: 1; }
  }
</style>""" % NAVY)
svg.append("""<defs>
<linearGradient id="across" x1="0" x2="1" y1="0" y2="0">
  <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.07" stop-color="#fff"/>
  <stop offset="0.86" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<linearGradient id="updown" x1="0" x2="0" y1="0" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.1" stop-color="#fff"/>
  <stop offset="0.9" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<mask id="fade" maskUnits="userSpaceOnUse" x="0" y="0" width="%d" height="%d"><rect width="%d" height="%d" fill="url(#across)"/></mask>
<mask id="fade-updown" maskUnits="userSpaceOnUse" x="0" y="0" width="%d" height="%d"><rect width="%d" height="%d" fill="url(#updown)"/></mask>
</defs>""" % (W, H, W, H, W, H, W, H))

# neighbouring fibres must never touch: measured across the fibre, their
# middle lines stay more than a fibre's width apart
for i in range(len(LEFT_YS) - 1):
    for k in range(int(X_RIGHT - X_LEFT) + 1):
        x = X_LEFT + k
        slope = max(abs(centre_y(i, x + 0.5) - centre_y(i, x - 0.5)), abs(centre_y(i + 1, x + 0.5) - centre_y(i + 1, x - 0.5)))
        gap = (centre_y(i + 1, x) - centre_y(i, x)) / math.hypot(1, slope)
        assert gap > 2 * HALF + 1, "fibres %d and %d touch at x = %d" % (i, i + 1, x)

fibres, rays, outs = [], [], []
leaks = [0] * len(LEFT_YS)
for i in range(len(LEFT_YS)):
    upper, lower, radius = walls(i)
    assert radius > 1.5 * HALF, "fibre %d bends so tightly its walls would cross" % i
    outline = "M" + " L".join("%.1f %.1f" % q for q in upper) + " L" + " L".join("%.1f %.1f" % q for q in reversed(lower)) + " Z"
    fibres.append('<path d="%s" fill="%s" stroke="%s" stroke-width="1.5" stroke-linejoin="round"/>' % (outline, GLASS, STEEL))
    for offset, angle in zip(RAY_OFFSETS, RAY_ANGLES):
        path, how, d = trace(i, offset, angle)
        # the light coming in from the left, before the end face
        # in the air before the left face the ray is steeper:
        # sin(outside) = N_CORE sin(inside), measured from the fibre's axis
        start = path[0]
        base = math.atan2(centre_y(i, X_LEFT + 0.5) - centre_y(i, X_LEFT), 0.5)
        outside = base + math.asin(N_CORE * math.sin(angle))
        lead = (start[0] - 45 * math.cos(outside), start[1] - 45 * math.sin(outside))
        rays.append('<path class="ray" pathLength="1" d="M%.1f %.1f L%s"/>'
                    % (lead + (" L".join("%.1f %.1f" % q for q in path),)))
        last = path[-1]
        if how == "end":
            # through the flat end face: bent away from the axis by Snell's law
            out = (last[0] + OUT_LENGTH * d[0], last[1] + OUT_LENGTH * d[1])
            outs.append('<path d="M%.1f %.1f L%.1f %.1f"/>' % (last + out))
        else:
            leaks[i] += 1
            # the escaped light goes on until it meets another fibre
            reach = 95
            for j in range(len(LEFT_YS)):
                if j == i:
                    continue
                up, low, _ = walls(j)
                for wall in (up, low):
                    for k in range(len(wall) - 1):
                        t = cross(last, d, wall[k], wall[k + 1])
                        if t is not None:
                            reach = min(reach, t)
            out = (last[0] + reach * d[0], last[1] + reach * d[1])
            outs.append('<path d="M%.1f %.1f L%.1f %.1f" stroke-opacity="0.8"/>' % (last + out))
    print("fibre %d: tightest bend %.0f px, %d of %d rays leak" % (i, radius, leaks[i], len(RAY_ANGLES)))
assert leaks[LEAKY] > 0, "the tight fibre must leak"
assert sum(leaks) == leaks[LEAKY], "only the tight fibre may leak"

svg.append('<g mask="url(#fade)"><g mask="url(#fade-updown)">')
svg.extend(fibres)
svg.append('<g class="out" fill="none" stroke="%s" stroke-width="1.1" stroke-opacity="0.45" stroke-linecap="round">%s</g>' % (NAVY, "".join(outs)))
svg.extend(rays)
svg.append("</g></g>")
svg.append("</svg>")
open("images/hero-fibre.svg", "w").write("\n".join(svg) + "\n")
print("critical angle %.1f degrees" % math.degrees(CRITICAL))

"""Draws images/hero-caustic.svg: parallel light through a glass ball,
bent into a caustic.

Run it again after a change:  python3 docs/hero-caustic.py
It needs only Python 3, no packages.

Many parallel rays meet a glass sphere (index N). Each is refracted by
Snell's law where it enters and again where it leaves. Rays near the axis
meet at the paraxial focus, N R / (2 (N - 1)) from the centre; rays
further out are bent more and cross sooner (spherical aberration). Where
neighbouring rays cross, the light gathers into a bright curve with a cusp
on the axis: the caustic, the bright line at the bottom of a cup of tea.
Drawn as fine see-through lines, it shows by itself where they overlap.
"""

import math

W, H = 900, 470
NAVY = "#304a6b"
STEEL = "#8a9db4"
GLASS = "#eef3f8"

CENTRE = (300.0, 235.0)
R = 150.0
N = 1.5
RAYS = 71
START_X = 20
END_X = 890


def unit(v):
    length = math.hypot(v[0], v[1])
    return (v[0] / length, v[1] / length)


def refract(d, normal, n1, n2):
    """Ray direction d after crossing a surface whose normal points
    against d, from index n1 into n2 (Snell's law)."""
    cos_i = -(d[0] * normal[0] + d[1] * normal[1])
    ratio = n1 / n2
    k = 1 - ratio ** 2 * (1 - cos_i ** 2)
    if k < 0:
        return None
    t = ratio * cos_i - math.sqrt(k)
    return unit((ratio * d[0] + t * normal[0], ratio * d[1] + t * normal[1]))


def sphere_exit(p, d):
    """The far point where the ray from p (on the sphere) along d leaves it."""
    ox, oy = p[0] - CENTRE[0], p[1] - CENTRE[1]
    b = ox * d[0] + oy * d[1]
    s = -2 * b
    return (p[0] + s * d[0], p[1] + s * d[1])


def trace(h):
    """The path of the ray at height h above the axis."""
    y = CENTRE[1] - h
    x_in = CENTRE[0] - math.sqrt(R * R - h * h)
    p_in = (x_in, y)
    normal_out = unit((x_in - CENTRE[0], y - CENTRE[1]))
    d1 = refract((1.0, 0.0), normal_out, 1.0, N)
    p_out = sphere_exit(p_in, d1)
    normal_in = unit((CENTRE[0] - p_out[0], CENTRE[1] - p_out[1]))
    d2 = refract(d1, normal_in, N, 1.0)
    if d2 is None:
        return None
    s = (END_X - p_out[0]) / d2[0] if d2[0] > 0 else 2000
    end = (p_out[0] + s * d2[0], p_out[1] + s * d2[1])
    return [(START_X, y), p_in, p_out, end]


focus = CENTRE[0] + N * R / (2 * (N - 1))
small = trace(0.01 * R)
assert abs(small[3][0] - small[2][0]) > 0
cross = small[2][0] + (small[2][1] - CENTRE[1]) * (small[3][0] - small[2][0]) / (small[2][1] - small[3][1])
assert abs(cross - focus) < 1, "a ray near the axis must cross it at the paraxial focus"

heights = [R * (-0.96 + 1.92 * i / (RAYS - 1)) for i in range(RAYS)]
paths = [p for p in (trace(h) for h in heights) if p]

svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">' % (W, H, W, H)]
svg.append("""<style>
  /* Drawn in once: the light runs in from the left, through the ball, and
     gathers into its caustic. */
  .ray { fill: none; stroke: %s; stroke-width: 1.1; stroke-opacity: 0.32;
         stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1.8s ease-in-out forwards; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  @media (prefers-reduced-motion: reduce) {
    .ray { animation: none; stroke-dashoffset: 0; }
  }
</style>""" % NAVY)
# The light fades out towards the picture's edges, so no ray stops at a
# hard border: two masks, one across, one up and down.
svg.append("""<defs>
<linearGradient id="across" x1="0" x2="1" y1="0" y2="0">
  <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.14" stop-color="#fff"/>
  <stop offset="0.8" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<linearGradient id="updown" x1="0" x2="0" y1="0" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.18" stop-color="#fff"/>
  <stop offset="0.82" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<mask id="fade-across" maskUnits="userSpaceOnUse" x="0" y="0" width="%d" height="%d"><rect width="%d" height="%d" fill="url(#across)"/></mask>
<mask id="fade-updown" maskUnits="userSpaceOnUse" x="0" y="0" width="%d" height="%d"><rect width="%d" height="%d" fill="url(#updown)"/></mask>
</defs>""" % (W, H, W, H, W, H, W, H))
svg.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="%s"/>' % (CENTRE + (R, GLASS)))
svg.append('<g mask="url(#fade-across)"><g mask="url(#fade-updown)">')
for i, p in enumerate(paths):
    # the outer rays start a little later, so the light seems to sweep in
    delay = 0.1 + 0.4 * abs(i - (len(paths) - 1) / 2) / ((len(paths) - 1) / 2)
    d = "M" + " L".join("%.1f %.1f" % q for q in p)
    svg.append('<path class="ray" pathLength="1" style="animation-delay:%.2fs" d="%s"/>' % (delay, d))
svg.append("</g></g>")
svg.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="none" stroke="%s" stroke-width="2.5"/>' % (CENTRE + (R, STEEL)))
svg.append("</svg>")
open("images/hero-caustic.svg", "w").write("\n".join(svg) + "\n")
print("paraxial focus at x = %.0f; %d rays" % (focus, len(paths)))

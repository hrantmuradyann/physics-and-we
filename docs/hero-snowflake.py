"""Draws images/hero-12.svg: a snowflake, grown, one of the candidate
pictures for the home page's hero (the others: docs/hero-candidates.py).

Run it again after a change:  python3 docs/hero-snowflake.py
It needs only Python 3, no packages, and takes about a minute.

Reiter's model of snow-crystal growth (Chaos, Solitons & Fractals 23,
2005): a hexagonal grid of cells, each holding an amount of water s; a
cell is ice once s >= 1. Each step
  - a cell that is ice, or touches ice, is "receptive": it keeps its water
    and gains gamma more from the air;
  - every other cell's water diffuses: it moves alpha/2 of the way towards
    the average of its six neighbours;
  - the cells at the edge stay at the background vapour beta.
Water reaches the tips of the crystal first, so the tips grow fastest and
put out side branches: a fern-like (dendritic) star with the six-fold
symmetry of ice. With alpha = 1, beta = 0.4, gamma = 0.00005.

On the page the crystal grows out from its seed, in the order its cells
froze.
"""

import math

W, H = 900, 470
NAVY = "#304a6b"
R = 100                         # the grid's radius, in cells
ALPHA, BETA, GAMMA = 1.0, 0.4, 0.00005
SPACING = 2.15                  # px between neighbouring cells

# axial hexagonal coordinates (q, r), |q|, |r|, |q + r| <= R
cells, index = [], {}
for q in range(-R, R + 1):
    for r in range(-R, R + 1):
        if abs(q + r) <= R:
            index[(q, r)] = len(cells)
            cells.append((q, r))
n = len(cells)
DIRECTIONS = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, -1), (-1, 1)]
neighbours = [[index.get((q + a, r + b), -1) for a, b in DIRECTIONS] for q, r in cells]
edge = [any(j < 0 for j in row) for row in neighbours]

water = [BETA] * n
seed = index[(0, 0)]
water[seed] = 1.0
ice = [False] * n
ice[seed] = True
froze_at = [0] * n

step = 0
grown = False
while not grown and step < 6000:
    step += 1
    receptive = [ice[i] or any(j >= 0 and ice[j] for j in neighbours[i]) for i in range(n)]
    moving = [0.0 if receptive[i] else water[i] for i in range(n)]
    new = [0.0] * n
    for i in range(n):
        if edge[i]:
            new[i] = BETA
            continue
        a = neighbours[i]
        average = (moving[a[0]] + moving[a[1]] + moving[a[2]] + moving[a[3]] + moving[a[4]] + moving[a[5]]) / 6
        kept = water[i] + GAMMA if receptive[i] else 0.0
        new[i] = moving[i] + ALPHA / 2 * (average - moving[i]) + kept
    water = new
    for i in range(n):
        if not ice[i] and water[i] >= 1:
            ice[i] = True
            froze_at[i] = step
            q, r = cells[i]
            if max(abs(q), abs(r), abs(q + r)) >= R - 3:
                grown = True          # a tip has nearly reached the edge
print("grown in %d steps, %d cells of ice" % (step, sum(ice)))

# The picture: a dot for each cell of ice, in batches by when it froze.
batches = 12
groups = [[] for _ in range(batches)]
for i in range(n):
    if ice[i]:
        q, r = cells[i]
        x = W / 2 + (q + r / 2) * SPACING
        y = H / 2 + r * math.sqrt(3) / 2 * SPACING
        groups[min(batches - 1, froze_at[i] * batches // (step + 1))].append("M%.1f %.1fh0" % (x, y))

width = 2 * R * SPACING + 20
left = (W - width) / 2
top = (H - width) / 2
parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="%g %g %g %g" width="%g" height="%g">' % (left, top, width, width, width, width),
         """<style>
  .ice { fill: none; stroke: %s; stroke-width: 1.9; stroke-linecap: round; stroke-opacity: 0.7;
         opacity: 0; animation: on 0.5s ease-out forwards; }
  @keyframes on { to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .ice { animation: none; opacity: 1; } }
</style>""" % NAVY]
for b, group in enumerate(groups):
    if group:
        parts.append('<path class="ice" style="animation-delay:%.2fs" d="%s"/>' % (0.1 + 0.35 * b, "".join(group)))
parts.append("</svg>")
open("images/hero-12.svg", "w").write("\n".join(parts) + "\n")
print("wrote images/hero-12.svg")

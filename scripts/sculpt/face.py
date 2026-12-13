"""Anatomy pass over the approved head and torso. Returns new positions, topology untouched."""
import numpy as np
from brush import Clay, ss, spline, along


def anatomy(co, edges, tris, is_head):
    c = Clay(co, edges, tris)

    def front():
        return ss(-.018, -.055, c.p[:, 1]) * ss(.25, -.25, c.n[:, 1])

    def stroke(pts, amt, sig, ends=(.12, .12), mirror=True, sharp=False, acc=None):
        """Front-projected ridge (+) or groove (-) in metres. Points are (x, z)."""
        total = np.zeros(len(c.p)); near = c.p[:, 1] < -.02; q = c.p[near][:, [0, 2]]
        line = spline(pts)
        for s in ((1, -1) if mirror else (1,)):
            d, t = along(q, line * [s, 1])
            f = np.exp(-d / sig) if sharp else np.exp(-.5 * (d / sig)**2)
            total[near] = np.maximum(total[near], f * ss(0, ends[0] + 1e-6, t) * ss(1, 1 - ends[1] - 1e-6, t))
        total *= amt * front()
        if acc is None: c.push(total)
        else: acc += total

    def blob(x, z, amt, sx, sz, mirror=True, dirn=None):
        w = 0
        for s in ((1, -1) if mirror else (1,)):
            w = np.maximum(w, np.exp(-.5 * (((c.p[:, 0] - s * x) / sx)**2 + ((c.p[:, 2] - z) / sz)**2)))
        c.push(amt * w * front(), dirn)

    def stroke3(pts, amt, sig, ends=(.15, .15), mirror=True):
        total = np.zeros(len(c.p)); line = spline(pts)
        for s in ((1, -1) if mirror else (1,)):
            lo, hi = (line * [s, 1, 1]).min(0) - 3.5 * sig, (line * [s, 1, 1]).max(0) + 3.5 * sig
            near = ((c.p > lo) & (c.p < hi)).all(1)
            if not near.any(): continue
            d, t = along(c.p[near], line * [s, 1, 1])
            total[near] = np.maximum(total[near], np.exp(-.5 * (d / sig)**2) * ss(-.001, ends[0], t) * ss(1.001, 1 - ends[1], t))
        c.push(total * amt)

    def ball(x, y, z, amt, s, mirror=True, dirn=None):
        w = 0
        for k in ((1, -1) if mirror else (1,)):
            w = np.maximum(w, np.exp(-.5 * (((c.p - [k * x, y, z]) / s)**2).sum(1)))
        c.push(amt * w, dirn)

    if is_head:
        x, y, z = c.p.T; ax = np.abs(x)
        # 1. Melt voxel stair-steps: lips (rebuilt below), lids, ear, jaw.
        mouth = ss(1.35, .8, np.hypot(x / .031, (z - 1.662) / .0135)) * (y < -.06)
        c.smooth(mouth, 260)
        lids = ss(1.5, 1.1, np.hypot((ax - .0318) / .0165, (z - 1.731) / .0095)) * (y < -.055)
        c.smooth(lids, 10, True)
        ear = ss(.060, .066, ax) * (y > -.02) * (y < .05) * ss(1.672, 1.682, z) * ss(1.752, 1.744, z)
        c.smooth(ear, 12, True)
        c.smooth(np.full(len(c.p), .6), 4, True)
        # The old nasolabial cut left a scratch-like ridge. Melt it, a softer fold is added below.
        x, y, z = c.p.T; ax = np.abs(x)
        c.smooth(ss(1.3, .7, np.hypot((ax - .0335) / .0095, (z - 1.676) / .0170)) * (y < -.04), 220)
        # Ears stand slightly away from the head.
        flare = ear * ss(0, .012, y)
        c.p[:, 0] += np.sign(x) * flare * np.maximum(y, 0) * .20; c.normals()

        # 2. Eye aperture: pull the corners onto the eyeball and open it slightly.
        x, y, z = c.p.T
        for s in (1, -1):
            dx, dz = x - s * .0318, z - 1.731
            w = np.exp(-.5 * ((np.hypot(dx / .0150, dz / .0085))**4)) * (y < -.05)
            c.p[:, 0] -= w * dx * .10
            up = np.exp(-.5 * ((dx / .0105)**2 + ((z - 1.7365) / .0032)**2)) * (y < -.05)
            c.p[:, 2] += up * .0013
        c.normals()

        # 3. Brow, frown and forehead.
        x, y, z = c.p.T
        for s in (1, -1):  # concentrated, not sad: inner ends drop and close, outer arch lifts
            w = np.exp(-.5 * (((x - s * .0125) / .0085)**2 + ((z - 1.7505) / .0070)**2)) * front()
            c.p[:, 2] -= .0036 * w; c.p[:, 0] -= s * .0012 * w
            w = np.exp(-.5 * (((x - s * .044) / .0100)**2 + ((z - 1.7530) / .0060)**2)) * front()
            c.p[:, 2] += .0012 * w
        c.normals()
        blob(.0125, 1.7570, .0022, .0070, .0046)
        stroke([(.0085, 1.7435), (.020, 1.7490), (.038, 1.7555), (.057, 1.7475)], .0030, .0034, (.10, .30))
        stroke([(.0085, 1.7385), (.018, 1.7425), (.030, 1.7470)], -.0016, .0030)
        stroke([(.0042, 1.7440), (.0044, 1.7525), (.0070, 1.7640)], -.0017, .0014, (.35, .6))
        blob(0, 1.754, .0005, .0022, .0075, False)
        stroke([(-.034, 1.7755), (-.012, 1.7735), (.012, 1.7735), (.034, 1.7755)], -.0006, .0022, (.45, .45), False)
        stroke([(-.030, 1.787), (-.010, 1.785), (.010, 1.785), (.030, 1.787)], -.0004, .0024, (.45, .45), False)
        blob(.066, 1.762, -.0018, .009, .012)
        # Chiselled brow hairs, short oblique cuts over the ridge only.
        x, y, z = c.p.T; ax = np.abs(x)
        line = spline([(.0085, 1.7440), (.020, 1.7495), (.038, 1.7560), (.057, 1.7480)])
        d, t = along(np.stack([ax, z], 1), line)
        hairs = np.cos((ax * .85 - (z - 1.75) * .62) * 2 * np.pi / .0029 + 2.5 * np.sin(ax * 190))
        c.push(.00010 * hairs * np.exp(-.5 * (d / .0026)**4) * ss(0, .06, t) * ss(1, .8, t) * front())

        # 4. Lids: supratarsal fold, rims, hooding and tear trough.
        lid = [(.0180, 1.7325), (.0235, 1.7400), (.0320, 1.7425), (.0405, 1.7400), (.0475, 1.7330)]
        stroke(lid, -.0022, .0011, (.1, .12))
        stroke([(a, b - .0032) for a, b in lid], .0010, .0013)
        stroke([(.0195, 1.7275), (.025, 1.7236), (.032, 1.7222), (.039, 1.7238), (.0455, 1.7285)], .0010, .0012)
        stroke([(.0185, 1.7255), (.025, 1.7195), (.034, 1.7180), (.044, 1.7225)], -.0011, .0017, (.4, .4))
        blob(.045, 1.7445, .0022, .0075, .0035)
        stroke([(.0195, 1.7190), (.0265, 1.7125), (.0360, 1.7095)], -.0009, .0034, (.4, .5))

        # 5. Nose: blunter tip, cut alar wings, crisp dorsum.
        ball(0, -.1346, 1.690, .0042, [.007, .009, .008], False, (0, 1, 0))
        blob(.0140, 1.6890, .0012, .0036, .0045)
        stroke([(.0120, 1.7000), (.0172, 1.6985), (.0200, 1.6925), (.0190, 1.6855)], -.0012, .0016, (.5, .25))
        stroke([(.0068, 1.742), (.0066, 1.722), (.0078, 1.705)], .0008, .0022)

        ball(.0078, -.112, 1.6825, .0042, [.0021, .0045, .0024], True, (0, .25, 1))   # drill the nostrils

        # 6. Cheeks, nasolabial fold, jaw.
        blob(.047, 1.7060, .0024, .0120, .0065)
        blob(.047, 1.6780, -.0013, .0110, .0120)
        stroke([(.0212, 1.6940), (.0275, 1.6800), (.0320, 1.6650)], -.0014, .0030, (.35, .5))
        stroke([(.0262, 1.6960), (.0325, 1.6820), (.0365, 1.6670)], .0013, .0045, (.35, .5))
        ball(.060, -.012, 1.652, .0045, [.010, .016, .013])
        ball(.040, -.070, 1.628, .0022, [.012, .016, .010])

        # 7. Lips rebuilt on the cleaned surface.
        stroke([(-.0215, 1.6632), (-.0115, 1.6668), (-.0040, 1.6688), (0, 1.6676), (.0040, 1.6688), (.0115, 1.6668), (.0215, 1.6632)], .0038, .0027, (.30, .30), False)
        stroke([(-.0190, 1.6592), (-.0095, 1.6566), (0, 1.6560), (.0095, 1.6566), (.0190, 1.6592)], .0058, .0034, (.45, .45), False)
        ball(0, -.112, 1.6655, .0012, [.0030, .02, .0020], False)
        stroke([(-.0250, 1.6606), (-.0130, 1.6624), (-.0045, 1.6630), (0, 1.6618), (.0045, 1.6630), (.0130, 1.6624), (.0250, 1.6606)], -.0036, .0009, (.16, .16), False)
        stroke([(-.0230, 1.6650), (-.0110, 1.6710), (-.0042, 1.6730), (0, 1.6716), (.0042, 1.6730), (.0110, 1.6710), (.0230, 1.6650)], -.0007, .0009, (.1, .1), False)
        blob(.0258, 1.6604, -.0016, .0030, .0034)
        blob(.0052, 1.6790, .0009, .0016, .0045)
        blob(0, 1.6785, -.0011, .0024, .0045, False)
        stroke([(-.0175, 1.6505), (-.008, 1.6480), (.008, 1.6480), (.0175, 1.6505)], -.0022, .0040, (.3, .3), False)
        blob(0, 1.6310, .0016, .0120, .0080, False)
        blob(0, 1.6280, -.0005, .0030, .0050, False)

    # 8. Neck. Identical fields on head and torso, so their overlap keeps matching.
    stroke3([(.066, .016, 1.672), (.0545, -.012, 1.620), (.037, -.042, 1.565), (.0165, -.074, 1.517)], .0058, .0072, (.55, .10))
    stroke3([(.040, -.030, 1.612), (.026, -.050, 1.566), (.0120, -.066, 1.528)], -.0036, .0066, (.45, .25))
    stroke3([(.064, .008, 1.600), (.053, -.018, 1.560), (.040, -.048, 1.530)], -.0035, .0075, (.3, .2))
    ball(0, -.056, 1.585, .0046, [.0090, .015, .0120], False)
    
    ball(0, -.076, 1.512, -.0080, [.0095, .016, .0090], False)
    stroke3([(.015, -.084, 1.503), (.055, -.082, 1.513), (.105, -.062, 1.528), (.150, -.030, 1.540)], .0042, .0070, (.12, .3))
    stroke3([(.050, -.060, 1.537), (.085, -.045, 1.545)], -.0040, .0120, (.2, .3))
    for z0, k in ((1.5985, .0009), (1.5735, .0010)):
        line = [(-.048, -.030, z0 + .006), (-.024, -.052, z0 + .001), (0, -.058, z0), (.024, -.052, z0 + .001), (.048, -.030, z0 + .006)]
        stroke3(line, -k, .0016, (.3, .3), False)
    ball(.067, .012, 1.604, .0032, [.012, .022, .014])
    c.smooth(np.full(len(c.p), .5), 3, True)
    return c.p

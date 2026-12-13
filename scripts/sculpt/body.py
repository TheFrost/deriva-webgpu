"""Anatomy below the collarbones: torso, arms, legs, hands and feet. Bind pose, metres."""
import numpy as np
from brush import Clay, ss, spline, along

SHOULDER, ELBOW, WRIST, HAND = (.190, .015, 1.440), (.290, .021, 1.211), (.405, -.037, .936), (.443, -.043, .832)
HIP, KNEE, ANKLE = (.089, .019, .935), (.092, -.025, .535), (.107, .014, .080)
DIGITS = {'Index': ((.436, -.064, .883), (.451, -.077, .802)), 'Middle': ((.439, -.043, .883), (.451, -.044, .771)),
          'Ring': ((.437, -.019, .883), (.448, -.016, .786)), 'Pinky': ((.432, .001, .888), (.440, .012, .806)),
          'Thumb': ((.414, -.053, .924), (.418, -.105, .857))}


def anatomy(co, edges, tris):
    c = Clay(co, edges, tris)
    ax0 = np.abs(co[:, 0]); z0 = co[:, 2]
    brink = np.interp(z0, [.72, 1.19, 1.30, 1.38, 1.48, 1.56], [.245, .207, .207, .174, .136, .145])
    arm = ss(-.012, .030, ax0 - brink) * ss(.70, .78, z0)
    trunk = (1 - arm) * ss(.93, 1.00, z0)

    def face(axis):      # how squarely the surface faces front (-y), back (+y) or outwards (side)
        n = {'front': -c.n[:, 1], 'back': c.n[:, 1], 'side': np.abs(c.n[:, 0])}[axis]
        return ss(-.05, .45, n)

    def stroke(pts, amt, sig, axis='front', ends=(.15, .15), mirror=True, mask=None, one_sided=0):
        """Projected ridge (+) or groove (-). Points are (x, z), or (y, z) for the side."""
        mask = trunk if mask is None else mask
        near = mask > .01; line = spline(pts); total = np.zeros(len(c.p))
        q = c.p[near][:, [1 if axis == 'side' else 0, 2]]
        for s in ((1, -1) if mirror and axis != 'side' else (1,)):
            d, t = along(q, line * [s, 1])
            total[near] = np.maximum(total[near], np.exp(-.5 * (d / sig)**2) * ss(-1e-3, ends[0] + 1e-3, t) * ss(1.001, 1 - ends[1] - 1e-3, t))
        c.push(total * amt * mask * face(axis))

    def blob(x, z, amt, sx, sz, axis='front', mirror=True, mask=None):
        mask = trunk if mask is None else mask; w = 0; u = c.p[:, 1 if axis == 'side' else 0]
        for s in ((1, -1) if mirror and axis != 'side' else (1,)):
            w = np.maximum(w, np.exp(-.5 * (((u - s * x) / sx)**2 + ((c.p[:, 2] - z) / sz)**2)))
        c.push(amt * w * mask * face(axis))

    def limb(a, b, mask, bulges=(), lines=(), slim=0):
        """Work in (t along the bone, angle around it). 0 deg is the front, + turns outwards on both sides."""
        for s in (1, -1):
            A, B = np.array(a) * [s, 1, 1], np.array(b) * [s, 1, 1]; L = np.linalg.norm(B - A); d = (B - A) / L
            f = np.array([0, -1., 0]); f -= d * (f @ d); f /= np.linalg.norm(f)
            o = np.array([s, 0., 0]); o -= d * (o @ d) + f * (o @ f); o /= np.linalg.norm(o)
            sel = np.flatnonzero((mask > .01) & (c.p[:, 0] * s > 0)); total = np.zeros(len(c.p))

            def frame():
                q = c.p[sel] - A; t = q @ d / L; r = q - (q @ d)[:, None] * d
                return t, np.degrees(np.arctan2(r @ o, r @ f)), np.linalg.norm(r, axis=1)
            t, phi, r = frame()
            total[sel] -= slim * r * ss(.15, .40, t) * ss(1.10, .90, t)
            for t0, p0, amt, st, sp in bulges:
                dp = (phi - p0 + 180) % 360 - 180
                total[sel] += amt * np.exp(-.5 * (((t - t0) / st)**2 + (dp / sp)**2))
            for pts, amt, sig in lines:
                P = spline(pts); R = np.median(r[(t > .1) & (t < .9)]) if len(r) else .04
                best = np.full(len(sel), 9.); pos = np.zeros(len(sel))
                for wrap in (-360, 0, 360):
                    dd, tt = along(np.stack([t * L, np.radians(phi + wrap) * R], 1), np.stack([P[:, 0] * L, np.radians(P[:, 1]) * R], 1))
                    m = dd < best; best[m] = dd[m]; pos[m] = tt[m]
                total[sel] += amt * np.exp(-.5 * (best / sig)**2) * ss(-.001, .2, pos) * ss(1.001, .8, pos)
            c.push(total * mask)

    def ball(p, amt, s, dirn=None, facing=None):
        w = 0
        for k in (1, -1): w = np.maximum(w, np.exp(-.5 * (((c.p - np.array(p) * [k, 1, 1]) / s)**2).sum(1)))
        c.push(amt * w * (1 if facing is None else face(facing)), dirn)

    x, y, z = c.p.T; ax = np.abs(x)
    # The block-shaped abdomen of the base: melt it, sparing the navel, and carve a real one.
    navel = np.exp(-.5 * ((x / .013)**2 + ((z - 1.138) / .014)**2))
    c.smooth(trunk * face('front') * ss(.125, .100, ax) * ss(1.055, 1.085, z) * ss(1.350, 1.325, z) * (1 - navel), 170)

    # Pectorals: full belly, undercut lower border, deltoid furrow, sternum.
    blob(.075, 1.400, .0090, .046, .036)
    stroke([(.014, 1.350), (.045, 1.332), (.085, 1.334), (.120, 1.356), (.146, 1.388)], .0062, .0130, ends=(.1, .2))
    stroke([(.010, 1.332), (.045, 1.311), (.090, 1.314), (.126, 1.338), (.150, 1.372)], -.0062, .0095, ends=(.4, .25))
    stroke([(0, 1.480), (0, 1.400), (0, 1.325)], -.0032, .0090, ends=(.2, .25), mirror=False)
    stroke([(.092, 1.498), (.128, 1.452), (.150, 1.405)], -.0022, .0120, ends=(.35, .35), mask=np.maximum(trunk, arm))
    blob(.101, 1.362, .0014, .0090, .0085); blob(.101, 1.362, .0042, .0036, .0034)
    # Rib cage arch and flanks.
    stroke([(.010, 1.302), (.038, 1.286), (.068, 1.248), (.092, 1.196)], -.0040, .0100, ends=(.45, .3))
    stroke([(.030, 1.306), (.062, 1.282), (.090, 1.240), (.108, 1.200)], .0030, .0125, ends=(.35, .3))
    # Rectus abdominis.
    stroke([(0, 1.310), (0, 1.230), (0, 1.152)], -.0040, .0075, ends=(.25, .2), mirror=False)
    stroke([(0, 1.122), (0, 1.080), (0, 1.030)], -.0026, .0070, ends=(.2, .3), mirror=False)
    stroke([(.066, 1.262), (.077, 1.205), (.074, 1.135), (.052, 1.050)], -.0048, .0110, ends=(.25, .3))
    for zc, k in ((1.268, 1.), (1.218, 1.), (1.166, .8)):
        stroke([(.004, zc - .003), (.030, zc + .002), (.066, zc + .009)], -.0029 * k, .0068, ends=(.2, .4))
    for zc, k in ((1.291, .8), (1.243, 1.), (1.192, 1.), (1.142, .6)): blob(.035, zc, .0032 * k, .0215, .0180)
    blob(.030, 1.088, .0030, .026, .028)
    ball((0, -.094, 1.139), -.0040, [.0055, .03, .0060], facing='front')
    stroke([(-.011, 1.147), (0, 1.151), (.011, 1.147)], .0022, .0040, mirror=False)
    # External obliques over the hip, and the iliac furrow that frames the belly.
    blob(.118, 1.118, .0080, .026, .030); blob(-.005, 1.120, .0075, .050, .028, 'side')
    stroke([(.138, 1.085), (.105, 1.062), (.068, 1.018), (.040, .975)], -.0062, .0090, ends=(.2, .3))
    # Serratus: interlocking fingers of muscle below the armpit.
    for i in range(4):
        zc = 1.318 - .031 * i
        stroke([(-.070 + .005 * i, zc - .014), (-.040 + .006 * i, zc + .002), (-.006 + .008 * i, zc + .016)], .0034 - .0005 * i, .0085, 'side', (.25, .35))
        stroke([(-.068 + .005 * i, zc - .030), (-.038 + .006 * i, zc - .014), (-.004 + .008 * i, zc)], -.0028, .0055, 'side', (.25, .35))
    stroke([(.020, 1.380), (.030, 1.300), (.030, 1.220), (.015, 1.140)], .0055, .0160, 'side', (.2, .3))
    # Back: spine, scapulae, erectors.
    stroke([(0, 1.500), (0, 1.350), (0, 1.200), (0, 1.060)], -.0050, .0100, 'back', (.2, .15), False)
    stroke([(.030, 1.240), (.034, 1.160), (.034, 1.080)], .0048, .0140, 'back', (.3, .2))
    stroke([(.055, 1.455), (.062, 1.400), (.080, 1.330)], .0026, .0160, 'back', (.35, .35))
    stroke([(.078, 1.318), (.105, 1.330), (.130, 1.360)], -.0020, .0150, 'back', (.35, .35))

    limb(SHOULDER, ELBOW, arm, bulges=[
        (.56, -8, .0068, .17, 40), (.10, 45, .0035, .16, 55), (.50, 172, .0055, .18, 42), (.92, 110, .0030, .06, 30)],
        lines=[([(.26, -62), (.44, 5), (.56, 62), (.42, 120), (.28, 165)], -.0036, .0090),
               ([(.52, 74), (.74, 76), (.98, 66)], -.0044, .0070), ([(.36, -88), (.66, -80), (.98, -60)], -.0044, .0070)], slim=.10)
    limb(ELBOW, WRIST, arm, bulges=[
        (.16, 52, .0062, .13, 34), (.22, -58, .0055, .15, 38), (.30, 130, .0034, .16, 40), (.97, 92, .0030, .03, 24), (.98, -100, .0026, .03, 24)],
        lines=[([(-.02, 18), (.18, 4), (.45, -4), (.70, -6)], -.0042, .0068), ([(.10, 96), (.35, 92), (.70, 92)], -.0030, .0060),
               ([(.12, -8), (.30, -22), (.52, -14), (.78, -24), (.98, -18)], .0017, .0030), ([(.30, 46), (.50, 34), (.72, 42), (.95, 60)], .0016, .0030)])

    leg = ss(1.00, .93, z0) * (1 - arm) * ss(.02, .05, z0)
    limb(HIP, KNEE, leg, bulges=[
        (.84, -48, .0088, .065, 26), (.70, 58, .0066, .14, 32), (.52, 4, .0056, .20, 26), (.55, 172, .0050, .20, 45), (.35, -80, .0040, .18, 40)],
        lines=[([(.35, 32), (.65, 30), (.90, 22)], -.0048, .0080), ([(.48, -24), (.70, -22), (.88, -14)], -.0040, .0075),
               ([(.30, 98), (.60, 100), (.92, 96)], -.0046, .0085), ([(.40, -100), (.70, -96), (.95, -96)], -.0038, .0085)])
    front = leg * face('front')
    for (px, pz, amt, sx, sz) in ((.094, .549, .0072, .0190, .0190), (.094, .590, -.0040, .022, .011), (.067, .532, -.0040, .009, .016),
                                  (.120, .536, -.0040, .009, .016), (.095, .484, .0042, .011, .016), (.072, .500, .0026, .012, .013), (.117, .502, .0026, .012, .013)):
        blob(px, pz, amt, sx, sz, mask=front)
    stroke([(.074, .566), (.094, .574), (.114, .566)], -.0024, .0050, mask=front)
    limb(KNEE, ANKLE, leg, bulges=[
        (.26, 30, .0052, .14, 26), (.24, -112, .0070, .11, 34), (.20, 124, .0060, .11, 34), (.45, 85, .0030, .14, 30), (.50, 180, .0030, .12, 40)],
        lines=[([(.06, -4), (.35, -10), (.70, -14), (.94, -20)], .0042, .0072), ([(.10, 62), (.40, 60), (.78, 50)], -.0036, .0070),
               ([(.16, -66), (.40, -62), (.72, -66)], -.0042, .0080), ([(.40, 150), (.62, 140), (.92, 130)], -.0040, .0075), ([(.42, -150), (.62, -140), (.92, -130)], -.0040, .0075)])
    ball((.074, .012, .092), .0058, [.013, .013, .014]); ball((.141, .020, .074), .0062, [.013, .013, .014])

    # Feet: tendons fanning to the toes. Hands: knuckles, tendons and finger joints.
    ft = ss(.11, .07, z0)
    toes = ((.098, -.196), (.116, -.198), (.131, -.190), (.144, -.178), (.155, -.163))
    for tx, ty in toes:
        for s in (1, -1):
            d, t = along(c.p[:, :2], spline([(s * .110, -.045), (s * (.6 * tx + .044), -.100), (s * tx, ty + .030)]))
            c.push(.0022 * np.exp(-.5 * (d / .0038)**2) * ss(0, .3, t) * ss(1, .8, t) * ft * ss(.2, .6, c.n[:, 2]))
    for name, (a, b) in DIGITS.items():
        a, b = np.array(a), np.array(b)
        out = ss(0, .5, c.n[:, 0] * np.sign(c.p[:, 0]))      # back of the hand faces outwards
        for s in (1, -1):
            for k, amt, r in ((-.02, .0030, .0070), (.46, .0016, .0055), (.76, .0010, .0045)):
                q = (a + (b - a) * k) * [s, 1, 1]
                c.push(amt * np.exp(-.5 * (((c.p - q) / r)**2).sum(1) * .55) * (out if name != 'Thumb' else .6))
            if name != 'Thumb':
                d, t = along(c.p, spline([np.array((.412, -.036, .925)) * [s, 1, 1], a * [s, 1, 1]]))
                c.push(.0020 * np.exp(-.5 * (d / .0085)**2) * out * ss(0, .3, t) * ss(1.02, .9, t))
    c.smooth(np.full(len(c.p), .5), 2, True)
    return c.p

"""Small numpy sculpting kit. Blender space: metres, Z up, the face looks towards -Y."""
import bpy
import numpy as np


def coords(me):
    a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a)
    return a.reshape(-1, 3).astype(np.float64)


def evaluated(ob):
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    m = e.to_mesh(); a = coords(m); e.to_mesh_clear()
    return a


def topology(me):
    ed = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', ed)
    lt = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lt)
    start = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_start', start)
    total = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', total)
    tris = []
    for k in range(1, total.max() - 1):
        ok = total > k + 1
        tris.append(np.stack([lt[start[ok]], lt[start[ok] + k], lt[start[ok] + k + 1]], 1))
    return ed.reshape(-1, 2), np.concatenate(tris)


class Clay:
    def __init__(self, co, edges, tris):
        self.p, self.e, self.t = co.copy(), edges, tris
        self.deg = np.maximum(1, np.bincount(edges.ravel(), minlength=len(co)))
        self.normals()

    def normals(self):
        a, b, c = (self.p[self.t[:, i]] for i in range(3))
        f = np.cross(b - a, c - a); n = np.zeros_like(self.p)
        for i in range(3):
            for k in range(3):
                n[:, k] += np.bincount(self.t[:, i], f[:, k], len(self.p))
        self.n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

    def average(self, a):
        out = np.empty_like(a); i, j = self.e.T
        for k in range(a.shape[1]):
            out[:, k] = np.bincount(i, a[j, k], len(a)) + np.bincount(j, a[i, k], len(a))
        return out / self.deg[:, None]

    def smooth(self, w, n, taubin=False):
        """w: weight per vertex. Taubin keeps volume, plain Laplacian melts detail away."""
        w = w[:, None]
        for k in range(n):
            self.p += w * .5 * (self.average(self.p) - self.p)
            if taubin: self.p -= w * .53 * (self.average(self.p) - self.p)
        self.normals()

    def push(self, amount, along=None):
        self.p += amount[:, None] * (self.n if along is None else np.asarray(along, float))


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def spline(pts, n=48):
    """Catmull-Rom through the points."""
    p = np.asarray(pts, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        t = np.linspace(0, 1, n // (len(p) - 3) + 1, endpoint=i == len(p) - 3)[:, None]
        a, b, c, d = p[i - 1:i + 3]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return np.vstack(out)


def along(q, line):
    """Distance from each point to a polyline and normalised arc position."""
    seg = line[1:] - line[:-1]; ln = np.linalg.norm(seg, axis=1); s0 = np.r_[0, np.cumsum(ln)]
    best = np.full(len(q), np.inf); pos = np.zeros(len(q))
    for a, d, l, s in zip(line, seg, ln, s0):
        if l < 1e-9: continue
        t = np.clip(((q - a) @ d) / l**2, 0, 1)
        r = np.linalg.norm(q - a - t[:, None] * d, axis=1); m = r < best
        best[m] = r[m]; pos[m] = (s + t[m] * l) / s0[-1]
    return best, pos

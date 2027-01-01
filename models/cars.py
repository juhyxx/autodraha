"""Car models for the slot racing game. Run:
   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P models/cars.py -- [folder for previews]
Writes the models into ../cars/<id>.json (properties tuned by hand stay as they are) and cars.blend, and runs ../build.py. X points forward, Z up, the front axle is at x = 0. One unit is 10 cm."""
import bpy, math, json, sys, os
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
parts, node = [], 'body'

# ---------- building functions ----------
def add(name, verts, faces, mat, uvs=None, mods=()):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.validate()
    if uvs:
        l = me.uv_layers.new(name='uv')
        for p in me.polygons:
            for li in p.loop_indices: l.data[li].uv = uvs[me.loops[li].vertex_index]
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    parts.append(dict(o=o, m=mat, node=node))
    for kind, kw in mods:
        k = o.modifiers.new(kind, kind)
        for a, v in kw.items(): setattr(k, a, v)
    return o

def loft(name, rings, mat, sub=2, crease=(), cap=(1, 1), endcrease=0.0):
    n = len(rings[0]); V = [v for r in rings for v in r]; F = []
    for i in range(len(rings) - 1):
        for j in range(n): F.append((i*n+j, i*n+(j+1) % n, (i+1)*n+(j+1) % n, (i+1)*n+j))
    if cap[0]: F.append(tuple(range(n))[::-1])
    if cap[1]: F.append(tuple((len(rings)-1)*n + j for j in range(n)))
    o = add(name, V, F, mat); me = o.data
    if crease or endcrease:
        at = me.attributes.new('crease_edge', 'FLOAT', 'EDGE')
        for e in me.edges:
            a, b = e.vertices
            if a // n != b // n and a % n == b % n: at.data[e.index].value = dict(crease).get(a % n, 0)
            elif a // n == b // n and a // n in (0, len(rings)-1): at.data[e.index].value = endcrease
    if sub:
        k = o.modifiers.new('s', 'SUBSURF'); k.levels = k.render_levels = sub
    fixnormals(o); return o

def fixnormals(o):
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()

def half(x, pts):
    """Symmetric cross-section: points (y, z) from the top centre to the bottom centre."""
    r = [Vector((x(p) if callable(x) else x, p[0], p[1])) for p in pts]
    return r + [Vector((v.x, -v.y, v.z)) for v in reversed(r) if abs(v.y) > 1e-6]

def lathe(name, prof, c, mat, seg=36, axis='Y', closed=False, flip=1):
    V, F = [], []; n = len(prof)
    for i in range(seg):
        a = 2*math.pi*i/seg
        for r, h in prof:
            h *= flip
            V.append(Vector(c) + (Vector((r*math.cos(a), h, r*math.sin(a))) if axis == 'Y' else Vector((r*math.cos(a), r*math.sin(a), h)) if axis == 'Z' else Vector((h, r*math.cos(a), r*math.sin(a)))))
    for i in range(seg):
        for j in range(n if closed else n-1):
            a, b = i*n+j, i*n+(j+1) % n; k = ((i+1) % seg)*n
            F.append((a, b, k+(j+1) % n, k+j))
    o = add(name, V, F, mat); fixnormals(o)
    if axis == 'Y' and flip < 0: pass
    return o

def smooth_path(P, n=8, closed=False):
    P = [Vector(p) for p in P]; out = []; m = len(P)
    for i in range(m if closed else m-1):
        g = lambda k: P[k % m] if closed else P[max(0, min(m-1, k))]
        a, b, c, d = g(i-1), g(i), g(i+1), g(i+2)
        for k in range(n):
            t = k/n; out.append(.5*((2*b) + (c-a)*t + (2*a-5*b+4*c-d)*t*t + (3*b-a-3*c+d)*t**3))
    if not closed: out.append(P[-1])
    return out

def tube(name, P, r, mat, seg=10, smooth=0, flat=1.0, closed=False):
    if smooth: P = smooth_path(P, smooth, closed)
    P = [Vector(p) for p in P]; V, F = [], []; m = len(P); up = Vector((0, 0, 1)); last = None
    for i, p in enumerate(P):
        t = (P[(i+1) % m] - P[i-1]) if closed else (P[min(i+1, m-1)] - P[max(i-1, 0)]); t.normalize()
        s = t.cross(last if last else (up if abs(t.z) < .95 else Vector((1, 0, 0)))); s.normalize(); u = s.cross(t); last = u.copy()
        for k in range(seg):
            a = 2*math.pi*k/seg; V.append(p + s*math.cos(a)*r + u*math.sin(a)*r*flat)
    for i in range(m if closed else m-1):
        for k in range(seg): j = (i+1) % m; F.append((i*seg+k, i*seg+(k+1) % seg, j*seg+(k+1) % seg, j*seg+k))
    if not closed: F += [tuple(range(seg))[::-1], tuple((m-1)*seg+k for k in range(seg))]
    o = add(name, V, F, mat); fixnormals(o); return o

def box(name, c, s, mat, bevel=.1, rot=(0, 0, 0), seg=2):
    from mathutils import Euler
    R = Euler(rot).to_matrix(); V = [Vector(c) + R @ Vector((x*s[0]/2, y*s[1]/2, z*s[2]/2)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    return add(name, V, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, mods=[('BEVEL', dict(width=bevel, segments=seg))] if bevel else ())

def plate(name, pts, thick, mat, bevel=.05, axis='Z', at=0):
    """A plate from an outline; axis is the direction of its thickness."""
    f = {'Z': lambda a, b, h: (a, b, h), 'Y': lambda a, b, h: (a, h, b), 'X': lambda a, b, h: (h, a, b)}[axis]; n = len(pts)
    V = [Vector(f(a, b, at - thick/2)) for a, b in pts] + [Vector(f(a, b, at + thick/2)) for a, b in pts]
    o = add(name, V, [tuple(range(n)), tuple(range(2*n-1, n-1, -1))] + [(i, i+n, (i+1) % n + n, (i+1) % n) for i in range(n)], mat, mods=[('BEVEL', dict(width=bevel, segments=2))] if bevel else ())
    fixnormals(o); return o

def sheet(name, nu, nv, fn, mat, thick=.12):
    V = [Vector(fn(i/nu, j/nv)) for i in range(nu+1) for j in range(nv+1)]; w = nv+1
    return add(name, V, [(i*w+j, (i+1)*w+j, (i+1)*w+j+1, i*w+j+1) for i in range(nu) for j in range(nv)], mat, mods=[('SOLIDIFY', dict(thickness=thick, offset=0))])

def ball(name, c, r, mat, seg=24):
    V, F = [], []; r = Vector(r) if hasattr(r, '__len__') else Vector((r, r, r)); h = seg//2
    for i in range(h+1):
        for j in range(seg): a, b = math.pi*i/h, 2*math.pi*j/seg; V.append(Vector(c) + Vector((r.x*math.sin(a)*math.cos(b), r.y*math.sin(a)*math.sin(b), r.z*math.cos(a))))
    for i in range(h):
        for j in range(seg): F.append((i*seg+j, (i+1)*seg+j, (i+1)*seg+(j+1) % seg, i*seg+(j+1) % seg))
    return add(name, V, F, mat)

def cut(o, cutter):
    """Cuts out a shape; the cut gets the material of the tool."""
    k = o.modifiers.new('cut', 'BOOLEAN'); k.object = cutter; k.operation = 'DIFFERENCE'; k.solver = 'EXACT'
    for p in parts:
        if p['o'] is cutter: p['skip'] = True; cm = p['m']
        if p['o'] is o: p.setdefault('cuts', []).append(cutter)
    cutter.hide_render = True

def evalmesh(o):
    return bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))

def decal(target, name, c, u, v, w, h, mat, off=.09, nu=8, nv=6, round_=False, shape=None):
    """A decal projected onto a surface. u = direction of the text, v = up; it is projected against u × v."""
    bpy.context.view_layer.update(); me = evalmesh(target); me.transform(target.matrix_world); t = BVHTree.FromPolygons([x.co for x in me.vertices], [tuple(p.vertices) for p in me.polygons])
    if mat.startswith('decal'): nu, nv = nu*2, nv*2
    c, u, v = Vector(c), Vector(u).normalized(), Vector(v).normalized(); n = u.cross(v).normalized(); V, UV, ok = [], [], []
    if round_:
        P = [(0, 0)] + [(r/6*math.cos(a*math.pi/14), r/6*math.sin(a*math.pi/14)) for r in range(1, 7) for a in range(28)]
        F = [(0, 1+a, 1+(a+1) % 28) for a in range(28)] + [(1+r*28+a, 1+(r+1)*28+a, 1+(r+1)*28+(a+1) % 28, 1+r*28+(a+1) % 28) for r in range(5) for a in range(28)]
    else:
        P = [(i/nu*2-1, j/nv*2-1) for i in range(nu+1) for j in range(nv+1)]; k = nv+1
        F = [(i*k+j, (i+1)*k+j, (i+1)*k+j+1, i*k+j+1) for i in range(nu) for j in range(nv)]
    for a, b in P:
        A, B = shape(a, b) if shape else (a, b)
        p = c + u*A*w/2 + v*B*h/2; hit = t.ray_cast(p + n*6, -n, 14)
        good = hit[0] is not None and abs(hit[1].dot(n)) > .12; ok.append(good); V.append(hit[0] + (hit[1] if hit[1].dot(n) > 0 else -hit[1])*off if good else p); UV.append(((a+1)/2, (b+1)/2))
    F = [f for f in F if all(ok[i] for i in f)]; bpy.data.meshes.remove(me)
    return add(name, V, F, mat, uvs=UV)

def sym(fn):
    for s in (1, -1): fn(s)

# ---------- wheels (the outer side faces +Y) ----------
def wheel(kind, r, w, style):
    global node; node = kind; h = w/2; b = .28*min(1, w/2.4); rr = r*(.62 if style in ('dish', 'mesh', 'mini', 'fuchs', 'five', 'cap', 'step', 'holes') else .56 if style == 'whitewall' else .74 if style == 'multi' else .68)
    lathe('tyre', [(rr, -h*.86), (rr+.12, -h*.97), (r-b*1.6, -h), (r-b*.5, -h*.95), (r, -h*.72), (r+.02, 0), (r, h*.72), (r-b*.5, h*.95), (r-b*1.6, h), (rr+.12, h*.97), (rr, h*.86)], (0, 0, 0), 'rubber', 44)
    lathe('barrel', [(rr, -h*.86), (rr*.96, -h*.6), (rr*.94, h*.5), (rr*.99, h*.84), (rr+.06, h*.93)], (0, 0, 0), 'rim', 40)
    lathe('back', [(0, -h*.3), (rr*.95, -h*.3)], (0, 0, 0), 'black', 28)
    if style != 'cover':  # tread grooves as on a toy
        for y in (-.4, 0, .4): lathe('groove', [(r+.03, y*w-.05), (r-.06, y*w), (r+.03, y*w+.05)], (0, 0, 0), 'black', 44)
    if style == 'dish':
        lathe('disc', [(rr*.95, h*.55), (rr*.8, h*.3), (rr*.42, h*.2), (rr*.36, h*.45), (rr*.3, h*.62), (0, h*.66)], (0, 0, 0), 'chrome', 32)
        for k in range(8): a = k*math.pi/4; lathe('hole', [(0, h*.34), (rr*.085, h*.34)], (rr*.62*math.cos(a), .05, rr*.62*math.sin(a)), 'black', 10)
    if style == 'step':  # smooth chrome disc with a stepped centre
        lathe('disc', [(rr*.96, h*.62), (rr*.84, h*.34), (rr*.56, h*.26), (rr*.52, h*.52), (rr*.34, h*.56), (rr*.31, h*.4), (rr*.2, h*.4), (rr*.18, h*.74), (0, h*.78)], (0, 0, 0), 'chrome', 36)
    if style == 'mesh':
        lathe('hub', [(rr*.34, h*.2), (rr*.32, h*.62), (rr*.2, h*.78), (0, h*.8)], (0, 0, 0), 'rim', 20)
        for k in range(20):
            a = k*2*math.pi/20
            for d in (-.24, .24): tube('spoke', [(rr*.28*math.cos(a), h*.55, rr*.28*math.sin(a)), (rr*.97*math.cos(a+d), h*.72, rr*.97*math.sin(a+d))], rr*.03, 'rim', 5)
        lathe('ring', [(rr*.62, h*.58), (rr*.66, h*.7), (rr*.7, h*.6)], (0, 0, 0), 'rim', 32)
    if style == 'mini':
        lathe('hub', [(rr*.36, h*.1), (rr*.34, h*.5), (rr*.2, h*.62), (rr*.18, h*.85), (0, h*.88)], (0, 0, 0), 'rim', 20)
        for k in range(8):
            a = k*math.pi/4; M = Matrix.Rotation(-a, 3, 'Y'); o = box('spoke', (rr*.65, h*.42, 0), (rr*.72, h*.34, rr*.24), 'rim', .05)
            for q in o.data.vertices: q.co.z *= 1.25 if q.co.x < rr*.6 else .85; q.co = M @ q.co
    if style == 'fuchs':  # five wide petals with black in between
        lathe('hub', [(rr*.3, h*.1), (rr*.28, h*.6), (rr*.18, h*.74), (0, h*.76)], (0, 0, 0), 'rim', 20)
        for k in range(5):
            a = k*2*math.pi/5; M = Matrix.Rotation(-a, 3, 'Y'); o = box('petal', (rr*.6, h*.5, 0), (rr*.74, h*.3, rr*.5), 'rim', .07)
            for q in o.data.vertices: q.co.z *= .62 if q.co.x < rr*.5 else 1.12; q.co = M @ q.co
    if style == 'five':  # five double spokes
        lathe('hub', [(rr*.26, h*.1), (rr*.24, h*.55), (rr*.12, h*.7), (0, h*.72)], (0, 0, 0), 'rim', 20)
        for k in range(5):
            for d in (-.17, .17): a = k*2*math.pi/5; tube('spoke', [(rr*.18*math.cos(a), h*.42, rr*.18*math.sin(a)), (rr*.97*math.cos(a+d), h*.6, rr*.97*math.sin(a+d))], rr*.075, 'rim', 8)
    if style == 'cap':  # light rim with a chrome hubcap
        lathe('disc', [(rr*.95, h*.5), (rr*.8, h*.35), (rr*.6, h*.4)], (0, 0, 0), 'white', 32); lathe('capc', [(rr*.68, h*.38), (rr*.66, h*.62), (rr*.5, h*.86), (rr*.25, h*1.0), (0, h*1.04)], (0, 0, 0), 'chrome', 32)
    if style == 'whitewall':  # white sidewall and a chrome hubcap
        lathe('wall', [(r*.82, h*.99), (r*.79, h*1.02), (rr*1.1, h*1.0), (rr*1.04, h*.97)], (0, 0, 0), 'white', 44); lathe('disc', [(rr*1.02, h*.8), (rr*.85, h*.5), (rr*.62, h*.55)], (0, 0, 0), 'paint', 32); lathe('capc', [(rr*.72, h*.5), (rr*.7, h*.75), (rr*.5, h*.98), (rr*.22, h*1.08), (0, h*1.1)], (0, 0, 0), 'chrome', 32)
    if style == 'holes':  # cast disc with five round holes
        lathe('disc', [(rr*.97, h*.72), (rr*.82, h*.5), (rr*.4, h*.42), (rr*.3, h*.58), (rr*.2, h*.7), (0, h*.72)], (0, 0, 0), 'rim', 36)
        for k in range(5): a = k*2*math.pi/5+.3; lathe('hole', [(0, h*.5+.06), (rr*.2, h*.5+.06)], (rr*.6*math.cos(a), 0, rr*.6*math.sin(a)), 'black', 18)
    if style == 'multi':  # twelve thin spokes, polished lip
        lathe('hub', [(rr*.26, h*.2), (rr*.24, h*.6), (rr*.14, h*.74), (0, h*.76)], (0, 0, 0), 'rim', 20); lathe('ring', [(rr*.99, h*.86), (rr*.95, h*.93), (rr*.88, h*.8)], (0, 0, 0), 'chrome', 40)
        for k in range(12): a = k*math.pi/6; tube('spoke', [(rr*.2*math.cos(a), h*.5, rr*.2*math.sin(a)), (rr*.92*math.cos(a), h*.8, rr*.92*math.sin(a))], rr*.055, 'rim', 6, flat=1.3)
    if style == 'cover':
        lathe('disc', [(rr*.99, h*.84), (rr*.9, h*.98), (rr*.55, h*.9), (rr*.25, h*.78), (rr*.22, h*.95), (rr*.12, h*1.0), (0, h*1.0)], (0, 0, 0), 'cover', 36)
        lathe('ringc', [(rr*.92, h*1.0), (rr*.86, h*1.0)], (0, 0, 0), 'accent', 36)
        for k in range(10): a = k*math.pi/5; tube('rib', [(rr*.3*math.cos(a), h*.84, rr*.3*math.sin(a)), (rr*.86*math.cos(a+.3), h*.985, rr*.86*math.sin(a+.3))], .045, 'black', 5)
        lathe('mark', [(r*.93, h*.985), (r*.86, h*1.012), (r*.83, h*1.012)], (0, 0, 0), 'mark', 44)
    node = 'body'

def driver(x, z, helmet='helmet', s=1.0, suit='suit'):
    ball('helmet', (x, 0, z), (1.3*s, 1.12*s, 1.25*s), helmet, 24)
    V = []  # visor
    sheet('visor', 12, 4, lambda a, b: (x + 1.36*s*math.cos((a-.5)*2.3)*math.cos((b-.35)*.75), 1.18*s*math.sin((a-.5)*2.3), z + 1.28*s*math.sin((b-.35)*.75)), 'visor', .05)
    ball('torso', (x-.5*s, 0, z-2.3*s), (1.6*s, 2.0*s, 1.6*s), suit, 20)
    for q in (1, -1): tube('arm', [(x-.2, q*1.7*s, z-1.9*s), (x+1.2*s, q*1.75*s, z-2.7*s), (x+2.7*s, q*.75*s, z-2.2*s)], .42*s, suit, 8, 6)

# ---------- modern Formula 1 ----------
def formule(kind):
    fer = kind == 'ferrari'
    # Colour split of the body by position
    def tub(c):
        if fer: return 'paint'
        return 'dark' if c.z < 2.7 + .06*(c.x+20) and c.x < 3 else 'paint'
    tw = 1.0 if fer else .92
    S = [(11.4, .75*tw, 1.75, 2.5), (10.2, 1.05*tw, 1.75, 2.95), (7, 1.35*tw, 2.0, 3.9), (3, 1.75, 2.35, 5.0), (-1, 2.25, 2.2, 5.9), (-5.5, 2.8, 1.7, 6.35), (-9, 3.3, 1.3, 6.5), (-13, 3.5, 1.2, 6.6), (-17, 3.4, 1.2, 6.7), (-20, 3.0, 1.2, 6.5)]
    tubo = body = loft('tub', [half(x, [(0, b), (w*.6, b-.02*(b-a)), (w*.98, b-.22*(b-a)), (w, a+.45*(b-a)), (w*.86, a+.1*(b-a)), (w*.45, a), (0, a)]) for x, w, a, b in S], tub, 2)
    if not fer: split(body, (2.7+.06*20, .06), (3, None))
    ck = loft('cockpitcut', [[Vector((x, y*k, z)) for x, y in [(-8.6, 0), (-9.2, 1.5), (-11, 2.15), (-14, 2.25), (-16.2, 1.8), (-16.6, 0), (-16.2, -1.8), (-14, -2.25), (-11, -2.15), (-9.2, -1.5)]] for z, k in [(3.4, .85), (5.6, 1), (8, 1.05)]], 'black', 1); cut(body, ck)
    tube('padding', [(-9.0, 1.0, 6.5), (-10.5, 2.15, 6.52), (-14, 2.42, 6.62), (-16.2, 1.9, 6.72)], .24, 'black', 8, 6); tube('padding', [(-9.0, -1.0, 6.5), (-10.5, -2.15, 6.52), (-14, -2.42, 6.62), (-16.2, -1.9, 6.72)], .24, 'black', 8, 6)
    # Engine cover with the airbox above the head
    def cov(c):
        if fer: return 'white' if c.z > 6.2 + (c.x+26)*.16 and c.x < -19.4 and c.x > -31 else 'paint'
        return 'dark' if c.z < 5.6 + (c.x+30)*.05 or c.x < -31 else 'paint'
    E = [(-16.7, .95, 6.6, 9.55), (-17.6, 1.35, 5.8, 9.9), (-20, 1.9, 4, 9.6), (-24, 2.0, 3, 8.6), (-28, 1.7, 2.5, 7.2), (-32, 1.3, 2.4, 5.9), (-36, .9, 2.6, 4.9), (-38.6, .55, 3, 4.3)]
    cover = loft('cover', [half(x, [(0, b), (w*.62, b-.06*(b-a)), (w, b-.3*(b-a)), (w*1.04, a+.4*(b-a)), (w*1.25, a+.1*(b-a)), (w*.6, a), (0, a)]) for x, w, a, b in E], cov, 2)
    split(cover, (6.2+26*.16, .16), (-19.4, None), (-31, None)) if fer else split(cover, (5.6+30*.05, .05), (-31, None))
    lathe('airin', [(0, 0), (.78, 0)], (-16.62, 0, 8.55), 'black', 20, 'X'); tube('airlip', [(-16.6, .85*math.cos(a*math.pi/8), 8.55+.85*math.sin(a*math.pi/8)) for a in range(16)], .13, 'paint', 8, closed=True)
    plate('fin', [(-23, 8.6), (-31, 7.7), (-36.5, 7.3), (-37, 5.0), (-32, 5.8), (-26, 7.8)], .13, 'white' if fer else 'dark', .03, 'Y')
    box('tcam', (-18.3, 0, 10.35), (.9, 1.5, .4), 'mark' if fer else 'black', .12); box('tcamp', (-18.4, 0, 10.05), (.5, .3, .5), 'black', .05)
    # Sidepods with an undercut
    def pod(s):
        R = []
        P = [(-10.9, 3.1, 7.9, 3.9, 6.05), (-12, 3.0, 8.35, 3.0, 6.2), (-16, 2.8, 8.5, 1.9, 6.0), (-21, 2.4, 8.0, 1.1, 5.35 if fer else 5.0), (-26, 1.9, 6.2, .9, 4.5 if fer else 3.9), (-31, 1.4, 3.7, .9, 3.6 if fer else 3.0), (-35, 1.0, 2.0, 1, 2.6)]
        for x, a, b, lo, hi in P:
            m = (a+b)/2; u = .32*(b-a); R.append([Vector((x, s*y, z)) for y, z in [(a, hi-.1), (m, hi), (b-.35, hi-.12), (b, hi-.3*(hi-lo)), (b-u*.45, lo+.35*(hi-lo)), (b-u, lo), (m, lo), (a, lo)]])
        f = (lambda c: 'paint') if fer else (lambda c: 'dark' if c.z < 2.6 + (c.x+30)*.055 else 'paint')
        po = loft('pod', R, f, 2, endcrease=.6)
        if not fer: split(po, (2.6+30*.055, .055))
        plate('inlet', [(s*y, z) for y, z in [(3.45, 4.3), (3.4, 5.8), (5.6, 5.92), (7.5, 5.8), (7.75, 5.2), (7.2, 4.35)]], .06, 'black', 0, 'X', -10.86)
        for k in range(5): box('louvre', (-20.5-k*1.15, s*(4.1-k*.18), (5.45 if fer else 5.1)-k*.18), (.18, 1.7-k*.12, .3), 'black', .04, (0, .12, 0))
        # Mirrors, halo, suspension, winglets by the wheels
        box('mirror', (-8.6, s*4.6, 6.9), (.5, 1.5, .7), 'paint', .16); box('mirrorg', (-8.9, s*4.6, 6.9), (.06, 1.25, .5), 'chrome', .02); tube('mirrors', [(-8.6, s*3.0, 6.1), (-8.6, s*4.3, 6.7)], .08, 'black', 6)
        for z, x1, x2 in ((2.4, 3.4, -3.2), (5.0, 2.6, -3.0)):
            for x in (x1, x2): tube('arm', [(x, s*1.7, z+.45), (0, s*7.0, z)], .2, 'black', 8, flat=.45)
        tube('rod', [(1.2, s*1.6, 2.6), (.2, s*6.9, 4.6)], .14, 'black', 6)
        for z, x1, x2 in ((2.3, -29.5, -36.5), (4.6, -30.5, -36)):
            for x in (x1, x2): tube('rarm', [(x, s*1.1, z+.25), (-34, s*6.4, z)], .22, 'black', 8, flat=.45)
        tube('shaft', [(-34, s*.8, 3.5), (-34, s*6.4, 3.5)], .2, 'metal', 8)
        sheet('wheelwing', 10, 3, lambda a, b: (4.05*math.cos(.55+a*1.25), s*(6.55+b*1.1), 3.6+4.05*math.sin(.55+a*1.25)), 'dark', .09)
        # Front wing
        sheet('endplate', 8, 5, lambda a, b: (12.2-a*5.4, s*(9.75+.22*math.sin(b*3)+.15*a), .55+b*(1.5+1.5*math.sin(a*1.9))), 'paint', .14)
        # Rear wing: endplates
        sheet('rplate', 8, 8, lambda a, b: (-36.6-a*(5.6-.9*(1-b)), s*(7.9-1.7*max(0, .42-b)*2.2-.35*max(0, b-.85)*6), 3.4+b*6.25), 'dark' if not fer else 'paint', .16)
        box('light', (-42.1, s*7.7, 7.0), (.12, .14, 2.6), 'tail', .03)
    sym(pod)
    # Floor and diffuser
    out = [(-8.4, 2.6), (-9.6, 6.6), (-11.5, 8.0), (-15, 8.7), (-26, 8.5), (-29.4, 6.2), (-31, 5.2), (-37.8, 5.0)]
    plate('floor', out + [(x, -y) for x, y in reversed(out)], .35, 'black', .08, 'Z', .75)
    sheet('diff', 6, 6, lambda a, b: (-34-a*6, (b*2-1)*4.9, .8+2.3*a**1.5), 'black', .14)
    for y in (-4.9, -2.9, -1.1, 1.1, 2.9, 4.9): plate('fence', [(-34, .6), (-40, .6), (-40, 3.0), (-37, 1.5)], .12, 'black', 0, 'Y', y)
    # Front wing: four curved elements
    for e in range(4):
        def el(a, b, e=e):
            y = (a*2-1); q = abs(y); x0 = 12.7 - 1.5*e - 1.9*q**1.8*(1-.12*e); ch = 1.55 - .1*e; z = .75 + .5*e*(.35+.65*min(1, q*1.6)) + .55*(1-min(1, q*2.6))**2 - .25*q*(1-q)
            return (x0 - b*ch, y*9.75, z + b*(.18+.17*e) + .12*math.sin(b*3.14))
        sheet('fw%d' % e, 40, 5, el, ('paint' if e < 2 else 'white' if fer and e == 3 else 'dark') if fer else ('dark' if e < 2 else 'paint'), .11)
    for s in (1, -1):
        tube('pylon', [(10.4, s*.55, 2.0), (10.9, s*.6, 1.3)], .22, 'paint', 8)
        for y in (3.4, 5.6, 7.7): box('strake', (9.6, s*y, .5), (2.6, .08, .5), 'black', 0)
    # Rear wing
    wing = lambda x, z, ch, up: (lambda a, b: (x - b*ch, (a*2-1)*7.8, z + up*b + .25*math.sin(b*3.14)*-1 - .9*max(0, abs(a*2-1)-.8)**2*8))
    sheet('rw1', 24, 6, wing(-37.4, 8.5, 3.2, .75), 'paint' if fer else 'dark', .16); sheet('rw2', 24, 5, wing(-40.4, 9.3, 1.9, .75), 'white' if fer else 'paint', .13)
    sheet('beam', 12, 3, lambda a, b: (-38-b*1.7, (a*2-1)*6.3, 4.9+b*.55), 'black', .13); box('drs', (-40.2, 0, 9.55), (1.6, .4, .4), 'black', .1)
    for s in (.45, -.45): tube('swan', [(-37.2, s, 4.2), (-37.6, s, 7), (-38.4, s, 8.7)], .16, 'black', 8, 5)
    tube('exhaust', [(-37, 0, 4.7), (-39.6, 0, 4.9)], .5, 'metal', 14); box('rain', (-41, 0, 3.3), (.5, .8, 1.3), 'tail', .1); box('crash', (-39.4, 0, 3.3), (2.6, 1.1, 1.1), 'black', .2)
    # Halo and driver
    tube('halo', [(-16.6, 2.35, 6.7), (-15.6, 2.45, 8.1), (-13, 2.4, 8.75), (-10, 1.75, 8.7), (-8.5, 0, 8.55), (-10, -1.75, 8.7), (-13, -2.4, 8.75), (-15.6, -2.45, 8.1), (-16.6, -2.35, 6.7)], .34, 'dark' if fer else 'paint', 12, 6)
    tube('halop', [(-8.5, 0, 8.5), (-7.6, 0, 7.5), (-6.9, 0, 6.2)], .24, 'dark', 10, 5, flat=1.6)
    driver(-13.4, 7.35, 'helmet', .98); box('wheelst', (-9.9, 0, 5.9), (.3, 1.9, 1.1), 'black', .12)
    ball('headrest', (-15.6, 0, 6.9), (.9, 1.5, .7), 'black', 16)
    tube('ant', [(-5, 0, 6.3), (-5.2, 0, 7.6)], .05, 'black', 5)
    # Decals
    decal(body, 'num', (4.6, 0, 4.6), (0, 1, 0), (1, 0, 0), 2.0, 2.0, 'decal:num', .05) if False else None
    decal(body, 'num', (3.4, 0, 5), (0, -1, 0), (1, 0, 0), 2.3, 2.5, 'decal:num')
    for s in (1, -1):
        decal(cover, 'cnum', (-25.2, s*2, 6.6), (-s, 0, 0), (0, 0, 1), 3.3, 2.1, 'decal:num')
        podo = [p['o'] for p in parts if p['o'].name.startswith('pod') and 'padding' not in p['o'].name and 'p' == p['o'].name[0] and p['o'].data.vertices[0].co.y*s > 0 and p['o'].name.split('.')[0] == 'pod'][-1]
        decal(podo, 'name', (-17.2, s*8, 4.55), (-s, 0, 0), (0, 0, 1), 6.6, 1.35, 'decal:name', nu=14)
    wheel('wf', 3.6, 3.1, 'cover'); wheel('wr', 3.65, 4.0, 'cover')
    return dict(scale=1.13, wheels=[['wf', 0, 8.35, 3.6], ['wf', 0, -8.35, 3.6], ['wr', -34, 7.95, 3.65], ['wr', -34, -7.95, 3.65]])

# ---------- McLaren M8 after a toy (Can-Am) ----------
def m8():
    W = lambda x: max(0, 1-min(abs(x), abs(x+24))/6)  # closeness to a wheel
    S = [(9.2, 1.95, 7.9, 2.0, 8.6, 1.45), (8.5, 2.55, 7.8, 2.85, 9.1, 1.0), (6.2, 3.35, 7.7, 4.3, 9.5, .9), (3.2, 4.0, 7.4, 7.5, 9.8, .9), (0, 4.5, 7.3, 8.5, 9.95, .9), (-3.4, 4.95, 7.3, 7.75, 9.85, .9), (-7, 5.15, 7.6, 5.95, 9.45, .9), (-12, 5.25, 7.7, 5.6, 9.3, .9), (-17, 5.5, 7.6, 6.2, 9.5, .9), (-20.5, 5.75, 7.4, 8.1, 9.95, .9), (-24, 5.8, 7.3, 8.85, 10.05, .9), (-27.6, 5.5, 7.4, 8.3, 9.95, 1.4), (-30, 5.1, 7.7, 7.7, 9.7, 2.6)]
    body = loft('body', [half(x, [(0, c), (ry*.42, c+.02), (ry-2.7+1.0*(1-W(x)), c+(.2+.62*W(x))*(rz-c)), (ry-.5, rz-.12*(rz-c)), (ry+.75, rz-.05), (sy-.15, rz-(.32-.2*sm((-13-x)/6))*(rz-sl)), (sy, sl+.35*(rz-sl)), (sy-.35, sl), (ry*.5, sl), (0, sl)]) for x, c, ry, rz, sy, sl in S], 'paint', 2, crease={7: .7})
    for x, r in ((0, 3.62), (-24, 3.72)):
        c = lathe('arch', [(0, 5.35), (r, 5.35), (r, 12), (0, 12)], (x, 0, 3.35), 'black', 40); cut(body, c)
        c = lathe('arch', [(0, -12), (r, -12), (r, -5.35), (0, -5.35)], (x, 0, 3.35), 'black', 40); cut(body, c)
    ck = loft('ck', [[Vector((x, y*k, z)) for x, y in [(-6.6, 0), (-6.9, 2.4), (-8.2, 3.0), (-13.4, 3.0), (-15.2, 2.4), (-15.6, 0), (-15.2, -2.4), (-13.4, -3.0), (-8.2, -3.0), (-6.9, -2.4)]] for z, k in [(2.0, .9), (4.6, 1), (7, 1.0)]], 'white', 1); cut(body, ck)
    sheet('seat', 6, 14, lambda a, b: (-13.9+3.8*max(0, .55-b)*1.6 + .12*math.sin(b*60), (a*2-1)*1.9, 2.3+3.8*b - .35*math.cos((a*2-1)*1.5)), 'white', .2)
    lathe('steer', [(1.02+.13*math.cos(t*math.pi/4), .13*math.sin(t*math.pi/4)) for t in range(8)], (0, 0, 0), 'black', 24, 'X', True); st = parts[-1]['o']; st.data.transform(Matrix.Translation((-8.6, 0, 5.1)) @ Matrix.Rotation(-.35, 4, 'Y'))
    tube('column', [(-7.2, 0, 4.5), (-8.6, 0, 5.1)], .14, 'black', 6); box('dash', (-7.1, 0, 4.75), (.6, 5, .8), 'black', .15)
    driver(-12.4, 7.2, 'helmet', 1.05, 'white')
    # Perspex windscreen
    U = smooth_path([(-14.2, 3.75, 5.35), (-10, 3.8, 5.3), (-6.9, 3.35, 5.15), (-5.4, 1.8, 5.05), (-5.1, 0, 5.0), (-5.4, -1.8, 5.05), (-6.9, -3.35, 5.15), (-10, -3.8, 5.3), (-14.2, -3.75, 5.35)], 6)
    def glass(a, b):
        p = U[min(len(U)-1, round(a*(len(U)-1)))]; f = 1-max(0, abs(a*2-1)-.45)/.55*.75; return (p.x - b*1.7*f*(.5+.5*(1-abs(a*2-1))), p.y*(1-.1*b*f), p.z - .1 + b*2.1*f)
    sheet('screen', len(U)-1, 4, glass, 'glass', .07); tube('screenrim', [glass(i/(len(U)-1), 1) for i in range(len(U))], .07, 'clearrim', 6)
    # Roll hoop, intake trumpets, exhausts
    tube('roll', [(-16.0, 2.9, 5.3), (-16.0, 2.75, 8.4), (-16.0, 2.0, 9.6), (-16.0, 0, 9.75), (-16.0, -2.0, 9.6), (-16.0, -2.75, 8.4), (-16.0, -2.9, 5.5)], .24, 'chrome', 12, 6); tube('stay', [(-16.0, 1.2, 9.7), (-18.8, 1.6, 8.0), (-19.8, 1.8, 5.8)], .18, 'chrome', 10, 5)
    box('manifold', (-20.4, 0, 5.95), (5.6, 3.4, .5), 'chrome', .15)
    for i in range(4):
        for s in (1, -1): lathe('trumpet', [(.34, 0), (.32, 1.6), (.38, 2.1), (.62, 2.5), (.7, 2.52), (.6, 2.42), (.3, 1.9), (.28, .8), (0, .8)], (-18.4-i*1.35, s*(.95+.12*(i % 2)), 6.1), 'chrome', 18, 'Z')
    for s in (1, -1):
        for d in (0, .45): tube('side', [(-4.6, s*(9.3+d*.3), 1.05-d*.0), (-12, s*(9.5+d*.3), 1.0), (-19.4, s*(9.5+d*.3), 1.05)], .2, 'chrome', 8)
        # Rear fins and wing
        plate('fin', [(-14.6, 5.0), (-17.5, 6.5), (-20.5, 7.9), (-24, 9.15), (-29, 10.35), (-35.6, 11.5), (-36.0, 10.2), (-34.4, 8.9), (-31.6, 7.6), (-29.6, 7.15), (-20.6, 7.15), (-17.5, 5.0)], .34, 'paint', .1, 'Y', s*9.4)
        lathe('lamp', [(0, .22), (.5, .18), (.62, 0)], (-29.98, s*6.2, 6.3), 'tail', 16, 'X', flip=-1)
        plate('duct', [(s*5.0, 1.75), (s*7.4, 1.8), (s*7.4, 2.35), (s*5.0, 2.3)], .08, 'black', 0, 'X', 9.02)
    sheet('wing', 14, 6, lambda a, b: (-30.9-b*4.7, (a*2-1)*9.3, 9.75+b*1.2+.18*math.sin(b*3.14)), 'paint', .28); sheet('stripe', 14, 1, lambda a, b: (-34.7-b*.85, (a*2-1)*9.2, 10.93+b*.15), 'accent', .06)
    w = parts[-2]['o']; grid = [(-29.2, y) for y in (-6, -3, 0, 3, 6)]
    box('tail', (-30.0, 0, 3.9), (.3, 13, 2.0), 'black', .05)
    for y in (-2.2, 2.2): tube('pipe', [(-28, y, 3.2), (-32, y, 3.4)], .55, 'chrome', 14)
    for k in range(6): box('rib', (-25.5-k*.55, 0, 5.92-.05*k), (.2, 6, .16), 'dark', .04)
    decal(body, 'front', (7.35, 0, 3), (0, 1, 0), (-1, 0, 0), 9.0, 1.9, 'decal:name', nu=14); decal(body, 'num', (3.9, 0, 4), (0, 1, 0), (-1, 0, 0), 4.6, 4.6, 'decal:roundel', round_=True); decal(body, 'st', (-1.6, 0, 5), (0, 1, 0), (-1, 0, 0), 6.0, 2.2, 'decal:sticker', nu=12)
    for s in (1, -1): decal(body, 'sn', (-11.6, s*9.5, 3.55), (-s, 0, 0), (0, 0, 1), 3.4, 3.4, 'decal:roundel', round_=True); decal(body, 'top', (-11, s*7.2, 5.7), (-1*s, 0, 0), (0, -s, 0), 6, 1.9, 'decal:cup', nu=12)
    decal(w, 'wn', (-32.9, 0, 10.4), (0, 1, 0), (-1, 0, 0), 7.5, 2.3, 'decal:sticker', nu=10)
    wheel('wf', 3.35, 3.2, 'mesh'); wheel('wr', 3.45, 4.2, 'mesh')
    return dict(scale=1.25, wheels=[['wf', 0, 7.9, 3.35], ['wf', 0, -7.9, 3.35], ['wr', -24, 7.6, 3.45], ['wr', -24, -7.6, 3.45]])

# ---------- Shadow DN4 after the ITES toy (Can-Am) ----------
def shadow():
    W = lambda x: max(0, 1-min(abs(x+.4), abs(x+25))/6.5)
    # x, bonnet centre, inner edge of the fender, top of the fender, side, bottom
    S = [(11.0, 1.75, 7.4, 1.72, 8.5, 1.15), (10.3, 2.15, 7.4, 2.15, 8.75, .95), (8.0, 2.75, 7.35, 3.05, 9.0, .9), (5.4, 3.2, 7.2, 5.0, 9.25, .9), (3.0, 3.6, 7.1, 7.6, 9.5, .9), (.8, 3.95, 7.1, 8.75, 9.6, .9), (-1.6, 4.3, 7.1, 9.1, 9.65, .9), (-3.7, 4.65, 7.1, 8.95, 9.6, .95), (-4.9, 4.9, 7.2, 7.3, 9.4, 1.0), (-6.6, 5.1, 7.4, 5.55, 9.1, 1.1),
         (-10, 5.35, 7.4, 5.35, 8.95, 1.2), (-14, 5.5, 7.4, 5.6, 9.0, 1.2), (-18, 5.7, 7.4, 6.7, 9.4, 1.2), (-21.6, 5.9, 7.3, 8.1, 9.85, 1.2), (-25.4, 6.0, 7.3, 8.75, 10.05, 1.3), (-29.2, 5.7, 7.4, 8.0, 9.95, 2.0), (-32.4, 5.2, 7.5, 6.8, 9.7, 3.0), (-33.4, 5.0, 7.5, 6.4, 9.5, 3.5)]
    body = loft('body', [half(x, [(0, c), (ry*.45, c+.02), (ry-2.2+.6*(1-W(x)), c+(.14+.4*W(x))*(rz-c)), (ry-1.6+.5*(1-W(x)), rz-.06*(rz-c)), (ry+.8, rz), (sy-.12, rz-.16*(rz-sl)), (sy, sl+.35*(rz-sl)), (sy-.3, sl), (ry*.5, sl), (0, sl)]) for x, c, ry, rz, sy, sl in S], 'paint', 2, crease={3: .25, 5: .35, 7: .7}, endcrease=.5)
    bpy.context.view_layer.update(); me = evalmesh(body); T = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(q.vertices) for q in me.polygons]); top = lambda x, y: T.ray_cast(Vector((x, y, 30)), Vector((0, 0, -1)))[0].z
    for x, r, q in ((0, 3.72, 6.0), (-25, 3.85, 5.6)):
        for a, b in ((q, 12), (-12, -q)): cut(body, lathe('arch', [(0, a), (r, a), (r, b), (0, b)], (x, 0, 3.4), 'black', 40))
    ck = loft('ck', [[Vector((x, y*k, z)) for x, y in [(-7.2, 0), (-7.5, 2.2), (-8.6, 2.75), (-14.6, 2.75), (-16.0, 2.2), (-16.4, 0), (-16.0, -2.2), (-14.6, -2.75), (-8.6, -2.75), (-7.5, -2.2)]] for z, k in [(2.4, .9), (4.8, 1), (7, 1)]], 'paint', 1); cut(body, ck)
    # White reclining driver with a yellow helmet, white steering wheel
    ball('torso', (-11.6, 0, 4.7), (3.3, 1.95, 1.25), 'suit', 24)
    for k in range(6): tube('fold', [(-9.4-k*.85, 1.75, 5.05), (-9.4-k*.85, .9, 5.85), (-9.4-k*.85, 0, 6.0), (-9.4-k*.85, -.9, 5.85), (-9.4-k*.85, -1.75, 5.05)], .13, 'suit', 6, 4)
    ball('helmet', (-15.0, 0, 7.0), (1.5, 1.35, 1.5), 'helmet', 28); sheet('visor', 12, 4, lambda a, b: (-15.0+1.56*math.cos((a-.5)*2.2)*math.cos((b-.4)*.6), 1.42*math.sin((a-.5)*2.2), 7.05+1.5*math.sin((b-.4)*.6)), 'visor', .05)
    lathe('steer', [(.95+.13*math.cos(t*math.pi/4), .13*math.sin(t*math.pi/4)) for t in range(8)], (0, 0, 0), 'white', 24, 'X', True); parts[-1]['o'].data.transform(Matrix.Translation((-8.3, 0, 5.5)) @ Matrix.Rotation(-.5, 4, 'Y')); box('spoke', (-8.3, 0, 5.5), (.14, 1.8, .3), 'white', .04, (0, -.5, 0))
    for s in (1, -1): tube('arm', [(-12.6, s*1.7, 5.2), (-10.4, s*1.9, 5.5), (-8.6, s*.9, 5.7)], .42, 'suit', 8, 6)
    # Wire hoop, eight chromed trumpets
    z = top(-17.2, 2.9); tube('roll', [(-17.0, 2.9, z-.6), (-17.0, 2.9, 8.6), (-17.0, 2.55, 9.5), (-17.0, 1.7, 9.85), (-17.0, -1.7, 9.85), (-17.0, -2.55, 9.5), (-17.0, -2.9, 8.6), (-17.0, -2.9, z-.6)], .23, 'metal', 12, 5)
    box('manifold', (-21.0, 0, 5.95), (6.4, 3.6, .5), 'chrome', .15)
    for i in range(4):
        for s in (1, -1): lathe('trumpet', [(.42, 0), (.42, .5), (.3, .6), (.3, 1.9), (.4, 2.4), (.68, 2.75), (.74, 2.8), (.62, 2.68), (.28, 2.1), (.26, 1.0), (0, 1.0)], (-18.8-i*1.5, s*1.05, 6.1), 'chrome', 18, 'Z')
    for s in (1, -1):
        # Two sharp ribs on the nose, louvres on the fenders
        plate('rib', [(9.2, top(9.2, 2.2)-.15), (3.4, top(3.4, 2.2)+1.05), (2.6, top(2.6, 2.2)-.1), (6, top(6, 2.2)-.2)], .3, 'paint', .06, 'Y', s*2.2)
        for k in range(6):
            x = 1.7-k*.95; box('louvre', (x, s*7.9, top(x, s*7.9)+.02), (.42, 2.1, .3), 'paint', .1, (0, .45 if k < 2 else 0, 0))
        # White light cups on stalks
        z = top(-3.2, s*6.3); tube('stalk', [(-3.4, s*6.3, z-.3), (-3.4, s*6.3, z+1.5)], .42, 'white', 12); lathe('cup', [(0, .95), (.95, .92), (1.22, 1.0), (1.3, .8), (1.22, .3), (.95, -.35), (.5, -.8), (0, -.95)], (-3.2, s*6.3, z+2.1), 'white', 28, 'X'); lathe('lens', [(0, 1.2), (.45, 1.14), (.8, 1.02), (.98, .86)], (-3.2, s*6.3, z+2.1), 'lamp', 24, 'X')
        # Creases on the rear deck
        c = box('dip', (-21.6, s*3.9, top(-21.6, s*3.9)+.35), (5.2, 1.7, 1.5), 'paint', .3, (0, .06, s*.12)); fixnormals(c); cut(body, c)
        c = box('dip2', (-12.4, s*8.6, 4.3), (4.2, 1.2, 1.1), 'paint', .2); fixnormals(c); cut(body, c)
        # Wing struts and endplates
        z = top(-30, s*4.3); plate('pylon', [(-28.4, z), (-31.6, z-.9), (-35.0, 11.6), (-32.4, 11.75)], .75, 'white', .15, 'Y', s*4.3)
        plate('end', [(-31.0, 11.7), (-31.2, 12.35), (-37.0, 13.3), (-37.6, 13.1), (-37.6, 11.9), (-37.0, 11.6)], .3, 'white', .1, 'Y', s*9.4)
        lathe('lamp', [(0, .2), (.5, .16), (.62, 0)], (-33.55, s*7.6, 5.0), 'tail', 16, 'X', flip=-1)
        for y in (.9, 1.7): tube('pipe', [(-31, s*y, 3.4), (-34.4, s*y, 3.6)], .36, 'chrome', 12)
    sheet('wing', 18, 6, lambda a, b: (-31.3-b*6, (a*2-1)*9.4, 11.75+b*1.15-.3*math.sin(b*3.14)), 'white', .36)
    box('tail', (-33.45, 0, 4.4), (.25, 12.5, 1.3), 'black', .05); plate('pan', [(-3.9, 5.6), (-3.9, -5.6), (-21, -5.6), (-21, 5.6)], .5, 'metal', .08, 'Z', .95)
    # Start numbers: on the front fenders and on the sides
    for s in (1, -1):
        decal(body, 'nn', (4.4, s*6.9, 5), (0, 1, 0), (-1, 0, .75), 2.9, 2.9, 'decal:roundel', round_=True); decal(body, 'sn', (-18.2, s*9.4, 3.7), (-s, 0, 0), (0, 0, 1), 3.1, 3.1, 'decal:roundel', round_=True)
    wheel('wf', 3.4, 3.0, 'step'); wheel('wr', 3.55, 3.9, 'step')
    return dict(scale=1.22, wheels=[['wf', 0, 7.75, 3.4], ['wf', 0, -7.75, 3.4], ['wr', -25, 7.75, 3.55], ['wr', -25, -7.75, 3.55]])

# ---------- Tyrrell after a toy from the Europa Cup box ----------
def tyrrell():
    # Wide shovel nose
    N = [(9.6, 6.9, .9, 1.25), (8.9, 7.2, .8, 1.75), (7.2, 7.25, .8, 2.45), (5.2, 6.9, .85, 3.0), (4.1, 5.4, .95, 3.25), (3.2, 3.4, 1.0, 3.45)]
    nose = loft('nose', [half(x, [(0, b+.15), (w*.5, b+.1), (w*.86, b), (w, a+.55*(b-a)), (w*.98, a), (w*.5, a), (0, a)]) for x, w, a, b in N], 'paint', 2, crease={4: .5})
    S = [(5.2, 3.0, 1.0, 3.2), (3, 3.1, 1.0, 3.55), (-1, 3.35, 1.0, 4.1), (-4.6, 3.8, 1.0, 5.0), (-7, 4.15, 1.0, 5.75), (-11, 4.35, 1.0, 5.95), (-15, 4.35, 1.0, 5.8), (-19, 4.1, 1.0, 5.2), (-23, 3.4, 1.1, 4.7), (-27, 2.8, 1.3, 4.3), (-28.6, 2.4, 1.6, 4.0)]
    body = loft('body', [half(x, [(0, b), (w*.55, b-.05), (w*.92, b-.25*(b-a)), (w*1.02, a+.4*(b-a)), (w, a+.08*(b-a)), (w*.5, a), (0, a)]) for x, w, a, b in S], 'paint', 2)
    ck = loft('ck', [[Vector((x, y*k, z)) for x, y in [(-5.6, 0), (-6.3, 1.7), (-8.4, 2.6), (-12, 2.7), (-14.3, 2.1), (-14.8, 0), (-14.3, -2.1), (-12, -2.7), (-8.4, -2.6), (-6.3, -1.7)]] for z, k in [(2.4, .85), (5, 1), (8, 1.04)]], 'white', 1); cut(body, ck)
    tube('lip', [(-5.4, 0, 5.4), (-6.3, 1.9, 5.65), (-8.4, 2.85, 6.0), (-12, 2.95, 6.05), (-14.6, 2.2, 5.95), (-14.6, -2.2, 5.95), (-12, -2.95, 6.05), (-8.4, -2.85, 6.0), (-6.3, -1.9, 5.65)], .22, 'paint', 10, 6, closed=True)
    sheet('scr', 16, 3, lambda a, b: (-5.0-2.6*abs(a*2-1)**2-b*1.0, (a*2-1)*2.4*(1-.12*b), 5.4+b*1.25*(1-.5*abs(a*2-1))+.35*abs(a*2-1)), 'glass', .07)
    # White airbox above the engine
    A = [(-14.6, 1.45, 5.3, 9.7), (-15.2, 1.65, 5.2, 10.0), (-18, 1.75, 5, 9.7), (-22, 1.5, 4.6, 8.7), (-26, 1.0, 4.4, 7.9), (-29, .6, 4.6, 7.6)]
    air = loft('air', [half(x, [(0, b), (w*.7, b-.05*(b-a)), (w, b-.25*(b-a)), (w*1.05, a+.35*(b-a)), (w*1.35, a), (0, a)]) for x, w, a, b in A], 'white', 2, endcrease=.4)
    plate('mouth', [(1.0, 8.0), (1.05, 9.1), (.6, 9.5), (-.6, 9.5), (-1.05, 9.1), (-1.0, 8.0)], .08, 'black', 0, 'X', -14.5)
    def side(s):
        p = loft('pod', [[Vector((x, s*y, z)) for y, z in [(3.2, h), (w-.4, h-.1), (w, h-.7), (w, 1.3), (w-.4, 1.0), (3.2, 1.0)]] for x, w, h in [(-9.6, 5.0, 3.6), (-10.6, 6.3, 4.1), (-14, 6.6, 4.35), (-18.4, 6.6, 4.3), (-19.4, 6.4, 4.1)]], 'paint', 2, endcrease=.8)
        plate('rad', [(s*3.6, 1.5), (s*5.9, 1.5), (s*5.9, 3.6), (s*3.6, 3.7)], .08, 'black', 0, 'X', -9.62)
        for z in (1.9, 2.4, 2.9, 3.35): box('fin', (-9.56, s*4.75, z), (.08, 2.2, .1), 'metal', 0)
        for z, a, b in ((2.0, 2.6, -2.4), (3.6, 1.8, -2.2)):
            for x in (a, b): tube('arm', [(x, s*2.7, z+.1), (0, s*6.9, z)], .2, 'metal', 8)
        tube('spring', [(-1.0, s*2.9, 3.9), (-.3, s*6.2, 2.2)], .34, 'accent', 10)
        for z, a, b in ((1.9, -20.5, -26.4), (4.2, -22, -26)):
            for x in (a, b): tube('rarm', [(x, s*2.4, z), (-24, s*6.4, z-.05)], .2, 'metal', 8)
        tube('shaft', [(-24, s*1.5, 3.4), (-24, s*6.4, 3.4)], .26, 'metal', 8)
        for i in range(4): tube('header', [(-19.8-i*1.2, s*2.2, 4.6), (-20.4-i*1.1, s*3.5, 4.2), (-24.6, s*3.2, 3.2), (-27, s*2.6, 3.0)], .24, 'chrome', 8, 5)
        tube('exh', [(-26.6, s*2.6, 3.0), (-33.4, s*2.6, 3.5)], .42, 'chrome', 12, 0); lathe('tip', [(0, 0), (.32, 0)], (-33.43, s*2.6, 3.5), 'black', 12, 'X')
        box('mirror', (-6.9, s*4.0, 6.9), (.45, 1.3, .8), 'white', .15); tube('mstay', [(-6.9, s*2.9, 5.7), (-6.9, s*3.8, 6.6)], .09, 'metal', 6)
        for x in (-2.4, 1.6): box('vent', (x+4, s*2.2, 3.35), (1.5, .4, .35), 'paint', .12)
        # White rear wing with large endplates
        plate('rplate', [(-27.4, 6.3), (-27.0, 8.9), (-29, 9.7), (-34.8, 9.9), (-35.0, 6.9)], .28, 'white', .1, 'Y', s*7.6)
        for y in (2.6, 5.0): plate('gur', [(-28, 8.4), (-34, 9.0), (-34, 8.2), (-28, 7.8)], .1, 'white', 0, 'Y', s*y) if False else None
    sym(side)
    sheet('rw', 16, 6, lambda a, b: (-27.6-b*5.0, (a*2-1)*7.5, 7.9+b*1.0-.25*math.sin(b*3.14)), 'white', .3); w = parts[-1]['o']; sheet('rw2', 16, 3, lambda a, b: (-32.9-b*1.9, (a*2-1)*7.5, 9.05+b*.6), 'white', .22)
    tube('spine', [(-26.5, 0, 7.7), (-30, 0, 8.3), (-34.6, 0, 9.4)], .28, 'white', 10, 5); tube('post', [(-28, 0, 4.2), (-30.4, 0, 7.8)], .3, 'metal', 10)
    box('engine', (-21.5, 0, 4.6), (6, 4.4, 1.6), 'metal', .3); box('gear', (-28.6, 0, 3.0), (3.2, 2.2, 2.2), 'metal', .35)
    for i in range(4):
        for s in (1, -1): lathe('trumpet', [(.3, 0), (.3, .8), (.5, 1.2), (.42, 1.1), (.22, .5), (0, .5)], (-19.8-i*1.15, s*2.15, 5.3), 'chrome', 14, 'Z')
    driver(-11.9, 7.35, 'helmet', 1.12, 'white')
    lathe('steer', [(1.0+.14*math.cos(t*math.pi/4), .14*math.sin(t*math.pi/4)) for t in range(8)], (0, 0, 0), 'white', 24, 'X', True); parts[-1]['o'].data.transform(Matrix.Translation((-7.9, 0, 5.6)) @ Matrix.Rotation(-.3, 4, 'Y')); box('spokes', (-7.9, 0, 5.6), (.12, 1.9, .3), 'white', .04, (0, -.3, 0))
    decal(nose, 'front', (7.4, 0, 2.6), (0, 1, 0), (-1, 0, 0), 9.6, 2.2, 'decal:name', nu=14); decal(body, 'num', (1.4, 0, 4), (0, 1, 0), (-1, 0, 0), 3.4, 3.4, 'decal:roundel', round_=True)
    for s in (1, -1):
        pod = [p['o'] for p in parts if p['o'].name.split('.')[0] == 'pod' and p['o'].data.vertices[0].co.y*s > 0][0]
        decal(pod, 'sn', (-16, s*6.6, 2.75), (-s, 0, 0), (0, 0, 1), 2.7, 2.7, 'decal:roundel', round_=True); decal(body, 'cup', (-5.6, s*4, 2.9), (-s, 0, 0), (0, 0, 1), 6.0, 1.7, 'decal:cup', nu=12); decal(air, 'an', (-19, s*1.8, 7.3), (-s, 0, 0), (0, 0, 1), 2.6, 2.6, 'decal:roundel', round_=True)
    wheel('wf', 3.15, 3.0, 'dish'); wheel('wr', 3.45, 4.4, 'dish')
    return dict(scale=1.25, wheels=[['wf', 0, 8.3, 3.15], ['wf', 0, -8.3, 3.15], ['wr', -24, 7.9, 3.45], ['wr', -24, -7.9, 3.45]])

# ---------- Lotus-Climax of the sixties ----------
def lotus():
    S = [(7.3, 1.3, 2.75, 4.35), (6.6, 1.75, 2.3, 4.8), (4, 2.45, 1.85, 5.35), (1, 2.9, 1.55, 5.8), (-3, 3.15, 1.4, 6.3), (-6.5, 3.35, 1.35, 6.85), (-11, 3.45, 1.35, 7.0), (-15.5, 3.4, 1.4, 6.95), (-20, 3.0, 1.6, 6.5), (-24, 2.5, 1.95, 5.85), (-28, 1.85, 2.5, 5.1), (-30.2, 1.35, 2.95, 4.6)]
    body = loft('body', [half(x, [(0, b), (w*.55, b-.07*(b-a)), (w*.92, b-.27*(b-a)), (w, a+.45*(b-a)), (w*.9, a+.18*(b-a)), (w*.5, a), (0, a)]) for x, w, a, b in S], 'paint', 2)
    ring = lambda x, k: [(x, 1.12*k*math.cos(a*math.pi/12), 3.55+.72*k*math.sin(a*math.pi/12)) for a in range(24)]
    plate('intake', [(y, z) for _, y, z in ring(0, 1)], .3, 'black', 0, 'X', 7.24); tube('inlip', ring(7.35, 1.06), .16, 'paint', 8, closed=True)
    for i in range(5): tube('mesh', [(7.42, -.95+.12*abs(i-2), 3.1+i*.22), (7.42, .95-.12*abs(i-2), 3.1+i*.22)], .035, 'metal', 5)
    ck = loft('ck', [[Vector((x, y*k, z)) for x, y in [(-6.6, 0), (-7.2, 1.4), (-9, 2.15), (-12.4, 2.3), (-14.4, 1.8), (-14.9, 0), (-14.4, -1.8), (-12.4, -2.3), (-9, -2.15), (-7.2, -1.4)]] for z, k in [(3.2, .85), (6, 1), (9, 1.04)]], 'seat', 1); cut(body, ck)
    en = loft('en', [[Vector((x, y, z)) for x, y in [(-16.6, 0), (-16.8, 1.55), (-20, 1.7), (-24.3, 1.35), (-24.6, 0), (-24.3, -1.35), (-20, -1.7), (-16.8, -1.55)]] for z in (4.4, 6, 9)], 'black', 1); cut(body, en)
    tube('lip', [(-6.4, 0, 6.85), (-7.2, 1.55, 6.8), (-9, 2.35, 6.72), (-12.4, 2.5, 6.78), (-14.7, 1.9, 6.85), (-14.7, -1.9, 6.85), (-12.4, -2.5, 6.78), (-9, -2.35, 6.72), (-7.2, -1.55, 6.8)], .15, 'black', 10, 6, closed=True)
    sheet('scr', 20, 4, lambda a, b: (-5.9-3.6*abs(a*2-1)**2.2-b*.9, (a*2-1)*2.45*(1-.1*b), 6.75+b*1.75*(1-.45*abs(a*2-1)**2)), 'glass', .07); tube('scrim', [(-6.8-3.6*abs(a)**2.2, a*2.2, 6.75+1.75*(1-.45*a*a)) for a in [i/8-1 for i in range(17)]], .06, 'chrome', 6)
    decal(body, 'stripe', (.6, 0, 8), (0, 1, 0), (-1, 0, 0), 1.3, 11.8, 'accent', .05, 4, 40); decal(body, 'stripe', (-27.1, 0, 8), (0, 1, 0), (-1, 0, 0), 1.3, 4.6, 'accent', .05, 4, 16)
    # Climax V8: block, heads, intake trumpets and distributor
    box('block', (-20.5, 0, 5.2), (7.4, 2.3, 1.6), 'metal', .2)
    for s in (1, -1):
        box('head', (-20.6, s*1.0, 6.05), (6.4, .95, .7), 'metal', .15)
        for i in range(4): lathe('trumpet', [(.27, 0), (.27, 1.0), (.36, 1.4), (.52, 1.65), (.44, 1.58), (.2, .9), (0, .9)], (-18.1-i*1.6, s*.5, 6.2), 'chrome', 16, 'Z')
    box('mag', (-17.3, 0, 6.6), (.7, .8, .8), 'black', .15)
    tube('hoop', [(-15.4, 1.6, 6.6), (-15.6, 1.45, 8.6), (-15.7, .8, 9.4), (-15.7, -.8, 9.4), (-15.6, -1.45, 8.6), (-15.4, -1.6, 6.6)], .17, 'chrome', 10, 6)
    box('gear', (-28.6, 0, 3.3), (4.2, 1.7, 1.7), 'metal', .3)
    def side(s):
        for i in range(4): tube('header', [(-18.2-i*1.6, s*1.3, 5.7), (-18.6-i*1.6, s*2.9, 5.9), (-21-i*1.4, s*3.15, 5.0), (-26.2, s*2.75, 4.6)], .22, 'chrome', 8, 6)
        lathe('mega', [(.36, 0), (.38, -2.5), (.68, -8.4), (.6, -8.4), (.3, -3)], (-25.8, s*2.75, 4.6), 'chrome', 20, 'X'); lathe('megain', [(0, 0), (.6, 0)], (-33.9, s*2.75, 4.6), 'black', 16, 'X')
        # Suspension: thin tubes, long trailing arms at the back
        for z, a, b in ((2.0, 1.9, -2.2), (4.5, 1.2, -1.2)):
            for x in (a, b): tube('arm', [(x, s*2.3, z), (0, s*5.9, z*.75+.75)], .15, 'chrome', 8)
        for z, a, b in ((1.9, -20.2, -26.5), (4.5, -21.0, -25.6)):
            for x in (a, b): tube('rarm', [(x, s*2.2, z), (-23.2, s*5.9, z*.8+.6)], .15, 'chrome', 8)
        for z in (2.2, 4.7): tube('radius', [(-13.4, s*3.2, z), (-22.8, s*5.8, z)], .13, 'chrome', 8)
        tube('shaft', [(-23.2, s*1.2, 3.4), (-23.2, s*5.9, 3.3)], .24, 'metal', 8); tube('spring', [(-24.6, s*1.9, 5.4), (-23.8, s*5.2, 2.3)], .32, 'accent', 10)
        lathe('fdisc', [(1.5, -.08), (1.5, .08), (.6, .08), (.6, -.08)], (0, s*5.55, 2.85), 'metal', 24, 'Y', True)
        tube('mstay', [(-6.9, s*2.4, 6.6), (-6.7, s*3.4, 7.7)], .07, 'chrome', 6); lathe('mir', [(0, .28), (.4, .22), (.55, 0), (.5, -.06), (0, -.06)], (-6.7, s*3.6, 7.95), 'chrome', 18, 'X')
        for i in range(5): box('louvre', (-1.6-i*.8, s*2.6, 5.2), (.45, .5, .1), 'black', .04, (s*.75, 0, 0)) if False else None
        decal(body, 'sn', (-17.0, s*3.4, 4.35), (-s, 0, 0), (0, 0, 1), 3.5, 3.5, 'decal:roundel', round_=True); decal(body, 'nm', (-6.0, s*3.4, 3.9), (-s, 0, 0), (0, 0, 1), 7.2, 1.7, 'decal:name', nu=14)
    sym(side)
    decal(body, 'nose', (2.4, 0, 8), (0, 1, 0), (-1, 0, 0), 3.5, 3.5, 'decal:roundel', .1, round_=True)
    lathe('cap', [(0, .35), (.55, .3), (.65, 0)], (-4.6, 0, 6.35), 'chrome', 20, 'Z')
    driver(-11.4, 8.25, 'helmet', 1.08, 'suit'); lathe('goggle', [(1.3, -.12), (1.3, .12)], (-11.4, 0, 8.25), 'white', 24, 'Z')
    lathe('steer', [(1.05+.13*math.cos(k*math.pi/4), .13*math.sin(k*math.pi/4)) for k in range(8)], (0, 0, 0), 'seat', 24, 'X', True); parts[-1]['o'].data.transform(Matrix.Translation((-8.2, 0, 6.6)) @ Matrix.Rotation(-.35, 4, 'Y')); box('spokes', (-8.2, 0, 6.6), (.1, 1.9, .25), 'chrome', .03, (0, -.35, 0))
    wheel('wf', 2.85, 1.75, 'dish'); wheel('wr', 3.15, 2.6, 'dish')
    return dict(scale=1.36, wheels=[['wf', 0, 6.6, 2.85], ['wf', 0, -6.6, 2.85], ['wr', -23.2, 6.7, 3.15], ['wr', -23.2, -6.7, 3.15]])

# ---------- six-wheeled Tyrrell P34 ----------
def p34():
    two = lambda c: 'accent' if c.z < 2.35 else 'paint'
    N = [(8.6, 6.9, .95, 1.3), (8.0, 7.45, .8, 1.85), (6.4, 7.6, .8, 2.6), (4.4, 7.5, .85, 3.15), (3.0, 7.0, .95, 3.4), (2.5, 6.6, 1.1, 3.4)]
    nose = loft('nose', [half(x, [(0, b+.2), (w*.5, b+.12), (w*.86, b), (w, a+.55*(b-a)), (w*.98, a), (w*.5, a), (0, a)]) for x, w, a, b in N], 'paint', 2, crease={4: .5}, endcrease=.5)
    S = [(5.0, 2.9, 1.0, 3.5), (2.6, 2.95, 1.0, 3.95), (-1, 3.05, 1.0, 4.4), (-4.4, 3.4, 1.0, 5.05), (-7, 4.0, 1.0, 5.95), (-9.4, 4.25, 1.0, 6.45), (-13, 4.35, 1.0, 6.5), (-16.5, 4.2, 1.0, 6.1), (-19.5, 3.5, 1.05, 5.0), (-22, 2.9, 1.2, 4.4)]
    body = loft('body', [half(x, [(0, b), (w*.55, b-.05), (w*.92, b-.22*(b-a)), (w*1.02, a+.4*(b-a)), (w, a+.08*(b-a)), (w*.5, a), (0, a)]) for x, w, a, b in S], two, 2); split(body, (2.35, 0))
    ck = loft('ck', [[Vector((x, y*k, z)) for x, y in [(-7.6, 0), (-8.2, 1.6), (-10, 2.45), (-13.2, 2.5), (-15, 2.0), (-15.4, 0), (-15, -2.0), (-13.2, -2.5), (-10, -2.45), (-8.2, -1.6)]] for z, k in [(2.8, .85), (5.5, 1), (9, 1.04)]], 'black', 1); cut(body, ck)
    tube('lip', [(-7.4, 0, 6.2), (-8.2, 1.8, 6.3), (-10, 2.65, 6.45), (-13.2, 2.7, 6.5), (-15.2, 2.1, 6.4), (-15.2, -2.1, 6.4), (-13.2, -2.7, 6.5), (-10, -2.65, 6.45), (-8.2, -1.8, 6.3)], .2, 'paint', 10, 6, closed=True)
    sheet('scr', 18, 3, lambda a, b: (-6.8-2.8*abs(a*2-1)**2-b*.9, (a*2-1)*2.5*(1-.12*b), 6.05+b*1.35*(1-.5*abs(a*2-1))+.35*abs(a*2-1)), 'glass', .07)
    # Airbox behind the head with a yellow stripe
    A = [(-15.0, 1.75, 5.6, 9.3), (-15.6, 1.95, 5.4, 9.6), (-18.4, 1.95, 5.2, 9.4), (-22, 1.6, 5, 8.6), (-25.6, 1.1, 5, 7.8), (-27.4, .7, 5.2, 7.4)]
    band = lambda c: 'accent' if 7.0 < c.z + .09*(c.x+15) + .9 < 8.35 else 'paint'
    air = loft('air', [half(x, [(0, b), (w*.7, b-.05*(b-a)), (w, b-.25*(b-a)), (w*1.05, a+.35*(b-a)), (w*1.3, a), (0, a)]) for x, w, a, b in A], band, 2, endcrease=.4); split(air, (6.1-.09*15, -.09), (7.45-.09*15, -.09))
    plate('mouth', [(1.25, 7.5), (1.3, 8.6), (.8, 9.05), (-.8, 9.05), (-1.3, 8.6), (-1.25, 7.5)], .08, 'black', 0, 'X', -14.92)
    def side(s):
        # Yellow lip on the nose
        tube('edge', [(8.62, 0, 1.15), (8.6, s*4, 1.15), (8.45, s*6.6, 1.15), (7.6, s*7.4, 1.1), (4.4, s*7.55, 1.1), (3.0, s*7.05, 1.1)], .24, 'accent', 8, 6)
        p = loft('pod', [[Vector((x, s*y, z)) for y, z in [(3.4, h), (w-.4, h-.1), (w, h-.7), (w, 1.3), (w-.4, 1.0), (3.4, 1.0)]] for x, w, h in [(-8.6, 5.6, 3.5), (-9.8, 7.2, 4.1), (-13.6, 7.5, 4.3), (-18.4, 7.4, 4.2), (-19.6, 7.0, 3.9)]], two, 2, endcrease=.8); split(p, (2.35, 0))
        plate('rad', [(s*4.0, 1.5), (s*6.4, 1.5), (s*6.4, 3.5), (s*4.0, 3.6)], .08, 'black', 0, 'X', -8.7)
        decal(body, 'port', (-8.0, s*4.2, 4.85), (-s, 0, 0), (0, 0, 1), 1.9, 1.25, 'window', .06, round_=True)
        # Two steered axles with small wheels
        for ax in (0, -4.9):
            for z, d in ((1.45, 1.3), (2.75, 1.0)):
                for q in (d, -d): tube('arm', [(ax+q, s*2.8, z+.1), (ax, s*5.6, z)], .16, 'metal', 8)
            tube('spring', [(ax-.5, s*2.8, 3.6), (ax-.1, s*5.1, 1.7)], .3, 'accent', 10); lathe('fdisc', [(1.05, -.08), (1.05, .08), (.4, .08), (.4, -.08)], (ax, s*5.0, 2.05), 'metal', 20, 'Y', True)
        for z, a, b in ((1.9, -21, -27), (4.2, -22.4, -26.8)):
            for x in (a, b): tube('rarm', [(x, s*2.0, z), (-24.6, s*5.6, z-.05)], .2, 'metal', 8)
        tube('shaft', [(-24.6, s*1.4, 3.3), (-24.6, s*5.6, 3.3)], .26, 'metal', 8)
        for i in range(4): tube('header', [(-20.2-i*1.2, s*2.0, 4.5), (-20.8-i*1.1, s*3.3, 4.1), (-25, s*3.0, 3.1), (-27.4, s*2.3, 2.9)], .24, 'chrome', 8, 5)
        tube('exh', [(-27.0, s*2.3, 2.9), (-33.2, s*2.3, 3.3)], .42, 'chrome', 12); lathe('tip', [(0, 0), (.32, 0)], (-33.23, s*2.3, 3.3), 'black', 12, 'X')
        box('mirror', (-7.8, s*4.6, 7.3), (.45, 1.3, .8), 'paint', .15); tube('mstay', [(-8.0, s*3.4, 6.2), (-7.8, s*4.4, 7.0)], .09, 'metal', 6)
        plate('rplate', [(-28.2, 6.6), (-27.8, 9.0), (-29.6, 9.8), (-34.8, 10.0), (-35.0, 7.2)], .28, 'accent', .1, 'Y', s*7.3)
        decal(p, 'sn', (-14, s*7.5, 2.55), (-s, 0, 0), (0, 0, 1), 2.3, 2.3, 'decal:roundel', round_=True); decal(body, 'nm', (-2.2, s*3.4, 3.5), (-s, 0, 0), (0, 0, 1), 4.6, 1.1, 'decal:name', nu=12)
    sym(side)
    sheet('rw', 16, 6, lambda a, b: (-28.4-b*4.6, (a*2-1)*7.2, 8.2+b*.9-.25*math.sin(b*3.14)), 'paint', .3); sheet('rw2', 16, 3, lambda a, b: (-33.2-b*1.7, (a*2-1)*7.2, 9.2+b*.6), 'accent', .22)
    tube('post', [(-28.4, 0, 4.0), (-30.8, 0, 8.3)], .4, 'metal', 10); box('engine', (-22.4, 0, 4.4), (6, 4.0, 1.7), 'metal', .3); box('gear', (-28.4, 0, 3.1), (3.6, 2.2, 2.3), 'metal', .35); box('oil', (-30.6, 0, 3.4), (1.4, 3.0, 1.8), 'black', .3); box('rain', (-31.6, 0, 4.0), (.3, 1.3, .8), 'tail', .1)
    for i in range(4):
        for s in (1, -1): lathe('trumpet', [(.3, 0), (.3, .8), (.5, 1.2), (.42, 1.1), (.22, .5), (0, .5)], (-20.4-i*1.15, s*2.2, 5.1), 'chrome', 14, 'Z')
    driver(-12.4, 7.75, 'helmet', 1.12, 'suit')
    lathe('steer', [(1.0+.14*math.cos(k*math.pi/4), .14*math.sin(k*math.pi/4)) for k in range(8)], (0, 0, 0), 'black', 24, 'X', True); parts[-1]['o'].data.transform(Matrix.Translation((-9.2, 0, 6.0)) @ Matrix.Rotation(-.3, 4, 'Y'))
    decal(nose, 'front', (5.9, 0, 4), (0, 1, 0), (-1, 0, 0), 11.6, 2.5, 'decal:name', nu=16); decal(body, 'num', (.6, 0, 6), (0, 1, 0), (-1, 0, 0), 3.6, 3.6, 'decal:roundel', round_=True)
    decal(parts[[q['o'].name for q in parts].index('rw')]['o'] if any(q['o'].name == 'rw' for q in parts) else [q['o'] for q in parts if q['o'].name.startswith('rw.')][0], 'wn', (-30.8, 0, 9.5), (0, 1, 0), (-1, 0, 0), 9.6, 2.4, 'decal:name', nu=16)
    wheel('wf', 2.05, 2.2, 'dish'); wheel('wr', 3.35, 4.4, 'dish')
    return dict(scale=1.25, wheels=[['wf', a, s*6.2, 2.05] for a in (0, -4.9) for s in (1, -1)] + [['wr', -24.6, 7.3, 3.35], ['wr', -24.6, -7.3, 3.35]])

# ---------- old Mini Cooper ----------
def windows(cab, rim='chrome'):
    def win(c, u, w, h, top, shift=0, drop=0):
        def sh(a, b): return a*(1-(1-top)*(b+1)/2) + shift*(b+1)/2, b
        for m, k, off in ((rim, .13, .06), ('black', .06, .09), ('window', -.06, .13)):
            decal(cab, 'win', c, u, (0, 0, 1), w+2*k, h+2*k, m, off, 14, 10, shape=sh)
    return win
def cabin_ring(z, x0, x1, w, r=.26):
    xm, h = (x0+x1)/2, (x0-x1)/2; P = []
    for i in range(20): a = 2*math.pi*(i+.5)/20; c, s = math.cos(a), math.sin(a); P.append(Vector((xm+h*math.copysign(abs(c)**r, c), w*math.copysign(abs(s)**r, s), z)))
    return P
def mini():
    S = [(5.55, 4.6, 3.0, 5.9), (5.25, 5.6, 2.5, 6.7), (4.2, 6.35, 2.1, 7.25), (2, 6.75, 1.9, 7.65), (-1.2, 6.95, 1.9, 8.05), (-3.2, 7.0, 1.9, 8.35), (-9, 7.05, 1.9, 8.4), (-15, 7.05, 1.9, 8.4), (-20, 6.95, 1.9, 8.45), (-22.8, 6.75, 2.0, 8.4), (-24.2, 6.4, 2.2, 7.7), (-25.1, 6.0, 2.5, 6.5), (-25.5, 5.4, 3.0, 5.3)]
    def bx(x, w): return lambda p: x - (.55 if x > 3 else -.4 if x < -22 else 0)*(p[0]/w)**4
    body = loft('body', [half(bx(x, w), [(0, b), (w*.45, b-.04), (w*.78, b-.12), (w*.96, b-.55), (w, b-.42*(b-a)), (w*1.0, a+.3*(b-a)), (w*.94, a), (w*.5, a), (0, a)]) for x, w, a, b in S], 'paint', 2, crease={6: .5})
    for x in (0, -20.4):
        for s in (1, -1): c = lathe('arch', [(0, 4.6*s), (2.95, 4.6*s), (2.95, 9*s), (0, 9*s)], (x, 0, 2.55), 'black', 40); cut(body, c)
    # Cabin with a roof
    def ring(z, x0, x1, w, r=.26):
        xm, h = (x0+x1)/2, (x0-x1)/2; P = []
        for i in range(20): a = 2*math.pi*(i+.5)/20; c, s = math.cos(a), math.sin(a); e = r; P.append(Vector((xm+h*math.copysign(abs(c)**e, c), w*math.copysign(abs(s)**e, s), z)))
        return P
    cab = loft('cabin', [ring(7.7, -2.6, -23.9, 6.6), ring(8.5, -3.2, -23.4, 6.5), ring(10.4, -5.0, -22.2, 6.2), ring(12.2, -6.6, -20.9, 5.75), ring(13.05, -7.5, -19.9, 5.2, .36), ring(13.35, -9.2, -17.6, 3.6, .5)], lambda c: 'white' if c.z > 12.42 else 'paint', 2)
    split(cab, (12.42, 0))
    tube('gutter', [Vector((v.x, v.y, 12.42)) for v in ring(12.42, -6.75, -20.72, 5.72, .26)], .13, 'chrome', 8, 4, closed=True)
    # Windows: rubber seal and glass
    win = windows(cab)
    win((-4.6, 0, 10.45), (0, 1, 0), 10.6, 3.2, .87); win((-22.3, 0, 10.35), (0, -1, 0), 10.2, 3.1, .88)
    for s in (1, -1):
        win((-9.2, s*6.3, 10.45), (-s, 0, 0), 6.0, 3.0, .84, .13*s if s > 0 else -.13); win((-17.0, s*6.3, 10.45), (-s, 0, 0), 7.2, 3.0, .84, -.12*s if s > 0 else .12)
        # Lights, side lights, running boards, doors, mirrors
        lathe('lampring', [(1.3, -.5), (1.34, .15), (1.22, .34), (1.05, .26)], (5.15, s*4.7, 5.75), 'chrome', 28, 'X'); lathe('lamp', [(0, .42), (.6, .36), (1.06, .16)], (5.15, s*4.7, 5.75), 'lamp', 24, 'X')
        lathe('ind', [(0, .4), (.35, .3), (.45, 0)], (5.0, s*4.9, 3.85), 'amber', 14, 'X')
        p = onto(body, 'rear', s*5.45, 5.3); taillight((p.x-.1, s*5.45, 5.3), 2.5, 1.25, [(-1, .2, 'tail'), (.2, 1, 'amber')], lean=.22, yaw=-s*.3, rim=('chrome', 1.16), skirt=.9)
        tube('qseam', [onto(cab, 'rear', s*5.45, 11.9, .0), onto(cab, 'rear', s*5.9, 10, .0), onto(cab, 'rear', s*6.1, 8.9, .0), onto(body, 'rear', s*6.2, 7.6, .0)], .13, 'paint', 8, 4)
        for x, z0, z1 in ((-5.0, 2.2, 8.2), (-13.0, 2.4, 8.2)): decal(body, 'gap', (x, s*7, (z0+z1)/2), (-s, 0, 0), (0, 0, 1), .11, z1-z0, 'black', .02, 1, 12)
        decal(body, 'gap', (-9, s*7, 2.45), (-s, 0, 0), (0, 0, 1), 8, .11, 'black', .02, 12, 1); decal(body, 'trim', (-10.2, s*7, 1.98), (-s, 0, 0), (0, 0, 1), 14, .3, 'chrome', .08, 14, 1)
        tube('handle', [(-11.9, s*7.12, 6.9), (-11.9, s*7.4, 6.9), (-10.6, s*7.4, 6.9)], .11, 'chrome', 8)
        for z in (3.4, 6.7): tube('hinge', [(-5.25, s*7.12, z-.4), (-5.25, s*7.12, z+.4)], .16, 'chrome', 8)
        lathe('mir', [(0, .3), (.5, .25), (.75, 0), (.68, -.08), (0, -.08)], (1.2, s*6.2, 9.0), 'chrome', 20, 'X'); tube('mstem', [(1.2, s*6.2, 7.2), (1.2, s*6.2, 8.6)], .1, 'chrome', 6)
        for x in (0, -20.4): tube('flare', [(x+3.02*math.cos(a*math.pi/16-.08), s*7.0, 2.55+3.02*math.sin(a*math.pi/16-.08)) for a in range(18)], .3, 'black', 8)
        for y in (1.55,): lathe('spot', [(0, .5), (.7, .42), (.86, .2), (.92, 0), (.7, -.5), (0, -.7)], (5.75, s*1.75, 6.0), 'chrome', 22, 'X'); lathe('spotg', [(0, .56), (.45, .52), (.7, .44)], (5.75, s*1.75, 6.0), 'lamp', 18, 'X')
        for q in (1,): decal(body, 'bon', (1.6, s*3.0, 8), (0, 1, 0), (-1, 0, 0), .85, 7.4, 'white', .04, 3, 14)
        decal(body, 'door', (-9, s*7, 5.3), (-s, 0, 0), (0, 0, 1), 4.3, 4.3, 'decal:roundel', round_=True)
        box('over', (5.95, s*2.7, 2.9), (.45, .45, 1.4), 'chrome', .15); box('overr', (-25.9, s*2.7, 3.2), (.45, .45, 1.4), 'chrome', .15)
        tube('wiper', [(-2.7, s*2.2-1, 8.5), (-4.1, s*2.2+1.6, 10.2)], .07, 'black', 5)
    # Radiator grille
    g = [(3.9, 3.7), (3.3, 4.95), (1.8, 5.35), (-1.8, 5.35), (-3.3, 4.95), (-3.9, 3.7), (-2.6, 3.4), (2.6, 3.4)]
    plate('grille', g, .5, 'black', .05, 'X', 5.25); tube('gring', [(5.52, y, z) for y, z in g], .15, 'chrome', 8, 5, closed=True)
    for i in range(6): z = 3.68+i*.27; w = 3.55-.02*i if i < 3 else 3.4-.32*(i-2); tube('bar', [(5.55, -w, z), (5.62, 0, z), (5.55, w, z)], .07, 'chrome', 6, 3)
    tube('bump', [(4.5, 6.6, 2.75), (5.5, 5.4, 2.7), (5.95, 2.6, 2.7), (6.0, 0, 2.7), (5.95, -2.6, 2.7), (5.5, -5.4, 2.7), (4.5, -6.6, 2.75)], .33, 'chrome', 10, 6); tube('bumpr', [(-24.6, 6.4, 3.0), (-25.6, 5.0, 3.0), (-25.95, 0, 3.0), (-25.6, -5.0, 3.0), (-24.6, -6.4, 3.0)], .33, 'chrome', 10, 6)
    decal(body, 'plate', (5, 0, 2.95), (0, 1, 0), (0, 0, 1), 4.2, 1.0, 'black', .5) if False else box('plate', (6.35, 0, 2.6), (.1, 4.4, 1.0), 'black', .03)
    sheet('platef', 2, 1, lambda a, b: (6.42, (a*2-1)*2.1, 2.15+b*.9), 'decal:plate', .0) if False else None
    decal(body, 'bname', (4.3, 0, 7), (0, 1, 0), (-1, 0, 0), 2.6, 1.0, 'decal:badge', .06)
    decal(cab, 'roof', (-13, 0, 13), (0, 1, 0), (-1, 0, 0), 5.6, 5.6, 'decal:roundel', round_=True)
    tube('exh', [(-24, -2.6, 1.7), (-26.4, -2.6, 1.7)], .32, 'chrome', 12); lathe('cap', [(0, .3), (.5, .25), (.55, 0)], (-22.6, 6.62, 7.4), 'chrome', 16, 'Y')
    L = rounded([(-4.2, 7.75), (4.2, 7.75), (4.4, 3.75), (-4.4, 3.75)], .9); seam(body, 'rear', [tuple(p) for p in L]+[tuple(L[0])], .055)
    q = onto(body, 'rear', 0, 5.6); box('platerr', (q.x-.1, 0, 5.6), (.14, 5.0, 1.2), 'black', .04, (0, .3, 0)); box('platel', (q.x+.1, 0, 6.55), (.7, 2.0, .35), 'chrome', .12, (0, .3, 0)); q = onto(body, 'rear', 0, 4.35); tube('booth', [(q.x+.1, -.55, 4.35), (q.x-.3, -.45, 4.35), (q.x-.3, .45, 4.35), (q.x+.1, .55, 4.35)], .12, 'chrome', 8)
    for s in (1, -1): q = onto(body, 'rear', s*2.6, 3.72); box('hingeb', tuple(q), (.3, .7, .3), 'chrome', .08)
    wheel('wf', 2.5, 1.9, 'mini')
    return dict(scale=1.48, wheels=[['wf', 0, 6.35, 2.5], ['wf', 0, -6.35, 2.5], ['wf', -20.4, 6.35, 2.5], ['wf', -20.4, -6.35, 2.5]])

# ---------- body from lengthwise lines (dimensions of the real cars, 1 = 10 cm) ----------
def pchip(K):
    """A smooth curve exactly through the given points, without overshoot: [(x, v…)] -> f(x)."""
    K = sorted(K); X = np.array([k[0] for k in K], float); Y = np.array([k[1:] for k in K], float)
    if len(K) == 1: return lambda x: Y[0]
    h = np.diff(X)[:, None]; d = np.diff(Y, axis=0)/h; m = np.zeros_like(Y); m[0], m[-1] = d[0], d[-1]
    if len(K) > 2:
        w1, w2 = 2*h[1:]+h[:-1], h[1:]+2*h[:-1]; ok = d[:-1]*d[1:] > 0
        with np.errstate(divide='ignore', invalid='ignore'): m[1:-1] = np.where(ok, (w1+w2)/(w1/d[:-1]+w2/d[1:]), 0)
    def f(x):
        x = min(max(x, X[0]), X[-1]); i = min(int(np.searchsorted(X, x, 'right'))-1, len(X)-2); q = h[i, 0]; t = (x-X[i])/q
        return Y[i]*(1+2*t)*(1-t)**2 + m[i]*q*t*(1-t)**2 + Y[i+1]*t*t*(3-2*t) + m[i+1]*q*t*t*(t-1)
    return f
def poly(K):
    """A polyline through the given points: [(x, v…)] -> f(x)."""
    K = sorted(K); X = [k[0] for k in K]; Y = np.array([k[1:] for k in K], float)
    def f(x): x = min(max(x, X[0]), X[-1]); i = min(int(np.searchsorted(X, x, 'right'))-1, len(X)-2); return Y[i]+(Y[i+1]-Y[i])*(x-X[i])/(X[i+1]-X[i])
    return f
sm = lambda t: (lambda q: q*q*(3-2*q))(min(1, max(0, t)))
def stations(x0, x1, n): return [x0+(x1-x0)*(.45*i/n + .55*(.5-.5*math.cos(math.pi*i/n))) for i in range(n+1)]
def skin(name, rings, mat):
    n = len(rings[0]); V = [v for r in rings for v in r]
    F = [(i*n+j, i*n+(j+1) % n, (i+1)*n+(j+1) % n, (i+1)*n+j) for i in range(len(rings)-1) for j in range(n)] + [tuple(range(n))[::-1], tuple((len(rings)-1)*n+j for j in range(n))]
    o = add(name, V, F, mat); fixnormals(o); return o
def hull(name, lines, x0, x1, mat='paint', nx=76, ns=4, bend=lambda x, y: x):
    """lines: lengthwise lines from the top centre to the bottom centre, each [(x, y, z)] with its own points."""
    fs = [pchip(l) for l in lines]; R = []
    for x in stations(x0, x1, nx):
        P = [Vector((0, *f(x))) for f in fs]; P[0].y = P[-1].y = 0; m = lambda v: Vector((0, -v.y, v.z)); Q = [m(P[1])] + P + [m(P[-2])]; H = []
        for i in range(1, len(Q)-2):
            a, b, c, d = Q[i-1:i+3]; ka, kb, kc = max(.05, (b-a).length)**.5, max(.05, (c-b).length)**.5, max(.05, (d-c).length)**.5
            t1 = (b-a)/ka - (c-a)/(ka+kb) + (c-b)/kb; t2 = (c-b)/kb - (d-b)/(kb+kc) + (d-c)/kc
            for k in range(ns): t = k/ns; H.append(b*(2*t**3-3*t*t+1) + t1*kb*(t**3-2*t*t+t) + c*(3*t*t-2*t**3) + t2*kb*(t**3-t*t))
        H.append(P[-1]); R.append([Vector((bend(x, v.y), v.y, v.z)) for v in H] + [Vector((bend(x, v.y), -v.y, v.z)) for v in reversed(H[1:-1])])
    return skin(name, R, mat)
def slab(name, lines, mat='paint', bend=lambda x, y: x, step=1.3, ns=3):
    """An angular body: flat faces between the lengthwise lines, the edges stay sharp."""
    fs = [poly(l) for l in lines]; X = sorted({p[0] for l in lines for p in l}, reverse=True); R = []
    X = [a+(b-a)*k/n for a, b in zip(X, X[1:]) for n in [max(1, math.ceil((a-b)/step))] for k in range(n)] + X[-1:]
    for x in X:
        P = [Vector((0, *f(x))) for f in fs]; P[0].y = P[-1].y = 0; H = [a.lerp(b, k/ns) for a, b in zip(P, P[1:]) for k in range(ns)] + P[-1:]
        R.append([Vector((bend(x, v.y), v.y, v.z)) for v in H] + [Vector((bend(x, v.y), -v.y, v.z)) for v in reversed(H[1:-1])])
    o = skin(name, R, mat); parts[-1]['sharp'] = 11; return o
def cabin(name, prof, width, base, crown=.5, r=.9, mat='paint', nx=60, front=1.5, rear=1.0, half_w=6.5):
    """Cabin: side profile of the roof and width by height; the windscreen and the rear window bulge when seen from above."""
    f = pchip(prof); x0, x1 = prof[0][0], prof[-1][0]; xm = max(prof, key=lambda p: p[1])[0]; R = []
    for x in stations(x0, x1, nx):
        T = float(f(x)[0]); T = max(T, base+.12); q = min(1, (T-base)/3); cr, rr = crown*q, min(r, (T-base)*.45); w = width(T-cr-rr*.5, x); H = []
        for k in range(8): a = k/8; H.append(((w-rr)*a, T-cr*a*a))
        for k in range(7): a = k/6*math.pi/2; z = T-cr-rr+rr*math.cos(a); H.append((w-rr+rr*math.sin(a) + (width(T-cr-rr, x)-w)*(k/6), z))
        zc = T-cr-rr
        for k in range(1, 8): z = zc+(base-zc)*k/7; H.append((width(z, x), z))
        H.append((0, base)); b = lambda y: x - front*(y/half_w)**2*sm((x-xm)/(x0-xm)*1.6) + rear*(y/half_w)**2*sm((x-xm)/(x1-xm)*1.6)
        R.append([Vector((b(y), y, z)) for y, z in H] + [Vector((b(y), -y, z)) for y, z in reversed(H[1:-1])])
    return skin(name, R, mat)
def bisect(me, planes):
    if not planes: return
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    for co, no, *lim in planes:  # third value: cut only the faces ahead of the given x
        f = [q for q in bm.faces if not lim or q.calc_center_median().x > lim[0]]
        bmesh.ops.bisect_plane(bm, geom=f+list({e for q in f for e in q.edges})+list({v for q in f for v in q.verts}), plane_co=co, plane_no=no, dist=.0005)
    bm.to_mesh(me); bm.free()
def surf(o, memo={}):
    k = (o.name, id(o.data), len(o.modifiers), sum(len(p.get('split', [])) for p in parts if p['o'] is o))
    if k not in memo: bpy.context.view_layer.update(); me = evalmesh(o); bisect(me, [q for p in parts if p['o'] is o for q in p.get('split', [])]); me.calc_loop_triangles(); memo[k] = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(q.vertices) for q in me.loop_triangles]); bpy.data.meshes.remove(me)
    return memo[k]
FACES = {'left': (lambda a, b: Vector((a, 40, b)), Vector((0, -1, 0))), 'right': (lambda a, b: Vector((a, -40, b)), Vector((0, 1, 0))), 'front': (lambda a, b: Vector((60, a, b)), Vector((-1, 0, 0))), 'rear': (lambda a, b: Vector((-80, a, b)), Vector((1, 0, 0))), 'top': (lambda a, b: Vector((a, b, 60)), Vector((0, 0, -1)))}
def onto(o, face, a, b, off=0):
    f, d = FACES[face]; h = surf(o).ray_cast(f(a, b), d)
    if h[0] is None: h = surf(o).find_nearest(f(a, b) + d*(f(a, b)*-1).dot(d)*.8)
    n = h[1] if h[1].dot(d) < 0 else -h[1]; return h[0] + n*off
def rounded(P, r):
    """A polygon with rounded corners, points dense along the outline; a point can have its own radius."""
    out = []; n = len(P)
    for i in range(n):
        p, a, b = (Vector(P[k % n][:2]) for k in (i, i-1, i+1)); q = P[i][2] if len(P[i]) > 2 else r; d1, d2 = a-p, b-p; k = min(q, d1.length*.48, d2.length*.48); s, e = p+d1.normalized()*k, p+d2.normalized()*k
        out += [s*(1-t)**2 + p*2*t*(1-t) + e*t*t for t in ((0, .25, .5, .75, 1) if k > .25 else (0, .5, 1))]
    res = []
    for i, p in enumerate(out): q = out[(i+1) % len(out)]; m = max(1, math.ceil((q-p).length/1.1)); res += [p+(q-p)*j/m for j in range(m)] if (q-p).length > 1e-4 else []
    return res
def taillight(c, h, w, parts, lean=0, yaw=0, depth=.4, skirt=1.7, rim=('chrome', 1.26)):
    """An upright tail light: domed glass split into coloured fields in a chrome frame that reaches into the body."""
    M = Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(lean, 4, 'Y'); hw = lambda v: w/2*(1-min(.995, abs(v))**5)**.42
    for a, b, m in parts:
        o = sheet('tl', 10, 8, lambda i, j: (-depth*math.sqrt(1-.85*(2*j-1)**2)*(1-.75*abs(a+(b-a)*i)**6), (2*j-1)*hw(a+(b-a)*i), (a+(b-a)*i)*h/2), m, .05); o.data.transform(M)
    O = [(s*hw(v), v*h/2) for s, r in ((1, 1), (-1, -1)) for v in [r*math.sin(math.radians(q)) for q in range(-84, 85, 12)]]
    o = skin('tlc', [[Vector((x, y*k, z*(1+(k-1)*w/h))) for y, z in O] for x, k in ((.1, .96), (-.16, 1.02), (-.12, rim[1]-.05), (.1, rim[1]), (skirt, rim[1]))], rim[0]); o.data.transform(M)

def dense(o, face, O, c, tol):
    """The smallest number of rows at which no face sinks under the body by more than tol."""
    d = FACES[face][1]; at = lambda q: onto(o, face, *q).dot(d); n = len(O)
    for rows in range(2, 7):
        ok = True
        for i in range(0, n, 2):
            a, b = O[i], O[(i+1) % n]
            for k in range(rows):
                p, q, u = c+(a-c)*k/rows, c+(a-c)*(k+1)/rows, c+(b-c)*(k+1)/rows
                if (at(p)+at(q))/2-at((p+q)/2) > tol or (at(p)+at(u))/2-at((p+u)/2) > tol: ok = False; break
            if not ok: break
        if ok: return rows
    return 7
def pane(o, face, P, mat='window', r=.5, rim='chrome', rr=.1, off=.06, name='win', rows=0):
    """A part bounded by an outline and laid on the body: a window, light, grille or stripe."""
    O = rounded(P, r); c = sum(O, Vector((0, 0)))/len(O); n = len(O); rows = rows or dense(o, face, O, c, off*.55); V = [onto(o, face, *c, off)] + [onto(o, face, *(c+(p-c)*k/rows), off) for k in range(1, rows+1) for p in O]
    F = [(0, 1+i, 1+(i+1) % n) for i in range(n)] + [(1+k*n+i, 1+(k+1)*n+i, 1+(k+1)*n+(i+1) % n, 1+k*n+(i+1) % n) for k in range(rows-1) for i in range(n)]; a = add(name, V, F, mat)
    d = FACES[face][1]; bpy.context.view_layer.update()
    if sum((q.normal.dot(d) for q in a.data.polygons)) > 0: a.data.flip_normals()
    if rim: tube('rim', [onto(o, face, *p, off*.7) for p in O], rr, rim, 5, closed=True)
    return a
def plaque(o, P, f, mat, rim, rr=.12, r=.5, off=.06, deep=1.4):
    """Nose grille: its own smooth surface x = f(y, z) moved just in front of the body, so that the edge of the nose does not break it; the rim reaches inside."""
    O = rounded(P, r); n = len(O); c = sum(O, Vector((0, 0)))/n; q = [c+(p-c)*k/4 for k in range(1, 5) for p in O]
    d = max(onto(o, 'front', *p).x-f(*p) for p in [c]+q)+off; at = lambda p, b=0: Vector((f(*p)+d-b, *p))
    a = add('grille', [at(c)]+[at(p) for p in q], [(0, 1+i, 1+(i+1) % n) for i in range(n)]+[(1+k*n+i, 1+(k+1)*n+i, 1+(k+1)*n+(i+1) % n, 1+k*n+(i+1) % n) for k in range(3) for i in range(n)], mat); bpy.context.view_layer.update()
    if sum(g.normal.x for g in a.data.polygons) < 0: a.data.flip_normals()
    b = add('grilles', [at(p, z) for z in (.01, deep) for p in O], [(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)], rim); m = sum((v.co for v in b.data.vertices), Vector())/(2*n)
    if sum(g.normal.dot(g.center-m) for g in b.data.polygons) < 0: b.data.flip_normals()
    tube('rim', [at(p) for p in O], rr, rim, 6, closed=True)
def seam(o, face, P, r=.045, mat='black', off=.0, soft=0):
    if soft: P = [(p.x, p.y) for p in smooth_path([(*p, 0) for p in P], soft)]
    tube('seam', [onto(o, face, *p, off) for q in [[Vector(p) for p in P]] for i in range(len(q)-1) for m in [max(1, math.ceil((q[i+1]-q[i]).length/.6))] for p in [q[i]+(q[i+1]-q[i])*j/m for j in range(m+(i == len(q)-2))]], r, mat, 5)
def wrap(name, path, prof, mat, n=6):
    """A profile [(out, z)] swept along a curve seen from above, path (left half from the front, mirrored): bumpers and spoilers."""
    P = smooth_path([(x, y, 0) for x, y in path] + [(x, -y, 0) for x, y in reversed(path) if y > 1e-6], n); R = []; c = Vector((-13, 0, 0))
    for i, p in enumerate(P):
        t = P[min(i+1, len(P)-1)] - P[max(i-1, 0)]; u = Vector((t.y, -t.x, 0)).normalized(); u = u if u.dot(p-c) > 0 else -u; R.append([p + u*a + Vector((0, 0, z)) for a, z in prof])
    return skin(name, R, mat)
def lip(o, x, z, r, s, a0=0, a1=180, rad=.13, mat='paint'): tube('lip', [onto(o, 'left' if s > 0 else 'right', x+r*math.cos(math.radians(a0+(a1-a0)*k/26)), z+r*math.sin(math.radians(a0+(a1-a0)*k/26)), .0) for k in range(27)], rad, mat, 8)
def arches(o, spec, inner):
    for x, z, r in spec:
        for s in (1, -1): cut(o, lathe('arch', [(0, inner*s), (r, inner*s), (r, 14*s), (0, 14*s)], (x, 0, z), 'black', 44))
def lampset(c, r, tilt, depth, bucket='paint', yaw=0):
    for nm, pr, m in (('bucket', [(r*.8, -depth), (r*1.12, -depth*.45), (r*1.16, -.2), (r*1.1, 0)], bucket), ('lring', [(r*1.1, -.12), (r*1.16, .08), (r*1.04, .24), (r*.9, .14)], 'chrome'), ('lamp', [(0, .42), (r*.5, .36), (r*.93, .12)], 'lamp')):
        o = lathe(nm, pr, (0, 0, 0), m, 32, 'X'); o.data.transform(Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(-tilt, 4, 'Y'))
def stripes(o, *planes):
    for p in parts:
        if p['o'] is o: p['split'] = p.get('split', []) + list(planes)

# ---------- Porsche 911 Carrera RS (1973) ----------
def p911():
    bend = lambda x, y: x - 1.5*(abs(y)/8)**2.6*sm((x-.5)/6) + 1.9*(abs(y)/8)**3*sm((-26-x)/6)
    body = hull('body', [
        [(7.9, 0, 4.6), (7.5, 0, 5.3), (6.6, 0, 5.75), (4.5, 0, 6.4), (2, 0, 7.05), (-1, 0, 7.8), (-4.5, 0, 8.45), (-10, 0, 8.6), (-22, 0, 8.7), (-26.5, 0, 8.7), (-29, 0, 8.0), (-31, 0, 7.2), (-32.6, 0, 6.3), (-33.4, 0, 5.0), (-33.6, 0, 4.2)],
        [(7.9, 2.0, 4.6), (7.5, 2.2, 5.28), (6.6, 2.4, 5.77), (4.5, 2.6, 6.46), (2, 2.8, 7.1), (-1, 3.0, 7.75), (-4.5, 3.2, 8.4), (-22, 3.2, 8.7), (-26.5, 3.2, 8.65), (-29, 3.1, 7.95), (-31, 2.9, 7.15), (-32.6, 2.6, 6.25), (-33.4, 2.4, 5.0), (-33.6, 2.2, 4.2)],
        [(7.9, 3.7, 4.55), (7.5, 3.9, 5.15), (6.6, 4.15, 5.55), (4.5, 4.35, 6.1), (2, 4.55, 6.75), (-1, 4.8, 7.5), (-4.5, 5.2, 8.35), (-10, 5.4, 8.7), (-22, 5.4, 8.85), (-26.5, 5.1, 8.5), (-29, 4.9, 7.85), (-31, 4.6, 7.05), (-32.6, 4.2, 6.15), (-33.4, 3.8, 5.0), (-33.6, 3.5, 4.2)],
        [(7.9, 5.1, 4.5), (7.6, 5.65, 5.0), (7.1, 5.8, 6.0), (6.4, 5.85, 7.05), (5.6, 5.9, 7.5), (4, 5.95, 7.8), (2, 6.05, 8.05), (0, 6.2, 8.25), (-3, 6.4, 8.45), (-6, 6.6, 8.6), (-12, 6.75, 8.8), (-18, 6.8, 8.9), (-22.7, 6.75, 8.75), (-26, 6.45, 8.25), (-29, 6.0, 7.5), (-31, 5.6, 6.8), (-32.6, 5.1, 6.0), (-33.4, 4.7, 4.95), (-33.6, 4.4, 4.2)],
        [(7.9, 5.35, 4.4), (7.6, 6.6, 4.85), (7.1, 7.05, 5.7), (6.4, 7.2, 6.55), (5.6, 7.25, 6.95), (4, 7.2, 7.25), (2, 7.38, 7.45), (0, 7.5, 7.55), (-3, 7.55, 7.65), (-8, 7.55, 7.8), (-18, 7.6, 8.0), (-22.7, 7.75, 7.75), (-26, 7.5, 7.3), (-29, 7.0, 6.75), (-31, 6.5, 6.15), (-32.6, 5.9, 5.6), (-33.4, 5.0, 4.8), (-33.6, 4.3, 4.2)],
        [(7.9, 5.0, 4.2), (7.55, 6.5, 4.6), (6.5, 7.6, 5.2), (5, 7.8, 5.6), (2.5, 7.95, 5.9), (0, 8.05, 6.0), (-5, 8.0, 6.0), (-12, 7.95, 6.1), (-18, 8.05, 6.2), (-22.7, 8.26, 6.2), (-26, 8.1, 5.9), (-29, 7.6, 5.5), (-31, 7.1, 5.1), (-32.6, 6.4, 4.8), (-33.4, 5.2, 4.5), (-33.6, 4.4, 4.1)],
        [(7.9, 4.5, 3.7), (6.5, 6.8, 3.7), (4.6, 7.55, 3.7), (2.5, 7.85, 3.6), (-5, 7.9, 3.7), (-18, 7.95, 3.7), (-22.7, 8.15, 3.8), (-29, 7.4, 3.9), (-32.6, 5.9, 3.9), (-33.6, 4.3, 3.9)],
        [(7.9, 4.8, 3.1), (6.5, 6.0, 2.7), (2.5, 7.3, 2.2), (-5, 7.45, 2.0), (-18, 7.5, 2.0), (-22.7, 7.5, 2.3), (-29, 6.7, 3.0), (-33.6, 4.0, 3.5)],
        [(7.9, 3.0, 3.0), (2.5, 5.0, 2.0), (-18, 5.0, 1.9), (-29, 4.0, 2.8), (-33.6, 2.6, 3.4)], [(7.9, 0, 3.0), (2.5, 0, 2.0), (-18, 0, 1.9), (-29, 0, 2.8), (-33.6, 0, 3.4)]], 7.9, -33.6, bend=bend, nx=84)
    arches(body, ((0, 3.2, 3.5), (-22.7, 3.2, 3.55)), 5.4)
    wd = pchip([(7.5, 7.05), (8.6, 6.85), (10, 6.35), (12.2, 5.35), (13.2, 4.9)]); taper = pchip([(-30, .72), (-26, .84), (-21, .97), (-17, 1), (0, 1)])
    cab = cabin('cabin', [(-3.7, 8.0), (-4.4, 8.7), (-6.4, 10.1), (-8.3, 11.45), (-9.8, 12.35), (-11.2, 12.85), (-13, 13.12), (-15, 13.18), (-17.5, 13.0), (-20, 12.42), (-23, 11.2), (-26, 9.65), (-28.3, 8.25), (-30, 7.2)], lambda z, x: float(wd(z)[0]*taper(x)[0]), 7.5, .36, .8, front=1.7, rear=1.5)
    pane(cab, 'front', [(-5.75, 9.15), (5.75, 9.15), (4.5, 12.35), (-4.5, 12.35)], r=.8); pane(cab, 'rear', [(-4.95, 9.85, 1.0), (4.95, 9.85, 1.0), (4.5, 12.35, .8), (-4.5, 12.35, .8)], r=.9)
    # Engine grille and ducktail
    pane(cab, 'top', [(-25.3, -3.4), (-25.3, 3.4), (-27.5, 3.1), (-27.5, -3.1)], 'black', .25, 'black', .05, .05)
    for i in range(8): seam(cab, 'top', [(-25.55-i*.24, -3.0), (-25.55-i*.24, 3.0)], .05, 'dark', .1)
    D = [(-27.5, 8.35), (-29.2, 7.98), (-30.4, 8.03), (-31.5, 8.35), (-32.5, 8.85), (-33.1, 9.22), (-33.22, 9.16), (-32.85, 8.85), (-32.4, 8.2), (-32.25, 7.5), (-32.45, 6.8), (-32.8, 6.1), (-31.4, 5.8), (-28.5, 6.6)]
    loft('duck', [[Vector((-30.4+(x+30.4)*k+.9*(abs(y)/5.6)**2.4, y, 7.4+(z-7.4)*k)) for x, z in D] for y, k in ((-5.5, .93), (-5.36, .99), (-5.0, 1), (-4, 1), (-2, 1), (0, 1), (2, 1), (4, 1), (5.0, 1), (5.36, .99), (5.5, .93))], 'paint', 1)
    def side(s):
        f = 'left' if s > 0 else 'right'
        pane(cab, f, [(-7.0, 8.9, .2), (-15.6, 8.95, .3), (-15.8, 12.1, .5), (-11.0, 12.1, .9)]); tube('vent', [onto(cab, f, -9.0, 8.95, .08), onto(cab, f, -9.75, 11.35, .08)], .1, 'chrome', 6)
        pane(cab, f, [(-16.45, 8.95, .3), (-23.0, 9.25, .8), (-22.0, 10.6, 1.4), (-19.5, 11.75, 1.2), (-16.65, 12.12, .4)])
        p = onto(body, 'front', s*5.72, 6.35); lampset((p.x-.02, s*5.72, 6.4), 1.1, .42, 2.4)
        pane(body, 'front', [(s*5.1, 4.72), (s*7.15, 4.72), (s*7.1, 5.3), (s*5.2, 5.45)], 'amber', .15, 'chrome', .06); pane(body, 'front', [(s*3.5, 4.72), (s*4.95, 4.72), (s*5.0, 5.42), (s*3.7, 5.35)], 'black', .1, None)
        pane(body, 'rear', [(s*3.6, 4.95), (s*5.7, 4.95), (s*5.7, 5.9), (s*3.75, 5.95)], 'tail', .15, 'chrome', .06); pane(body, 'rear', [(s*5.75, 4.95), (s*7.2, 4.95), (s*7.1, 5.75), (s*5.75, 5.9)], 'amber', .15, 'chrome', .06)
        seam(body, f, [(-5.6, 8.3), (-5.75, 6.5), (-5.6, 2.6)]); seam(body, f, [(-15.6, 8.5), (-15.7, 6), (-15.3, 2.6)]); seam(body, f, [(-5.6, 2.6), (-15.3, 2.6)])
        for q in (((6.9, 3.95), (4.5, 4.4), (0, 4.9), (-3.6, 5.3)),): seam(body, 'top', [(x, s*y) for x, y in q])
        h = [onto(body, f, x, 7.35, .0) for x in (-14.9, -13.3)]; tube('handle', [h[0], h[0]+Vector((.1, s*.3, 0)), h[1]+Vector((-.1, s*.3, 0)), h[1]], .13, 'chrome', 8)
        pane(body, f, [(-4.1, 2.75), (-18.6, 2.75), (-18.6, 3.75), (-4.1, 3.75)], 'black', .05, None, off=.05); tube('sill', [(-4.0, s*7.75, 2.1), (-18.8, s*7.8, 2.1)], .3, 'black', 8)
        decal(body, 'door', (-10.6, s*8, 5.75), (-s, 0, 0), (0, 0, 1), 3.5, 3.5, 'decal:roundel', round_=True)
        lip(body, 0, 3.2, 3.58, s, -8, 188); lip(body, -22.7, 3.2, 3.63, s, -8, 188)
        m = onto(body, f, -6.6, 8.2); tube('mstem', [m, m+Vector((0, s*.6, .75))], .11, 'chrome', 6); lathe('mir', [(0, .35), (.55, .28), (.82, 0), (.72, -.08), (0, -.08)], tuple(m+Vector((.1, s*.75, 1.15))), 'chrome', 20, 'X')
        tube('wiper', [onto(cab, 'front', s*2.2-1.6, 9.0, .1), onto(cab, 'front', s*2.2+1.7, 9.6, .16)], .06, 'black', 5); box('over', (-33.75, s*3.0, 4.3), (.9, .75, 2.0), 'paint', .25); box('overt', (-34.05, s*3.55, 4.05), (.5, .5, .6), 'tail', .1)
    sym(side)
    F, B = [(4.0, 7.95), (5.6, 7.5), (7.05, 5.9), (7.95, 3), (8.2, 0)], [(-26.7, 7.95), (-29.6, 7.6), (-32.0, 6.5), (-33.5, 3.9), (-33.85, 0)]
    wrap('bump', F, [(-.7, 4.7), (-.05, 4.68), (.12, 4.4), (.1, 3.7), (-.02, 3.1), (-.14, 2.6), (-.1, 2.1), (-1.0, 2.05)], 'paint'); wrap('strip', F, [(.05, 4.5), (.26, 4.45), (.26, 4.1), (.05, 4.05)], 'black');
    wrap('bumpr', B, [(-.7, 4.85), (0, 4.8), (.12, 4.5), (.1, 3.7), (-.1, 3.2), (-1.0, 3.0)], 'paint'); wrap('stripr', B, [(.05, 4.65), (.28, 4.6), (.28, 4.2), (.05, 4.15)], 'black')
    box('platef', (8.35, 0, 3.75), (.1, 3.8, .85), 'black', .03); box('plater', (-34.0, 0, 4.55), (.12, 4.4, 1.05), 'black', .03)
    decal(body, 'hood', (2.6, 0, 8), (0, 1, 0), (-1, 0, 0), 3.8, 3.8, 'decal:roundel', round_=True); lathe('badge', [(0, .1), (.32, .08), (.4, 0)], tuple(onto(body, 'top', 6.4, 0)), 'chrome', 16, 'Z')
    pane(body, 'top', [(-3.4, -2.2), (-3.4, 2.2), (-3.75, 2.2), (-3.75, -2.2)], 'black', .1, None)
    tube('exh', [(-31, 4.2, 2.7), (-34.3, 4.2, 2.6)], .4, 'chrome', 12); lathe('tip', [(0, 0), (.3, 0)], (-34.33, 4.2, 2.6), 'black', 12, 'X')
    wheel('wf', 3.15, 1.9, 'fuchs'); wheel('wr', 3.18, 2.3, 'fuchs')
    return dict(scale=1.3, wheels=[['wf', 0, 6.95, 3.15], ['wf', 0, -6.95, 3.15], ['wr', -22.7, 7.0, 3.18], ['wr', -22.7, -7.0, 3.18]])

# ---------- Volkswagen Beetle (sixties) ----------
def beetle():
    # The shape is measured from a side photo: wheelbase 24 units, top of the roof at x = -14
    T = pchip([(5.95, 3.6), (5.9, 4.6), (5.6, 5.9), (5.0, 7.1), (4.1, 8.1), (2.75, 9.05), (1.2, 9.75), (-1.1, 10.3), (-3.4, 10.6), (-5.7, 10.75), (-8, 10.9)]); W = pchip([(5.95, 1.6), (5.6, 2.7), (4.8, 3.6), (3, 4.45), (1, 5.05), (-1.5, 5.55), (-4, 5.95), (-6, 6.15), (-8, 6.15)]); E = pchip([(5.95, .8), (2, .82), (-1, .74), (-4, .6), (-6, .5), (-8, .46)]); R = []
    for x in stations(5.95, -8, 50):
        t, w, e = float(T(x)[0]), float(W(x)[0]), float(E(x)[0]); b = min(5.2, t-.6); H = [(w*math.sin(a)**e, b+(t-b)*max(0, math.cos(a))**e) for a in [k*math.pi/32 for k in range(17)]] + [(w*(1-.03*k), b+(2.4-b)*k/4) for k in range(1, 5)] + [(0, 2.4)]
        R.append([Vector((x-.75*(y/6)**2, y, z)) for y, z in H] + [Vector((x-.75*(y/6)**2, -y, z)) for y, z in reversed(H[1:-1])])
    hood = skin('hood', R, 'paint')
    wd = pchip([(2.3, 5.95), (5, 6.2), (9, 6.2), (10, 6.05), (12, 5.6), (13.3, 5.15), (15, 4.6)]); taper = pchip([(-30.8, .38), (-30.1, .47), (-29.3, .55), (-28, .65), (-26, .77), (-24, .86), (-21.5, .94), (-18, 1), (-8, 1), (-5.5, .985)])
    cab = cabin('cabin', [(-5.7, 10.2), (-6.2, 10.95), (-7.2, 12.5), (-8.0, 13.65), (-8.7, 14.2), (-9.6, 14.55), (-11.3, 14.88), (-14, 15.02), (-16.9, 14.88), (-19.2, 14.5), (-21, 13.95), (-22.6, 13.25), (-24.2, 12.2), (-26, 10.6), (-27.1, 9.4), (-28.3, 7.95), (-29.3, 6.5), (-30.1, 5.0), (-30.6, 3.6), (-30.8, 2.7)], lambda z, x: float(wd(z)[0]*taper(x)[0]), 2.3, .75, 1.75, front=1.1, rear=1.3, half_w=6, nx=80)
    pane(cab, 'front', [(-5.0, 11.1), (5.0, 11.1), (4.3, 13.75), (-4.3, 13.75)], r=.95, rr=.09); pane(cab, 'rear', [(-4.0, 10.95), (4.0, 10.95), (3.35, 13.15), (-3.35, 13.15)], r=1.0, rr=.09)
    def fen(name, P, Y, s):
        zf, yf = pchip(P), pchip(Y); R = []
        for x in stations(P[0][0], P[-1][0], 50):
            z, y = float(zf(x)[0]), float(yf(x)[0]); c = 5.0; w = y-c; H = [(c-w*math.copysign(abs(math.cos(a))**.86, math.cos(a)), 2.3+max(.05, z-2.3)*max(0, math.sin(a))**.66) for a in [k*math.pi/26 for k in range(27)]]
            R.append([Vector((x-(.9*((p-5.2)/2.4)**2 if name == 'fenderf' else -.9*((p-5.2)/2.4)**2)*sm(abs(x+12)/8-1.0), s*p, q)) for p, q in H] + [Vector((x, s*c, 2.25))])
        return skin(name, R, 'paint')
    def side(s):
        f = 'left' if s > 0 else 'right'
        ff = fen('fenderf', [(5.15, 3.0), (5.2, 4.2), (5.1, 5.4), (4.7, 6.55), (3.7, 7.3), (2.1, 7.85), (.4, 8.1), (-1.1, 8.03), (-2.85, 7.5), (-4.15, 6.6), (-5.0, 5.55), (-5.6, 4.1), (-5.95, 2.9), (-6.1, 2.4)][1:], [(5.2, 6.7), (4.5, 7.15), (2.5, 7.55), (0, 7.7), (-3, 7.65), (-6.1, 7.5)], s)
        fr = fen('fenderr', [(-19.4, 2.4), (-19.5, 3.0), (-19.7, 4.05), (-20.1, 5.5), (-21, 6.75), (-22.1, 7.65), (-23.4, 8.2), (-24.7, 8.22), (-26, 7.8), (-27.2, 6.85), (-28.4, 5.6), (-29.2, 4.3), (-29.7, 3.0)], [(-19.4, 7.5), (-22, 7.7), (-25, 7.7), (-27.5, 7.35), (-29.7, 6.6)], s)
        for o, x in ((ff, 0), (fr, -24)): cut(o, lathe('arch', [(0, 2.0*s), (3.42, 2.0*s), (3.42, 11*s), (0, 11*s)], (x, 0, 3.15), 'black', 48)); lathe('well', [(0, 0), (3.5, 0)], (x, s*4.6, 3.2), 'black', 30, 'Y'); lip(o, x, 3.15, 3.5, s, 0, 186, .11)
        box('board', (-12.7, s*6.65, 2.55), (13.6, 1.7, .35), 'black', .1); tube('bstrip', [(-6.0, s*7.5, 2.6), (-19.4, s*7.5, 2.6)], .13, 'chrome', 8)
        lampset((4.85, s*5.5, 6.0), 1.02, .18, 2.4); t = onto(ff, 'top', 1.9, s*5.75); ball('indc', tuple(t), (.85, .4, .22), 'chrome', 16); ball('ind', tuple(t+Vector((.12, 0, .16))), (.62, .32, .3), 'amber', 14)
        t = onto(fr, 'rear', s*5.75, 6.0); ball('tlc', tuple(t+Vector((.35, 0, 0))), (.72, .68, 1.12), 'chrome', 20); ball('tl', tuple(t+Vector((.08, 0, .02))), (.6, .54, .94), 'tail', 18)
        pane(cab, f, [(-7.95, 9.65, .35), (-15.1, 9.65, .4), (-15.1, 12.95, .7), (-10.4, 12.85, 1.2), (-9.05, 12.0, 1.2)], rr=.09); tube('vent', [onto(cab, f, -9.75, 9.7, .08), onto(cab, f, -10.25, 12.75, .08)], .09, 'chrome', 6)
        pane(cab, f, [(-16.05, 9.65, .4), (-22.0, 9.65, .8), (-22.3, 10.5, .5), (-21.4, 11.4, .8), (-19.6, 12.35, 1.5), (-17.8, 12.85, 1), (-16.05, 12.95, .5)], rr=.09)
        seam(cab, f, [(-7.75, 9.2), (-9.35, 12.75), (-11.0, 13.4), (-15.5, 13.45), (-18.6, 13.05), (-21.0, 12.0), (-22.9, 10.4)], .1, 'paint', .06, soft=5)
        seam(cab, f, [(-6.6, 8.9), (-6.6, 3.0)], off=.03); seam(hood, f, [(-6.6, 8.9), (-6.6, 3.0)], off=.03); seam(cab, f, [(-15.6, 13.3), (-15.65, 9), (-15.6, 3.0)]); seam(cab, f, [(-6.6, 3.0), (-15.6, 3.0)])
        seam(cab, f, [(-6.6, 9.05), (-15, 9.05), (-20, 8.9), (-23.4, 8.5)], .08, 'chrome', .03); seam(hood, f, [(-6.4, 9.05), (-3.7, 8.95), (-1.5, 8.75)], .08, 'chrome', .03)
        h = [onto(cab, f, x, 8.4) for x in (-15.2, -13.6)]; tube('handle', [h[0], h[0]+Vector((.1, s*.32, 0)), h[1]+Vector((-.1, s*.32, 0)), h[1]], .13, 'chrome', 8)
        decal(cab, 'door', (-11.0, s*6.2, 6.0), (-s, 0, 0), (0, 0, 1), 3.7, 3.7, 'decal:roundel', round_=True)
        m = onto(cab, f, -7.6, 9.4); tube('mstem', [m, m+Vector((.25, s*.8, .35))], .1, 'chrome', 6); lathe('mir', [(0, .3), (.5, .25), (.75, 0), (.68, -.08), (0, -.08)], tuple(m+Vector((.3, s*1.05, .75))), 'chrome', 20, 'X')
        tube('wiper', [onto(cab, 'front', s*2-1.3, 11.0, .1), onto(cab, 'front', s*2+1.4, 11.6, .14)], .06, 'black', 5)
        for x in (7.0, -31.6): box('over', (x, s*3.0, 4.3), (.45, .5, 1.9), 'chrome', .2)
        tube('exh', [(-29.4, s*1.7, 2.7), (-32.0, s*1.7, 2.5)], .28, 'chrome', 12); lathe('tip', [(0, 0), (.21, 0)], (-32.03, s*1.7, 2.5), 'black', 12, 'X')
        for i in range(8): seam(cab, 'rear', [(s*(.25+i*.36), 9.85), (s*(.25+i*.36), 10.35)], .07, 'black', .0)
        seam(cab, 'rear', [(0, 9.2), (s*1.9, 9.1), (s*2.6, 8.5), (s*2.75, 7.2), (s*2.5, 5.6), (s*1.7, 4.5), (0, 4.3)], .05, soft=5)
        # Bonnet gap: wide at the top, rounded into a U at the bottom
        seam(hood, 'top', [(-4.9, 0), (-4.95, s*3.4), (-4.5, s*4.3), (-2.5, s*4.45), (0, s*4.0), (2.2, s*3.2), (3.8, s*2.45)], .05, soft=5); seam(hood, 'front', [(s*2.45, 7.75), (s*2.1, 6.4), (s*1.4, 5.3), (s*.6, 4.85), (0, 4.8)], .05, soft=5)
    sym(side)
    for P in ([(4.9, 7.3), (6.0, 6.5), (6.8, 3.7), (7.05, 0)], [(-29.4, 7.2), (-30.6, 6.3), (-31.5, 3.6), (-31.7, 0)]): wrap('bump', P, [(-.12, 4.75), (.08, 4.7), (.24, 4.4), (.24, 4.0), (.08, 3.7), (-.12, 3.65)], 'chrome')
    seam(hood, 'top', [(-4.7, 0), (4.4, 0)], .09, 'chrome', .02); ball('handle', tuple(onto(hood, 'front', 0, 5.5)), (.22, .3, .55), 'chrome', 14); lathe('badge', [(0, .12), (.38, .1), (.48, 0)], tuple(onto(hood, 'front', 0, 7.1)), 'chrome', 20, 'X')
    decal(cab, 'roof', (-13.4, 0, 15), (0, 1, 0), (-1, 0, 0), 4.6, 4.6, 'decal:roundel', round_=True); decal(hood, 'hoodn', (-.4, 0, 10), (0, 1, 0), (-1, 0, 0), 3.5, 3.5, 'decal:roundel', .12, round_=True)
    pane(cab, 'rear', [(-1.8, 5.6), (1.8, 5.6), (1.8, 6.5), (-1.8, 6.5)], 'white', .1, 'black', .06, .12); ball('platel', tuple(onto(cab, 'rear', 0, 7.2)), (.3, .7, .28), 'chrome', 14)
    wheel('wf', 3.15, 1.6, 'cap')
    return dict(scale=1.3, wheels=[['wf', 0, 6.55, 3.15], ['wf', 0, -6.55, 3.15], ['wf', -24, 6.55, 3.15], ['wf', -24, -6.55, 3.15]])

# ---------- Ford GT40 Mk I ----------
def gt40():
    bend = lambda x, y: x - 2.7*(abs(y)/8.9)**2.3*sm((x+1)/7) + .5*(abs(y)/8.9)**2*sm((-27-x)/5)
    paint = lambda c: 'accent' if .45 < abs(c.y) < 1.75 else 'paint'
    ST = [((0, y, 0), (0, 1, 0)) for y in (-1.75, -.45, .45, 1.75)]
    body = hull('body', [
        [(8.3, 0, 3.55), (8.0, 0, 4.0), (6.5, 0, 4.5), (4, 0, 5.05), (1.5, 0, 5.6), (-1, 0, 6.12), (-4, 0, 6.6), (-7, 0, 6.9), (-15, 0, 7.4), (-20, 0, 7.7), (-25, 0, 7.55), (-29, 0, 7.35), (-31.5, 0, 7.6), (-32.4, 0, 7.75)],
        [(8.3, 2.4, 3.55), (8.0, 2.6, 4.0), (6.5, 2.7, 4.48), (4, 2.8, 5.0), (1.5, 2.9, 5.55), (-1, 3.0, 6.07), (-4, 3.1, 6.55), (-15, 3.3, 7.4), (-20, 3.4, 7.75), (-25, 3.4, 7.6), (-29, 3.4, 7.38), (-32.4, 3.4, 7.75)],
        [(8.3, 4.3, 3.5), (8.0, 4.5, 3.95), (6.5, 4.55, 4.5), (4, 4.6, 5.15), (1.5, 4.6, 5.72), (-1, 4.7, 6.2), (-4, 4.9, 6.55), (-9, 5.2, 6.75), (-15, 5.4, 7.3), (-20, 5.4, 8.0), (-25, 5.3, 7.95), (-29, 5.2, 7.5), (-32.4, 5.0, 7.75)],
        [(8.3, 5.9, 3.4), (8.0, 6.2, 3.95), (6.5, 6.3, 4.95), (4.5, 6.4, 6.05), (2.5, 6.45, 6.8), (.5, 6.5, 7.2), (-1.5, 6.55, 7.25), (-4, 6.7, 7.0), (-8, 6.9, 6.65), (-12.5, 7.0, 6.75), (-16, 7.0, 7.5), (-19.5, 6.9, 8.3), (-23, 6.8, 8.6), (-26.5, 6.7, 8.3), (-30, 6.5, 7.75), (-32.4, 6.3, 7.7)],
        [(8.3, 6.9, 3.1), (8.0, 7.2, 3.55), (6.5, 7.5, 4.35), (4.5, 7.7, 5.25), (2.5, 7.85, 5.95), (.5, 7.95, 6.3), (-1.5, 7.95, 6.3), (-4, 7.85, 6.1), (-8, 7.75, 5.95), (-12.5, 7.75, 6.05), (-16, 7.95, 6.7), (-19.5, 8.1, 7.4), (-23, 8.15, 7.65), (-26.5, 8.0, 7.4), (-30, 7.7, 7.05), (-32.4, 7.4, 7.2)],
        [(8.3, 7.2, 2.7), (8.0, 7.6, 2.95), (6.5, 8.0, 3.45), (4.5, 8.4, 4.1), (2.5, 8.6, 4.65), (0, 8.75, 5.0), (-4, 8.5, 4.9), (-9, 8.3, 4.8), (-14, 8.35, 5.0), (-19, 8.65, 5.7), (-24, 8.89, 6.0), (-28, 8.65, 6.0), (-32.4, 8.0, 6.1)],
        [(8.3, 7.0, 2.1), (4.5, 8.35, 2.75), (0, 8.7, 3.2), (-4, 8.45, 3.2), (-14, 8.3, 3.2), (-24, 8.8, 4.2), (-28, 8.5, 4.6), (-32.4, 7.9, 4.9)],
        [(8.3, 6.3, 1.45), (4.5, 7.8, 1.5), (0, 8.1, 1.5), (-4, 7.95, 1.4), (-14, 7.9, 1.4), (-24, 8.0, 2.2), (-28, 7.8, 3.0), (-32.4, 7.3, 3.7)],
        [(8.3, 3.5, 1.4), (0, 5, 1.35), (-14, 5, 1.35), (-24, 5, 2.0), (-32.4, 4.5, 3.4)], [(8.3, 0, 1.4), (0, 0, 1.35), (-14, 0, 1.35), (-24, 0, 2.0), (-32.4, 0, 3.4)]], 8.3, -32.4, paint, bend=bend, nx=84)
    stripes(body, *ST); arches(body, ((0, 3.1, 3.4), (-24.1, 3.35, 3.65)), 5.7)
    wd = pchip([(6.0, 7.25), (7.0, 7.0), (8.2, 6.2), (9.6, 5.15), (10.3, 4.6)]); taper = pchip([(-30, .62), (-26, .72), (-21, .87), (-16.5, 1), (0, 1)])
    cab = cabin('cabin', [(-3.6, 6.2), (-4.4, 6.75), (-6.5, 7.95), (-8.6, 9.05), (-10.4, 9.8), (-12, 10.2), (-13.8, 10.3), (-16, 10.1), (-19, 9.45), (-22.5, 8.6), (-26, 7.8), (-29, 7.1), (-30, 6.8)], lambda z, x: float(wd(z)[0]*taper(x)[0]), 6.0, .35, .75, paint, front=2.0, rear=.6); stripes(cab, *ST)
    pane(cab, 'front', [(-5.4, 7.35), (5.4, 7.35), (4.05, 9.8), (-4.05, 9.8)], r=.7, rim='black')
    pane(cab, 'top', [(-17.2, -3.0), (-17.2, 3.0), (-21.6, 2.5), (-21.6, -2.5)], r=.6, rim='black')
    for i in range(7): seam(cab, 'top', [(-22.6-i*.55, -1.9), (-22.6-i*.55, 1.9)], .1, 'black', .02)
    def side(s):
        f = 'left' if s > 0 else 'right'
        pane(cab, f, [(-8.4, 7.35, .3), (-14.6, 7.4, .3), (-15.0, 9.35, .5), (-11.9, 9.4, .7)], rim='black'); tube('vent', [onto(cab, f, -12.1, 7.4, .08), onto(cab, f, -12.3, 9.35, .08)], .06, 'black', 6)
        # Covered headlights, radiator outlets, side intakes
        pane(body, 'top', [(6.7, s*4.5, .5), (5.5, s*6.7, .7), (3.4, s*7.35, .9), (2.4, s*6.7, .7), (3.6, s*5.0, .9)], 'visor', .5, 'chrome', .07)
        for x, y, r in ((4.3, 6.3, .74), (5.5, 5.4, .5)): p = onto(body, 'top', x, s*y, .26); q = Vector((.55, 0, .83)); o = lathe('lamp', [(0, .1), (r*.7, .08), (r, 0)], (0, 0, 0), 'lamp', 22, 'Z'); o.data.transform(Matrix.Translation(p) @ q.to_track_quat('Z', 'Y').to_matrix().to_4x4())
        pane(body, 'top', [(2.3, s*3.0, .2), (1.9, s*4.1, .3), (-1.1, s*4.4, .3), (-1.1, s*1.2, .3)], 'black', .3, 'paint', .12)
        pane(body, f, [(-16.9, 7.0, .3), (-16.6, 5.85, .3), (-18.8, 6.0, .4), (-19.4, 7.35, .5)], 'black', .3, 'paint', .13); pane(body, f, [(-16.3, 4.4, .3), (-16.0, 2.6, .3), (-18.3, 2.6, .5), (-18.7, 4.4, .5)], 'black', .3, 'paint', .13)
        pane(body, 'front', [(s*4.6, 2.05), (s*6.3, 2.05), (s*6.2, 2.95), (s*4.6, 3.15)], 'black', .3, 'paint', .08); q = onto(body, 'front', s*5.4, 2.55, .1); ball('fog', tuple(q), (.12, .42, .42), 'lamp', 16)
        pane(body, f, [(-4.0, 1.95), (-19.6, 1.95), (-19.6, 2.55), (-4.0, 2.55)], 'accent', .05, None)
        seam(body, f, [(-6.0, 6.3), (-6.3, 4.5), (-6.0, 2.7)]); seam(body, f, [(-15.0, 6.6), (-15.2, 4.5), (-14.9, 2.7)]); seam(cab, f, [(-15.35, 7.0), (-15.6, 9.6)]); seam(body, f, [(-6.0, 2.7), (-14.9, 2.7)]); seam(body, 'top', [(-19.8, s*8.2), (-19.8, s*5.2)])
        seam(body, 'top', [(2.6, s*7.9), (2.9, s*4.4), (3.0, 0)])
        decal(body, 'door', (-10.4, s*8.3, 4.75), (-s, 0, 0), (0, 0, 1), 3.3, 3.3, 'decal:roundel', round_=True)
        lip(body, 0, 3.1, 3.46, s, -14, 194); lip(body, -24.1, 3.35, 3.71, s, -10, 200)
        m = onto(body, f, -6.4, 6.2); tube('mstem', [m, m+Vector((0, s*.4, .9))], .1, 'chrome', 6); ball('mir', tuple(m+Vector((.15, s*.45, 1.2))), (.7, .5, .42), 'chrome', 16)
        for y, r in ((6.3, .52), (5.1, .42)): lathe('tl', [(0, .2), (r*.7, .16), (r, 0)], (-32.35, s*y, 6.5), 'tail', 18, 'X', flip=-1); lathe('tlr', [(r, 0), (r+.12, .1), (r+.16, 0)], (-32.35, s*y, 6.5), 'chrome', 18, 'X', flip=-1)
        tube('exh', [(-30, s*.9, 4.3), (-33.6, s*.9, 4.3)], .42, 'chrome', 14); lathe('tip', [(0, 0), (.32, 0)], (-33.63, s*.9, 4.3), 'black', 12, 'X')
    sym(side)
    plaque(body, [(-3.9, 1.95), (3.9, 1.95), (3.7, 3.2), (-3.7, 3.2)], lambda y, z: -2.7*(abs(y)/8.9)**2.3, 'black', 'black', .07, .25, .05)
    box('tailp', (-32.4, 0, 5.55), (.2, 8.2, 2.3), 'black', .08); box('plater', (-32.6, 0, 6.2), (.08, 3.2, .8), 'white', .02)
    decal(body, 'hood', (4.6, 0, 6), (0, 1, 0), (-1, 0, 0), 3.4, 3.4, 'decal:roundel', .1, round_=True)
    wheel('wf', 3.1, 2.2, 'mesh'); wheel('wr', 3.35, 3.0, 'mesh')
    return dict(scale=1.27, wheels=[['wf', 0, 7.35, 3.1], ['wf', 0, -7.35, 3.1], ['wr', -24.1, 7.2, 3.35], ['wr', -24.1, -7.2, 3.35]])

# ---------- Porsche 917 K, short tail ----------
def p917():
    bend = lambda x, y: x - 3.2*(abs(y)/9.9)**2.3*sm((x+1)/7)
    paint = lambda c: 'accent' if abs(c.y) < 1.5 else 'paint'
    ST = [((0, y, 0), (0, 1, 0)) for y in (-1.5, 1.5)]
    body = hull('body', [
        [(8.5, 0, 2.9), (8.2, 0, 3.3), (6.5, 0, 3.8), (4, 0, 4.4), (1.5, 0, 5.05), (0, 0, 5.4), (-3, 0, 6.0), (-10, 0, 6.3), (-17, 0, 6.5), (-24, 0, 6.35), (-28, 0, 6.4), (-31.2, 0, 6.8)],
        [(8.5, 2.6, 2.9), (8.2, 2.8, 3.3), (6.5, 2.9, 3.77), (4, 3.0, 4.35), (1.5, 3.1, 5.0), (0, 3.1, 5.35), (-3, 3.2, 5.95), (-17, 3.4, 6.5), (-24, 3.4, 6.35), (-31.2, 3.6, 6.85)],
        [(8.5, 4.9, 2.85), (8.2, 5.1, 3.3), (6.5, 5.2, 3.9), (4, 5.2, 4.6), (1.5, 5.2, 5.2), (0, 5.2, 5.5), (-3, 5.3, 5.85), (-9, 5.6, 6.0), (-15, 5.9, 6.5), (-20, 5.9, 7.0), (-24, 5.9, 7.0), (-28, 6.1, 7.15), (-31.2, 6.3, 7.6)],
        [(8.5, 6.6, 2.75), (8.2, 6.9, 3.35), (6.5, 7.1, 4.6), (4.5, 7.2, 5.85), (2.5, 7.25, 6.7), (.5, 7.3, 7.05), (-1.5, 7.3, 7.0), (-4, 7.35, 6.4), (-8, 7.5, 5.95), (-12, 7.7, 6.2), (-16, 7.8, 7.1), (-19.5, 7.8, 7.8), (-23, 7.8, 8.05), (-27, 7.9, 8.15), (-31.2, 8.0, 8.7)],
        [(8.5, 7.7, 2.5), (8.2, 8.1, 2.95), (6.5, 8.4, 3.95), (4.5, 8.6, 5.05), (2.5, 8.75, 5.8), (.5, 8.8, 6.1), (-1.5, 8.8, 6.05), (-4, 8.75, 5.6), (-8, 8.7, 5.2), (-12, 8.8, 5.4), (-16, 9.0, 6.2), (-19.5, 9.15, 6.85), (-23, 9.2, 7.1), (-27, 9.2, 7.3), (-31.2, 9.1, 8.0)],
        [(8.5, 8.1, 2.1), (8.2, 8.5, 2.35), (6.5, 9.0, 3.0), (4.5, 9.3, 3.8), (2.5, 9.5, 4.45), (0, 9.6, 4.8), (-4, 9.4, 4.4), (-9, 9.35, 4.1), (-14, 9.5, 4.6), (-19, 9.8, 5.4), (-23, 9.9, 5.7), (-28, 9.8, 6.1), (-31.2, 9.6, 6.6)],
        [(8.5, 7.9, 1.6), (4.5, 9.2, 2.4), (0, 9.5, 3.0), (-4, 9.3, 2.9), (-14, 9.4, 3.0), (-23, 9.8, 4.0), (-28, 9.65, 4.8), (-31.2, 9.45, 5.4)],
        [(8.5, 7.2, 1.1), (4.5, 8.7, 1.2), (0, 8.9, 1.2), (-14, 8.9, 1.1), (-23, 9.1, 2.2), (-28, 9.0, 3.5), (-31.2, 8.9, 4.3)],
        [(8.5, 4, 1.05), (0, 5, 1.05), (-14, 5, 1.0), (-23, 5, 2.0), (-31.2, 5, 4.1)], [(8.5, 0, 1.05), (0, 0, 1.05), (-14, 0, 1.0), (-23, 0, 2.0), (-31.2, 0, 4.1)]], 8.5, -31.2, paint, bend=bend, nx=84)
    stripes(body, *ST); arches(body, ((0, 3.0, 3.3), (-23, 3.3, 3.65)), 6.3)
    wd = pchip([(5.4, 6.2), (6.2, 5.9), (7.4, 5.1), (8.6, 4.1), (9.4, 3.5)]); taper = pchip([(-25, .5), (-20, .68), (-15, .88), (-11.5, 1), (0, 1)])
    cab = cabin('cabin', [(-.9, 5.5), (-1.7, 6.1), (-3.6, 7.3), (-5.5, 8.35), (-7.2, 9.0), (-8.8, 9.35), (-10.5, 9.4), (-12.5, 9.15), (-15, 8.6), (-18, 7.85), (-21, 7.1), (-24, 6.3), (-25, 6.0)], lambda z, x: float(wd(z)[0]*taper(x)[0]), 5.4, .4, .8, paint, front=2.1, rear=.5, half_w=5.8); stripes(cab, *ST)
    pane(cab, 'front', [(-5.35, 6.35), (5.35, 6.35), (3.35, 9.0), (-3.35, 9.0)], r=.9, rim='black')
    # Open engine with a fan
    pane(cab, 'top', [(-14.6, -2.4), (-14.6, 2.4), (-21.2, 2.1), (-21.2, -2.1)], 'black', .6, 'black', .1); p = onto(cab, 'top', -17.6, 0, .1)
    o = lathe('fanr', [(1.55, 0), (1.6, .35), (1.4, .35), (1.36, 0)], (0, 0, 0), 'metal', 32, 'Z'); k = lathe('fanh', [(0, .4), (.4, .36), (.5, 0)], (0, 0, 0), 'metal', 18, 'Z'); Q = Matrix.Translation(p) @ Matrix.Rotation(-.24, 4, 'Y')
    for q in (o, k): q.data.transform(Q)
    for i in range(12): a = i*math.pi/6; b = box('blade', (math.cos(a)*.95, math.sin(a)*.95, .16), (.95, .26, .06), 'metal', 0, (.5, 0, a)); b.data.transform(Q)
    def side(s):
        f = 'left' if s > 0 else 'right'
        pane(cab, f, [(-5.6, 6.6, .3), (-10.4, 6.6, .4), (-10.7, 8.45, .5), (-8.6, 8.45, .7)], rim='black'); pane(cab, f, [(-11.4, 6.7, .3), (-14.3, 6.8, .5), (-13.2, 8.1, .5), (-11.6, 8.4, .3)], rim='black')
        pane(body, 'top', [(6.9, s*5.5, .6), (5.8, s*7.6, .8), (4.0, s*8.4, 1.2), (1.8, s*8.25, 1.0), (1.8, s*6.9, .9), (4.0, s*5.7, 1.2)], 'visor', .6, 'black', .07)
        for x, y, r in ((3.3, 7.5, .85), (5.3, 6.65, .78)): p = onto(body, 'top', x, s*y, .26); q = Vector((.6, 0, .8)); o = lathe('lamp', [(0, .1), (r*.7, .08), (r, 0)], (0, 0, 0), 'lamp', 24, 'Z'); o.data.transform(Matrix.Translation(p) @ q.to_track_quat('Z', 'Y').to_matrix().to_4x4())
        pane(body, 'front', [(s*4.6, 1.5), (s*6.2, 1.5), (s*6.1, 2.2), (s*4.6, 2.4)], 'black', .2, None); pane(body, 'top', [(2.6, s*1.75), (2.6, s*4.0), (1.4, s*4.1), (1.4, s*1.75)], 'black', .2, 'paint', .1)
        for i in range(5): seam(body, 'top', [(.6-i*.45, s*6.4), (.6-i*.45, s*8.2)], .1, 'black', .02)
        pane(body, f, [(-3.8, 1.5), (-18.8, 1.5), (-18.8, 2.5), (-3.8, 2.3)], 'accent', .05, None); pane(body, f, [(-16.9, 3.2), (-16.5, 2.5), (-19.0, 2.55), (-19.0, 3.7)], 'black', .3, None, off=.09)
        seam(body, f, [(-4.8, 5.8), (-5.0, 4.0), (-4.8, 2.6)]); seam(body, f, [(-11.0, 5.8), (-11.1, 4.0), (-10.9, 2.6)]); seam(body, f, [(-4.8, 2.6), (-10.9, 2.6)]); seam(cab, f, [(-10.95, 6.2), (-11.1, 8.8)]); seam(body, f, [(-13.5, 6.0), (-13.6, 1.6)]); seam(body, 'top', [(2.2, s*9.2), (2.4, s*5), (2.5, 0)])
        decal(body, 'door', (-8.0, s*9.4, 4.0), (-s, 0, 0), (0, 0, 1), 2.7, 2.7, 'decal:roundel', round_=True)
        lip(body, 0, 3.0, 3.36, s, -14, 194); lip(body, -23, 3.3, 3.71, s, -10, 200)
        m = onto(body, 'top', -2.6, s*7.2); tube('mstem', [m, m+Vector((0, 0, .6))], .1, 'black', 6); ball('mir', tuple(m+Vector((.1, 0, .95))), (.75, .62, .42), 'paint', 16)
        for y in (7.4, 6.2): lathe('tl', [(0, .2), (.35, .16), (.5, 0)], (-31.15, s*y, 6.3), 'tail', 18, 'X', flip=-1)
        for y in (3.2, 1.2): tube('exh', [(-27, s*y, 3.6), (-32.4, s*y, 3.7)], .42, 'metal', 14); lathe('tip', [(0, 0), (.32, 0)], (-32.43, s*y, 3.7), 'black', 12, 'X')
    sym(side)
    pane(body, 'front', [(-3.9, 1.5), (3.9, 1.5), (3.8, 2.4), (-3.8, 2.4)], 'black', .2, 'black', .06); box('tailp', (-31.2, 0, 5.3), (.2, 11, 1.9), 'black', .08)
    decal(body, 'hood', (5.0, 0, 6), (0, 1, 0), (-1, 0, 0), 3.4, 3.4, 'decal:roundel', .1, round_=True)
    wheel('wf', 3.0, 2.6, 'five'); wheel('wr', 3.3, 3.7, 'five')
    return dict(scale=1.2, wheels=[['wf', 0, 7.95, 3.0], ['wf', 0, -7.95, 3.0], ['wr', -23, 7.85, 3.3], ['wr', -23, -7.85, 3.3]])

# ---------- Formula 1 cars of famous drivers: dimensions measured from photos (wheelbase 2,875 and 2,560 mm) ----------
def headband(x, z, s, lo, hi, mat):
    """A coloured band around the helmet; lo and hi are heights from -1 to 1."""
    sheet('hband', 32, 3, lambda a, b: (lambda q, t: (x+1.335*s*math.sqrt(1-q*q)*math.cos(t), 1.15*s*math.sqrt(1-q*q)*math.sin(t), z+1.27*s*q))(lo+(hi-lo)*b, a*2*math.pi), mat, .03)
def steering(x, z, r=.95, tilt=-.35):
    lathe('steer', [(r+.13*math.cos(k*math.pi/4), .13*math.sin(k*math.pi/4)) for k in range(8)], (0, 0, 0), 'black', 24, 'X', True); parts[-1]['o'].data.transform(Matrix.Translation((x, 0, z)) @ Matrix.Rotation(tilt, 4, 'Y'))
    box('spokes', (x, 0, z), (.12, r*1.8, .3), 'black', .04, (0, tilt, 0))
def cockpit(x0, x1, w, zs):
    """Tool for the cockpit opening: an oval from x0 (front) to x1, half width w."""
    P = [(x0, 0), (x0-.5, .6*w), (x0-2.2, .95*w), (x1+2, w), (x1+.4, .8*w), (x1, 0)]; P += [(x, -y) for x, y in reversed(P[1:-1])]
    return loft('ck', [[Vector((x, y*k, z)) for x, y in P] for z, k in zs], 'black', 1)

def mp44():
    # Low white body; the tail is red behind a slanted edge, there is a red field ahead of the cockpit and a black shell under it
    back, front = (-8.38, -.51), (2.9, -.72)
    def col(c):
        if c.z < back[0]+back[1]*c.x: return 'paint'
        if -8.6 < c.x < .4 and c.z < 3.3: return 'black'
        return 'paint' if c.x < 0 and c.z < front[0]+front[1]*c.x and c.x > -5.5 else 'white'
    body = hull('body', [
        [(8.4, 0, 1.95), (5, 0, 2.8), (.5, 0, 4.1), (-2, 0, 4.7), (-5, 0, 5.4), (-6.3, 0, 5.65), (-13.6, 0, 5.75), (-15, 0, 6.75), (-18.8, 0, 6.6), (-21.7, 0, 6.1), (-26.2, 0, 5.1), (-29.8, 0, 4.1)],
        [(8.4, .8, 1.9), (5, 1.15, 2.7), (.5, 1.55, 3.95), (-5, 2.05, 5.15), (-8, 2.45, 5.4), (-13.6, 2.5, 5.5), (-16, 1.75, 6.1), (-21.7, 1.45, 5.6), (-26.2, 1.1, 4.7), (-29.8, .7, 3.8)],
        [(8.4, 1.1, 1.65), (5, 1.55, 2.2), (.5, 2.05, 3.2), (-5, 2.65, 4.3), (-8, 3.1, 4.5), (-13.6, 3.3, 4.6), (-18, 3.2, 4.6), (-22, 2.7, 4.2), (-26.2, 1.9, 3.6), (-29.8, 1.1, 3.1)],
        [(8.4, 1.05, 1.4), (5, 1.5, 1.5), (.5, 2.0, 1.6), (-5, 2.55, 1.2), (-8, 3.0, 1.0), (-20, 3.0, .9), (-26.2, 1.8, 1.5), (-29.8, 1.0, 2.1)],
        [(8.4, 0, 1.3), (5, 0, 1.35), (.5, 0, 1.4), (-5, 0, 1.0), (-20, 0, .8), (-29.8, 0, 2.0)]], 8.4, -29.8, col, 84)
    stripes(body, ((0, 0, back[0]), (-back[1], 0, 1)), ((0, 0, front[0]), (-front[1], 0, 1)), ((0, 0, 3.3), (0, 0, 1)), ((-5.5, 0, 0), (1, 0, 0)), ((.4, 0, 0), (1, 0, 0)))
    cut(body, cockpit(-6.6, -14.0, 2.05, ((3, .85), (5.2, 1), (9, 1.05))))
    tube('lip', [(-6.5, 0, 5.72), (-7.1, 1.3, 5.62), (-8.8, 2.05, 5.6), (-12, 2.15, 5.62), (-13.7, 1.75, 5.72)], .13, 'black', 8, 6); tube('lip', [(-6.5, 0, 5.72), (-7.1, -1.3, 5.62), (-8.8, -2.05, 5.6), (-12, -2.15, 5.62), (-13.7, -1.75, 5.72)], .13, 'black', 8, 6)
    sheet('scr', 18, 3, lambda a, b: (-5.7-2.9*abs(a*2-1)**2-b*1.1, (a*2-1)*2.1*(1-.12*b), 5.5+b*.95*(1-.6*abs(a*2-1))+.1*abs(a*2-1)), 'glass', .07)
    # Slim hoop behind the head from which the engine cover slopes down
    hoop = loft('hoop', [half(x, [(0, b), (w*.7, b-.12), (w, b-.6), (w*1.25, a+.5*(b-a)), (w*1.7, a), (0, a)]) for x, w, a, b in [(-14.35, .5, 5.2, 8.5), (-14.9, .6, 5.2, 8.75), (-15.8, .62, 5.2, 8.0), (-17, .6, 5.4, 6.95), (-18.6, .5, 5.6, 6.6)]], 'white', 2, endcrease=.4)
    ball('rest', (-13.75, 0, 6.35), (.6, 1.2, .75), 'black', 16)
    def side(s):
        R = []  # sidepods: a smooth side, narrowing towards the gearbox at the back
        for x, w, t, lo in [(-8.7, 6.1, 4.35, .8), (-9.5, 6.75, 4.55, .7), (-13, 7.0, 4.6, .7), (-17, 6.9, 4.5, .7), (-20.5, 6.1, 4.25, .75), (-24, 4.5, 3.9, .9), (-27.5, 2.9, 3.5, 1.2), (-29.6, 2.0, 3.2, 1.6)]:
            i = min(2.4, w-1); R.append([Vector((x, s*y, z)) for y, z in [(i, t+.35), ((i+w)/2, t+.2), (w-.35, t), (w, t-.55), (w, lo+.5), (w-.35, lo), (i, lo)]])
        pc = lambda c: 'paint' if c.z < back[0]+back[1]*c.x else 'white'
        po = loft('pod', R, pc, 2, endcrease=.7); stripes(po, ((0, 0, back[0]), (-back[1], 0, 1)))
        f = 'left' if s > 0 else 'right'
        pane(po, f, [(-16.4, 3.55), (-11.2, 3.75), (-11.2, .95), (-13.0, .95), (-13.0, 2.6)], 'white', .15, None, off=.03, name='scoop'); pane(po, f, [(-13.0, 3.6), (-11.25, 3.65), (-11.25, 1.0), (-13.0, 1.0)], 'black', .08, 'black', .05, .06, 'inlet')
        for k in range(7): box('fin', (-12.1, s*(7.02), 1.3+k*.34), (1.6, .1, .08), 'metal', 0)
        plate('mouth', [(s*3.3, 1.2), (s*3.3, 4.0), (s*5.6, 4.0), (s*5.9, 3.5), (s*5.9, 1.2)], .08, 'black', 0, 'X', -8.68)
        # Front wing with upright endplates
        sheet('endp', 8, 4, lambda a, b: (8.6-a*5.6, s*(7.3+.08*math.sin(a*3)), .55+b*(1.0+1.5*math.sin(min(1, a*1.25)*1.57))), 'white', .16)
        box('skirt', (5.8, s*7.3, .5), (5.4, .3, .14), 'black', .04)
        plate('vane', [(-4.0, 1.0), (-7.6, .9), (-7.6, 3.1), (-5.0, 3.3)], .12, 'black', .03, 'Y', s*3.9)
        # Front and rear suspension
        for z, a, b in ((1.7, 2.6, -3.4), (3.6, 2.2, -2.8)):
            for x in (a, b): tube('arm', [(x, s*1.9, z+.2), (0, s*7.4, z)], .19, 'black', 8, flat=.5)
        tube('rod', [(-.6, s*1.9, 3.9), (0, s*7.2, 1.9)], .15, 'black', 6)
        for z, a, b in ((1.7, -24.6, -31), (4.3, -25.6, -30.6)):
            for x in (a, b): tube('rarm', [(x, s*1.2, z+.1), (-28.75, s*6.4, z)], .2, 'black', 8, flat=.55)
        tube('shaft', [(-28.75, s*.9, 3.3), (-28.75, s*6.4, 3.3)], .24, 'metal', 8)
        box('mirror', (-6.7, s*3.35, 6.35), (.5, 1.25, .7), 'paint', .16); box('mirrorg', (-6.98, s*3.35, 6.35), (.06, 1.05, .5), 'chrome', .02); tube('mstay', [(-6.5, s*2.2, 5.4), (-6.65, s*3.1, 6.1)], .09, 'black', 6)
        # Rear wing: large red endplates
        plate('rplate', [(-30.2, 4.4), (-30.0, 9.0), (-30.6, 9.55), (-36.1, 9.75), (-36.2, 3.9), (-33.4, 3.6)], .2, 'paint', .06, 'Y', s*5.05)
        pl = parts[-1]['o']; decal(pl, 'num', (-33.6, s*5.05, 7.2), (-s, 0, 0), (0, 0, 1), 3.0, 2.5, 'decal:num')
        tube('pipe', [(-24.6, s*2.6, 3.7), (-27.6, s*1.6, 4.5), (-30.4, s*1.25, 4.4)], .38, 'metal', 12, 5)
    sym(side)
    for k, (x0, c, z0, up, m) in enumerate([(8.3, 2.9, .95, .35, 'white'), (5.2, 1.7, 1.45, .75, 'white')]): sheet('fw%d' % k, 30, 5, lambda a, b, x0=x0, c=c, z0=z0, up=up: (x0-b*c-.5*abs(a*2-1), (a*2-1)*7.25, z0+up*b+.1*math.sin(b*3.14)), m, .2)
    sheet('rw1', 20, 6, lambda a, b: (-30.4-b*3.6, (a*2-1)*4.98, 8.2+b*.7-.35*math.sin(b*3.14)), 'paint', .24); sheet('rw2', 20, 5, lambda a, b: (-33.8-b*2.2, (a*2-1)*4.98, 8.85+b*.85-.1*math.sin(b*3.14)), 'white', .2)
    sheet('beam', 12, 3, lambda a, b: (-33-b*2.4, (a*2-1)*4.98, 4.5+b*.6), 'black', .16)
    F = [(-6.4, 2.6), (-8.2, 6.2), (-9.6, 6.9), (-18, 6.9), (-23.5, 5.6), (-25.4, 5.3), (-32.4, 5.0)]; plate('floor', F + [(x, -y) for x, y in reversed(F)], .3, 'black', .06, 'Z', .62)
    sheet('diff', 8, 5, lambda a, b: (-27.5-a*5.6, (b*2-1)*4.6, .7+2.0*a**1.5), 'black', .14)
    box('gear', (-30.6, 0, 3.1), (4.6, 1.7, 2.0), 'metal', .35); box('rain', (-33.0, 0, 3.4), (.4, .9, .9), 'tail', .1); tube('post', [(-31.4, 0, 3.9), (-32.6, 0, 8.4)], .26, 'black', 10, flat=.6)
    # Yellow helmet with a green and a blue band
    driver(-11.5, 6.85, 'helmet', 1.08); headband(-11.5, 6.85, 1.08, .16, .5, 'green'); headband(-11.5, 6.85, 1.08, -.5, -.2, 'blue'); steering(-8.4, 5.35)
    wheel('wf', 3.2, 3.0, 'five'); wheel('wr', 3.3, 4.1, 'five')
    return dict(scale=1.2, wheels=[['wf', 0, 8.6, 3.2], ['wf', 0, -8.6, 3.2], ['wr', -28.75, 8.0, 3.3], ['wr', -28.75, -8.0, 3.3]])

def t312():
    # Red underside, white cockpit rim with a green line and a white field with the number next to the headrest
    B = [(5.75, 'white'), (5.45, 'green'), (5.1, 'white'), (4.8, 'paint'), (4.62, 'white')]
    def col(c):
        if c.x > -4.3 or c.x < -19.2: return 'paint'
        if c.x < -14.4: return 'white' if c.z > 4.5 else 'paint'
        for z, m in B:
            if c.z > z: return m
        return 'paint'
    body = hull('body', [
        [(1.6, 0, 3.0), (-1.5, 0, 4.1), (-4.4, 0, 5.55), (-6, 0, 6.2), (-13.2, 0, 6.45), (-14.2, 0, 8.7), (-15.4, 0, 8.75), (-17.4, 0, 7.3), (-20, 0, 5.6), (-23, 0, 4.4)],
        [(1.6, 1.1, 2.95), (-1.5, 1.3, 4.0), (-4.4, 1.8, 5.4), (-6, 2.2, 5.95), (-13.2, 2.5, 6.25), (-14.2, 1.05, 8.2), (-15.4, 1.1, 8.2), (-17.4, 1.3, 6.8), (-20, 1.4, 5.3), (-23, 1.2, 4.2)],
        [(1.6, 2.1, 2.6), (-1.5, 2.6, 3.3), (-4.4, 3.0, 4.3), (-6, 3.15, 4.9), (-13.2, 3.3, 5.3), (-14.2, 2.7, 5.9), (-15.4, 2.6, 5.9), (-17.4, 2.7, 5.2), (-20, 2.7, 4.5), (-23, 2.2, 3.7)],
        [(1.6, 2.2, 1.9), (-1.5, 2.9, 2.2), (-4.4, 3.5, 2.6), (-13.2, 3.8, 2.8), (-20, 3.5, 2.8), (-23, 2.5, 2.9)],
        [(1.6, 2.0, 1.3), (-4.4, 3.2, 1.0), (-20, 3.2, 1.0), (-23, 2.0, 1.6)],
        [(1.6, 0, 1.25), (-4.4, 0, .95), (-20, 0, .95), (-23, 0, 1.5)]], 1.6, -23, col, 84)
    stripes(body, *[((0, 0, z), (0, 0, 1)) for z, _ in B], ((0, 0, 4.5), (0, 0, 1)), *[((x, 0, 0), (1, 0, 0)) for x in (-4.3, -14.4, -19.2)])
    cut(body, cockpit(-6.2, -13.5, 2.2, ((3, .85), (5.6, 1), (8.2, 1.04))))
    for s in (1, -1): tube('lip', [(-6.1, 0, 6.3), (-6.7, 1.4, 6.1), (-8.4, 2.2, 6.08), (-11.6, 2.35, 6.2), (-13.2, 1.95, 6.4)], .12, 'black', 8, 6) if s > 0 else tube('lip', [(-6.1, 0, 6.3), (-6.7, -1.4, 6.1), (-8.4, -2.2, 6.08), (-11.6, -2.35, 6.2), (-13.2, -1.95, 6.4)], .12, 'black', 8, 6)
    sheet('scr', 20, 4, lambda a, b: (-4.9-3.2*abs(a*2-1)**2-b*1.3, (a*2-1)*2.4*(1-.14*b), 5.75+b*1.35*(1-.55*abs(a*2-1))+.25*abs(a*2-1)), 'glass', .07)
    ball('rest', (-13.95, 0, 7.55), (.35, .72, .85), 'black', 18)
    tube('rollbar', [(-15.0, .95, 7.8), (-15.0, .9, 9.4), (-15.0, .5, 10.05), (-15.0, -.5, 10.05), (-15.0, -.9, 9.4), (-15.0, -.95, 7.8)], .2, 'metal', 10, 6); tube('stay', [(-15.0, 0, 10.0), (-17.8, 0, 6.8)], .13, 'metal', 8)
    # Flat nose with a white field for the number, with a full-width aluminium wing ahead of it
    nose = loft('nose', [half(x, [(0, b), (w*.6, b-.03), (w*.94, b-.18), (w, b-.5), (w*.92, a), (0, a)]) for x, w, a, b in [(7.0, 2.3, 1.55, 2.15), (6.2, 2.7, 1.4, 2.45), (4, 3.1, 1.3, 2.85), (2, 3.9, 1.35, 3.15), (.6, 4.7, 1.6, 3.3), (-.8, 4.8, 1.9, 3.35), (-1.8, 3.6, 1.7, 3.4)]], 'paint', 2, endcrease=.5)
    pn = pane(nose, 'top', [(5.9, -1.7), (5.9, 1.7), (2.3, 2.1), (2.3, -2.1)], 'white', .6, None, off=.04, name='field'); decal(nose, 'num', (4.1, 0, 3), (0, 1, 0), (-1, 0, 0), 3.0, 2.9, 'decal:num', .1)
    sheet('fw', 32, 6, lambda a, b: (9.3-b*3.0-.9*abs(a*2-1), (a*2-1)*8.6, 1.55+b*1.05-.12*math.sin(b*3.14)), 'alu', .26); sheet('fwlip', 32, 2, lambda a, b: (6.45-b*.35-.9*abs(a*2-1), (a*2-1)*8.6, 2.62+b*.4), 'alu', .14)
    def side(s):
        plate('fend', [(8.6, 1.1), (8.5, 2.1), (5.0, 3.3), (4.9, 1.7)], .16, 'alu', .04, 'Y', s*8.65)
        # White wedges with intakes at the sides of the nose
        pane(body, 'top', [(.9, s*1.05), (-4.9, s*1.35), (-5.5, s*2.75), (.6, s*1.75)], 'white', .2, None, off=.05, name='wedge'); pane(body, 'top', [(-3.9, s*1.42), (-5.0, s*1.45), (-5.6, s*2.8), (-4.8, s*2.6)], 'black', .12, 'paint', .13, .1, 'duct')
        R = []  # a wide sidepod that rises ahead of the rear wheel
        for x, w, zi, zo in [(-4.0, 5.4, 3.5, 2.9), (-5.2, 6.5, 3.8, 3.15), (-9, 6.95, 4.0, 3.4), (-13, 7.05, 4.15, 3.75), (-16, 7.1, 4.2, 4.4), (-18.6, 7.05, 4.2, 5.4), (-20.6, 6.95, 4.2, 6.1), (-21.5, 6.8, 4.1, 6.15)]:
            R.append([Vector((x, s*y, z)) for y, z in [(2.9, zi), (4.6, (zi*1.5+zo*.5)/2), (w-.5, zo), (w, zo-.35), (w, 1.4), (w-.3, .95), (2.9, .95)]])
        po = loft('pod', R, 'paint', 2, endcrease=.8); f = 'left' if s > 0 else 'right'
        pane(po, f, [(-12.4, 1.5), (-12.0, 3.1), (-16, 3.55), (-20.8, 4.6), (-20.8, 1.5)], 'white', .2, None, off=.04, name='panel'); pane(po, f, [(-15.0, 1.7), (-15.0, 3.2), (-18.4, 3.6), (-18.4, 1.7)], 'black', .15, None, off=.09, name='rad')
        plate('radin', [(s*3.6, 1.3), (s*5.2, 1.3), (s*5.2, 2.6), (s*3.6, 2.9)], .08, 'black', 0, 'X', -3.98)
        for z, a, b, r in ((1.6, 1.4, -2.6, .17), (3.0, .9, -2.0, .24)):
            for x in (a, b): tube('arm', [(x, s*2.4, z+.1), (0, s*6.2, z-.1)], r, 'black' if z > 2 else 'metal', 8, flat=.7)
        lathe('fdisc', [(1.3, -.1), (1.3, .1), (.5, .1), (.5, -.1)], (0, s*5.6, 2.6), 'metal', 24, 'Y', True)
        for z, a, b in ((1.8, -22.4, -28), (4.4, -23.6, -27.6)):
            for x in (a, b): tube('rarm', [(x, s*1.6, z), (-25.6, s*5.6, z-.1)], .19, 'metal', 8)
        tube('shaft', [(-25.6, s*1.2, 3.3), (-25.6, s*5.6, 3.35)], .26, 'metal', 8); tube('spring', [(-24.6, s*1.6, 5.0), (-25.2, s*4.9, 2.3)], .32, 'metal', 10)
        for i in range(3): tube('header', [(-19.6-i*1.3, s*3.1, 2.6), (-21.6-i*1.0, s*3.3, 2.7), (-25.0, s*2.7, 2.4), (-27.4, s*2.3, 2.6)], .24, 'chrome', 8, 5)
        for d in (0, .75): tube('exh', [(-27.0, s*(2.0+d), 2.6), (-31.4, s*(2.0+d), 3.1)], .3, 'chrome', 12); lathe('tip', [(0, 0), (.24, 0)], (-31.43, s*(2.0+d), 3.1), 'black', 12, 'X')
        # Mirror in a red teardrop housing
        ball('mirror', (-7.2, s*3.55, 6.7), (1.1, .75, .48), 'paint', 20); lathe('mirg', [(0, 0), (.42, 0)], (-8.12, s*3.55, 6.7), 'chrome', 16, 'X'); tube('mstay', [(-6.9, s*2.5, 5.9), (-7.0, s*3.2, 6.5)], .12, 'paint', 6)
        decal(body, 'sn', (-16.5, s*2.6, 5.75), (-s, 0, 0), (0, 0, 1), 2.6, 2.3, 'decal:num', .08)
        plate('rplate', [(-27.3, 7.4), (-27.0, 9.2), (-28.4, 10.0), (-32.6, 10.0), (-33.4, 9.2), (-32.8, 7.2)], .2, 'paint', .06, 'Y', s*7.1)
    sym(side)
    sheet('rw', 20, 6, lambda a, b: (-27.6-b*4.2, (a*2-1)*7.0, 8.3+b*.75-.3*math.sin(b*3.14)), 'alu', .3); sheet('rw2', 20, 3, lambda a, b: (-31.6-b*1.4, (a*2-1)*7.0, 9.0+b*.75), 'white', .2)
    tube('post', [(-26.6, 0, 4.0), (-28.6, 0, 6.6), (-29.6, 0, 8.4)], .42, 'metal', 10, 5, flat=.6); box('engine', (-21.6, 0, 3.0), (5.4, 5.4, 1.9), 'metal', .3); box('gear', (-26.9, 0, 3.2), (4.4, 2.2, 2.3), 'metal', .4); box('oil', (-29.6, 0, 3.4), (1.2, 2.2, 1.6), 'black', .3); box('rain', (-30.4, 0, 4.0), (.3, 1.2, .7), 'tail', .1)
    F = [(-3.2, 3.0), (-5.2, 6.6), (-21.4, 6.9), (-22.0, 3.0)]; plate('floor', F + [(x, -y) for x, y in reversed(F)], .24, 'black', .05, 'Z', .85)
    # Red helmet with a white band above the visor
    driver(-11.0, 7.75, 'helmet', 1.1); headband(-11.0, 7.75, 1.1, .5, .72, 'white'); steering(-7.9, 5.95)
    wheel('wf', 2.6, 2.6, 'step'); wheel('wr', 3.35, 4.2, 'step')
    return dict(scale=1.25, wheels=[['wf', 0, 7.35, 2.6], ['wf', 0, -7.35, 2.6], ['wr', -25.6, 7.6, 3.35], ['wr', -25.6, -7.6, 3.35]])

# ---------- shared by the newer cars: shapes measured from side photos ----------
def flare(o, x, z, r, R, s, out, a0, a1, mat='paint', n=34, k=.55, band=None):
    """A flared fender lip: bulges to the width out at the wheel and blends into the body at radius R."""
    f = 'left' if s > 0 else 'right'
    def fn(a, b):
        t = math.radians(a0+(a1-a0)*a); c, q = math.cos(t), math.sin(t); e = onto(o, f, x+R*c, z+R*q); e = abs(e.y)
        rows = [(r, out-1.6), (r, out-.12), (r+.12, out), (r+(R-r)*k, out*.72+e*.28), (r+(R-r)*.86, out*.2+e*.8), (R, e-.04)]; i = min(4, int(b*5+1e-6)); w = b*5-i
        p = [rows[i][m]*(1-w)+rows[i+1][m]*w for m in (0, 1)]; return (x+p[0]*c, s*p[1], z+p[0]*q)
    if band: sheet('flareb', n, 3, lambda a, b: tuple(p+q for p, q in zip(fn(a, .22+b*.36), (0, s*.06, .02))), band, .08)
    return sheet('flare', n, 5, fn, mat, .1)
def facets(name, R, mat):
    """An angular part: each lengthwise strip is separate, so the edges stay sharp."""
    c = sum((v for r in R for v in r), Vector())/sum(map(len, R))
    for j in range(len(R[0])-1):
        o = add(name, [r[k] for r in R for k in (j, j+1)], [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(R)-1)], mat[j] if isinstance(mat, list) else mat); bpy.context.view_layer.update()
        if sum(g.normal.dot(g.center-c) for g in o.data.polygons) < 0: o.data.flip_normals()
def inside(P, a, b):
    k = False
    for i in range(len(P)):
        (x0, y0), (x1, y1) = P[i-1], P[i]
        if (y0 > b) != (y1 > b) and a < (x1-x0)*(b-y0)/(y1-y0)+x0: k = not k
    return k
def edges(P): return [((a[0], 0, a[1]), Vector((b[1]-a[1], 0, a[0]-b[0])).normalized()) for a, b in zip(P, P[1:])]
def disc(o, face, a, b, r, mat, rim='chrome', h=.16, seg=24):
    """A round light or cap laid on the body."""
    p = onto(o, face, a, b, .02); q = -FACES[face][1]; M = Matrix.Translation(p) @ q.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    for nm, pr, m in (('disc', [(0, h), (r*.7, h*.85), (r*.97, h*.35), (r, -.3)], mat), ('discr', [(r*.96, -.3), (r*.98, h*.7), (r*1.1, h*.75), (r*1.16, -.3)], rim)):
        if m: e = lathe(nm, pr, (0, 0, 0), m, seg, 'Z'); e.data.transform(M)

# ---------- Lamborghini Countach LP5000 S ----------
def countach():
    bend = lambda x, y: x - .26*max(0, abs(y)-3)*sm(x/7)
    Q = (8.3, 7.6, 1.5, -1.8, -15, -20, -27, -32.2); L = lambda *P: [(x, *p) for x, p in zip(Q, P)]
    body = slab('body', [
        L((0, 3.95), (0, 4.35), (0, 6.25), (0, 7.25), (0, 7.8), (0, 8.5), (0, 8.5), (0, 8.0)), L((4.2, 3.95), (4.1, 4.35), (3.3, 6.25), (2.8, 7.25), (4.8, 7.8), (4.8, 8.5), (4.8, 8.5), (4.6, 8.0)),
        L((6.6, 3.9), (6.8, 4.4), (7.0, 6.7), (7.1, 7.45), (7.25, 8.1), (7.2, 8.6), (7.0, 8.55), (6.6, 8.05)), L((7.2, 3.8), (7.4, 4.1), (7.75, 6.1), (7.85, 6.9), (8.0, 7.6), (8.05, 8.1), (7.9, 8.0), (7.2, 7.45)),
        L((7.45, 3.6), (7.75, 3.7), (8.4, 4.9), (8.55, 5.2), (8.75, 5.4), (8.9, 5.7), (8.8, 6.2), (7.7, 6.8)), L((7.4, 3.4), (7.65, 3.45), (8.2, 3.6), (8.3, 3.6), (8.5, 3.6), (8.6, 3.8), (8.6, 4.6), (7.55, 6.3)),
        L((6.9, 3.2), (7.1, 2.9), (7.8, 2.1), (7.9, 2.05), (8.0, 2.0), (8.05, 2.1), (7.9, 3.6), (6.9, 5.9)), L((4, 3.15), (4, 2.8), (5, 2.0), (5, 1.95), (5, 1.9), (5, 2.0), (5, 3.4), (4.5, 5.8)), L((0, 3.15), (0, 2.8), (0, 2.0), (0, 1.95), (0, 1.9), (0, 2.0), (0, 3.4), (0, 5.8))], bend=bend)
    arches(body, ((0, 2.95, 3.3), (-24.5, 3.2, 3.6)), 5.4)
    cab = slab('cabin', [[(-1.4, 0, 7.2), (-10, 0, 10.62), (-15.5, 0, 10.7), (-31, 0, 8.35)], [(-1.4, 6.9, 7.2), (-10, 4.75, 10.55), (-15.5, 4.7, 10.6), (-31, 3.5, 8.3)], [(-1.4, 6.95, 7.0), (-10, 7.25, 7.0), (-15.5, 7.1, 7.0), (-20, 5.9, 7.2), (-31, 4.2, 7.5)], [(-1.4, 0, 6.9), (-31, 0, 7.4)]], bend=lambda x, y: x - .9*(y/7)**2*sm((x+14)/6))
    pane(cab, 'front', [(-6.2, 7.75), (6.2, 7.75), (4.6, 10.3), (-4.6, 10.3)], r=.12, rim='black')
    pane(cab, 'top', [(-17.4, -2.7), (-17.4, 2.7), (-19.6, 2.5), (-19.6, -2.5)], 'black', .3, 'paint', .1)
    for i in range(5): pane(cab, 'top', [(-21.2-i*1.35, -2.6), (-21.2-i*1.35, 2.6), (-21.9-i*1.35, 2.6), (-21.9-i*1.35, -2.6)], 'black', .1, None)
    def side(s):
        f = 'left' if s > 0 else 'right'
        pane(cab, f, [(-4.9, 7.85, .1), (-14.0, 8.2, .12), (-14.6, 10.1, .12), (-10.1, 10.1, .12)], rim='black', rr=.08, off=.1); pane(cab, f, [(-15.0, 8.25, .2), (-18.4, 8.4, .2), (-18.4, 9.35, .2), (-15.7, 10.0, .3)], rim='black', rr=.08)
        # Angular air scoops behind the windows
        R = []
        for x, zt, w in [(-18.3, 9.9, 7.35), (-19.2, 10.15, 7.5), (-22.6, 9.85, 7.4), (-24.2, 9.0, 7.0), (-25.0, 8.5, 6.8)]: R.append([Vector((x+(.5 if q > 8.8 and x > -19 else 0), s*y, q)) for y, q in [(4.4, zt), (w-1.0, zt), (w-.65, zt-.2), (w, 8.1), (4.4, 8.1)]])
        facets('scoop', R, 'paint'); add('scoopm', [Vector((p.x+.02, p.y, p.z)) for p in R[0]], [(0, 1, 2, 3, 4)], 'black').data.flip_normals() if s > 0 else add('scoopm', [Vector((p.x+.02, p.y, p.z)) for p in R[0]], [(0, 1, 2, 3, 4)], 'black')
        for i in range(5): q = .15+i*.17; tube('scoopl', [R[0][2].lerp(R[0][3], q)+Vector((.1, 0, 0)), Vector((R[0][2].lerp(R[0][3], q).x+.1, s*4.6, R[0][2].lerp(R[0][3], q).z))], .07, 'dark', 5)
        pane(body, f, [(-10.9, 6.62, .1), (-14.4, 7.25, .3), (-16.3, 7.45, .25), (-16.3, 5.65, .25), (-14.9, 5.65, .3), (-12.6, 6.35, .5)], 'black', .2, 'paint', .06)
        pane(body, 'top', [(-26.0, s*5.0), (-26.0, s*7.0), (-30.0, s*6.7), (-30.0, s*5.0)], 'black', .15, 'paint', .07)
        for i in range(6): seam(body, 'top', [(-26.5-i*.6, s*5.1), (-26.5-i*.6, s*6.75)], .07, 'dark', .12)
        flare(body, 0, 2.95, 3.3, 4.3, s, 9.1, -14, 194, k=.7); parts[-1]['sharp'] = 14; flare(body, -24.5, 3.2, 3.6, 4.75, s, 9.75, -12, 184, k=.7); parts[-1]['sharp'] = 14
        # Lights in the bonnet, pop-up covers, front end
        pane(body, 'top', [(6.9, s*4.35), (6.6, s*6.7), (5.0, s*6.75), (5.2, s*4.25)], 'lamp', .12, 'black', .06); pane(body, 'top', [(6.5, s*4.7), (6.4, s*6.2), (5.75, s*6.2), (5.85, s*4.7)], 'amber', .1, None, off=.1)
        seam(body, 'top', [(4.6, s*4.1), (4.4, s*6.8), (2.7, s*6.85), (2.9, s*3.9), (4.6, s*4.1)]); seam(body, 'top', [(7.9, s*4.15), (-1.0, s*2.85)])
        seam(body, f, [(-2.0, 7.0), (-4.9, 3.75)]); seam(body, f, [(-4.9, 3.75), (-18.6, 3.75)]); seam(body, f, [(-11.4, 3.75), (-14.0, 7.6)]); seam(cab, f, [(-14.15, 7.7), (-15.2, 10.2)], .06, 'paint', .05)
        m = onto(body, f, -3.4, 7.2); tube('mstem', [m, m+Vector((0, s*.55, .55))], .14, 'black', 6); ball('mir', tuple(m+Vector((.1, s*.75, .95))), (.85, .55, .5), 'black', 16)
        # Hexagonal tail lights, four exhausts
        pane(body, 'rear', [(s*3.5, 7.8), (s*6.5, 7.85), (s*7.25, 7.15), (s*6.4, 6.1), (s*3.5, 6.1)], 'black', .15, 'paint', .06); pane(body, 'rear', [(s*3.75, 7.6), (s*5.2, 7.6), (s*5.2, 6.35), (s*3.75, 6.35)], 'tail', .1, None, off=.1); pane(body, 'rear', [(s*5.35, 7.6), (s*6.35, 7.6), (s*6.9, 7.1), (s*6.25, 6.35), (s*5.35, 6.35)], 'amber', .1, None, off=.1)
        for y in (1.3, 2.3): tube('exh', [(-28, s*y, 4.2), (-32.6, s*y, 4.6)], .36, 'chrome', 12); lathe('tip', [(0, 0), (.27, 0)], (-32.63, s*y, 4.6), 'black', 12, 'X')
        decal(body, 'door', (-8.6, s*8.6, 5.55), (-s, 0, 0), (0, 0, 1), 3.0, 3.0, 'decal:roundel', round_=True)
        tube('wiper', [onto(cab, 'front', s*.5+.4, 7.85, .1), onto(cab, 'front', s*.5+3.2, 8.4, .1)], .06, 'black', 5) if s > 0 else None
        plate('post', [(-27.6, 8.4), (-29.8, 8.2), (-32.6, 10.9), (-30.0, 10.9)], .3, 'paint', .06, 'Y', s*4.6); plate('wend', [(-29.4, 10.7), (-33.2, 11.0), (-33.8, 11.6), (-31.0, 11.5)], .3, 'paint', .06, 'Y', s*8.7)
    sym(side)
    sheet('wing', 26, 6, lambda a, b: (-29.6-b*3.6-.5*abs(a*2-1)**2, (a*2-1)*8.7, 10.85+b*.45+.16*math.sin(b*3.14)), 'paint', .34)
    F = [(4.0, 7.75), (6.95, 7.3), (7.6, 5.4), (8.2, 3), (8.25, 0)]; wrap('spoil', F, [(-1.0, 3.2), (-.25, 3.15), (.05, 2.5), (.2, 1.95), (-1.0, 1.95)], 'paint'); wrap('bumper', F, [(-.6, 4.0), (.12, 3.95), (.24, 3.6), (.2, 3.1), (-.6, 3.05)], 'paint'); wrap('slot', F, [(-.8, 3.1), (.05, 3.1), (.05, 2.6), (-.8, 2.6)], 'black')
    path = smooth_path([(x, y, 0) for x, y in F]+[(x, -y, 0) for x, y in F[-2::-1]], 14); at = lambda y, o: min(path, key=lambda p: abs(p.y-y)).x+o
    for s in (1, -1):
        for i in range(4): tube('louv', [(at(s*y, .32), s*y, 3.25+i*.17) for y in (4.6, 5.2, 5.8, 6.4)], .06, 'black', 5)
        box('fog', (at(s*3.3, .26), s*3.3, 3.52), (.3, 1.5, .55), 'lamp', .05, (0, 0, -s*.1))
    pane(body, 'rear', [(-3.3, 7.75), (3.3, 7.75), (3.3, 6.2), (-3.3, 6.2)], 'paint', .1, 'black', .06); box('plater', (-31.9, 0, 5.75), (.12, 3.6, .9), 'white', .03); box('under', (-29.5, 0, 4.7), (4.4, 9.5, 1.4), 'black', .3)
    decal(body, 'hood', (2.6, 0, 7), (0, 1, 0), (-1, 0, 0), 3.4, 3.4, 'decal:roundel', round_=True); decal(body, 'tailn', (-32.4, 0, 7.0), (0, -1, 0), (0, 0, 1), 3.4, .85, 'decal:name', .14, 10, 3)
    wheel('wf', 2.95, 2.3, 'holes'); wheel('wr', 3.2, 3.4, 'holes')
    return dict(scale=1.25, wheels=[['wf', 0, 7.85, 2.95], ['wf', 0, -7.85, 2.95], ['wr', -24.5, 7.95, 3.2], ['wr', -24.5, -7.95, 3.2]])

# ---------- Bugatti Veyron 16.4 ----------
def veyron():
    X = lambda x: x*1.34 if x > 0 else x if x > -21 else -21+(max(x, -30)+21)*1.38+min(0, x+30)*.8  # overhangs by the real length of 446 cm
    long = lambda L: [(X(p[0]), *p[1:]) for p in L]
    bend = lambda x, y: x - 3.0*(abs(y)/9.5)**2.5*sm((x-1)/8) + 1.1*(abs(y)/9.5)**2.5*sm((-30-x)/5)
    # The blue side ends in the typical arc behind the door; the middle of the bonnet, the roof and the tail are dark
    C = [(-14.5, 2.95), (-17, 3.45), (-18.6, 4.05), (-20, 4.95), (-21.1, 6.0), (-21.35, 6.7), (-20.8, 7.35), (-19.4, 7.8), (-16.5, 8.2)]; P = [(9, 5.15), (3.4, 5.15), (3.4, 2.95)] + C + [(-16.5, 11), (9, 11)]
    col = lambda c: 'paint' if inside(P, c.x, c.z) and abs(c.y) > min(4.55-.33*c.x, 6.3) else 'accent'
    body = hull('body', [long(l) for l in [
        [(7.2, 0, 5.75), (6.7, 0, 6.2), (5, 0, 6.75), (2, 0, 7.3), (-1, 0, 7.8), (-4, 0, 8.4), (-8, 0, 8.5), (-25, 0, 8.8), (-28, 0, 8.45), (-30, 0, 7.95), (-31.3, 0, 7.3), (-31.8, 0, 6.5)],
        [(7.2, 2.6, 5.15), (6.7, 2.7, 5.65), (5, 2.8, 6.25), (2, 3.0, 7.05), (-1, 3.2, 7.75), (-4, 3.3, 8.35), (-25, 3.5, 8.8), (-28, 3.4, 8.45), (-30, 3.3, 7.95), (-31.3, 3.2, 7.3), (-31.8, 3.1, 6.5)],
        [(7.2, 4.8, 5.05), (6.7, 5.0, 5.55), (5, 5.2, 6.3), (2, 5.5, 7.25), (-1, 5.7, 7.85), (-4, 5.9, 8.25), (-8, 6.1, 8.35), (-25, 6.3, 8.85), (-28, 6.1, 8.35), (-30, 5.9, 7.8), (-31.3, 5.7, 7.2), (-31.8, 5.5, 6.4)],
        [(7.2, 6.6, 4.85), (6.7, 6.9, 5.45), (5, 7.2, 6.7), (3, 7.4, 7.65), (1, 7.5, 8.15), (-1, 7.5, 8.3), (-4, 7.55, 8.25), (-8, 7.6, 8.2), (-16, 7.65, 8.15), (-21, 7.8, 8.4), (-25, 7.9, 8.6), (-28, 7.7, 8.4), (-30, 7.3, 7.85), (-31.3, 6.9, 7.1), (-31.8, 6.6, 6.3)],
        [(7.2, 7.6, 4.5), (6.7, 8.0, 5.0), (5, 8.4, 5.9), (3, 8.8, 6.75), (1, 9.0, 7.2), (-1, 9.0, 7.25), (-4, 8.9, 7.1), (-10, 8.8, 7.0), (-16, 8.9, 7.1), (-21, 9.3, 7.35), (-25, 9.6, 7.5), (-28, 9.5, 7.4), (-30, 9.2, 7.0), (-31.3, 8.7, 6.4), (-31.8, 8.3, 5.9)],
        [(7.2, 8.1, 3.8), (5, 9.1, 4.6), (2, 9.7, 5.3), (0, 9.85, 5.5), (-4, 9.6, 5.4), (-10, 9.35, 5.2), (-16, 9.5, 5.3), (-21, 9.85, 5.6), (-26, 10.05, 5.8), (-29, 9.9, 5.6), (-31.3, 9.2, 5.2), (-31.8, 8.8, 5.0)],
        [(7.2, 8.1, 2.9), (5, 9.1, 3.2), (0, 9.7, 3.5), (-4, 9.45, 3.4), (-16, 9.35, 3.4), (-26, 9.95, 3.9), (-29, 9.85, 3.8), (-31.3, 9.1, 3.7), (-31.8, 8.7, 3.8)],
        [(7.2, 7.6, 1.8), (5, 8.7, 1.45), (0, 9.2, 1.3), (-16, 9.1, 1.3), (-26, 9.4, 1.7), (-29.5, 9.2, 2.2), (-31.3, 8.5, 2.9), (-31.8, 8.1, 3.2)],
        [(7.2, 4, 1.6), (0, 5, 1.2), (-16, 5, 1.2), (-26, 5, 1.6), (-29.5, 4.8, 2.1), (-31.8, 4, 3.0)], [(7.2, 0, 1.6), (0, 0, 1.2), (-16, 0, 1.2), (-26, 0, 1.6), (-29.5, 0, 2.1), (-31.8, 0, 3.0)]]], X(7.2), X(-31.8), col, bend=bend, nx=88)
    stripes(body, ((0, 0, 5.15), (0, 0, 1)), ((0, 0, 2.95), (0, 0, 1)), ((-16.5, 0, 0), (1, 0, 0)), *[(a, b, -22.5) for a, b in edges(C)], *[((0, q*4.55, 0), Vector((.33, q, 0)).normalized()) for q in (1, -1)])
    arches(body, ((0, 3.3, 3.55), (-27.1, 3.4, 3.65)), 6.4)
    wd = pchip([(7.5, 7.4), (8.4, 7.2), (9.5, 6.55), (10.8, 5.5), (11.6, 4.8)]); taper = pchip(long([(-30.5, .55), (-26, .7), (-21, .9), (-16, 1), (0, 1)]))
    cab = cabin('cabin', long([(-2.4, 7.6), (-3.4, 8.3), (-5.3, 9.35), (-7.3, 10.3), (-9, 10.95), (-11, 11.4), (-13.5, 11.62), (-16.5, 11.45), (-18.5, 10.85), (-21, 10.15), (-24, 9.4), (-27, 8.7), (-29.5, 8.1), (-30.5, 7.8)]), lambda z, x: float(wd(z)[0]*taper(x)[0]), 7.4, .4, 1.0, 'accent', front=2.4, rear=.9)
    pane(cab, 'front', [(-5.9, 8.5), (5.9, 8.5), (4.4, 11.0), (-4.4, 11.0)], r=.8, rim='black', rr=.08)
    pane(cab, 'top', [(-17.6, -1.35), (-17.6, 1.35), (-28.6, 1.95), (-28.6, -1.95)], 'black', .5, 'black', .08); box('engine', (-23.0, 0, 9.85), (6.8, 1.7, .7), 'metal', .2, (0, -.23, 0)); [tube('rib', [(x, -.8, 9.85+(x+23)*.234+.4), (x, .8, 9.85+(x+23)*.234+.4)], .09, 'black', 6) for x in (-25, -24, -23, -22, -21)]
    nose = lambda y, z: -3.0*(abs(y)/9.5)**2.5
    def side(s):
        f = 'left' if s > 0 else 'right'
        pane(cab, f, [(-7.3, 8.6, .2), (-16.2, 8.45, .4), (-16.7, 10.2, .7), (-12.8, 10.75, 1.2), (-9.6, 10.15, 1)], rim='accent', rr=.08)
        # Dark gap behind the blue arc
        seam(body, f, [(-14.6, 2.95), (-17, 3.45), (-18.6, 4.05), (-20, 4.95), (-21.1, 6.0), (-21.35, 6.7), (-20.8, 7.35), (-19.4, 7.8), (-16.6, 8.2)], .1, 'paint', .06, soft=4)
        pane(body, f, [(-18.2, 3.7, .2), (-20.4, 5.05, .5), (-21.5, 6.2, .3), (-22.6, 6.1, .3), (-22.3, 5.0, .6), (-20.6, 3.8, .5)], 'black', .3, None, off=.04)
        pane(body, f, [(-4.6, 2.6), (-9.0, 2.0), (-9.0, 1.75), (-4.6, 1.75)], 'black', .1, None)
        disc(cab, f, -19.5, 8.95, .5, 'metal', 'chrome', .1)
        R = []  # aluminium air scoops on the roof
        for x, w, z in [(-16.0, 1.3, 12.0), (-16.6, 1.45, 12.2), (-18.5, 1.55, 11.95), (-21, 1.5, 11.25), (-23.5, 1.25, 10.35), (-25.8, .85, 9.4), (-27.6, .35, 8.6)]: x = X(x); R.append([Vector((x-(.7*(1-math.sin(t)) if x > -17 else 0), s*3.05-w*math.copysign(abs(math.cos(t))**.75, math.cos(t)), z-2.3+2.3*max(0, math.sin(t))**.6)) for t in [math.pi*k/14 for k in range(15)]])
        loft('scoop', R, 'chrome', 1, endcrease=.8); M = R[0]; c = sum(M, Vector())/len(M); plate('scoopm', [(c.y+(p.y-c.y)*.84, c.z+(p.z-c.z)*.84) for p in M], .5, 'black', 0, 'X', -16.2)
        pane(body, 'front', [(s*3.7, 5.3, .3), (s*7.9, 5.25, .3), (s*8.1, 6.0, .4), (s*6.3, 6.45, .8)], 'black', .3, 'chrome', .07); q = [onto(body, 'front', s*y, z, .1) for y, z in ((5.1, 5.62), (6.2, 5.8), (7.35, 5.72))]
        for p in q: ball('lamp', tuple(p), (.2, .5, .36), 'lamp', 18)
        plaque(body, [(s*2.7, 2.0), (s*7.0, 2.15), (s*7.2, 3.6), (s*2.9, 3.85)], nose, 'black', 'accent', .1, .5, .16)
        seam(body, f, [(-4.7, 8.1), (-4.85, 5.5), (-4.6, 2.95)]); seam(body, f, [(-16.6, 8.1), (-16.2, 6.0), (-14.6, 2.95)])
        h = [onto(body, f, x, 7.0, .02) for x in (-14.4, -16.1)]; tube('handle', [h[0], (h[0]+h[1])/2+Vector((0, s*.14, 0)), h[1]], .2, 'chrome', 10, 4, flat=.8)
        m = onto(cab, f, -6.6, 8.5); tube('mstem', [m, m+Vector((.1, s*.8, .35))], .15, 'accent', 8); ball('mir', tuple(m+Vector((.15, s*1.3, .6))), (.7, .75, .48), 'paint', 18)
        for y in (6.15, 4.3): disc(body, 'rear', s*y, 6.3, .74, 'tail', 'accent', .2); disc(body, 'rear', s*y, 6.3, .42, 'chrome', None, .26)
        pane(body, 'rear', [(s*.0, 5.35), (s*5.7, 5.35), (s*5.5, 4.3), (s*.0, 4.3)], 'black', .2, None); seam(body, 'rear', [(s*8.2, 4.15), (s*5.2, 4.0), (s*2.3, 4.0), (s*1.75, 3.3)], .08); pane(body, 'rear', [(s*6.6, 4.8), (s*8.3, 4.8), (s*8.3, 4.45), (s*6.6, 4.45)], 'tail', .1, None)
        decal(body, 'door', (-9.6, s*9.4, 5.5), (-s, 0, 0), (0, 0, 1), 3.2, 3.2, 'decal:roundel', round_=True)
        lip(body, 0, 3.3, 3.62, s, -14, 194, .1, 'dark'); lip(body, -27.1, 3.4, 3.72, s, -14, 194, .1, 'accent')
    sym(side)
    # Horseshoe grille
    plaque(body, [(-1.3, 1.8, .4), (1.3, 1.8, .4), (1.95, 4.2, 1.4), (1.5, 6.15, 1.4), (-1.5, 6.15, 1.4), (-1.95, 4.2, 1.4)], lambda y, z: -.045*max(0, z-2.5)**1.35, 'black', 'chrome', .26, .8, .1); ball('badge', (X(7.2), 0, 5.35), (.14, .5, .26), 'tail', 16)
    sheet('spoiler', 24, 3, lambda a, b: (X(-29.6)-b*2.5+1.2*abs(a*2-1)**2.4, (a*2-1)*6.4, 7.95+b*.2-.75*abs(a*2-1)**2.4), 'accent', .24)
    box('exhb', (X(-31.7), 0, 3.75), (.9, 2.2, 1.2), 'chrome', .25); box('exhi', (X(-31.7)-.47, 0, 3.75), (.06, 1.7, .8), 'black', .02); F = long([(3.7, 9.2), (5.4, 8.2), (6.6, 6.4), (7.2, 3.4), (7.35, 0)]); wrap('split', F, [(-1.2, 1.75), (.0, 1.7), (.05, 1.45), (-1.2, 1.4)], 'accent')
    decal(body, 'tailn', (X(-32.2), 0, 6.35), (0, -1, 0), (0, 0, 1), 3.4, .85, 'decal:name', .1, 10, 3); decal(body, 'hood', (3.0, 0, 8), (0, 1, 0), (-1, 0, 0), 3.4, 3.4, 'decal:roundel', round_=True)
    wheel('wf', 3.3, 2.5, 'multi'); wheel('wr', 3.4, 3.2, 'multi')
    return dict(scale=1.2, wheels=[['wf', 0, 8.35, 3.3], ['wf', 0, -8.35, 3.3], ['wr', -27.1, 7.95, 3.4], ['wr', -27.1, -7.95, 3.4]])

# ---------- Tatra 603 (first version with three headlights) ----------
def t603():
    bend = lambda x, y: x - 2.0*(abs(y)/8.5)**2.4*sm((x-2)/6) + .5*(abs(y)/8)**3*sm((-32-x)/6)
    body = hull('body', [
        [(8.3, 0, 6.6), (8.15, 0, 8.0), (7.4, 0, 9.5), (5.9, 0, 10.6), (3, 0, 11.35), (0, 0, 11.65), (-3.5, 0, 11.7), (-8, 0, 10.8), (-26, 0, 9.4), (-30, 0, 8.6), (-34, 0, 7.0), (-37, 0, 5.6), (-38.1, 0, 5.0)],
        [(8.3, 2.8, 6.55), (8.15, 2.9, 7.95), (7.4, 3.0, 9.4), (5.9, 3.2, 10.5), (3, 3.4, 11.2), (0, 3.5, 11.5), (-3.5, 3.6, 11.55), (-8, 3.7, 10.7), (-26, 3.6, 9.2), (-30, 3.5, 8.5), (-34, 3.4, 6.95), (-37, 3.3, 5.6), (-38.1, 3.2, 5.0)],
        [(8.3, 4.9, 6.5), (8.15, 5.1, 7.7), (7.4, 5.3, 8.95), (5.9, 5.5, 9.95), (3, 5.7, 10.55), (0, 5.8, 10.8), (-3.5, 5.9, 10.8), (-8, 6.0, 10.4), (-26, 6.0, 9.0), (-30, 5.9, 8.55), (-34, 5.7, 7.6), (-36.5, 5.5, 6.7), (-37.7, 5.4, 6.0), (-38.1, 5.4, 5.6)],
        [(8.3, 6.4, 6.3), (8.15, 6.6, 7.2), (7.4, 6.9, 8.3), (5.9, 7.1, 9.1), (3, 7.3, 9.75), (0, 7.4, 10.0), (-3.5, 7.5, 10.0), (-8, 7.6, 9.9), (-20, 7.7, 9.5), (-28, 7.45, 9.0), (-32, 7.1, 8.85), (-36, 6.7, 8.5), (-37.4, 6.6, 8.4), (-38.1, 6.55, 8.15)],
        [(8.3, 7.2, 6.0), (7.4, 7.8, 7.5), (5.9, 8.2, 8.3), (3, 8.5, 8.85), (0, 8.65, 9.0), (-8, 8.85, 9.0), (-20, 8.9, 8.7), (-28, 8.7, 8.3), (-32, 8.4, 8.15), (-36, 7.95, 7.9), (-37.4, 7.8, 7.85), (-38.1, 7.65, 7.7)],
        [(8.3, 7.6, 5.5), (7.4, 8.4, 6.3), (3, 9.15, 6.9), (0, 9.35, 7.0), (-8, 9.5, 6.9), (-20, 9.55, 6.7), (-28, 9.35, 6.5), (-34, 8.8, 6.3), (-37.4, 8.3, 6.1), (-38.1, 8.05, 6.0)],
        [(8.3, 7.4, 4.8), (5.9, 8.7, 4.6), (0, 9.25, 4.4), (-20, 9.4, 4.3), (-28, 9.25, 4.4), (-34, 8.7, 4.3), (-37.4, 8.1, 4.3), (-38.1, 7.8, 4.4)],
        [(8.3, 6.7, 4.3), (5.9, 8.0, 3.5), (0, 8.7, 2.5), (-6, 8.85, 2.2), (-22, 8.85, 2.2), (-28, 8.6, 2.6), (-34, 8.0, 2.9), (-38.1, 7.0, 3.4)],
        [(8.3, 4, 4.2), (0, 5, 2.3), (-22, 5, 2.1), (-34, 5, 2.6), (-38.1, 4.6, 3.2)], [(8.3, 0, 4.2), (0, 0, 2.3), (-22, 0, 2.1), (-34, 0, 2.6), (-38.1, 0, 3.2)]], 8.3, -38.1, bend=bend, nx=92)
    arches(body, ((0, 3.15, 3.35), (-27.5, 2.95, 3.15)), 5.8)
    wd = pchip([(4, 7.6), (8.8, 7.9), (10, 7.65), (11.6, 7.2), (13.4, 6.4), (14.6, 5.6), (15.3, 5.0)]); taper = pchip([(-38.1, .66), (-35, .69), (-32.5, .75), (-30, .84), (-27, .93), (-24, .97), (-19, 1), (0, 1)])
    cab = cabin('cabin', [(-3.3, 11.0), (-4.2, 11.75), (-5.9, 13.0), (-7.4, 14.1), (-8.7, 14.8), (-10.4, 15.2), (-13, 15.38), (-17, 15.28), (-20.5, 14.85), (-23.5, 14.15), (-26.3, 13.1), (-28.5, 12.05), (-30.5, 10.95), (-32.3, 9.8), (-34, 8.7), (-35.6, 7.75), (-36.9, 6.8), (-37.8, 5.7), (-38.15, 4.5)], lambda z, x: float(wd(z)[0]*taper(x)[0]), 4.0, .6, 1.5, lambda c: 'white' if c.z > 10.05 and (c.x+27)*3.4 > (c.z-13)*2 else 'paint', front=2.6, rear=.8, half_w=7, nx=92)
    stripes(cab, ((0, 0, 10.05), (0, 0, 1)), ((-27, 0, 13), (3.4, 0, -2)))
    def side(s):
        f = 'left' if s > 0 else 'right'
        pane(cab, 'front', [(s*.12, 11.75, .1), (s*6.3, 11.3, .9), (s*5.4, 13.9, .9), (s*.12, 14.5, .1)], rr=.1)  # split windscreen
        pane(cab, 'rear', [(s*.2, 10.1, .5), (s*3.2, 9.85, 2), (s*5.6, 9.75, 1.3), (s*6.25, 10.9, 1.2), (s*4.9, 12.5, 1.6), (s*.2, 12.75, .5)], rr=.1)  # and a two-piece rear window
        pane(cab, f, [(-8.5, 10.2, .3), (-14.9, 10.15, .25), (-14.9, 13.6, .35), (-11.2, 13.65, 1.2), (-9.7, 12.7, 1.2)], rr=.09); pane(cab, f, [(-15.9, 10.15, .25), (-22.9, 10.15, .25), (-22.9, 12.9, .3), (-19.8, 13.45, 1), (-15.9, 13.6, .35)], rr=.09)
        pane(cab, f, [(-23.7, 10.15, .25), (-27.0, 10.15, .6), (-26.7, 11.4, 1.2), (-25.3, 12.6, 1.2), (-23.7, 13.0, .3)], rr=.09); tube('vent', [onto(cab, f, -10.6, 10.2, .08), onto(cab, f, -11.2, 13.4, .08)], .07, 'chrome', 6)
        # Air scoops behind the rear wheels
        pane(body, f, [(-29.5, 8.3, .2), (-31.1, 8.1, .9), (-32.1, 6.7, 1.0), (-32.35, 5.2, .5), (-31.4, 5.05, .15), (-31.0, 6.7, .8)], 'black', .3, 'chrome', .1)
        for i in range(5): seam(body, f, [(-30.75-i*.14, 7.6-i*.5), (-31.35-i*.14, 7.55-i*.5)], .06, 'chrome', .1)
        seam(body, f, [(3.0, 7.55), (-5.0, 7.4)], .12, 'chrome', .04); seam(body, f, [(-5.6, 4.0), (-15.4, 3.95)], .17, 'chrome', .05); seam(body, f, [(-15.7, 3.95), (-23.5, 3.9)], .17, 'chrome', .05); seam(body, f, [(-31.2, 4.5), (-34.0, 4.6)], .15, 'chrome', .05)
        seam(body, f, [(-5.5, 9.4), (-5.6, 6), (-5.5, 2.6)]); seam(body, f, [(-15.55, 9.4), (-15.55, 2.6)]); seam(body, f, [(-23.8, 9.1), (-23.8, 6), (-23.0, 2.6)]); seam(body, f, [(-5.5, 2.6), (-23.0, 2.6)])
        for x in (-13.6, -21.9): h = [onto(body, f, q, 8.1) for q in (x, x-1.7)]; tube('handle', [h[0], h[0]+Vector((-.1, s*.3, 0)), h[1]+Vector((.1, s*.3, 0)), h[1]], .13, 'chrome', 8)
        pane(body, f, [(6.2, 7.75, .3), (3.8, 7.6, .3), (3.7, 6.95, .3), (6.3, 6.9, .4)], 'amber', .3, 'chrome', .12)
        # Fins with upright lights
        seam(body, 'top', [(-28.6, s*7.35), (-36.6, s*6.95)], .16, 'chrome', .05); taillight((-37.95, s*7.08, 6.45), 3.2, 1.15, [(-1, -.25, 'tail'), (-.25, .2, 'lamp'), (.2, 1, 'amber')], lean=.1, skirt=.45)
        ball('horn', (-38.75, s*4.0, 3.8), (.6, .8, .8), 'chrome', 18); lathe('hornr', [(0, .06), (.42, .04), (.45, -.2)], (-39.32, s*4.0, 3.8), 'tail', 16, 'X', flip=-1)
        m = onto(body, 'top', -3.2, s*7.0); tube('mstem', [m, m+Vector((0, s*.2, 1.1))], .1, 'chrome', 6); lathe('mir', [(0, .35), (.6, .28), (.85, 0), (.75, -.08), (0, -.08)], tuple(m+Vector((.1, s*.25, 1.6))), 'chrome', 20, 'X')
        for x, z in ((9.2, 5.6),): ball('horn', (x, s*3.6, z), (.85, .55, .6), 'chrome', 16)
        tube('wiper', [onto(cab, 'front', s*2.6-1.7, 11.75, .12), onto(cab, 'front', s*2.6+1.6, 12.3, .16)], .06, 'black', 5)
        decal(body, 'door', (-10.5, s*9.5, 6.4), (-s, 0, 0), (0, 0, 1), 3.9, 3.9, 'decal:roundel', round_=True)
        lip(body, 0, 3.15, 3.42, s, -6, 186, .11); tube('exh', [(-36, s*4.6, 2.6), (-38.9, s*4.6, 2.3)], .3, 'chrome', 12); lathe('tip', [(0, 0), (.22, 0)], (-38.93, s*4.6, 2.3), 'black', 12, 'X')
        disc(body, 'front', s*2.95, 7.35, .98, 'lamp', 'chrome', .4, 28)
    # Three headlights in an oval
    pane(body, 'front', [(-4.7, 6.05), (4.7, 6.05), (5.1, 7.3), (4.3, 8.65), (-4.3, 8.65), (-5.1, 7.3)], 'dark', 1.0, 'chrome', .2, .06); sym(side); disc(body, 'front', 0, 7.35, .98, 'lamp', 'chrome', .4, 28)
    seam(body, 'top', [(7.4, 0), (-3.0, 0)], .11, 'chrome', .03); seam(body, 'top', [(7.0, 3.6), (4, 4.4), (-3.2, 5.0)]); seam(body, 'top', [(7.0, -3.6), (4, -4.4), (-3.2, -5.0)])
    # Spine and fin from the rear window pillar to the number plate
    top = pchip([(-31.6, 10.6), (-33, 10.95), (-34.4, 11.15), (-35.7, 11.05), (-36.35, 10.5), (-36.6, 9.0), (-36.65, 7.0)]); R = []
    for i in range(29):
        x = -31.6-5.05*(1-(1-i/28)**1.5); z = onto(cab, 'top', x, 0).z; h = max(.03, float(top(x)[0])-z); k = min(1, h/.6); R.append([Vector((x, y, z+q)) for y, q in ((0, h), (.11*k, h-.06*k), (.17*k, h*.55), (.26*k, h*.22), (.6*k, -.06), (-.6*k, -.06), (-.26*k, h*.22), (-.17*k, h*.55), (-.11*k, h-.06*k))])
    skin('fin', R, 'paint')
    # Trim above the number plate, the plate and the grille in the bumper
    tube('hood', [onto(cab, 'rear', y, z, .12) for y, z in ((-2.75, 6.0), (-2.35, 6.75), (-1.2, 6.95), (0, 7.0), (1.2, 6.95), (2.35, 6.75), (2.75, 6.0))], .2, 'chrome', 8, 4)
    pane(cab, 'rear', [(-2.0, 5.5), (2.0, 5.5), (2.0, 6.4), (-2.0, 6.4)], 'black', .1, 'chrome', .05, .1); seam(cab, 'rear', [(-4.6, 4.95), (4.6, 4.95)])
    box('grl', (-38.7, 0, 3.15), (.7, 5.6, 1.15), 'black', .25); tube('grr', [(-39.02, y, z) for y, z in ((-2.6, 2.55), (2.6, 2.55), (2.95, 3.15), (2.6, 3.75), (-2.6, 3.75), (-2.95, 3.15))], .16, 'chrome', 8, 4, closed=True); tube('grb', [(-39.08, -2.6, 3.15), (-39.08, 2.6, 3.15)], .06, 'chrome', 6)
    for P in ([(5.0, 8.7), (6.6, 8.1), (8.2, 6.3), (9.0, 3.2), (9.2, 0)], [(-34.9, 8.45), (-36.9, 8.15), (-38.2, 7.0), (-38.6, 4.2), (-38.7, 0)]):
        z = 5.4 if P[0][0] > 0 else 3.75; wrap('bump', P, [(-.3, z+.55), (.05, z+.5), (.35, z+.1), (.3, z-.35), (0, z-.6), (-.3, z-.6)], 'chrome')
    box('platef', (9.6, 0, 5.4), (.1, 3.8, .9), 'black', .03)
    decal(cab, 'roof', (-13.5, 0, 16), (0, 1, 0), (-1, 0, 0), 5.0, 5.0, 'decal:roundel', round_=True)
    wheel('wf', 3.15, 1.8, 'whitewall'); wheel('wr', 3.05, 1.8, 'whitewall')
    return dict(scale=1.13, wheels=[['wf', 0, 7.75, 3.15], ['wf', 0, -7.75, 3.15], ['wr', -27.5, 7.7, 3.05], ['wr', -27.5, -7.7, 3.05]])

# ---------- Fiat 500 (Nuova 500, sixties) ----------
def f500():
    bend = lambda x, y: x - .55*(abs(y)/6)**2.6*sm((x+1)/4) + .35*(abs(y)/6)**2.6*sm((-19-x)/4)
    body = hull('body', [
        [(3.75, 0, 5.75), (3.5, 0, 6.45), (2.6, 0, 7.05), (.5, 0, 7.75), (-1.5, 0, 8.35), (-3.5, 0, 8.8), (-8, 0, 8.7), (-17, 0, 8.4), (-20, 0, 7.4), (-22, 0, 5.8), (-22.9, 0, 4.4)],
        [(3.75, 1.8, 5.75), (3.5, 1.9, 6.4), (2.3, 2.0, 7.0), (.5, 2.1, 7.65), (-1.5, 2.2, 8.25), (-3.5, 2.3, 8.7), (-17, 2.4, 8.4), (-20, 2.4, 7.4), (-22, 2.4, 5.8), (-22.9, 2.4, 4.4)],
        [(3.75, 3.3, 5.75), (3.5, 3.5, 6.35), (2.3, 3.7, 6.9), (.5, 3.9, 7.35), (-1.5, 4.1, 7.9), (-3.5, 4.3, 8.4), (-17, 4.4, 8.2), (-20, 4.3, 7.3), (-22, 4.2, 5.9), (-22.9, 4.1, 4.6)],
        [(3.75, 4.55, 6.2), (3.5, 4.85, 6.7), (2.5, 5.1, 7.1), (.5, 5.25, 7.25), (-1.5, 5.4, 7.5), (-3.5, 5.5, 7.8), (-8, 5.65, 8.2), (-17, 5.6, 7.9), (-20, 5.35, 7.25), (-21.7, 5.2, 6.5), (-22.4, 5.1, 5.9), (-22.9, 4.95, 5.0)],
        [(3.75, 5.5, 5.35), (3.5, 5.75, 5.9), (2.4, 6.0, 6.3), (.5, 6.05, 6.45), (-1.5, 6.1, 6.45), (-3.5, 6.15, 6.7), (-8, 6.2, 7.0), (-17, 6.25, 6.9), (-20, 6.2, 6.6), (-21.7, 6.0, 6.05), (-22.4, 5.85, 5.6), (-22.9, 5.55, 4.8)],
        [(3.75, 5.7, 4.2), (2.4, 6.25, 4.65), (.5, 6.4, 4.85), (-1.5, 6.45, 4.85), (-5, 6.35, 4.9), (-14, 6.35, 4.9), (-18.4, 6.6, 4.9), (-20.6, 6.55, 4.75), (-22.3, 6.2, 4.4), (-22.9, 5.8, 4.1)],
        [(3.75, 5.65, 3.5), (2.4, 6.2, 3.4), (-1.5, 6.4, 3.3), (-14, 6.35, 3.3), (-18.4, 6.55, 3.4), (-21.7, 6.3, 3.3), (-22.9, 5.7, 3.3)],
        [(3.75, 4.7, 3.0), (2.3, 5.6, 2.6), (-1.5, 6.05, 2.2), (-14, 6.1, 2.15), (-18.4, 6.1, 2.5), (-22.9, 5.2, 2.8)],
        [(3.75, 3, 2.9), (-1.5, 4, 2.1), (-14, 4, 2.05), (-22.9, 3, 2.7)], [(3.75, 0, 2.9), (-1.5, 0, 2.1), (-14, 0, 2.05), (-22.9, 0, 2.7)]], 3.75, -22.9, bend=bend, nx=76)
    arches(body, ((0, 2.6, 2.85), (-18.4, 2.6, 2.85)), 4.0)
    wd = pchip([(3.4, 5.6), (6.5, 5.75), (8.4, 5.65), (10, 5.3), (11.8, 4.75), (13, 4.2)]); taper = pchip([(-23.25, .86), (-21.5, .87), (-19.5, .91), (-17, .98), (-14, 1), (0, 1)])
    cab = cabin('cabin', [(-2.7, 8.1), (-3.3, 8.9), (-4.5, 10.4), (-5.5, 11.6), (-6.3, 12.25), (-7.6, 12.7), (-9.6, 12.98), (-12, 13.02), (-14.2, 12.85), (-16, 12.5), (-17.2, 11.95), (-18.2, 11.1), (-19.3, 9.85), (-20.3, 8.6), (-21.3, 7.5), (-22.2, 6.45), (-22.9, 5.3), (-23.2, 4.3), (-23.25, 3.4)], lambda z, x: float(wd(z)[0]*taper(x)[0]), 3.3, .5, 1.35, front=1.0, rear=.55, half_w=5.5, nx=76)
    pane(cab, 'front', [(-4.35, 9.2), (4.35, 9.2), (3.8, 11.9), (-3.8, 11.9)], r=.8, rim='black', rr=.1); pane(cab, 'rear', [(-3.65, 9.65), (3.65, 9.65), (3.3, 11.75), (-3.3, 11.75)], r=.8, rim='black', rr=.14)
    pane(cab, 'top', [(-7.4, -3.2), (-7.4, 3.2), (-13.0, 3.2), (-13.0, -3.2)], 'black', .5, 'black', .12, .08)  # fabric roof
    for x in (-9.2, -11.1): seam(cab, 'top', [(x, -3.1), (x, 3.1)], .09, 'dark', .12)
    def side(s):
        f = 'left' if s > 0 else 'right'
        pane(cab, f, [(-4.9, 8.85, .3), (-12.0, 8.8, .3), (-12.2, 11.55, .4), (-7.6, 11.6, .8), (-6.5, 11.0, .6)], rr=.09); tube('vent', [onto(cab, f, -7.7, 8.85, .08), onto(cab, f, -7.7, 11.45, .08)], .08, 'chrome', 6)
        pane(cab, f, [(-13.1, 8.75, .4), (-18.0, 8.7, .6), (-17.8, 9.8, .9), (-16.3, 11.2, 1.3), (-14.4, 11.6, .6), (-13.0, 11.5, .4)], rim='black', rr=.12)
        seam(cab, f, [(-12.6, 11.9), (-12.7, 8.4)]); seam(body, f, [(-12.7, 7.6), (-12.7, 3.6), (-12.2, 2.85), (-4.0, 2.85), (-3.35, 3.5), (-3.3, 7.3)]); seam(body, 'top', [(-3.2, s*4.9), (.2, s*4.6), (2.2, s*4.0), (2.5, 0)], soft=3)
        seam(body, f, [(-3.6, 6.1), (-12.5, 6.1)], .05, 'paint', .05)
        h = [onto(body, f, x, 7.35) for x in (-12.4, -11.0)]; tube('handle', [h[0], h[0]+Vector((.1, s*.3, 0)), h[1]+Vector((-.1, s*.3, 0))], .12, 'chrome', 8)
        lampset((3.62, s*4.95, 6.2), .88, .0, 1.5); lathe('indr', [(.28, -.6), (.46, -.5), (.48, .02), (.39, .1)], (3.62, s*5.32, 4.76), 'chrome', 22, 'X'); lathe('indl', [(0, .38), (.18, .32), (.32, .18), (.41, .04)], (3.62, s*5.32, 4.76), 'white', 22, 'X'); ball('ind', tuple(onto(body, f, 1.7, 6.35)), (.3, .16, .24), 'amber', 14)
        taillight((-22.65, s*5.55, 5.35), 2.0, .95, [(-1, .1, 'tail'), (.1, 1, 'amber')], lean=.42, yaw=-s*.2, rim=('dark', 1.1), skirt=.6)
        for i in range(9): seam(cab, 'rear', [(s*1.5, 7.95-i*.12), (s*3.9, 7.95-i*.12)], .045, 'black', .01)
        for i in range(16): seam(cab, 'rear', [(s*(.13+i*.25), 8.45), (s*(.13+i*.25), 8.95)], .055, 'black', .01)
        seam(cab, 'rear', [(0, 8.22), (s*4.1, 8.18), (s*4.45, 7.8), (s*4.6, 7.0)], .05); seam(body, 'rear', [(s*4.7, 7.0), (s*4.75, 4.6)], .05, 'black', .01)
        decal(body, 'door', (-8.0, s*6.4, 5.2), (-s, 0, 0), (0, 0, 1), 3.7, 3.7, 'decal:roundel', round_=True)
        lip(body, 0, 2.6, 2.94, s, -6, 186, .12); lip(body, -18.4, 2.6, 2.94, s, -6, 186, .12)
        m = onto(body, f, -3.0, 7.7); tube('mstem', [m, m+Vector((.1, s*.7, .9))], .08, 'chrome', 6); lathe('mir', [(0, .28), (.45, .22), (.68, 0), (.6, -.08), (0, -.08)], tuple(m+Vector((.15, s*.95, 1.3))), 'chrome', 20, 'X')
        tube('wiper', [onto(cab, 'front', s*1.7-1.3, 9.25, .12), onto(cab, 'front', s*1.7+1.3, 9.75, .14)], .055, 'black', 5)
    sym(side)
    for P, z in (([(1.8, 6.7), (3.2, 6.0), (3.95, 3.4), (4.15, 0)], 3.65), ([(-21.9, 6.5), (-22.9, 6.05), (-23.55, 3.6), (-23.7, 0)], 3.85)): wrap('bump', P, [(-.1, z+.4), (.08, z+.36), (.22, z), (.08, z-.36), (-.1, z-.4)], 'chrome')
    for s in (1, -1): tube('whisk', [onto(body, 'front', s*.5, 5.3, .1), onto(body, 'front', s*2.6, 5.3, .04)], .08, 'chrome', 6)
    pane(body, 'front', [(-.65, 5.65), (.65, 5.65), (.6, 5.0), (0, 4.6), (-.6, 5.0)], 'metal', .15, 'chrome', .08, .12); pane(body, 'front', [(-.24, 5.55), (.24, 5.55), (.24, 5.0), (-.24, 5.0)], 'tail', .08, None, off=.2); seam(body, 'top', [(2.4, 0), (1.0, 0)], .07, 'chrome', .03); seam(cab, 'rear', [(-4.45, 9.2), (4.45, 9.2)], .13, 'chrome', .05)
    pane(cab, 'rear', [(-1.6, 4.4), (1.6, 4.4), (1.6, 6.2), (-1.6, 6.2)], 'black', .15, 'white', .06, .14); ball('platel', tuple(onto(cab, 'rear', 0, 6.5, .05)), (.4, 1.35, .36), 'chrome', 20); tube('knob', [onto(cab, 'rear', 0, 8.0, .15), onto(cab, 'rear', 0, 7.4, .2)], .1, 'chrome', 8)
    box('platef', (4.6, 0, 3.1), (.08, 3.2, .7), 'black', .02); tube('exh', [(-21, -2.6, 2.5), (-23.7, -2.6, 2.2)], .22, 'chrome', 10)
    decal(body, 'hoodn', (-.6, 0, 9), (0, 1, 0), (-1, 0, 0), 3.0, 3.0, 'decal:roundel', .1, round_=True)
    wheel('wf', 2.6, 1.4, 'cap')
    return dict(scale=1.5, wheels=[['wf', 0, 5.4, 2.6], ['wf', 0, -5.4, 2.6], ['wf', -18.4, 5.5, 2.6], ['wf', -18.4, -5.5, 2.6]])

# ---------- Škoda 130 RS (profile after the 110 R, widened fenders) ----------
def s130():
    BY = [-3.15+i*.7 for i in range(10)]; band = lambda y, k: any(abs(y-b*k) < .24*k for b in BY)
    col = lambda c: 'blue' if (.9 < c.x < 5.2 or -31.9 < c.x < -27.4) and c.z > 8 and band(c.y, 1) else 'paint'; roof = lambda c: 'blue' if -18 < c.x < -9.8 and c.z > 12 and band(c.y, 1.15) else 'paint'
    bend = lambda x, y: x - 1.2*(abs(y)/7.5)**3*sm((x-1)/5) + 1.0*(abs(y)/7)**3*sm((-28.8-x)/4)
    body = hull('body', [
        [(6.2, 0, 7.1), (6.0, 0, 7.75), (5, 0, 8.25), (3, 0, 8.65), (0, 0, 9.05), (-3.5, 0, 9.5), (-8, 0, 9.5), (-25, 0, 9.7), (-28.1, 0, 9.55), (-30.2, 0, 9.0), (-31.95, 0, 8.5), (-32.72, 0, 8.4)],
        [(6.2, 3.0, 7.1), (6.0, 3.1, 7.75), (5, 3.2, 8.25), (3, 3.3, 8.6), (0, 3.4, 9.0), (-3.5, 3.5, 9.45), (-25, 3.6, 9.7), (-28.1, 3.5, 9.5), (-30.2, 3.4, 8.95), (-31.95, 3.3, 8.45), (-32.72, 3.3, 8.35)],
        [(6.2, 5.2, 6.95), (6.0, 5.4, 7.6), (5, 5.5, 8.1), (3, 5.6, 8.5), (0, 5.8, 8.85), (-3.5, 5.9, 9.2), (-8, 6.0, 9.3), (-25, 6.1, 9.4), (-28.1, 6.0, 9.2), (-30.2, 5.8, 8.8), (-31.95, 5.5, 8.35), (-32.72, 5.4, 8.2)],
        [(6.2, 6.4, 6.7), (6.0, 6.6, 7.3), (5, 6.8, 7.75), (3, 7.0, 8.1), (0, 7.1, 8.4), (-3.5, 7.2, 8.65), (-8, 7.25, 8.85), (-20, 7.3, 8.95), (-26, 7.2, 8.85), (-28.1, 7.0, 8.7), (-30.2, 6.7, 8.4), (-31.95, 6.4, 8.0), (-32.72, 6.2, 7.8)],
        [(6.2, 7.0, 6.2), (6.0, 7.2, 6.6), (5, 7.45, 7.0), (3, 7.65, 7.3), (0, 7.75, 7.5), (-8, 7.85, 7.85), (-20, 7.9, 7.9), (-26, 7.8, 7.85), (-30.2, 7.3, 7.5), (-31.95, 6.9, 7.2), (-32.72, 6.7, 6.9)],
        [(6.2, 7.2, 5.4), (5, 7.75, 5.6), (0, 8.0, 5.7), (-8, 8.05, 5.75), (-20, 8.1, 5.75), (-26, 8.05, 5.75), (-30.2, 7.6, 5.75), (-32.72, 6.9, 5.8)],
        [(6.2, 7.1, 4.4), (5, 7.65, 4.2), (0, 7.95, 4.1), (-20, 8.05, 4.1), (-27.4, 7.9, 4.2), (-32.72, 6.8, 4.6)],
        [(6.2, 6.6, 3.4), (5, 7.2, 2.9), (0, 7.6, 2.6), (-20, 7.7, 2.6), (-27.4, 7.4, 3.1), (-32.72, 6.3, 3.8)],
        [(6.2, 4, 3.3), (0, 5, 2.5), (-20, 5, 2.4), (-32.72, 4, 3.7)], [(6.2, 0, 3.3), (0, 0, 2.5), (-20, 0, 2.4), (-32.72, 0, 3.7)]], 6.2, -32.72, col, bend=bend, nx=84); X = lambda x: ((x, 0, 0), (1, 0, 0)); Y = lambda k: [((0, (b+q)*k, 0), (0, 1, 0)) for b in BY for q in (-.24, .24)]; stripes(body, *[X(x) for x in (.9, 5.2, -31.9, -27.4)], *Y(1))
    arches(body, ((0, 2.95, 3.25), (-24, 2.95, 3.3)), 5.2)
    wd = pchip([(8.6, 7.15), (9.6, 6.9), (11, 6.35), (12.6, 5.6), (13.6, 5.0)]); taper = pchip([(-29.2, .76), (-25.7, .87), (-21.5, .97), (-18, 1), (0, 1)])
    cab = cabin('cabin', [(-2.5, 8.9), (-3.6, 9.55), (-5.6, 10.95), (-7.6, 12.3), (-8.8, 13.0), (-10.3, 13.4), (-13, 13.55), (-16, 13.45), (-18.5, 13.0), (-20.9, 12.15), (-23.4, 11.1), (-26.0, 10.0), (-29.2, 8.7)], lambda z, x: float(wd(z)[0]*taper(x)[0]), 8.4, .4, .95, roof, front=1.7, rear=1.2); stripes(cab, X(-18), X(-9.8), *Y(1.15))
    pane(cab, 'front', [(-5.95, 9.75), (5.95, 9.75), (4.75, 12.75), (-4.75, 12.75)], r=.8, rim='black', rr=.1); pane(cab, 'top', [(-19.6, -4.2), (-19.6, 4.2), (-26.1, 4.9), (-26.1, -4.9)], r=.9, rim='black', rr=.1)
    # Blue stripes on the bonnet, roof and tail
    pane(body, 'top', [(3.6, -2.35), (3.6, 2.35), (1.8, 2.35), (1.8, -2.35)], 'black', .15, None, off=.1); pane(body, 'top', [(-28.5, -2.3), (-28.5, 2.3), (-30.7, 2.3), (-30.7, -2.3)], 'black', .15, None, off=.1)
    def side(s):
        f = 'left' if s > 0 else 'right'
        pane(cab, f, [(-5.5, 9.55, .25), (-14.7, 9.5, .25), (-15.7, 12.45, .3), (-9.9, 12.5, .9)], rim='black', rr=.1); pane(cab, f, [(-15.5, 9.5, .25), (-21.2, 9.5, .7), (-22.3, 10.3, .5), (-21.0, 11.2, .9), (-18.6, 12.0, 1), (-16.4, 12.4, .3)], rim='black', rr=.1)
        for a, b in ((-4.7, -7.6), (-12.1, -16.4)):
            for i in range(8): z = 4.15+i*.52; pane(body, f, [(a, z), (b, z), (b, z+.42), (a, z+.42)], 'blue', .03, None, off=.06, name='str')
        decal(body, 'door', (-9.85, s*8.1, 6.0), (-s, 0, 0), (0, 0, 1), 3.7, 3.7, 'decal:roundel', round_=True)
        flare(body, 0, 2.95, 3.25, 4.5, s, 8.5, -3, 183, band='red'); flare(body, -24, 2.95, 3.3, 4.7, s, 8.7, -3, 183, band='red'); pane(body, f, [(-3.6, 2.75), (-20.3, 2.75), (-20.3, 3.5), (-3.6, 3.5)], 'red', .05, None, off=.05)
        pane(body, f, [(-27.3, 2.95), (-31.9, 3.75), (-31.9, 4.5), (-27.3, 3.7)], 'red', .05, None, off=.05)
        pane(body, f, [(-19.8, 7.3, .1), (-20.3, 7.2, .1), (-21.0, 8.45, .1), (-20.4, 8.5, .1)], 'black', .1, None); pane(cab, f, [(-22.9, 9.5), (-25.0, 9.3), (-24.8, 9.85), (-23.3, 10.35)], 'metal', .12, 'black', .05)
        seam(body, 'top', [(.9, s*3.15), (-2.6, s*3.15)], .12, 'blue', .02); seam(body, f, [(-7.6, 8.3), (-12.1, 8.3)], .09, 'blue', .02)
        seam(body, f, [(-3.9, 8.6), (-3.5, 6), (-3.7, 3.6)]); seam(body, f, [(-15.3, 8.8), (-14.8, 6), (-13.7, 2.8)]); h = [onto(body, f, x, 8.05) for x in (-13.1, -14.4)]; box('handle', tuple((h[0]+h[1])/2+Vector((0, s*.05, 0))), (1.4, .2, .4), 'black', .06)
        disc(body, 'front', s*5.6, 6.0, 1.12, 'lamp', 'chrome', .3, 28); pane(body, 'front', [(s*4.6, 4.55), (s*6.6, 4.55), (s*6.6, 4.15), (s*4.6, 4.15)], 'orange', .1, None); lampset((7.6, s*1.35, 6.75), .92, .0, 1.1, 'black'); lampset((7.5, s*4.1, 4.2), .82, .0, 1.0, 'black')
        for y, z in ((1.35, 5.75), (4.1, 4.9)): tube('lst', [(6.6, s*y, 5.3), (7.0, s*y, z+.1)], .12, 'black', 6)
        pane(body, 'rear', [(s*3.0, 7.3), (s*5.9, 7.2), (s*5.8, 6.2), (s*3.0, 6.2)], 'tail', .12, 'black', .07); pane(body, 'rear', [(s*4.9, 7.2), (s*5.85, 7.15), (s*5.75, 6.25), (s*4.9, 6.25)], 'amber', .1, None, off=.12)
        m = onto(cab, f, -5.0, 9.6); tube('mstem', [m, m+Vector((.1, s*.6, .2))], .14, 'black', 6); ball('mir', tuple(m+Vector((.3, s*1.05, .5))), (.75, .62, .55), 'orange', 18)
        tube('wiper', [onto(cab, 'front', s*2.3-1.7, 9.8, .12), onto(cab, 'front', s*2.3+1.6, 10.4, .15)], .06, 'black', 5)
    seam(body, 'front', [(-4.3, 7.0), (4.3, 7.0)], .05); sym(side); box('platef', (7.25, 0, 5.05), (.1, 3.9, .85), 'black', .03)
    F = [(3.6, 8.2), (5.4, 7.3), (6.5, 5.6), (6.8, 3), (6.9, 0)]; wrap('spoil', F, [(-1.0, 3.9), (-.2, 3.85), (.15, 3.1), (.3, 2.2), (-1.0, 2.2)], 'red'); tube('bar', [(6.4, 5.4, 5.3), (7.0, 4.4, 5.3), (7.0, -4.4, 5.3), (6.4, -5.4, 5.3)], .16, 'black', 8, 4)
    sheet('duck', 24, 4, lambda a, b: (-31.1-b*2.0+.9*abs(a*2-1)**3, (a*2-1)*6.2, 8.45+.75*b**1.6-1.0*abs(a*2-1)**2.4), 'paint', .2)
    pane(body, 'rear', [(-5.9, 6.05), (5.9, 6.05), (5.8, 5.2), (-5.8, 5.2)], 'metal', .1, None); box('plater', (-32.86, 0, 6.75), (.12, 4.2, .95), 'white', .03)
    for i in range(20): seam(body, 'rear', [(-5.6+i*.59, 5.25), (-5.6+i*.59, 6.0)], .07, 'black', .05)
    tube('exh', [(-32.9, 4.4, 3.9), (-32.9, -1.6, 3.9)], .72, 'metal', 18); tube('exh2', [(-32.9, 4.2, 3.8), (-33.4, 5.0, 3.6), (-34.1, 5.1, 3.4)], .32, 'chrome', 12, 5)
    decal(body, 'hoodn', (-1.2, 0, 10), (0, 1, 0), (-1, 0, 0), 3.0, 2.6, 'decal:roundel', .12, round_=True)
    wheel('wf', 2.95, 2.1, 'mini'); wheel('wr', 2.95, 2.6, 'mini')
    return dict(scale=1.25, wheels=[['wf', 0, 7.25, 2.95], ['wf', 0, -7.25, 2.95], ['wr', -24, 7.2, 2.95], ['wr', -24, -7.2, 2.95]])

# ---------- Lotus 72D: a black wedge with gold lines ----------
def l72():
    body = hull('body', [
        [(10.3, 0, 1.75), (9.4, 0, 2.15), (7, 0, 2.95), (4, 0, 3.75), (1, 0, 4.45), (-1.8, 0, 5.0), (-3.4, 0, 5.75), (-5.0, 0, 6.75), (-6.2, 0, 7.0), (-13, 0, 7.0), (-15.2, 0, 7.6), (-17.5, 0, 7.4)],
        [(10.3, 1.6, 1.75), (9.4, 1.7, 2.12), (4, 1.9, 3.7), (1, 2.0, 4.35), (-1.8, 2.0, 4.85), (-3.4, 1.9, 5.45), (-5.0, 1.9, 6.35), (-6.2, 2.0, 6.65), (-13, 2.2, 6.75), (-15.2, 1.8, 7.1), (-17.5, 1.7, 6.9)],
        [(10.3, 2.75, 1.7), (9.4, 2.9, 2.02), (4, 3.05, 3.45), (1, 3.1, 4.05), (-1.8, 3.1, 4.4), (-5.0, 2.95, 5.0), (-9, 3.1, 5.3), (-13, 3.2, 5.4), (-17.5, 3.0, 5.4)],
        [(10.3, 2.85, 1.5), (9.4, 3.0, 1.7), (4, 3.2, 2.7), (-1.8, 3.4, 3.6), (-5, 3.7, 4.3), (-10, 4.1, 4.5), (-17.5, 4.1, 4.5)],
        [(10.3, 2.8, 1.25), (4, 3.2, 1.6), (-1.8, 3.5, 1.9), (-5, 3.9, 2.3), (-10, 4.2, 2.4), (-17.5, 4.2, 2.4)],
        [(10.3, 2.5, 1.1), (4, 3.0, 1.0), (-1.8, 3.3, .95), (-17.5, 3.9, .95)], [(10.3, 0, 1.1), (4, 0, 1.0), (-17.5, 0, .9)]], 10.3, -17.5, nx=80)
    cut(body, cockpit(-6.4, -14.0, 1.95, ((3, .85), (6, 1), (9, 1.06))))
    for s in (1, -1): tube('lip', [(-6.2, 0, 7.05), (-6.9, s*1.25, 6.95), (-8.6, s*1.95, 6.8), (-11.8, s*2.05, 6.85), (-13.6, s*1.7, 7.05), (-13.95, 0, 7.15)], .11, 'gold', 8, 6)
    sheet('scr', 22, 4, lambda a, b: (-4.6-3.6*abs(a*2-1)**2-b*1.4, (a*2-1)*2.25*(1-.12*b), 6.35+b*1.35*(1-.45*abs(a*2-1))+.45*abs(a*2-1)), 'glass', .07)
    def side(s):
        f = 'left' if s > 0 else 'right'
        # Gold lines along the wedge
        seam(body, 'top', [(9.7, 0), (9.7, s*2.45), (4, s*2.75), (-1.6, s*2.75)], .07, 'gold', .02); seam(body, f, [(-2.6, 4.45), (-9, 4.95), (-17.2, 4.95)], .07, 'gold', .02); seam(body, f, [(-3.0, 1.5), (-10.4, 1.45)], .07, 'gold', .02)
        # Front wings with end caps
        sheet('fw', 10, 5, lambda a, b: (8.6-b*3.5-.35*a, s*(2.8+a*4.5), 2.05+b*.95-.1*math.sin(b*3.14)), 'paint', .22); sheet('fwg', 10, 2, lambda a, b: (5.35-b*.28-.35*a, s*(2.9+a*4.3), 3.02+b*.1), 'gold', .2); plate('fend', [(8.7, 1.8), (8.4, 2.6), (4.8, 3.7), (4.4, 2.4)], .18, 'paint', .05, 'Y', s*7.35)
        pane(body, 'top', [(2.8, s*.9), (2.6, s*1.7), (.9, s*1.8), (.9, s*1.0)], 'black', .15, 'gold', .06)
        # Side radiators: an opening at the front, a gold field with the number on the side
        R = []
        for x, w, t, lo in [(-9.6, 5.3, 4.5, 1.2), (-10.4, 6.6, 4.75, 1.0), (-12.5, 7.1, 4.85, .95), (-16.4, 7.1, 4.85, .95), (-17.8, 6.7, 4.7, 1.0)]: R.append([Vector((x, s*y, z)) for y, z in [(3.2, t+.25), ((3.2+w)/2, t+.15), (w-.3, t), (w, t-.4), (w, lo+.4), (w-.3, lo), (3.2, lo)]])
        po = loft('pod', R, 'paint', 2, endcrease=.8); plate('podm', [(s*3.9, 1.4), (s*3.9, 4.35), (s*5.0, 4.3), (s*5.1, 1.4)], .08, 'black', 0, 'X', -9.56); plate('podr', [(s*3.4, 1.3), (s*3.4, 4.5), (s*6.5, 4.4), (s*6.5, 1.3)], .08, 'black', 0, 'X', -17.86)
        pane(po, f, [(-12.4, 1.45), (-12.4, 4.35), (-17.0, 4.35), (-17.0, 1.45)], 'gold', .25, None, off=.05); decal(po, 'num', (-14.7, s*7.1, 2.95), (-s, 0, 0), (0, 0, 1), 3.0, 2.7, 'decal:num', .12)
        decal(body, 'nm', (-10.2, s*3.0, 5.95), (-s, 0, 0), (0, 0, 1), 5.4, 1.15, 'decal:name', .08, 12, 3)
        for z, a, b in ((1.7, 1.9, -2.6), (3.5, 1.5, -2.1)):
            for x in (a, b): tube('arm', [(x, s*2.8, z+.1), (0, s*6.3, z-.1)], .18, 'metal', 8, flat=.7)
        lathe('fdisc', [(1.2, -.1), (1.2, .1), (.5, .1), (.5, -.1)], (0, s*4.2, 2.75), 'metal', 24, 'Y', True); tube('fshaft', [(0, s*2.6, 2.75), (0, s*6.2, 2.75)], .2, 'metal', 8)
        for z, a, b in ((1.8, -22.0, -27.6), (4.4, -23.2, -27.4)):
            for x in (a, b): tube('rarm', [(x, s*1.6, z), (-25.4, s*5.6, z-.1)], .19, 'metal', 8)
        tube('shaft', [(-25.4, s*1.2, 3.3), (-25.4, s*5.6, 3.35)], .26, 'metal', 8); tube('spring', [(-24.2, s*1.7, 5.2), (-25.0, s*4.9, 2.4)], .34, 'gold', 10)
        for i in range(4): tube('header', [(-18.6-i*1.1, s*2.5, 4.4), (-19.2-i*1.0, s*4.0, 3.6), (-21.4-i*.6, s*3.7, 2.2), (-24.6, s*2.6, 2.4)], .27, 'chrome', 8, 5); lathe('trump', [(.3, 0), (.34, .5), (.5, .9)], (-18.4-i*1.15, s*.85, 6.6), 'chrome', 14, 'Z')
        tube('exh', [(-24.4, s*2.4, 2.4), (-28.0, s*1.5, 2.9), (-31.6, s*1.4, 3.1)], .42, 'chrome', 12, 5); lathe('tip', [(0, 0), (.32, 0)], (-31.63, s*1.4, 3.1), 'black', 12, 'X')
        ball('mir', (-6.6, s*2.75, 7.7), (.75, .6, .42), 'gold', 18); tube('mstay', [(-6.4, s*2.0, 6.8), (-6.55, s*2.55, 7.5)], .1, 'black', 6)
        tube('roll', [(-14.6, s*1.1, 6.6), (-14.8, s*1.0, 8.6), (-14.8, s*.55, 9.3), (-14.8, 0, 9.45)], .2, 'chrome', 10, 5); tube('stay', [(-14.8, s*.8, 8.9), (-18.0, s*1.2, 6.2)], .14, 'chrome', 8)
        plate('rplate', [(-26.8, 7.7), (-26.6, 9.3), (-28.0, 10.3), (-32.2, 10.7), (-33.6, 10.0), (-32.6, 8.1), (-29.6, 7.4)], .2, 'paint', .06, 'Y', s*5.6)
        seam(parts[-1]['o'], f, [(-27.0, 7.95), (-26.9, 9.2), (-28.1, 10.05), (-32.1, 10.45), (-33.2, 9.95), (-32.4, 8.35), (-29.6, 7.65), (-27.0, 7.95)], .06, 'gold', .03)
    sym(side)
    ball('rest', (-14.2, 0, 7.6), (.35, .8, .8), 'black', 18); driver(-11.2, 8.0, 'helmet', 1.1); headband(-11.2, 8.0, 1.1, .45, .72, 'white'); steering(-8.0, 6.4)
    decal(body, 'nosen', (6.6, 0, 3), (0, 1, 0), (-1, 0, 0), 3.7, 3.7, 'decal:roundel', .1, round_=True)
    # Engine and tall airbox
    box('engine', (-20.3, 0, 4.0), (5.4, 4.4, 3.2), 'metal', .35); box('cam', (-20.1, 1.75, 5.7), (4.8, 1.2, .9), 'black', .2); box('cam', (-20.1, -1.75, 5.7), (4.8, 1.2, .9), 'black', .2); box('gear', (-25.6, 0, 3.4), (5.4, 2.3, 2.5), 'metal', .4); box('oil', (-28.8, 0, 3.7), (1.4, 2.4, 1.9), 'black', .3)
    loft('airbox', [half(x, [(0, b), (w*.6, b), (w, b-.25), (w, a+.25), (w*.6, a), (0, a)]) for x, w, a, b in [(-14.7, 1.75, 9.75, 11.2), (-15.2, 1.85, 9.6, 11.45), (-17, 1.85, 9.4, 11.5), (-20.5, 1.7, 9.6, 11.45), (-22.2, 1.4, 10.2, 11.35)]], 'paint', 1, endcrease=.7); plate('airm', [(1.5, 9.95), (1.5, 11.0), (-1.5, 11.0), (-1.5, 9.95)], .1, 'black', 0, 'X', -14.66)
    loft('neck', [[Vector((-18.9+dx*k, dy*w, z)) for dx, dy in [(1, .6), (.6, 1), (-.6, 1), (-1, .6), (-1, -.6), (-.6, -1), (.6, -1), (1, -.6)]] for z, k, w in [(6.9, 2.6, 1.75), (7.6, 2.5, 1.7), (8.5, 1.8, 1.3), (9.3, 2.1, 1.5), (10.4, 2.3, 1.6)]], 'paint', 1)
    for s in (1, -1): seam(parts[-2]['o'] if False else [p for p in parts if p['o'].name.startswith('airbox')][0]['o'], 'left' if s > 0 else 'right', [(-15.3, 11.1), (-21.8, 11.1)], .06, 'gold', .03)
    # Three-plane rear wing
    sheet('rw', 20, 6, lambda a, b: (-27.2-b*4.0, (a*2-1)*5.55, 8.5+b*.75-.3*math.sin(b*3.14)), 'paint', .28); sheet('rw2', 20, 4, lambda a, b: (-31.2-b*2.0, (a*2-1)*5.55, 9.35+b*.95), 'paint', .2); sheet('rwg', 20, 1, lambda a, b: (-33.15-b*.2, (a*2-1)*5.55, 10.28+b*.08), 'gold', .22)
    tube('post', [(-28.6, 0, 4.2), (-29.4, 0, 6.4), (-29.8, 0, 8.4)], .45, 'black', 10, 5, flat=.6); box('rain', (-29.6, 0, 4.2), (.3, 1.2, .7), 'tail', .1)
    F = [(-3, 3.2), (-9.6, 4.2), (-10.6, 6.6), (-17.6, 6.7), (-18.2, 3.0), (-27.5, 2.0)]; plate('floor', F + [(x, -y) for x, y in reversed(F)], .24, 'black', .05, 'Z', .85)
    wheel('wf', 2.75, 2.7, 'step'); wheel('wr', 3.35, 4.3, 'step')
    return dict(scale=1.22, wheels=[['wf', 0, 7.4, 2.75], ['wf', 0, -7.4, 2.75], ['wr', -25.4, 7.6, 3.35], ['wr', -25.4, -7.6, 3.35]])

# ---------- Renault R25 (2005) ----------
def r25():
    # Yellow nose and flanks, a light blue field on top, navy tip and keel; the engine cover is blue with a yellow band
    keel = (2.35, -.06)
    def col(c):
        if c.x > 7.6: return 'navy'
        return 'navy' if c.x < -3.5 and c.z < keel[0]+keel[1]*c.x else 'yellow'
    body = hull('body', [
        [(10.5, 0, 2.95), (10.1, 0, 3.3), (8.5, 0, 3.75), (5, 0, 4.5), (1, 0, 5.3), (-3, 0, 5.95), (-7, 0, 6.35), (-9.6, 0, 6.45), (-15.4, 0, 6.5), (-21, 0, 4.9)],
        [(10.5, .45, 2.9), (10.1, .7, 3.2), (8.5, 1.0, 3.62), (5, 1.3, 4.38), (1, 1.6, 5.18), (-3, 1.95, 5.85), (-7, 2.3, 6.25), (-9.6, 2.5, 6.4), (-15.4, 2.45, 6.45), (-18, 1.9, 5.9), (-21, 1.1, 4.8)],
        [(10.5, .6, 2.75), (10.1, .95, 2.9), (8.5, 1.3, 3.2), (5, 1.6, 3.95), (1, 1.95, 4.75), (-3, 2.35, 5.4), (-7, 2.75, 5.85), (-9.6, 3.0, 5.95), (-15.4, 3.0, 5.95), (-18, 2.45, 5.35), (-21, 1.6, 4.4)],
        [(10.5, .55, 2.6), (10.1, .85, 2.55), (8.5, 1.2, 2.65), (5, 1.5, 3.0), (1, 1.85, 3.15), (-3, 2.25, 2.95), (-7, 2.7, 2.5), (-9.6, 3.1, 2.2), (-15.4, 3.2, 2.0), (-21, 2.0, 2.0)],
        [(10.5, .35, 2.5), (10.1, .6, 2.38), (8.5, .9, 2.42), (5, 1.1, 2.65), (1, 1.3, 2.6), (-3, 1.5, 2.05), (-7, 1.9, 1.3), (-9.6, 2.6, .95), (-15.4, 3.0, .9), (-21, 1.8, 1.0)],
        [(10.5, 0, 2.48), (10.1, 0, 2.34), (8.5, 0, 2.38), (5, 0, 2.6), (1, 0, 2.5), (-3, 0, 1.9), (-7, 0, 1.15), (-9.6, 0, .9), (-21, 0, .9)]], 10.5, -21, col, 90)
    stripes(body, ((7.6, 0, 0), (1, 0, 0)), ((-3.5, 0, 0), (1, 0, 0)), ((0, 0, keel[0]), (-keel[1], 0, 1)))
    pane(body, 'top', [(2.6, .75), (2.6, -.75), (-9.0, -2.15), (-9.0, 2.15)], 'paint', .6, 'navy', .13, .05, 'topf', 3)
    cut(body, cockpit(-9.3, -15.6, 2.05, ((3, .85), (5.8, 1), (9, 1.05))))
    for s in (1, -1): tube('lip', [(-9.2, 0, 6.5), (-9.8, s*1.3, 6.5), (-11.4, s*2.05, 6.5), (-13.8, s*2.15, 6.6), (-15.4, s*1.7, 6.75)], .15, 'paint', 8, 6)
    decal(body, 'nosen', (4.6, 0, 5), (0, -1, 0), (1, 0, 0), 1.9, 1.9, 'decal:num', .07)
    # Engine cover: a tall narrow intake behind the head, a slim spine falling to the gearbox
    lo, hi = (3.75, -.035), (5.55, -.005)
    def cov(c): return 'yellow' if lo[0]+lo[1]*(c.x+16) < c.z < hi[0]+hi[1]*(c.x+16)+.055*(c.x+16)+.0 and c.x < -15.2 else 'paint'
    cover = hull('cover', [
        [(-15.3, 0, 9.2), (-15.9, 0, 9.45), (-17.2, 0, 9.35), (-19.5, 0, 8.75), (-22.5, 0, 7.75), (-26, 0, 6.45), (-29, 0, 5.4), (-31.2, 0, 4.75)],
        [(-15.3, .55, 9.05), (-15.9, .65, 9.25), (-17.2, .6, 9.1), (-19.5, .42, 8.45), (-22.5, .3, 7.4), (-26, .28, 6.1), (-29, .3, 5.1), (-31.2, .3, 4.5)],
        [(-15.3, .85, 8.4), (-15.9, .95, 8.4), (-17.2, .95, 8.1), (-19.5, .85, 7.3), (-22.5, .7, 6.4), (-26, .6, 5.4), (-29, .55, 4.6), (-31.2, .5, 4.1)],
        [(-15.3, .95, 7.2), (-15.9, 1.15, 7.1), (-17.2, 1.45, 6.7), (-19.5, 1.5, 6.1), (-22.5, 1.35, 5.45), (-26, 1.1, 4.75), (-29, .85, 4.15), (-31.2, .65, 3.75)],
        [(-15.3, 1.7, 6.0), (-15.9, 2.1, 5.9), (-17.2, 2.5, 5.65), (-19.5, 2.55, 5.25), (-22.5, 2.3, 4.75), (-26, 1.75, 4.2), (-29, 1.2, 3.75), (-31.2, .8, 3.45)],
        [(-15.3, 2.6, 3.6), (-17.2, 3.0, 3.4), (-19.5, 3.0, 3.2), (-22.5, 2.6, 3.0), (-26, 1.9, 2.8), (-29, 1.3, 2.7), (-31.2, .8, 2.7)],
        [(-15.3, 0, 3.0), (-22.5, 0, 2.6), (-31.2, 0, 2.6)]], -15.3, -31.2, cov, 64)
    stripes(cover, ((0, 0, lo[0]+lo[1]*16), (-lo[1], 0, 1)), ((0, 0, hi[0]+(hi[1]+.055)*16), (-(hi[1]+.055), 0, 1)))
    lathe('airin', [(0, 0), (.62, 0)], (-15.27, 0, 8.55), 'black', 20, 'X'); tube('airlip', [(-15.28, .7*math.cos(a*math.pi/8), 8.5+.78*math.sin(a*math.pi/8)) for a in range(16)], .14, 'paint', 8, closed=True)
    box('tcamp', (-16.3, 0, 9.6), (.55, .35, .5), 'black', .06); box('tcam', (-16.2, 0, 9.9), (.95, 2.5, .28), 'navy', .1)
    ball('rest', (-15.0, 0, 7.0), (.8, 1.5, .75), 'navy', 16)
    def side(s):
        f = 'left' if s > 0 else 'right'
        for z0, z1, off in ((lo, None, .02), (hi, .055, .02)): seam(cover, f, [(x, z0[0]+(z0[1]+(z1 or 0))*(x+16)) for x in (-16.3, -19, -22, -25)], .075, 'navy', off)
        # Sidepods: a tall rounded intake, a deep undercut, the top falls away to the rear
        R = []
        for x, w, t, b, u in [(-9.7, 6.5, 5.55, 2.2, .5), (-10.5, 6.95, 5.8, 1.9, .75), (-13, 7.15, 5.8, 1.5, 1.1), (-16.5, 7.05, 5.55, 1.2, 1.2), (-20, 6.5, 5.0, 1.0, 1.1), (-23, 5.3, 4.3, 1.0, .9), (-26, 3.7, 3.6, 1.1, .6), (-28.5, 2.4, 3.1, 1.4, .3)]:
            i = min(2.7, w-1.2); R.append([Vector((x, s*y, z)) for y, z in [(i, t+.1), ((i+w)/2, t+.08), (w-.6, t-.1), (w, t-.75), (w-.1, (t+b)/2-.1), (w-u, b+.3), (w-u-.5, b), (i, b)]])
        po = loft('pod', R, lambda c: 'navy' if c.z < 1.75 else 'paint', 2, endcrease=.75); stripes(po, ((0, 0, 1.75), (0, 0, 1)))
        plate('mouth', [(s*y, z) for y, z in [(3.5, 2.7), (3.4, 5.0), (5.6, 5.1), (6.1, 4.7), (6.1, 3.4), (5.5, 2.7)]], .08, 'black', .03, 'X', -9.72)
        for k in range(6): box('gill', (-16.6-k*.85, s*(5.35-k*.08), 5.52-k*.17), (.2, 1.5, .22), 'black', .03, (0, .15, s*.25))
        # Chimney with a winglet, and the flip-up ahead of the rear wheel
        loft('chimney', [[Vector((-14.9-dx*1.25*k-h*.45, s*(5.9+dy*.42), 5.3+h)) for dx, dy in [(-.9, 0), (-.5, .8), (.4, .9), (1, 0), (.4, -.9), (-.5, -.8)]] for h, k in [(0, 1.15), (.8, 1), (1.45, .9)]], 'paint', 1, endcrease=.8)
        plate('chim', [(-15.9+.95*math.cos(a*math.pi/6), s*5.9+.28*math.sin(a*math.pi/6)) for a in range(12)], .05, 'black', 0, 'Z', 6.77)
        sheet('wlet', 8, 4, lambda a, b: (-14.9-b*1.7, s*(6.2+a*1.35), 6.3+.35*b+.15*a), 'paint', .13); plate('wlete', [(-14.7, 5.6), (-14.8, 6.5), (-16.8, 7.0), (-16.9, 5.9)], .12, 'paint', .03, 'Y', s*7.58)
        sheet('flip', 12, 8, lambda a, b: (-20.4-a*5.0, s*(3.9+b*(3.35-.25*a)), 4.35-.55*a*(1-b)+2.3*sm(a)*(.3+.7*b)-.2*(1-b)), 'paint', .16)
        plate('flipe', [(-20.6, 3.3), (-20.8, 4.7), (-23.2, 6.0), (-25.6, 6.95), (-25.8, 5.4), (-24.4, 3.9), (-22.6, 3.0)], .14, 'paint', .05, 'Y', s*7.15)
        # Bargeboards and the navy turning vane in front of the sidepods
        sheet('barge', 12, 5, lambda a, b: (-4.2-a*5.6, s*(2.7+2.5*a**1.4+.25*b), 1.0+b*(1.5+1.5*math.sin(min(1, a*1.3)*1.57)*(1-.45*a))), 'navy', .13)
        tube('mstay', [(-8.9, s*2.5, 6.2), (-8.95, s*3.4, 6.75)], .09, 'navy', 6); box('mirror', (-8.9, s*3.95, 6.95), (.65, 1.5, .62), 'navy', .18); box('mirrorg', (-9.25, s*3.95, 6.95), (.06, 1.2, .42), 'chrome', .02)
        # Front suspension high on the nose, rear suspension around the gearbox
        for z, zi, a, b in ((1.9, 2.7, 2.7, -3.4), (4.35, 4.75, 2.1, -3.2)):
            for x in (a, b): tube('arm', [(x, s*1.7, zi), (0, s*6.2, z)], .17, 'black', 8, flat=.5)
        tube('rod', [(-.7, s*1.8, 4.9), (0, s*6.1, 2.1)], .14, 'black', 6); tube('track', [(1.6, s*1.7, 4.4), (1.0, s*6.1, 4.1)], .14, 'black', 6)
        lathe('brake', [(0, 0), (1.5, 0), (1.5, .9), (0, .9)], (0, s*5.75, 3.3), 'black', 18, 'Y', flip=s)
        for z, a, b in ((1.9, -26.6, -33.2), (4.5, -27.8, -32.8)):
            for x in (a, b): tube('rarm', [(x, s*.9, z+.1), (-31, s*5.6, z)], .18, 'black', 8, flat=.55)
        tube('shaft', [(-31, s*.8, 3.35), (-31, s*5.6, 3.35)], .24, 'metal', 8)
        # Front wing: endplates with an outswept foot, flaps, pylons that carry the nose
        sheet('endp', 12, 6, lambda a, b: (10.1-a*5.0, s*(6.95+.55*(1-b)**3*(.3+.7*a)), .75+b*(.95+1.75*sm(a*1.5))), 'navy', .15)
        sheet('flap', 18, 5, lambda a, b: (7.95-b*2.55-.35*a, s*(1.35+a*5.55), 1.95+.2*sm(a*2)+b*(.95+.45*sm((a-.15)*2))-.12*math.sin(b*3.14)), 'paint', .15)
        sheet('step', 10, 4, lambda a, b: (9.2-b*2.9, s*(4.55+a*2.4), 2.3+.15*a+b*.95), 'navy', .13); plate('stepe', [(9.3, 1.6), (9.2, 2.45), (6.3, 3.35), (6.3, 2.5)], .1, 'navy', .02, 'Y', s*4.55)
        sheet('pylon', 6, 8, lambda a, b: (9.7-a*2.6-.25*(1-b), s*(.8+.5*(1-b)**2), 1.15+b*1.75), 'navy', .2)
        # Rear wing: deep navy endplates
        plate('rplate', [(-31.7, 5.0), (-31.6, 8.6), (-32.0, 9.3), (-36.9, 9.5), (-37.1, 9.1), (-37.0, 2.5), (-34.9, 1.5), (-33.9, 1.5), (-33.7, 3.9)], .2, 'navy', .05, 'Y', s*5.0)
        tube('exh', [(-21.0, s*2.3, 4.7), (-21.9, s*2.35, 5.35), (-22.8, s*2.35, 5.55)], .46, 'metal', 12, 5); lathe('tip', [(0, 0), (.36, 0)], (-22.84, s*2.35, 5.56), 'black', 12, 'X')
    sym(side)
    # Front wing: the middle hangs lower than the sides, a spoon between the pylons
    low = lambda q: .78+.62*sm((abs(q)*7-1.6)/2.6)-.12*sm((abs(q)*7-5.2)/1.8)
    sheet('fw', 44, 6, lambda a, b: (10.5-.9*abs(a*2-1)**2-b*3.0, (a*2-1)*6.95, low(a*2-1)+b*.5-.16*math.sin(b*3.14)), 'navy', .2)
    sheet('rw1', 20, 6, lambda a, b: (-32.0-b*3.1, (a*2-1)*4.92, 8.0+b*.75-.3*math.sin(b*3.14)), 'navy', .24); sheet('rw2', 20, 5, lambda a, b: (-34.9-b*2.0, (a*2-1)*4.92, 8.6+b*.85-.1*math.sin(b*3.14)), 'navy', .18)
    sheet('beam', 14, 4, lambda a, b: (-33.9-b*2.0, (a*2-1)*4.92, 4.0+b*.65), 'navy', .18)
    F = [(-6.6, 2.0), (-9.0, 5.6), (-10.2, 6.9), (-20, 6.9), (-25.6, 5.4), (-27.2, 4.9), (-33.5, 4.7)]; plate('floor', F + [(x, -y) for x, y in reversed(F)], .28, 'black', .06, 'Z', .62)
    sheet('diff', 8, 6, lambda a, b: (-29.5-a*5.2, (b*2-1)*4.6, .75+2.1*a**1.5), 'black', .14)
    for y in (-4.6, -2.2, 2.2, 4.6): plate('fence', [(-29.5, .6), (-34.7, .6), (-34.7, 2.85), (-32, 1.5)], .12, 'black', 0, 'Y', y)
    box('gear', (-31.4, 0, 3.3), (4.4, 1.7, 1.9), 'black', .35); box('crash', (-34.4, 0, 3.5), (2.4, .9, 1.0), 'black', .25); box('rain', (-35.7, 0, 3.5), (.3, .8, 1.0), 'tail', .08)
    for y in (.5, -.5): tube('post', [(-33.6, y, 4.2), (-33.9, y, 8.3)], .15, 'black', 8, flat=1.6)
    # Light blue helmet with a yellow and a red band
    driver(-13.1, 7.2, 'helmet', 1.02); headband(-13.1, 7.2, 1.02, .5, .74, 'yellow'); headband(-13.1, 7.2, 1.02, -.62, -.36, 'red'); steering(-10.5, 6.0, .8)
    wheel('wf', 3.3, 3.0, 'five'); wheel('wr', 3.3, 3.75, 'five')
    return dict(scale=1.17, wheels=[['wf', 0, 7.5, 3.3], ['wf', 0, -7.5, 3.3], ['wr', -31, 7.15, 3.3], ['wr', -31, -7.15, 3.3]])

# ---------- Ferrari F40 ----------
def f40():
    bend = lambda x, y: x - 1.9*(abs(y)/8.5)**2.6*sm((x-2)/6) + .7*(abs(y)/9)**3*sm((-29-x)/4)
    body = hull('body', [
        [(9.4, 0, 3.9), (9.0, 0, 4.35), (7, 0, 5.2), (4.5, 0, 6.2), (2, 0, 7.05), (0, 0, 7.6), (-2, 0, 8.0), (-6, 0, 8.1), (-20, 0, 8.5), (-26, 0, 8.7), (-30, 0, 8.6), (-32.4, 0, 8.45), (-33.0, 0, 8.1)],
        [(9.4, 3.4, 3.9), (9.0, 3.5, 4.35), (7, 3.8, 5.2), (4.5, 4.1, 6.2), (2, 4.4, 7.05), (0, 4.7, 7.6), (-2, 5.0, 7.95), (-20, 5.2, 8.5), (-26, 5.2, 8.7), (-32.4, 5.2, 8.45), (-33.0, 5.1, 8.1)],
        [(9.4, 6.2, 3.85), (9.0, 6.4, 4.3), (7, 6.7, 5.3), (4.5, 6.9, 6.5), (2, 7.0, 7.45), (0, 7.1, 7.95), (-2, 7.15, 8.1), (-6, 7.2, 7.95), (-14, 7.4, 8.0), (-20, 7.6, 8.55), (-26, 7.8, 8.75), (-32.4, 7.8, 8.45), (-33.0, 7.7, 8.1)],
        [(9.4, 7.4, 3.75), (9.0, 7.6, 4.05), (7, 8.0, 4.85), (4.5, 8.3, 5.95), (2, 8.4, 6.85), (0, 8.45, 7.25), (-2, 8.45, 7.4), (-6, 8.4, 7.4), (-14, 8.7, 7.5), (-20, 9.0, 7.85), (-26, 9.25, 8.0), (-32.4, 9.1, 7.8), (-33.0, 9.0, 7.5)],
        [(9.4, 7.9, 3.55), (9.0, 8.1, 3.7), (7, 8.65, 4.1), (4.5, 9.0, 4.75), (2, 9.2, 5.3), (0, 9.25, 5.5), (-6, 8.95, 5.7), (-14, 9.15, 5.9), (-20, 9.55, 6.1), (-26, 9.75, 6.2), (-32.4, 9.45, 6.2), (-33.0, 9.3, 6.1)],
        [(9.4, 7.9, 3.1), (7, 8.65, 3.2), (4.5, 9.0, 3.4), (0, 9.25, 3.7), (-6, 8.95, 3.9), (-14, 9.15, 3.9), (-20, 9.55, 4.0), (-26, 9.75, 4.1), (-33.0, 9.3, 4.2)],
        [(9.4, 7.5, 1.9), (7, 8.4, 1.7), (4.5, 8.8, 1.6), (0, 9.0, 1.4), (-14, 8.9, 1.3), (-20, 9.2, 1.4), (-26, 9.4, 1.8), (-33.0, 8.9, 2.3)],
        [(9.4, 4, 1.8), (0, 5, 1.3), (-20, 5, 1.2), (-26, 5, 1.6), (-33.0, 5, 2.3)], [(9.4, 0, 1.8), (0, 0, 1.3), (-20, 0, 1.2), (-26, 0, 1.6), (-33.0, 0, 2.3)]], 9.4, -33.0, bend=bend, nx=84)
    arches(body, ((0, 3.15, 3.45), (-24.5, 3.3, 3.65)), 5.8)
    wd = pchip([(7, 7.3), (8, 7.0), (9.2, 6.2), (10.4, 5.3), (11.3, 4.6)]); taper = pchip([(-30, .8), (-26, .87), (-20, .96), (-16, 1), (0, 1)])
    cab = cabin('cabin', [(-1.0, 7.4), (-2.2, 8.05), (-4.2, 9.1), (-6.4, 10.2), (-8.2, 10.95), (-9.6, 11.22), (-12, 11.3), (-14.5, 11.15), (-17, 10.75), (-20, 10.15), (-23, 9.55), (-26, 8.95), (-29.5, 8.3)], lambda z, x: float(wd(z)[0]*taper(x)[0]), 7.0, .22, .6, front=1.9, rear=.8)
    pane(cab, 'front', [(-5.9, 8.25), (5.9, 8.25), (4.35, 10.8), (-4.35, 10.8)], r=.5, rim='black')
    # Clear rear cover with slots, the engine under it
    pane(cab, 'top', [(-17.0, -3.7), (-17.0, 3.7), (-24.0, 5.0), (-27.0, 4.1), (-27.0, -4.1), (-24.0, -5.0)], 'window', 1.2, 'black', .1)
    def side(s):
        f = 'left' if s > 0 else 'right'
        for i in range(4): pane(cab, 'top', [(-18.1-i*1.7, s*.7), (-18.1-i*1.7, s*(3.0+i*.2)), (-18.8-i*1.7, s*(3.1+i*.2)), (-18.8-i*1.7, s*.7)], 'black', .15, 'white', .06, .1)
        pane(cab, f, [(-4.9, 8.2, .15), (-14.2, 8.45, .2), (-14.2, 10.35, .25), (-9.2, 10.5, .8)], rim='black', rr=.1, off=.1); pane(cab, f, [(-15.0, 8.5, .2), (-19.4, 8.85, .5), (-17.2, 9.75, .6), (-15.0, 10.25, .3)], rim='black', rr=.1, off=.1)
        # Side intakes: at the top behind the door and at the bottom ahead of the rear wheel
        pane(body, f, [(-14.4, 5.5, .2), (-17.3, 5.6, .2), (-17.3, 7.35, .2), (-14.4, 7.2, .8)], 'black', .2, 'paint', .08); pane(body, f, [(-15.4, 2.4, .2), (-18.8, 2.3, .2), (-18.8, 3.7, .2), (-17.4, 3.6, .3)], 'black', .2, 'paint', .07)
        seam(body, f, [(3.55, 4.2), (6.2, 3.75)], .1, 'black', .02); seam(body, f, [(-3.6, 4.2), (-20.6, 4.35)], .1, 'black', .02); seam(body, f, [(-28.3, 4.5), (-32.3, 4.5)], .14, 'black', .03)
        seam(body, f, [(-4.2, 7.6), (-4.5, 5), (-4.5, 2.2)]); seam(body, f, [(-4.5, 2.2), (-13.6, 2.2)]); seam(body, f, [(-13.6, 2.2), (-15.2, 3.6), (-15.7, 5.4)]); seam(body, f, [(-19.8, 8.0), (-21.4, 6.4)])
        pane(body, f, [(-3.45, 3.0), (-3.95, 3.0), (-3.95, 5.6), (-3.45, 5.6)], 'black', .1, None)
        for i in range(4): pane(body, f, [(-29.4-i*.62, 5.5), (-29.72-i*.62, 5.5), (-29.78-i*.62, 7.1), (-29.46-i*.62, 7.1)], 'black', .08, None)
        # Lights in the bonnet behind a cover, pop-up lamps, indicators
        pane(body, 'top', [(8.3, s*4.7), (6.9, s*7.3), (4.9, s*7.55), (6.1, s*4.6)], 'dark', .3, 'black', .07); pane(body, 'top', [(7.7, s*5.0), (6.9, s*6.6), (6.1, s*6.6), (6.7, s*4.95)], 'lamp', .2, None, off=.11)
        pane(body, f, [(5.4, 3.55), (3.8, 3.75), (3.8, 4.0), (5.4, 3.85)], 'amber', .08, None, off=.1); seam(body, 'top', [(4.3, s*4.7), (4.3, s*7.0), (2.1, s*7.1), (2.1, s*4.5), (4.3, s*4.7)])
        pane(body, 'top', [(.5, s*2.3), (.5, s*3.3), (-.3, s*3.0)], 'black', .1, None, off=.08)
        pane(body, 'front', [(s*5.0, 2.2), (s*7.0, 2.25), (s*7.0, 3.05), (s*5.0, 3.1)], 'black', .25, 'paint', .08)
        for y, m in ((5.9, 'tail'), (7.55, 'amber')): disc(body, 'rear', s*y, 6.65, .78, m, 'black', .2)
        disc(body, 'rear', s*7.55, 6.65, .3, 'white', None, .26); pane(body, 'rear', [(s*6.6, 3.0), (s*8.0, 3.0), (s*8.0, 3.7), (s*6.6, 3.7)], 'tail', .1, 'black', .06)
        # The full-width wing grows out of the fenders
        loft('fin', [[Vector((x0+(x1-x0)*a, s*y, z)) for a, y in [(0, yo-.15), (0, yi+.1), (.5, yi), (1, yi+.12), (1, yo-.2), (.5, yo)]] for z, x0, x1, yi, yo in [(7.4, -27.6, -32.9, 8.2, 9.15), (8.5, -28.2, -32.9, 8.0, 8.95), (9.8, -29.0, -32.9, 7.85, 8.7), (11.0, -29.3, -32.8, 7.75, 8.5), (11.35, -29.5, -32.7, 7.8, 8.3)]], 'paint', 1, endcrease=.5)
        m = onto(cab, f, -5.3, 8.2); tube('mstem', [m, m+Vector((.1, s*.7, .25))], .2, 'paint', 8); ball('mir', tuple(m+Vector((.1, s*1.25, .5))), (.8, .75, .55), 'paint', 18)
        decal(body, 'door', (-9.3, s*9.1, 5.6), (-s, 0, 0), (0, 0, 1), 3.1, 3.1, 'decal:roundel', round_=True); lip(body, 0, 3.15, 3.5, s, -14, 194, .09); lip(body, -24.5, 3.3, 3.7, s, -14, 194, .09)
        tube('wiper', [onto(cab, 'front', .3, 8.35, .1), onto(cab, 'front', -3.0, 8.9, .1)], .06, 'black', 5) if s > 0 else None
    # Black tail panel and the front radiator opening
    pane(body, 'rear', [(-8.6, 5.4), (8.6, 5.4), (8.5, 7.85), (-8.5, 7.85)], 'black', .5, 'paint', .1, .03); pane(body, 'front', [(-4.2, 2.3), (4.2, 2.3), (4.4, 3.15), (-4.4, 3.15)], 'black', .35, 'paint', .08); sym(side)
    seam(body, 'rear', [(-9.0, 4.7), (9.0, 4.7)], .12, 'black', .03)
    sheet('wing', 26, 5, lambda a, b: (-29.7-b*2.9, (a*2-1)*8.1, 11.05+b*.12+.18*math.sin(b*3.14)), 'paint', .3)
    F = [(4.6, 9.0), (6.4, 8.5), (8.3, 6.6), (9.3, 3.4), (9.5, 0)]; wrap('lipf', F, [(-1.0, 1.95), (-.05, 1.9), (.15, 1.6), (.1, 1.35), (-1.0, 1.35)], 'black'); wrap('line', [(6.6, 8.75), (8.2, 7.4), (9.2, 4.0), (9.42, 0)], [(-.2, 3.62), (.04, 3.58), (.04, 3.4), (-.2, 3.36)], 'black', 5)
    box('exhb', (-32.6, 0, 3.0), (1.1, 3.0, 1.0), 'black', .3); [lathe('tip', [(0, -.04), (.22, -.04), (.33, 0), (.33, .5)], (-33.25, y, 3.0), 'chrome', 16, 'X') for y in (-.85, 0, .85)]
    box('platef', (-33.05, 0, 6.6), (.12, 3.4, 1.0), 'dark', .04); decal(body, 'hood', (4.0, 0, 7), (0, 1, 0), (-1, 0, 0), 3.4, 3.4, 'decal:roundel', round_=True)
    wheel('wf', 3.15, 2.4, 'five'); wheel('wr', 3.3, 3.4, 'five')
    return dict(scale=1.22, wheels=[['wf', 0, 7.85, 3.15], ['wf', 0, -7.85, 3.15], ['wr', -24.5, 7.95, 3.3], ['wr', -24.5, -7.95, 3.3]])

# ---------- colours: [hex, class], l = lacquer, m = matt, k = metal, s = glass, e = glowing ----------
BASE = dict(seat=['#8e1b1b', 'm'], black=['#15181d', 'm'], dark=['#20242b', 'l'], rubber=['#1b1c1f', 'm'], chrome=['#e4e9ee', 'k'], metal=['#8b939c', 'k'], white=['#f6f4ea', 'l'], rim=['#d5d9de', 'k'], glass=['#d6ecff', 's'], clearrim=['#e8f4ff', 'l'], window=['#1a2733', 'g'],
            visor=['#11151b', 'g'], helmet=['#f6f4ea', 'l'], suit=['#eceae0', 'm'], tail=['#e01020', 'e'], lamp=['#fff6d8', 'e'], amber=['#ff9a1a', 'l'], accent=['#ffd21a', 'l'], mark=['#ffd21a', 'm'], cover=['#17191e', 'l'], paint=['#cc0000', 'l'])
CARS = [
    ('ferrari', 'Ferrari F1', lambda: formule('ferrari'), dict(paint=['#d40a14', 'l'], helmet=['#f4f4f4', 'l'], suit=['#b80c14', 'm'], accent=['#ffd21a', 'l'], mark=['#e8112d', 'm']), dict(num='16', name='FERRARI', ink='#ffffff')),
    ('mclaren', 'McLaren F1', lambda: formule('mclaren'), dict(paint=['#ff7a00', 'l'], helmet=['#ffe11a', 'l'], suit=['#1c1f26', 'm'], accent=['#ff7a00', 'l'], mark=['#ffd21a', 'm']), dict(num='81', name='McLAREN', ink='#14171c')),
    ('mp44', 'McLaren MP4/4', mp44, dict(paint=['#e8301a', 'l'], white=['#f5f5f1', 'l'], rim=['#3b3f45', 'k'], helmet=['#ffd800', 'l'], green=['#0b8f4a', 'l'], blue=['#1746a8', 'l'], suit=['#c9201a', 'm']), dict(num='12', name='SENNA', ink='#ffffff')),
    ('t312', 'Ferrari 312T2', t312, dict(paint=['#cf1016', 'l'], helmet=['#d8121a', 'l'], green=['#0b8f4a', 'l'], alu=['#cfd4d9', 'k'], suit=['#c4141a', 'm']), dict(num='1', name='LAUDA', ink='#14171c')),
    ('mini', 'Mini Cooper', mini, dict(paint=['#0c4a2b', 'l']), dict(num='37', name='COOPER', ink='#ffffff')),
    ('tyrrell', 'Tyrrell', tyrrell, dict(paint=['#0b7fd0', 'l'], helmet=['#ffc62b', 'l']), dict(num='17', name='TYRRELL', ink='#14171c', numink='#d0142c')),
    ('p34', 'Tyrrell P34', p34, dict(paint=['#12409f', 'l'], accent=['#ffd21a', 'l'], helmet=['#f4f4f4', 'l'], suit=['#e9edf2', 'm']), dict(num='3', name='P34', ink='#ffffff')),
    ('lotus', 'Lotus-Climax', lotus, dict(paint=['#0d4a2a', 'l'], accent=['#ffd21a', 'l'], rim=['#f2c21b', 'l'], helmet=['#1b2a57', 'l'], suit=['#dfe8f2', 'm']), dict(num='6', name='LOTUS', ink='#ffd21a')),
    ('m8', 'McLaren M8', m8, dict(paint=['#6db4ea', 'l'], rim=['#f1eedf', 'l'], helmet=['#8c929b', 'k']), dict(num='4', name='McLAREN', ink='#1d3f8f')),
    ('shadow', 'Shadow DN4', shadow, dict(paint=['#123fc4', 'l'], helmet=['#ffd21a', 'l'], suit=['#f3efe2', 'l'], metal=['#6f757d', 'k']), dict(num='17', name='SHADOW', ink='#14171c', numink='#c4163a')),
    ('p911', 'Porsche 911', p911, dict(paint=['#f3b90a', 'l']), dict(num='11', name='CARRERA', ink='#14171c')),
    ('beetle', 'VW Beetle', beetle, dict(paint=['#4fb09c', 'l']), dict(num='62', name='BROUK', ink='#ffffff')),
    ('p917', 'Porsche 917', p917, dict(paint=['#8fc6e0', 'l'], accent=['#f0701c', 'l'], rim=['#969ca4', 'k'], metal=['#a9adb3', 'k']), dict(num='20', name='917', ink='#14171c')),
    ('gt40', 'Ford GT40', gt40, dict(paint=['#f1f2ee', 'l'], accent=['#173f94', 'l']), dict(num='6', name='GT40', ink='#14171c')),
    ('countach', 'Lamborghini Countach', countach, dict(paint=['#d3121c', 'l']), dict(num='5', name='COUNTACH', ink='#ffffff')),
    ('veyron', 'Bugatti Veyron', veyron, dict(paint=['#1658c8', 'l'], accent=['#10172c', 'l']), dict(num='16', name='VEYRON', ink='#ffffff')),
    ('t603', 'Tatra 603', t603, dict(paint=['#7a1226', 'l'], white=['#ecd9a6', 'l']), dict(num='3', name='TATRA', ink='#ffffff')),
    ('f500', 'Fiat 500', f500, dict(paint=['#f0dc9c', 'l']), dict(num='50', name='FIAT 500', ink='#14171c')),
    ('s130', 'Škoda 130 RS', s130, dict(paint=['#f4f4ef', 'l'], blue=['#1f49b0', 'l'], red=['#8e2219', 'l'], orange=['#e0641c', 'l'], rim=['#c3a62c', 'k']), dict(num='41', name='130 RS', ink='#14171c')),
    ('f40', 'Ferrari F40', f40, dict(paint=['#d8101c', 'l']), dict(num='40', name='F40', ink='#ffffff')),
    ('l72', 'Lotus 72', l72, dict(paint=['#15161a', 'l'], gold=['#d1a746', 'l'], rim=['#cfa444', 'k'], helmet=['#c81e28', 'l'], suit=['#e9e6da', 'm']), dict(num='8', name='LOTUS 72', ink='#14171c')),
    ('r25', 'Renault R25', r25, dict(paint=['#2b9be8', 'l'], yellow=['#ffc60f', 'l'], navy=['#161b5e', 'l'], red=['#d8202a', 'l'], rim=['#4a4e55', 'k'], helmet=['#3aa5ea', 'l'], suit=['#2b8fd8', 'm']), dict(num='5', name='R25', ink='#161b5e')),
]

# ---------- export ----------
def lin(h): c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]; return [x/12.92 if x < .04045 else ((x+.055)/1.055)**2.4 for x in c] + [1]
def finish(p):
    """The finished mesh of a part and the material of each face; the result is kept for both the export and the preview."""
    if 'done' in p: return p['done']
    me = evalmesh(p['o']); bisect(me, p.get('split', []))
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(p.get('sharp', 38))); me.calc_loop_triangles()
    cuts = [(c, BVHTree.FromObject(c, bpy.context.evaluated_depsgraph_get())) for c in p.get('cuts', [])]; cm = {q['o'].name: q['m'] for q in parts if q.get('skip')}; mats = []
    for f in me.polygons:
        m = p['m'](f.center) if callable(p['m']) else p['m']
        for c, t in cuts:
            h = t.find_nearest(f.center)
            if h[0] is not None and h[3] < .02 and abs(h[1].dot(f.normal)) > .97: m = cm[c.name]
        mats.append(m)
    p['done'] = (me, mats); return p['done']
def split(o, *planes):
    """A colour border z = a + b·x (or upright x = a when b is None)."""
    for p in parts:
        if p['o'] is o: p['split'] = [((a, 0, 0), (1, 0, 0)) if b is None else ((0, 0, a), (-b, 0, 1)) for a, b in planes]
def shut(p, me):
    """Is only the outer side of the part visible? True for closed solids and for windows laid on the body; the game then does not draw the inside."""
    if p['o'].name.startswith(('win', 'str')): return True
    E = {}
    for f in me.polygons:
        for e in f.edge_keys: E[e] = E.get(e, 0)+1
    v = me.vertices; return all(n == 2 for n in E.values()) and sum(v[t.vertices[0]].co.dot(v[t.vertices[1]].co.cross(v[t.vertices[2]].co)) for t in me.loop_triangles) > 0
def collect(info):
    """Evaluates the modifiers and joins parts by node and material."""
    out = {}; bpy.context.view_layer.update(); sc = info['scale']
    for p in parts:
        if p.get('skip'): continue
        me, mats = finish(p); uv = me.uv_layers[0].data if len(me.uv_layers) else None; cn = [Vector(n.vector) for n in me.corner_normals]
        c = shut(p, me)
        for t in me.loop_triangles:
            g = out.setdefault((p['node'], mats[t.polygon_index], c), dict(v={}, P=[], N=[], U=[], I=[]))
            for li in t.loops:
                v = me.vertices[me.loops[li].vertex_index].co; n = cn[li]; u = tuple(uv[li].uv) if uv else (0, 0)
                q = (round(v.x*sc*300), round(v.z*sc*300), round(-v.y*sc*300)); w = (round(n.x*127), round(n.z*127), round(-n.y*127)); key = (q, tuple(int(a/6) for a in w), round(u[0]*500), round(u[1]*500))
                if key not in g['v']: g['v'][key] = len(g['P']); g['P'].append(q); g['N'].append(w); g['U'].append(u)
                g['I'].append(g['v'][key])
    return out
# Compact way of writing numbers as text: one character for small values, two to four for larger ones. Vertices are ordered by first use
# and only differences from the previous one are stored, so the file compresses well on the network. Read by geometry() in game/cars.js.
SIGNS = [chr(c) for c in range(32, 127) if c not in (34, 92)]
def num(v):
    if v < 76: return SIGNS[v]
    v -= 76
    if v < 16*93: return SIGNS[76+v//93] + SIGNS[v % 93]
    v -= 16*93; return SIGNS[92] + SIGNS[v//8649] + SIGNS[v//93 % 93] + SIGNS[v % 93]
def steps(rows):
    out = []
    for c in zip(*rows):
        o = 0
        for v in c: d = int(v)-o; o = int(v); out.append(num(2*d if d >= 0 else -2*d-1))
    return ''.join(out)
def pack(g, uv):
    seat, order, I, top = {}, [], [], 0
    for x in g['I']:
        if x not in seat: seat[x] = len(order); order.append(x)
        m = seat[x]; I.append(num(top-m)); top += m == top
    pick = lambda k: [g[k][x] for x in order]
    return dict(p=steps(pick('P')), k=steps(pick('N')), i=''.join(I), **({'u': steps([[min(65535, max(0, int(q*65535))) for q in u] for u in pick('U')])} if uv else {}))

def shot(cid, pal):
    import mathutils
    sc = bpy.context.scene; mk = {}
    for p in parts:
        if p.get('skip'): p['o'].hide_render = True; continue
        o = p['o']; me, ms = finish(p); info = SHOTINFO; names = sorted(set(ms)); idx = [names.index(m) for m in ms]; me.materials.clear()
        for m in names:
            if m not in mk:
                x = bpy.data.materials.new(m); x.use_nodes = True; b = next(n for n in x.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); h, k = pal.get(m, ['#ffffff', 'l']); b.inputs['Base Color'].default_value = lin(h)
                b.inputs['Roughness'].default_value = dict(l=.22, m=.75, k=.18, s=.05, e=.3, g=.05)[k]; b.inputs['Metallic'].default_value = 1 if k == 'k' else 0
                if k == 's': b.inputs['Alpha'].default_value = .3
                mk[m] = x
            me.materials.append(mk[m])
        for f, i in zip(me.polygons, idx): f.material_index = i
        places = [(Vector((0, 0, 0)), 1)] if p['node'] == 'body' else [(Vector(w[1:]), 1 if w[2] > 0 else -1) for w in info['wheels'] if w[0] == p['node']]
        for v, s in places: q = bpy.data.objects.new('r', me); q.location = v; q.rotation_euler = (0, 0, 0 if s > 0 else math.pi); sc.collection.objects.link(q); q['tmp'] = 1
        o.hide_render = True
    for n, d in [q for q in (('a', (1.0, -1.15, .75)), ('b', (-1.1, -1.0, .8)), ('c', (0, -1.6, .12)), ('d', (.02, -.01, 1.6)), ('e', (-1.6, .001, .3)), ('f', (1.6, .001, .3)), ('g', (1.0, -.95, .22)), ('h', (-1.0, -1.0, .24))) if q[0] in os.environ.get('VIEWS', 'abcd')]:
        t = Vector((-14 if cid not in ('mini',) else -10, 0, 4)); cam = sc.camera; cam.location = t + Vector(d).normalized()*88; cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 52 if cid == 't603' else 62 if cid != 'mini' else 85
        sc.render.filepath = os.path.join(SHOTS, f'{cid}_{n}.png'); bpy.ops.render.render(write_still=True)
    for o in [o for o in bpy.data.objects if o.get('tmp')]: bpy.data.objects.remove(o)

sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
if SHOTS:
    os.makedirs(SHOTS, exist_ok=True); cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); cam.data.clip_end = 500; sc.collection.objects.link(cam); sc.camera = cam
    for loc, e, s in (((20, -40, 60), 60000, 30), ((-60, 30, 50), 30000, 30), ((40, 50, 30), 20000, 20)):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = s; o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (Vector((-12, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.55, .65, .75, 1); bg.inputs[1].default_value = .7
    fl = bpy.data.meshes.new('fl'); fl.from_pydata([(-200, -200, 0), (200, -200, 0), (200, 200, 0), (-200, 200, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new('fl', fl); sc.collection.objects.link(fo)
    sc.render.resolution_x, sc.render.resolution_y = 900, 560; sc.view_settings.view_transform = 'Standard'
ONLY = os.environ.get('AUTO', '').split(',') if os.environ.get('AUTO') else None
data = {}; keep = []
for k, (cid, title, fn, pal, txt) in enumerate(CARS):
    if ONLY and cid not in ONLY: continue
    parts.clear(); info = fn(); SHOTINFO = info; pal = {**BASE, **pal}; res = collect(info); tris = sum(len(g['I'])//3 for g in res.values())
    data[cid] = dict(title=title, txt=txt, wheels=[[w[0]] + [round(w[1]*info['scale'], 3), round(w[3]*info['scale'], 3), round(-w[2]*info['scale'], 3)] for w in info['wheels']], colors={m: pal.get(m, ['#ffffff', 'd']) for _, m, _ in res},
                     parts=[dict(n=n, m=m, **({'c': 1} if c else {}), **pack(g, m.startswith('decal'))) for (n, m, c), g in res.items() if not m.startswith('decal') or m[6:] in ('roundel', 'num')])
    ext = [v for g in res.values() for v in g['P']] ; print(f'{cid}: {tris} triangles, x {min(v[0] for v in ext)/300:.1f}..{max(v[0] for v in ext)/300:.1f}, height {max(v[1] for v in ext)/300:.1f}, width {max(abs(v[2]) for v in ext)/150:.1f}, parts {len(res)}')
    if SHOTS: shot(cid, pal)
    c = bpy.data.collections.new(title); sc.collection.children.link(c)
    for p in parts:
        sc.collection.objects.unlink(p['o']); c.objects.link(p['o'])
        for x in [q for q in info['wheels'] if q[0] == p['node']][:1]: p['o'].location = x[1:]
        p['o'].hide_render = True
    c.hide_viewport = False
    for p in parts: p['o'].location.y += k*30
if not ONLY:
    dump = lambda x: json.dumps(x, ensure_ascii=False)
    for cid, d in data.items(): # speed, grip, camera, sound… are tuned by hand, so they are taken over from the existing file
        path = os.path.join(HERE, '..', 'cars', cid + '.json'); old = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
        d = {'title': d['title'], **{k: v for k, v in old.items() if k not in d}, **{k: v for k, v in d.items() if k != 'title'}}
        rows = [f'  {dump(k)}: {dump(v)}' for k, v in d.items() if k != 'parts'] + ['  "parts": [\n' + ',\n'.join('    ' + json.dumps(p, ensure_ascii=False, separators=(',', ':')) for p in d['parts']) + '\n  ]']
        with open(path, 'w', encoding='utf-8') as f: f.write('{\n' + ',\n'.join(rows) + '\n}\n')
    import runpy; runpy.run_path(os.path.join(HERE, '..', 'build.py'), run_name='__main__')
    if not SHOTS: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'cars.blend'))

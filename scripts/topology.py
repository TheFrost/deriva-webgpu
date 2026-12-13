import json, itertools, sys
from collections import Counter,defaultdict
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def zone(p):
    x,y,z=p
    if abs(x)<.053 and z>.06 and 1.716<y<1.746: return 'eyes'
    if abs(x)<.023 and z>.08 and 1.667<y<1.70: return 'nose'
    if abs(x)<.062 and z>.03 and 1.59<y<1.64: return 'jaw'
    return 'other'

report={}
trees={}
data=json.load(open('.cache/decoded.json'))
for name,m in data.items():
    v=list(map(Vector,m['verts']))
    n=list(map(Vector,m['normals']))
    faces=m['faces']
    keys=[tuple(round(c,7) for c in p) for p in v]
    ids={k:i for i,k in enumerate(keys)}
    edge=defaultdict(list)
    unique=set()
    stats=Counter()
    positions=[]
    for i,tri in enumerate(faces):
        a,b,c=[v[j] for j in tri]
        p=(a+b+c)/3
        positions.append(p)
        normal=(b-a).cross(c-a)
        if normal.length < 1e-13: stats['degenerate_'+zone(p)]+=1
        elif normal.dot(sum((n[j] for j in tri),Vector()))<0: stats['opposed_'+zone(p)]+=1
        idx=[ids[keys[j]] for j in tri]
        key=tuple(sorted(idx))
        if key in unique: stats['coincident_'+zone(p)]+=1
        unique.add(key)
        for j,k in zip(idx,idx[1:]+idx[:1]):
            edge[tuple(sorted((j,k)))].append(j<k)
    for (j,k),direction in edge.items():
        z=zone(v[j])
        if len(direction)==1:stats['boundary_'+z]+=1
        elif len(direction)>2: stats['multiple_'+z]+=1
        elif direction[0]==direction[1]:stats['winding_'+z]+=1
    tree=BVHTree.FromPolygons(v,faces,all_triangles=True)
    trees[name]=(tree,positions)
    for i,j in tree.overlap(tree):
        if i<j and not set(faces[i]).intersection(faces[j]):stats['self_'+zone(positions[i])]+=1
    report[name]=dict(stats)
for first,second in itertools.combinations(trees,2):
    hits=trees[first][0].overlap(trees[second][0])
    if hits:
        pts=[trees[first][1][i] for i,j in hits]
        report[first+' x '+second]=dict(Counter(zone(p) for p in pts),minHeight=min(p.y for p in pts),maxHeight=max(p.y for p in pts))
print(json.dumps(report,indent=2))
json.dump(report,open(sys.argv[-1],'w'),indent=2)

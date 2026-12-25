import gc;gc.disable()
import sys,os,bpy,struct,mmap,time,json,collections
from pathlib import Path
from functools import lru_cache
from mathutils import Matrix,Vector,Quaternion
import numpy as np
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));TEXDIR=os.path.dirname(os.path.abspath(__file__))+"/tex"
sys.path.insert(0,os.path.expanduser("~/Documents/ChatGPT/Yaska-Blender/max/io_scene_max/io_scene_max"))
import import_max as m
SRC,OUT=sys.argv[sys.argv.index("--")+1:][:2]
T0=time.time()
f=m.ImportMaxFile(SRC)
ents=[(i,d) for i,d in enumerate(f.direntries) if d]
for i,d in ents: print(i,repr(d.name),d.size,d.isectStart,d.sid)
SS=f.sectorsize; print("sector",SS)
scene=[d for i,d in ents if d.name=="Scene"][0]
idx=scene.isectStart; chain=[]
while idx<0xfffffffa: chain.append(SS*(idx+1)); idx=f.fat[idx]
raw=mmap.mmap(os.open(SRC,os.O_RDONLY),0,access=mmap.ACCESS_READ)
def get(p,n):
    i,j=divmod(p,SS)
    if j+n<=SS: return raw[chain[i]+j:chain[i]+j+n]
    return b''.join(raw[x:x+SS] for x in chain[i:i+(j+n+SS-1)//SS])[j:j+n]
m.read_directory(f,SRC); m.read_class_directory(f,SRC)
metasid=min(max(e.sid for e in f.direntries if e is not None),11)
try:
    names=[d.name for i,d in ents]
    m.META_DATA=m.read_chunks(f,[n for n in names if n.startswith("FileAsset")][0],superId=metasid if metasid>=0xA else 0xB)
except Exception as e: print("META",e); m.META_DATA=[]
sc=m.SceneChunk(2,0x2029,0,0,0,None); m.SCENE_LIST=[sc]; sc.children=[]
p=14; loc={}
while p<scene.size:
    t,n=struct.unpack('<HI',get(p,6)); n&=0x7fffffff; h=6
    if n==0: h=14; n=struct.unpack("<Q",get(p+6,8))[0]&0x7fffffffffffffff
    if n<6: break
    ch=m.SceneChunk(2,t,1,len(sc.children),n,None); ch.children=[]
    loc[id(ch)]=(p+h,n-h)
    if n<200000:
        try: ch.set_data(get(p+h,n-h))
        except Exception: pass
    sc.children.append(ch); p+=n
print("parsed",p,scene.size,len(sc.children),round(time.time()-T0),flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
@lru_cache(None)
def world(node):
    if not node or m.get_guid(node)!=1: return Matrix()
    return world(m.get_node_parent(node)) @ m.create_matrix(m.get_matrix_mesh_material(node)[0])
def data(node,k,default):
    v=node.get_first(k); return v.data if v else default
def read_vertices(d,report=None):
    count=struct.unpack_from('<I',d)[0]
    if len(d)==4+16*count:
        return np.frombuffer(d,dtype=[("flags","<u4"),("p","<f4",3)],offset=4)['p'].ravel().tolist()
    pts=np.zeros((count,3),np.float32); q=4
    for j in range(count):
        fl=struct.unpack_from('<I',d,q)[0]; q+=4
        if not fl&2: pts[j]=struct.unpack_from('<3f',d,q); q+=12
    return pts.ravel().tolist()
m.calc_point=read_vertices
kinds=collections.Counter(); matinfo={}; cams=[]; lights=[]

import olefile_meta
GUIDS=olefile_meta.load(SRC)
from matconv import Conv
conv=Conv(m,GUIDS,TEXDIR)
def ensure(ch):
    if ch is not None and not ch.children and id(ch) in loc: ch.set_data(get(*loc[id(ch)]))
conv.ensure=ensure
bmat=conv.material
seen_tex={}
def fake_load(name,*a,**k):
    return None
settings=(SRC,{'UV'},False)
cache={}
_cs=m.create_shape
CH={}
def create_shape(context,settings,node,mesh,mat):
    r=_cs(context,settings,node,mesh,mat)
    me=r[-1].data
    CH.setdefault(tuple(mesh.maps[:4]),0); CH[tuple(mesh.maps[:4])]+=1
    for lay,c in zip(list(me.uv_layers),mesh.maps): lay.name='ch%d'%c
    return r
m.create_shape=create_shape
_ds=m.draw_shape
def draw_shape(name,mesh,faces):
    sh=_ds(name,mesh,faces)
    if len(mesh.mats)==len(faces) and faces:
        ids=[max(0,x)&0xffff for x in mesh.mats]
        for k in range(min(max(ids)+1,64)): sh.materials.append(None)
        sh.polygons.foreach_set('material_index',ids); sh['n']=1
    return sh
m.draw_shape=draw_shape
def assign(ob,b):
    me=ob.data; lst=b if isinstance(b,list) else [b]
    lst=lst or [None]
    if not me.get('n'):
        idx=np.empty(len(me.polygons),np.int32); me.polygons.foreach_get('material_index',idx)
        me['raw']=int(idx.max()) if len(idx) else 0; me['n']=1
        for k in range(min(int(me['raw'])+1,64)): me.materials.append(None)
    for k,sl in enumerate(ob.material_slots):
        sl.link='OBJECT'; sl.material=lst[k%len(lst)] or conv.default()
for i,node in enumerate(sc.children):
    try:
        if m.get_guid(node)!=1: continue
        prs,msh,mat,layer=m.get_matrix_mesh_material(node)
        name=m.get_node_name(node)
        g=0
        while str(m.get_cls_name(msh)).strip("'") in('2032','2033') and g<9:
            g+=1
            chunk=msh.get_first(0x2034)
            msh=sc.children[struct.unpack('<I',get(sum(loc[id(msh)])-4,4))[0]] if not chunk else m.get_references(msh)[-1]
        kind=m.get_cls_name(msh).strip("'") if msh else 'None'; kinds[kind]+=1
        q=data(node,0x96B,(0,0,0,1))
        tr=world(node) @ Matrix.LocRotScale(Vector(data(node,0x96A,(0,0,0))),Quaternion((q[3],q[2],q[1],q[0])),Vector(data(node,0x96C,(1,1,1))[:3]))
        if 'amera' in kind or 'amera' in name: cams.append([name,kind,[list(r) for r in world(node)],[ (m.get_cls_name(x), list(m.get_position(x)) if x is not None else None) for x in (m.get_references(prs) or m.get_reference(prs).values())]]); continue
        if 'ight' in kind: lights.append([name,kind,[list(r) for r in world(node)]]); continue
        if kind not in('Editable Mesh','Editable Poly'): print('skip',name,kind,list(tr.translation)); continue
        p,n=loc[id(msh)]
        if p in cache:
            ob=bpy.data.objects.new(name,cache[p]); bpy.context.scene.collection.objects.link(ob)
        else:
            if n>=199000: msh.set_data(get(p,n))
            m.object_list.clear()
            fn=m.create_editable_mesh if kind=='Editable Mesh' else m.create_editable_poly
            made=fn(bpy.context,settings,node,msh,mat); ob=made[-1]
            ids=None
            for extra in set(made[:-1])-{ob}: bpy.data.objects.remove(extra)
            cache[p]=ob.data
            if n>=199000: msh.children=[]
        ob.matrix_world=tr
        b=bmat(mat)
        # The object keeps the material name(s); indices sit on the mesh when Max stored them.
        assign(ob,b)
        ob['mname']=conv.name(mat)
    except Exception as e: print('err',i,m.get_node_name(node),repr(e)[:200])

for nn in sc.children:
    if m.get_guid(nn)==1 and str(m.get_node_name(nn)).startswith(('Layer:','22')):
        mt=m.get_matrix_mesh_material(nn)[2]
        if mt is not None: ensure(mt); print('WALL',m.get_node_name(nn),m.get_cls_name(mt),conv.name(mt),m.get_references(mt),m.get_reference(mt),[hex(c.types) for c in mt.children],[(c.types,c.data) for c in mt.children if c.types in(0x2034,0x2035)],[ (m.get_cls_name(x),hex(m.get_super_id(x))) for x in m.get_references(mt) if x is not None])
print(kinds); print("CH",CH); conv.report()
json.dump(dict(cams=cams,lights=lights),open(OUT+".json","w"))
bpy.context.view_layer.update()
print("objects",len(bpy.data.objects),"materials",len(bpy.data.materials),round(time.time()-T0),flush=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT+".blend",compress=True)
print("saved",round(time.time()-T0))

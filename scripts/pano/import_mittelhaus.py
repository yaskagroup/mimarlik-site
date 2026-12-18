import gc;gc.disable()
import sys,os,bpy
sys.path.insert(0,os.path.abspath('io_scene_max/io_scene_max'))
import import_max as m
f=m.ImportMaxFile('interior.max')
for d in f.direntries:
 if d:print(d.name,d.size,d.isectStart)
print(f.sectorsize)
import struct,mmap,collections
idx=4
chain=[]
while idx<0xfffffffa:
 chain.append(4096*(idx+1));idx=f.fat[idx]
raw=mmap.mmap(os.open('interior.max',os.O_RDONLY),0,access=mmap.ACCESS_READ)
def get(p,n):
 i,j=divmod(p,4096)
 if j+n<=4096:return raw[chain[i]+j:chain[i]+j+n]
 return b''.join(raw[x:x+4096] for x in chain[i:i+(j+n+4095)//4096])[j:j+n]
m.read_directory(f,'interior.max')
m.read_class_directory(f,'interior.max')
sc=m.SceneChunk(2,0x2029,0,0,0,None)
m.SCENE_LIST=[sc]
sc.children=[]
p=14; loc={}
while p<f.direntries[2].size:
 t,n=struct.unpack('<HI',get(p,6));n&=0x7fffffff
 h=6
 if n==0:h=14;n=struct.unpack("<Q",get(p+6,8))[0]&0x7fffffffffffffff
 if n<6:break
 ch=m.SceneChunk(2,t,1,len(sc.children),n,None)
 ch.children=[]
 loc[id(ch)]=(p+h,n-h)
 if n<12000:
  try:ch.set_data(get(p+h,n-h))
  except Exception:pass
 sc.children.append(ch)
 p+=n
print("parsed",p,flush=True)

from mathutils import Matrix, Vector, Quaternion
from functools import lru_cache
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
@lru_cache(None)
def world(node):
 if not node or m.get_guid(node)!=1:return Matrix()
 return world(m.get_node_parent(node)) @ m.create_matrix(m.get_matrix_mesh_material(node)[0])
def data(node,k,default):
 v=node.get_first(k)
 return v.data if v else default
def read_vertices(data, report=None):
    # Max MN_DEAD writes just a flags word. Retain indices for the face table.
    count=struct.unpack_from('<I',data)[0]
    if len(data)==4+16*count:
        return np.frombuffer(data,dtype=[("flags","<u4"),("p","<f4",3)],offset=4)['p'].ravel().tolist()
    pts=np.zeros((count,3),np.float32)
    p=4
    dead=set()
    for j in range(count):
        flags=struct.unpack_from('<I',data,p)[0]
        p+=4
        if flags & 2:
            dead.add(j)
        else:
            pts[j]=struct.unpack_from('<3f',data,p)
            p+=12
    if p!=len(data):raise ValueError((p,len(data)))
    print('RECOVER', i,name,len(dead),count,flush=True)
    fixed.add(pivot_key)
    missing[pivot_key]=dead
    return pts.ravel().tolist()
m.calc_point=read_vertices
fixed=set()
missing={}
audit={}

cache={}
for i,node in enumerate(sc.children):
 try:
  if m.get_guid(node)!=1:continue
  prs,msh,mat,layer=m.get_matrix_mesh_material(node)
  while m.get_cls_name(msh)==2032 or str(m.get_cls_name(msh))=='2032':
   chunk=msh.get_first(0x2034)
   msh=sc.children[struct.unpack('<I',get(sum(loc[id(msh)])-4,4))[0]] if not chunk else m.get_references(msh)[-1]
  kind=m.get_cls_name(msh).strip(chr(39))
  if kind not in ('Editable Mesh','Editable Poly'):continue
  name=m.get_node_name(node)
  q=data(node,0x96B,(0,0,0,1))
  tr=world(node) @ Matrix.LocRotScale(Vector(data(node,0x96A,(0,0,0))),Quaternion((q[3],q[2],q[1],q[0])),Vector(data(node,0x96C,(1,1,1))[:3]))
  p,n=loc[id(msh)]
  pivot_key=p
  if n>35000000:print("large",i,n);continue
  if p in cache:
   ob=bpy.data.objects.new(name,cache[p]);bpy.context.scene.collection.objects.link(ob)
  else:
   if n>=12000:msh.set_data(get(p,n))
   if kind=='Editable Mesh':
    g=msh.get_first(0x8fe)
    vs=np.frombuffer(g.get_first(0x914).data,'<f4',offset=4).reshape(-1,3)
    fs=np.frombuffer(g.get_first(0x912).data,'<u4',offset=4).reshape(-1,5)[:,:3]
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(vs.tolist(),[],fs.tolist());mesh.update()
    ob=bpy.data.objects.new(name,mesh);bpy.context.scene.collection.objects.link(ob)
   else:
    m.object_list.clear()
    ob=m.create_editable_poly(bpy.context,('interior.max',set(),False),node,msh,mat)[-1]
   cache[p]=ob.data
   if n>=12000:msh.children=[]
  ob.matrix_world=tr
  if p in fixed:audit[ob.name]=p
  if i%100==0 or name.startswith('Layer'):print(i,name,kind,len(ob.data.vertices),tr.translation,flush=True)
 except Exception as e:print('err',i,e)
print('objects',len(bpy.data.objects))


bpy.context.view_layer.update()
import numpy as np
X0,X1,Z0,Z1=-150,815,348.4252-4,348.4252+116
keep=0
for ob in list(bpy.data.objects):
    if ob.type!='MESH' or not ob.data.vertices:
        bpy.data.objects.remove(ob); continue
    mw=np.array(ob.matrix_world)
    pts=np.empty(len(ob.data.vertices)*3,np.float32); ob.data.vertices.foreach_get('co',pts)
    v=pts.reshape(-1,3)@mw[:3,:3].T+mw[:3,3]
    if v[:,0].max()<X0 or v[:,0].min()>X1 or v[:,2].max()<Z0 or v[:,2].min()>Z1:
        bpy.data.objects.remove(ob); continue
    keep+=1
print('kept',keep,flush=True)
mats={}
for ob in bpy.data.objects:
    for sl in ob.material_slots:
        if sl.material: mats[sl.material.name]=mats.get(sl.material.name,0)+1
print('materials',len(mats),sorted(mats.items(),key=lambda x:-x[1])[:40],flush=True)
print('names',[o.name for o in bpy.data.objects][:200],flush=True)
bpy.ops.wm.save_as_mainfile(filepath='mittelhaus.blend')
print('saved',flush=True)

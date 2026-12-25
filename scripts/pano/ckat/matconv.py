"""Corona/V-Ray materials of a .max scene as Blender Principled materials."""
import bpy, struct, os, collections, unicodedata, subprocess, hashlib
ROOT=os.path.expanduser("~/Downloads/c kat")
def lum(c): return .2126*c[0]+.7152*c[1]+.0722*c[2]
class Conv:
    def __init__(s,m,guids,texdir):
        s.m,s.g,s.dir=m,guids,texdir; os.makedirs(texdir,exist_ok=True)
        s.cache={}; s.img={}; s.miss=collections.Counter(); s.count=collections.Counter(); s._d=None
        s.files={}
        for r,_,fs in os.walk(ROOT):
            for f in fs: s.files.setdefault(unicodedata.normalize('NFC',f).lower(),os.path.join(r,f))
    def cls(s,ch): return s.m.get_cls_name(ch).strip("'").strip()
    def name(s,ch):
        if ch is None: return ''
        for k in (0xfa0,0x4000):
            c=ch.get_first(k)
            if c and c.children:
                d=c.children[0].data
                if isinstance(d,str) and d: return d
        return s.m.get_material_name(ch) or s.cls(ch)
    def default(s):
        if s._d is None:
            s._d=bpy.data.materials.new('default'); s._d.use_nodes=True
        return s._d
    def params(s,ch):
        d={}
        for c in ch.children:
            if c.types!=0x100e or not isinstance(c.data,(bytes,bytearray)): continue
            b=c.data; i,t=struct.unpack_from('<HH',b)
            if t in(2,3) and len(b)>=27: d[i]=struct.unpack('<3f',b[-12:])
            elif t==0x17 and len(b)>=31: d[i]=struct.unpack('<4f',b[-16:])
            elif t in(0,6,7): d[i]=struct.unpack('<f',b[-4:])[0]
            elif len(b)>=8: d[i]=struct.unpack('<i',b[-4:])[0]
        return d
    def refs(s,ch):
        s.ensure(ch)
        return s.m.get_reference(ch) or dict(enumerate(s.m.get_references(ch)))
    # -- images
    def guid(s,ch):
        def walk(c):
            d=c.data
            if isinstance(d,(bytes,bytearray)) and len(d)>=16:
                for i in range(0,len(d)-15):
                    if bytes(d[i:i+16]) in s.g: return bytes(d[i:i+16])
            for k in getattr(c,'children',None) or []:
                r=walk(k)
                if r: return r
        return walk(ch)
    def image(s,path,data):
        key=unicodedata.normalize('NFC',path.split('\\')[-1]).lower()
        src=s.files.get(key)
        if src is None: s.miss[key]+=1; return None
        k=(src,data)
        if k in s.img: return s.img[k]
        out=os.path.join(s.dir,hashlib.md5(src.encode()).hexdigest()[:10]+'.png' if src.lower().endswith('.png') else hashlib.md5(src.encode()).hexdigest()[:10]+'.jpg')
        if not os.path.exists(out):
            q=subprocess.run(['/opt/homebrew/bin/magick',src+'[0]','-depth','8','-resize','2048x2048>' if any(q in key for q in('laminate','plaster35','woodfloor','herring','woodplanks','travertine','concrete','marble')) else '1024x1024>','-quality','93',out],capture_output=True,text=True)
            if not os.path.exists(out): s.miss['CONVERT '+key+q.stderr[:80]]+=1; s.img[k]=None; return None
        im=bpy.data.images.load(out,check_existing=False); im.name=key[:50]
        if data: im.colorspace_settings.name='Non-Color'
        s.img[k]=im; return im
    def uvgen(s,ch):
        v={0:0.,1:0.,2:1.,3:1.,6:0.}
        for r in s.refs(ch).values():
            if r is None or s.m.get_super_id(r)!=8: continue
            for c in r.children:
                if c.types!=2: continue
                i=x=None
                for k in c.children:
                    if k.types==3: i=struct.unpack('<I',k.data[:4])[0]
                    if k.types==0x100: x=struct.unpack('<f',k.data[:4])[0]
                if i is not None and x is not None: v[i]=x
        chn=1
        c=ch.get_first(0x9003)
        return v
    # -- texmaps: returns (socket or colour)
    def tex(s,t,ch,data=False,depth=0,want='rgb'):
        n,l=t.nodes,t.links
        if ch is None or depth>6: return None
        s.ensure(ch)
        c=s.cls(ch); r=s.refs(ch); p={}
        s.count[c]+=1
        if r.get(0) is not None and s.m.get_super_id(r[0])==0x82: p=s.params(r[0])
        if c in('Bitmap','CoronaBitmap'):
            g=None
            for x in [ch]+[y for y in r.values() if y is not None and s.m.get_super_id(y)==0x82]:
                g=g or s.guid(x)
            if not g: s.miss['NOGUID']+=1; return None
            im=s.image(s.g[g][1],data)
            if im is None: return None
            node=n.new('ShaderNodeTexImage'); node.image=im
            uv=None
            for y in r.values():
                if y is not None and s.m.get_super_id(y)==0xC20: uv=s.uvgen(y)
            if uv:
                co=n.new('ShaderNodeUVMap'); co.uv_map='ch1'
                mp=n.new('ShaderNodeMapping')
                # Max tiles around the middle of the unit square.
                mp.inputs['Scale'].default_value=(uv[2],uv[3],1)
                mp.inputs['Rotation'].default_value=(0,0,-uv.get(6,0))
                mp.inputs['Location'].default_value=(.5-.5*uv[2]-uv[0]*uv[2],.5-.5*uv[3]-uv[1]*uv[3],0)
                l.new(co.outputs[0],mp.inputs['Vector']); l.new(mp.outputs[0],node.inputs['Vector'])
            return node.outputs['Alpha'] if want=='alpha' and im.channels==4 else node.outputs['Color']
        if c=='Color Correction':
            src=s.tex(t,r.get(1),data,depth+1)
            if src is None: src=p.get(0,(1,1,1))[:3]
            if isinstance(src,tuple):
                rgb=n.new('ShaderNodeRGB'); rgb.outputs[0].default_value=(*src,1); src=rgb.outputs[0]
            hs=n.new('ShaderNodeHueSaturation')
            hs.inputs['Hue'].default_value=(.5+p.get(7,0)/360)%1
            hs.inputs['Saturation'].default_value=max(0,1+p.get(8,0)/100)
            if p.get(2,0)==1 or p.get(5,2)==1: hs.inputs['Saturation'].default_value=0
            l.new(src,hs.inputs['Color'])
            bc=n.new('ShaderNodeBrightContrast')
            bc.inputs['Bright'].default_value=p.get(12,0)/100 if p.get(14,0)==0 else 0
            bc.inputs['Contrast'].default_value=p.get(13,0)/100 if p.get(14,0)==0 else 0
            l.new(hs.outputs[0],bc.inputs[0]); out=bc.outputs[0]
            if p.get(14,0)==1 and abs(p.get(22,1)-1)>.01:
                g=n.new('ShaderNodeGamma'); g.inputs[1].default_value=1/max(.05,p[22]); l.new(out,g.inputs[0]); out=g.outputs[0]
            return out
        if c=='CoronaColor':
            v=p.get(58 if p.get(50,0)==1 else 52,(.8,)*3); return tuple(x*p.get(56,1) for x in v)
        if c=='Mix':
            a=s.tex(t,r.get(1),data,depth+1) or p.get(4,(0,0,0)); b=s.tex(t,r.get(2),data,depth+1) or p.get(5,(1,1,1))
            f=s.tex(t,r.get(3),True,depth+1); f=p.get(0,0) if f is None else f
            return s.mix(t,a,b,f)
        if c=='Falloff':
            a=s.tex(t,r.get(4),data,depth+1) or p.get(0,(0,0,0)); b=s.tex(t,r.get(5),data,depth+1) or p.get(4,(1,1,1))
            lw=n.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value=.35
            return s.mix(t,a,b,lw.outputs['Facing'])
        if c=='Composite':
            for y in s.refs(r[0]).values() if r.get(0) else []:
                if y is not None and s.m.get_super_id(y)==0xC10:
                    q=s.tex(t,y,data,depth+1)
                    if q is not None: return q
            return None
        if c in('CoronaColorCorrect','CoronaAO','CoronaMix'):
            k=s.m.get_reference(r[0]) or dict(enumerate(s.m.get_references(r[0]))) if r.get(0) is not None else {}
            subs=[y for a,y in sorted(k.items()) if y is not None and s.m.get_super_id(y)==0xC10]
            q=None
            for y in subs:
                q=s.tex(t,y,data,depth+1)
                if q is not None: break
            if q is None or isinstance(q,tuple) or c!='CoronaColorCorrect': return q
            bc=n.new('ShaderNodeBrightContrast'); bc.inputs['Bright'].default_value=max(-.3,min(.3,p.get(109,0)))*.5
            l.new(q,bc.inputs[0]); return bc.outputs[0]
        if c in('Output','CoronaAO','CoronaNormal','CoronaBumpConverter','CoronaRoundEdges','Blend','Gradient'):
            for y in r.values():
                for z in ([y] if y is not None and s.m.get_super_id(y)==0xC10 else list(s.refs(y).values()) if y is not None and s.m.get_super_id(y)==0x82 else []):
                    if z is not None and s.m.get_super_id(z)==0xC10:
                        q=s.tex(t,z,data,depth+1)
                        if q is not None: return q
            return None
        return None
    def mix(s,t,a,b,f):
        if isinstance(a,tuple) and isinstance(b,tuple) and isinstance(f,float): return tuple(x+(y-x)*f for x,y in zip(a,b))
        k=t.nodes.new('ShaderNodeMix'); k.data_type='RGBA'
        for v,i in((a,6),(b,7)):
            if isinstance(v,tuple): k.inputs[i].default_value=(*v[:3],1)
            else: t.links.new(v,k.inputs[i])
        if isinstance(f,(int,float)): k.inputs[0].default_value=max(0,min(1,f))
        else: t.links.new(f,k.inputs[0])
        return k.outputs[2]
    # -- materials
    def material(s,ch,depth=0):
        if ch is None or depth>4: return None
        if id(ch) in s.cache: return s.cache[id(ch)]
        s.ensure(ch); c=s.cls(ch); s.count[c]+=1
        if c=='Multi/Sub-Object':
            rs=s.m.get_references(ch) or list(s.m.get_reference(ch).values())
            out=[s.material(x,depth+1) for x in rs if x is None or s.m.get_super_id(x)==0xC00]
            out=[x[0] if isinstance(x,list) and x else (None if isinstance(x,list) else x) for x in out]
            s.cache[id(ch)]=out; return out
        if c in('CoronaLayeredMtl','CoronaRaySwitchMtl','Blend') or c.startswith('VRay2') or c.startswith('Shell'):
            for x in s.refs(ch).values():
                for y in ([x] if x is not None and s.m.get_super_id(x)==0xC00 else list(s.refs(x).values()) if x is not None else []):
                    if y is not None and s.m.get_super_id(y)==0xC00:
                        r=s.material(y,depth+1)
                        if r: s.cache[id(ch)]=r; return r
            return None
        mt=bpy.data.materials.new((s.name(ch) or c)[:60]); mt.use_nodes=True; mt['cls']=c
        t=mt.node_tree; b=t.nodes['Principled BSDF']; s.cache[id(ch)]=mt
        def put(sock,v):
            if v is None: return
            if isinstance(v,tuple): b.inputs[sock].default_value=(*v[:3],1)
            elif isinstance(v,(int,float)): b.inputs[sock].default_value=v
            else: t.links.new(v,b.inputs[sock])
        try: s.fill(ch,c,mt,t,b,put)
        except Exception as e: print('FILL',mt.name,c,repr(e)[:160])
        return mt
    def bump(s,t,b,ch,k=.12):
        if ch is None: return
        q=s.tex(t,ch,True)
        if q is None or isinstance(q,tuple): return
        if s.cls(ch)=='CoronaNormal':
            nm=t.nodes.new('ShaderNodeNormalMap'); nm.uv_map='ch1'; nm.inputs['Strength'].default_value=.7
            t.links.new(q,nm.inputs['Color']); t.links.new(nm.outputs[0],b.inputs['Normal'])
        else:
            bp=t.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=k; bp.inputs['Distance'].default_value=.12
            t.links.new(q,bp.inputs['Height']); t.links.new(bp.outputs[0],b.inputs['Normal'])
    def fill(s,ch,c,mt,t,b,put):
        r=s.refs(ch); blocks=[x for x in r.values() if x is not None and s.m.get_super_id(x)==0x82]
        if c=='CoronaLegacyMtl':
            p=s.params(blocks[0]); k=s.m.get_reference(blocks[0])
            ior=p.get(182,1.52); refl=p.get(102,(1,1,1)); lev=p.get(122,1); gl=p.get(180,1)
            dif=s.tex(t,k.get(0)) if k.get(0) else None
            if dif is None: dif=tuple(x*p.get(121,1) for x in p.get(101,(.5,)*3))
            metal=ior>5 and lev>.2
            if metal:
                put('Metallic',1.0); q=s.tex(t,k.get(1)) if k.get(1) else None
                put('Base Color',q if isinstance(q,tuple) else refl); 
            else:
                put('Base Color',dif)
                f0=((ior-1)/(ior+1))**2
                put('Specular IOR Level',min(1.0,.5*f0/.04*lev*min(1,lum(refl)+.25)) if lev>0 else 0.0)
            g=s.tex(t,k.get(2),True) if k.get(2) else None
            put('Roughness',min(1,max(.04,max(0,1-gl)**.5*.9)) )
            tr=lum(p.get(103,(1,1,1)))*p.get(123,0)
            if tr>.4 and not k.get(0):
                put('Transmission Weight',1.0); put('Base Color',tuple(p[103])); put('IOR',p.get(183,1.52)); put('Roughness',0.0); mt['glass']=1
            if k.get(5):
                q=s.tex(t,k[5],True)
                if q is not None and not isinstance(q,tuple): put('Alpha',q)
            s.bump(t,b,k.get(6)); mt['d']=[round(x,3) for x in p.get(101,(0,0,0))]
        elif c=='CoronaPhysicalMtl':
            p=s.params(blocks[0]); k=s.m.get_reference(blocks[0])
            q=None; keys=sorted(k)
            q=s.tex(t,k[0]) if 0 in k else None
            put('Base Color',q if q is not None else tuple(x*p.get(102,1) for x in p.get(101,(.8,)*3)))
            put('Metallic',1.0 if p.get(111,0)==1 else 0.0)
            put('Roughness',.55 if k.get(2) else max(.08,p.get(131,.5))); s.bump(t,b,k.get(20))
            print('PHYSREF',mt.name,{a:s.cls(x) for a,x in k.items()},p.get(131),p.get(111))
        elif c=='VRayMtl':
            p=s.params(blocks[0]); tx=[x for x in r.values() if x is not None and s.m.get_super_id(x)==0xC10]
            d=p.get(1,(.8,)*3); put('Base Color',tuple(d)); rl=lum(p.get(2,(0,0,0)))
            put('Roughness',max(.04,1-p.get(3,1))); put('Specular IOR Level',min(1,.5*rl+.1))
            if lum(p.get(5,(0,0,0)))>.4: put('Transmission Weight',1.0); mt['glass']=1; put('Roughness',0.0)
            elif rl>.5 and p.get(8,1)==0: put('Metallic',1.0); put('Base Color',tuple(p[2]))
            mt['vr']=str({q:p.get(q) for q in(1,2,3,5,6,8,9,63)})[:240]
        elif c=='CoronaLightMtl':
            p=s.params(blocks[0]); k=s.m.get_reference(blocks[0]); put('Base Color',(.9,.9,.88)); put('Emission Color',tuple(p.get(113,(1,1,1)))); b.inputs['Emission Strength'].default_value=min(6,max(1.5,p.get(110,1)*2)); mt['lamp']=1
        else:
            for x in r.values():
                if x is None: continue
                k=s.m.get_reference(x) or dict(enumerate(s.m.get_references(x))) if s.m.get_super_id(x)==0x82 else {0:x}
                for y in k.values():
                    if y is not None and s.m.get_super_id(y)==0xC10:
                        q=s.tex(t,y)
                        if q is not None: put('Base Color',q); return
            print('OTHER',c,mt.name,[s.params(x) for x in blocks][:1])
    def report(s):
        print('COUNT',s.count.most_common(40)); print('MISSING',len(s.miss),s.miss.most_common(60)); print('IMAGES',len([1 for x in s.img.values() if x]))

import sys, json, cv2, numpy as np
root=sys.argv[1]; data=json.load(open('units.json'))
SCALE={0:18.5,1:19.0,2:23.0}
out=[]
for h,flats in enumerate(data):
    im=cv2.imread(f'{root}/media/source/house-{h}.webp',cv2.IMREAD_GRAYSCALE)
    k=im.shape[1]/500; ppm=k*SCALE[h]
    wall=(im<70).astype(np.uint8)
    L=int(1.15*ppm)
    sealed=wall|cv2.morphologyEx(wall,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_RECT,(L,1)))|cv2.morphologyEx(wall,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_RECT,(1,L)))
    n,lab,stats,_=cv2.connectedComponentsWithStats((1-sealed).astype(np.uint8),connectivity=4)
    H,W=lab.shape
    res=[]
    for flat in flats:
        r={}
        for key,v in flat.items():
            P=np.array([[float(a) for a in p.split(',')] for p in v.split()])*k
            # majority label inside the hit polygon
            mask=np.zeros((H,W),np.uint8); cv2.fillPoly(mask,[P.astype(np.int32)],1)
            ls=lab[mask==1]; ls=ls[ls>0]
            if not len(ls): r[key]=None; continue
            l=int(np.bincount(ls).argmax()); x,y,w,hh,a=stats[l]
            border = x==0 or y==0 or x+w>=W or y+hh>=H
            area=a/ppm**2
            r[key]=None if border or area>80 or area<1 else dict(id=l,w=round(w/ppm,2),d=round(hh/ppm,2),area=round(area,1))
        res.append(r)
    out.append(res)
json.dump(out,open('comp.json','w'))
names=['Garten','Mittel','Strasse']
for h,res in enumerate(out):
    for f,r in enumerate(res):
        print(names[h],f+1,{k:(None if v is None else f"#{v['id']} {v['w']:.1f}x{v['d']:.1f} {v['area']}m2") for k,v in r.items()})

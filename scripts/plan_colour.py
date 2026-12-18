"""Colour the plan projections without moving any wall or object.

Higgsfield (Nano Banana 3) coloured each grey plan render; the results are in
media/masters/plans. The render is aligned to the grey original, then only its
colour is kept. Light and shapes come from the original (git show
3f77dc7:media/source/house-N.webp > /tmp/house-N.webp).
"""
import cv2, numpy as np, sys
R=sys.argv[1] if len(sys.argv)>1 else '/tmp/'
for i,name in [(i,f'media/masters/plans/house-{i}-render.webp') for i in range(3)]:
    a=cv2.imread(f'{R}house-{i}.webp'); b=cv2.imread(name)
    b=cv2.resize(b,a.shape[1::-1],interpolation=cv2.INTER_AREA)
    ga=(cv2.cvtColor(a,cv2.COLOR_BGR2GRAY)<70).astype(np.float32); gb=(cv2.cvtColor(b,cv2.COLOR_BGR2GRAY)<60).astype(np.float32)
    s=1024; A=cv2.GaussianBlur(cv2.resize(ga,(s,s),interpolation=cv2.INTER_AREA),(0,0),2); B=cv2.GaussianBlur(cv2.resize(gb,(s,s),interpolation=cv2.INTER_AREA),(0,0),2)
    W=np.eye(2,3,dtype=np.float32)
    cc,W=cv2.findTransformECC(A,B,W,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,200,1e-6),None,5)
    W[:,2]*=a.shape[1]/s
    bw=cv2.warpAffine(b,W,a.shape[1::-1],flags=cv2.INTER_LINEAR+cv2.WARP_INVERSE_MAP,borderValue=(255,255,255))
    iou=np.logical_and(ga>0,cv2.cvtColor(bw,cv2.COLOR_BGR2GRAY)<60).sum()/np.logical_or(ga>0,cv2.cvtColor(bw,cv2.COLOR_BGR2GRAY)<60).sum()
    la=cv2.cvtColor(a,cv2.COLOR_BGR2LAB).astype(np.float32); lb=cv2.cvtColor(bw,cv2.COLOR_BGR2LAB).astype(np.float32)
    ab=cv2.GaussianBlur(lb[...,1:],(0,0),5)
    # keep the original light, borrow a little of the rendered shading, take colour from the render
    L=0.75*la[...,0]+0.25*lb[...,0]
    out=np.dstack([L,ab]).clip(0,255).astype(np.uint8)
    out=cv2.cvtColor(out,cv2.COLOR_LAB2BGR)
    cv2.imwrite(f'media/source/house-{i}.webp',out,[cv2.IMWRITE_WEBP_QUALITY,90])
    print(i,'cc',round(cc,3),'IoU after align',round(iou,3))

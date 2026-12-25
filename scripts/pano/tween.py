"""Rendered key frames (every few frames) -> 24 fps 1080p film, in-betweens by optical flow.
uv run --with opencv-python-headless --with numpy python tween.py FRAMEDIR OUT.mp4 [OUT2.mp4 ...]"""
import sys,glob,os,subprocess,shutil
import cv2,numpy as np
d,outs=sys.argv[1],sys.argv[2:]
keys={int(os.path.basename(p)[:3]):p for p in sorted(glob.glob(d+"/*.png"))}; ks=sorted(keys); W,H=1920,1080
load=lambda k:cv2.resize(cv2.imread(keys[k]),(W,H),interpolation=cv2.INTER_LANCZOS4)
def flow(a,b):
    f=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); f.setUseSpatialPropagation(True)
    return f.calc(cv2.cvtColor(a,cv2.COLOR_BGR2GRAY),cv2.cvtColor(b,cv2.COLOR_BGR2GRAY),None)
gx,gy=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32))
def pull(img,f,t): return cv2.remap(img,gx-f[...,0]*t,gy-f[...,1]*t,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
ff=subprocess.Popen(["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","bgr24","-s",f"{W}x{H}","-r","24","-i","-","-vf","unsharp=5:5:0.35,scale=out_color_matrix=bt709:out_range=tv","-c:v","libx264","-crf","18","-preset","slow","-pix_fmt","yuv420p","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-g","24","-movflags","+faststart",outs[0]],stdin=subprocess.PIPE)
n=0; a=load(ks[0])
for k0,k1 in zip(ks,ks[1:]):
    b=load(k1); f01,f10=flow(a,b),flow(b,a)
    for k in range(k0,k1):
        t=(k-k0)/(k1-k0)
        x=a if t==0 else np.clip(pull(a,f01,t)*(1-t)+pull(b,f10,1-t)*t,0,255).astype(np.uint8)
        ff.stdin.write(x.tobytes()); n+=1
    a=b
ff.stdin.write(a.tobytes()); n+=1; ff.stdin.close(); ff.wait()
for o in outs[1:]: shutil.copyfile(outs[0],o)
print(d,n,"frames")

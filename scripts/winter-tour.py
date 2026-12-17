"""Assemble reviewed source edits. Run with uv run --with numpy --with opencv-python-headless python scripts/winter-tour.py .local-edits"""
import subprocess as sp
import sys
from pathlib import Path
import cv2 as cv
import numpy as np

base = Path(sys.argv[1])
web = Path("media/seasons")
cv.setNumThreads(4)
fps = 24
size = (1920,1080)
total = 2173 # exact frame at 90.5 seconds
grid = np.indices(size[::-1],dtype=np.float32)[::-1].transpose(1,2,0).copy()


def clip(i):
    # Keep the original dining / kitchen / bedroom section.
    path = base / ({7:"route-07.mp4",11:"flight.mp4"}.get(i, f"w{i}.mp4"))
    cap = cv.VideoCapture(str(path))
    length = 216 if i == 11 else 120 if i == 1 else 144 if i == 10 else 240
    count = int(cap.get(cv.CAP_PROP_FRAME_COUNT))
    assert abs(count/cap.get(cv.CAP_PROP_FPS)-length/fps)<.15, path
    cursor = -1
    start,end = {5:(0,108),11:(0,174),6:(42,240),10:(12,145)}.get(i,(0,length))
    for t in range(start,end):
        target = min(count-1,round(t*cap.get(cv.CAP_PROP_FPS)/fps))
        while cursor<target:
            ok, frame = cap.read()
            assert ok and frame.shape == (1080,1920,3),path
            cursor+=1
        if i==3 and t>116:
            # Neutralize the strong amber spill as the shot enters the apartment.
            weight = min(1,(t-116)/59)
            colors=np.arange(256,dtype="float32")[:,None]
            corrected=np.interp(colors[:,0],[0,30,60,90,130,180,255],[0,46,82,114,154,204,255])
            green=colors[:,0]*1.03
            red=np.interp(colors[:,0],[0,145,210,255],[0,126,175,255])
            target=np.column_stack([corrected,green,red])
            lut=np.clip(weight*target+(1-weight)*colors,0,255).astype("uint8")
            frame=cv.LUT(frame,lut[None,:,:])
            grey=cv.cvtColor(cv.cvtColor(frame,cv.COLOR_BGR2GRAY),cv.COLOR_GRAY2BGR)
            frame=cv.addWeighted(frame,1-.54*weight,grey,.54*weight,0)
        yield frame
    cap.release()


def match(a,b):
    # Align the walls at each join. Correct low-frequency exposure and
    # camera drift over the neighbouring frames without a double exposure.
    def small(im):
        return cv.resize(im,(640,360),interpolation=cv.INTER_AREA)
    left,right=small(a),small(b)
    dis=cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)
    flow=dis.calc(cv.cvtColor(left,cv.COLOR_BGR2GRAY),cv.cvtColor(right,cv.COLOR_BGR2GRAY),None)
    flow=cv.GaussianBlur(flow,(0,0),6)
    flow=cv.resize(np.clip(flow,-38,38)*3,size)
    half=cv.remap(a,grid-.5*flow,None,cv.INTER_LINEAR,borderMode=cv.BORDER_REFLECT)
    other=cv.remap(b,grid+.5*flow,None,cv.INTER_LINEAR,borderMode=cv.BORDER_REFLECT)
    delta=cv.GaussianBlur(small(other).astype('float32')-small(half),(0,0),10)
    # Include the mid-frequency changes (wall lights, differences in snow)
    # at the boundary after parallax correction.
    residual=cv.GaussianBlur(small(other).astype("float32")-small(half),(0,0),1.2)-delta
    return flow,cv.resize(np.clip(delta,-130,130),size),cv.resize(residual,size)


def join(left,right):
    flow,delta,residual=match(left[-1],right[0])
    n=len(left)
    for i in range(n):
        amount=float(.25*(1+np.cos(np.pi*(i+.5)/n)))
        for frames,j,sign in ((left,-1-i,1),(right,i,-1)):
            moving=cv.remap(frames[j],grid-(sign*amount)*flow,None,cv.INTER_CUBIC,borderMode=cv.BORDER_REFLECT)
            field = delta if i>=4 else delta+residual*(1-i/4)**2
            frames[j]=cv.addWeighted(moving,1,field,sign*amount,0,dtype=cv.CV_8U)


def render():
    held=[]
    for i in [1,2,3,4,5,11,6,7,8,9,10]:
        stream=clip(i)
        start=[next(stream) for _ in range(9)]
        if held: join(held,start)
        yield from held
        yield from start
        held=[]
        for frame in stream:
            held.append(frame)
            if len(held)>9: yield held.pop(0)
        print("clip",i,flush=True)
    yield from held


def ff(*args):
    return ['ffmpeg','-nostdin','-loglevel','error','-y',*map(str,args)]


# Match snow and facade midtones to the daylight winter reference.
levels = [0,32,80,128,180,220,255]
daylight = np.stack([np.interp(np.arange(256),levels,channel) for channel in (
    [7,33,76,117,169,211,251],
    [6,36,83,130,179,218,251],
    [7,45,96,146,197,235,255],
)],axis=1)
grades = [np.rint(daylight*w + np.arange(256)[:,None]*(1-w)).astype('uint8')[None,:,:]
          for w in np.linspace(0,1,101)]

def graded():
    for index, frame in enumerate(render()):
        weight = np.interp(index/fps,[0,19,22,34,37,46,49,66,71,91],
                                    [1,1,0,0,1,1,0,0,1,1])
        yield cv.LUT(frame, grades[round(weight*100)]) if weight else frame


def encode():
    raw = base/'winter.bgr'
    with raw.open('wb') as out:
        for frame in graded():
            out.write(memoryview(frame))
    assert raw.stat().st_size==total*1920*1080*3
    frames=np.memmap(raw,mode='r',dtype='uint8',shape=(total,1080,1920,3))
    cv.imwrite(str(web/'winter-arrival.webp'),frames[-1],[cv.IMWRITE_WEBP_QUALITY,96])
    for name,seq in [('forward',frames),('back',frames[::-1])]:
        args=ff('-f','rawvideo','-pix_fmt','bgr24','-s','1920x1080','-r','24','-i','pipe:0','-an','-pix_fmt','yuv420p','-c:v','libx264','-threads',6,'-preset','fast','-crf',16,'-g',16,'-maxrate','3200k','-bufsize','5800k','-movflags','+faststart',web/f'winter-{name}.mp4')
        with sp.Popen(args,stdin=sp.PIPE) as proc:
            for frame in seq: proc.stdin.write(memoryview(frame))
        assert proc.returncode==0
        print(name,flush=True)
    sp.run(ff('-i',web/'winter-forward.mp4','-vf','trim=end_frame=15,split=2[a][b];[b]reverse,trim=start_frame=1:end_frame=14,setpts=PTS-STARTPTS[c];[a][c]concat=n=2:v=1:a=0','-an','-c:v','libx264','-crf',16,web/'winter-opening.mp4'),check=True)

if __name__=='__main__':
    encode()

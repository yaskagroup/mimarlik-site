// 24 fps RGB video finishing pass for the evening flight. Keep the sky's
// warm horizon, lower the sunlit facade exposure, then light individual
// rooms inside their tracked window reveals without covering the frames.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <vector>
using namespace std;
constexpr int W = 1920, H = 1080;
struct RGB { unsigned char r,g,b; };
struct Pane { float x,y,w,h; };
// Facade measurements at one-second intervals for three window axes.
const Pane anchors[][3] = {
 {{1053,646,13,33},{1070,641,13,33},{1108,580,11,45}},
 {{1038,663,16,36},{1059,657,15,36},{1105,589,12,50}},
 {{1001,682,19,41},{1026,676,19,41},{1081,601,15,56}},
 {{938,702,24,46},{969,696,22,44},{1036,611,18,62}},
 {{850,719,29,50},{888,711,27,50},{970,618,22,68}},
 {{740,737,35,55},{786,729,33,54},{885,627,25,75}},
 {{612,759,40,59},{664,750,39,58},{781,642,29,81}},
 {{469,780,46,62},{528,771,44,61},{658,658,33,84}},
 {{325,794,50,63},{389,786,48,62},{529,670,36,87}},
 {{189,806,53,63},{256,798,51,62},{402,683,37,87}},
 {{72,825,52,61},{139,817,51,61},{285,704,38,88}}
};
float ramp(float t) {
  t=clamp(t,0.f,1.f);
  return t*t*(3-2*t);
}
unsigned char quant(float v) { return clamp(int(v+.5f),0,255); }
float luma(RGB c) { return .213f*c.r+.715f*c.g+.072f*c.b; }
Pane project(int f,int axis) {
  auto coord=[&](float Pane::*field){
    const int i=min(9,f/24);
    float t=(f-24*i)/24.f;
    float v=anchors[i][axis].*field, w=anchors[i+1][axis].*field;
    float a=i? (w-anchors[i-1][axis].*field)*.5f:w-v;
    float b=i<9? (anchors[i+2][axis].*field-v)*.5f:w-v;
    return v+(w-v)*ramp(t)+t*(1-t)*((1-t)*a-t*b);
  };
  return {coord(&Pane::x),coord(&Pane::y),coord(&Pane::w),coord(&Pane::h)};
}
void light(vector<RGB>& pixels, const vector<RGB>& src,Pane p,int axis) {
  // Use the moving pane coordinates rather than brightness thresholds:
  // sunlit curtains inside a window can be as bright as the facade.
  float a=p.x,top=p.y,b=a+p.w,bottom=top+p.h;
  const float strength[]={.93f,.79f,.70f};
  float w=b-a,h=bottom-top;
  if(w<6 || h<15) return;
  for(int y=top-16;y<=bottom+16;y++) {
    float l=a,r=b;
    for(int x=a-16;x<=b+16;x++) {
      auto &c=pixels[y*W+x];
      const float u=clamp((x-l)/w,0.f,1.f);
      const float v=(y-top)/h;
      const float d=min({float(x-l)-.135f*w,float(r-x)-.135f*w,
                         float(y-top)-.085f*h,float(bottom-y)-.09f*h});
      const float texture=clamp((luma(src[y*W+x])-29.f)/58.f,0.f,1.f);
      float glow=ramp(d/1.9f)*(.62f+.38f*texture)*(.93f+.07f*cosf(24*u))*
        (1-.28f*v+.15f*sinf(4*u))*strength[axis];
      float dx=(x-.5f*(a+b))/w, dy=(y-.5f*(top+bottom))/h;
      glow+=.08f*expf(-4.f*(dx*dx+dy*dy));
      c={quant(c.r+212*glow),quant(c.g+144*glow),quant(c.b+71*glow)};
    }
  }
}
int main(){
  vector<RGB> source(W*H),out(W*H);
  for(int f=0;f<=240;f++){
    if(fread(source.data(),sizeof(RGB),W*H,stdin)!=W*H) return 1;
    for(int y=0;y<H;y++){
      float height=1-ramp((y-303)/118.f);
      for(int x=0;x<W;x++){
        RGB c=source[y*W+x];
        float lum=luma(c);
        float sky=height*ramp((lum-56)/82);
        float lamp=ramp((lum-228)/19);
        float r=c.r*(.46f+sky*.34f)+lamp*143;
        float g=c.g*(.54f+sky*.19f)+lamp*101;
        float b=c.b*(.69f+sky*.07f)+lum*.04f+lamp*52;
        out[y*W+x]={quant(r+2),quant(g+3),quant(b+7)};
      }
    }
    for(int axis=0;axis<3;axis++) light(out,source,project(f,axis),axis);
    if(fwrite(out.data(),sizeof(RGB),W*H,stdout)!=W*H) return 2;
  }
}

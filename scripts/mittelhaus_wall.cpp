// Video restoration for the 1080p Mittelhaus take and both directions of the
// project film. Reads/writes planar YUV420p. Coordinates are in master pixels.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
using namespace std;
struct Key { double f,l,r,tl,tr,bl,br; };
// Measured outer corners of the print, including the moving window reveal.
const Key flight[]={
 {2690,1040,1058,415,410,420,426},{2700,1037,1069,409,407,420,433},
 {2710,1030,1070,410,405,427,441},{2720,1021,1075,410,401,449,467},
 {2725,1014,1077,405,398,463,479},{2735,1002,1077,400,396,486,501},
 {2742,984,1076,392,385,506,522},{2750,978,1074,374,370,524,539},
 {2755,978,1074,380,375,533,547},{2765,983,1076,381,374,550,560},
 {2775,992,1080,385,375,562,570},{2785,1005,1081,389,376,573,580},
 {2795,1013,1084,390,373,579,587},{2815,1020,1088,386,370,582,588},
 {2820,1021,1088,385,368,580,586},{2840,1029,1097,376,360,579,584},
 {2850,1033,1108,368,350,572,578},{2865,1047,1141,341,321,558,566},
 {2870,1053,1150,331,310,554,565},{2880,1066,1174,315,288,546,556},
 {2890,1084,1200,293,265,537,554},{2900,1101,1226,267,237,528,545},
 {2910,1116,1257,242,199,519,532},{2930,1152,1317,195,144,501,522},
 {2950,1183,1375,154,96,490,515},{2970,1197,1395,146,75,488,508},
 {3000,1201,1404,138,70,487,509},{3050,1206,1437,118,46,490,519},
 {3070,1210,1450,111,36,491,522},{3090,1228,1492,105,26,492,525},
 {3100,1259,1530,101,15,496,527},{3110,1317,1605,94,0,498,532},
 {3120,1413,1725,84,-21,500,537},{3130,1555,1908,69,-42,507,542},
 {3135,1653,2030,58,-60,508,552},{3140,1771,2170,48,-66,514,563},
 {3145,1900,2330,36,-80,519,575},{3148,1994,2430,24,-90,524,585}
};
const Key salon[]={
 {0,1197,1395,146,75,488,508},{30,1205,1432,118,48,490,519},
 {55,1208,1454,105,34,490,524},{75,1210,1478,90,21,501,534},
 {95,1200,1500,82,15,500,539}
};
double smooth(double t){ t=clamp(t,0.,1.);return t*t*(3-2*t); }
double mix(double a,double b,double t){return a+(b-a)*t;}
template<size_t N> Key at(const Key (&track)[N],int f){
 int i=1;while(i+1<N && f>track[i].f)++i;
 Key a=track[i-1],b=track[i];double t=(f-a.f)/(b.f-a.f);
 return {double(f),mix(a.l,b.l,t),mix(a.r,b.r,t),mix(a.tl,b.tl,t),
 mix(a.tr,b.tr,t),mix(a.bl,b.bl,t),mix(a.br,b.br,t)};
}
void plaster(unsigned char *p, unsigned char *Y,int channel,Key k){
 const int s=channel?2:1,w=1920/s;
 double f=k.f,L=k.l,R=k.r,W=R-L;
 bool glass=f>100 && f<2888;
 double pad=clamp(W*.13,9.,42.), fringe=pad*.53;
 // Each unoccluded side provides a soft vertical lighting profile. Preserve
 // the plaster's diffuse daylight falloff even when one side leaves frame.
 auto side=[&](double x,double y){
   int total=0,n=0,rad=max(2,int(pad*.36/s)),cx=round(x/s),cy=round(y/s);
   for(int v=max(0,cy-rad);v<=max(rad,cy+rad);++v)
    for(int u=max(0,cx-rad);u<=min(w-1,cx+rad);++u){
      total+=p[v*w+u];n++;
    }
   return total/double(max(1,n));
 };
 double rx=R+1.43*pad,lx=L-1.43*pad;
 double right=smooth((1916-rx)/50.)*(glass?smooth((f-2876)/12.):1.);
 for(int y=max(0,int((k.tr-pad)/s));y<=(k.br+pad)/s;++y){
   double yy=y*s;
   double a=side(lx,clamp(yy,k.tl-8,k.bl)),b=side(rx,clamp(yy,max(0.,k.tr-8),k.br));
   if(glass){
     double early=smooth((f-2775)/18.);
     double base=channel?(channel==1?121:134):42+.064*(yy-380);
     a=mix(base,a,early);
   }
   double extra=channel?(channel==1?-1.:0.):min(19.,W*.079);
   b=mix(a+extra,b,right);
   for(int x=max(0,int((L-pad)/s));x<min(w,int((R+pad)/s)+1);++x){
     double xx=x*s,t=(xx-L)/W;
     double dist=min({xx-L,R-xx,yy-mix(k.tl,k.tr,t),mix(k.bl,k.br,t)-yy});
     double m=smooth((dist+pad)/fringe);
     if(!m)continue;
     if(glass){
       int lum=Y[int(yy)*1920+int(xx)];
       if(f<2874 && xx>R-16 && lum>80)continue;
       // The pendant moves in front of the print as the camera passes the jamb.
       if(f>=2732 && f<=2772){
         double t=f-2745;
         double cx=982-1.16*t-.009*t*t, cy=448-.255*t-.029*t*t;
         m*=smooth((hypot(xx-cx,yy-cy)-(15.7+.18*t))/3.);
       }
       if(f<2776 && xx<L+27 && lum>74)continue;
       if(f<2755 && lum>80)continue;
     }
     double z=(xx-lx)/(rx-lx);
     double val=mix(a,b,z);
     if(!channel) val+=z*(1-z)*6 + ((x*137u+y*519u+x*y*73u)%101/100.-.5)*1.4;
     auto& dst=p[y*w+x];
     dst=clamp(int(round(mix(dst,val,m))),0,255);
   }
 }
}
int main(int argc,char**argv){
 if(argc!=2)return 1;
 int f=atoi(argv[1]);bool room=f==0;
 constexpr size_t area=1920*1080;
 vector<unsigned char> buf(area*3/2);
 while(fread(buf.data(),1,buf.size(),stdin)==buf.size()){
   if(room || (f>=2690 && f<=3148)){
     Key k=room?at(salon,f):at(flight,f);
     for(int c:{2,1,0})plaster(buf.data()+(c==2?area*5/4:c*area),buf.data(),c,k);
   }
   if(fwrite(buf.data(),1,buf.size(),stdout)!=buf.size())return 2;
   ++f;
 }
}

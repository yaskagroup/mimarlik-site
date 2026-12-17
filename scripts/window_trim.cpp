// Project a rectangular perimeter section onto tracked exterior openings.
// Width is measured in centimetres across the wall, not screen pixels.
#include <algorithm>
#include <cmath>
#include <cstdint>
using namespace std;
static inline float sat(float x) { return min(1.f, max(0.f, x)); }
static inline float smooth(float x) {
  x = sat(x);
  return x * x * (3 - 2 * x);
}
struct Edge {
  float a, b, c, w;
};
// Inward-facing half spaces of the four jambs. Integrate bevel and contact
// shading in screen space to retain a stable footprint on distant facades.
extern "C" void shade(uint8_t *image, int W, int H, float *jobs, int count) {
  // Each row stores clockwise corners from top left, visibility, opening
  // width and height in cm, visible top fraction, left occluder X and softness.
  for (int j = 0; j < count; j++) {
    float *q = jobs + j * 14;
    float weight = q[8], width = q[9], height = q[10], cap = q[11],
          clip = q[12], soft = q[13];
    float x0 = W, y0 = H, x1 = 0, y1 = 0;
    Edge edges[4];
    float pixels = 0;
    for (int k = 0; k < 4; k++) {
      int a = k * 2, b = (a + 2) % 8, op = (a + 6) % 8, op2 = (a + 4) % 8;
      float x = q[a], y = q[a + 1], dx = q[b] - x, dy = q[b + 1] - y;
      x0 = min(x, x0);
      y0 = min(y, y0);
      x1 = max(x, x1);
      y1 = max(y, y1);
      float l = max(1.f, hypot(dx, dy));
      float nx = -dy / l, ny = dx / l;
      float d = (nx * (q[op] + q[op2] - 2 * x) +
                 ny * (q[op + 1] + q[op2 + 1] - 2 * y)) *
                .5f;
      float w = d * 10 / (k % 2 ? width : height);
      pixels = max(pixels, w);
      edges[k] = {nx, ny, -nx * x - ny * y, w};
    }
    if (weight <= 0 || pixels > 125)
      continue;
    float pad = 1.6f * pixels + 5;
    int xlo = max(0, int(x0 - pad)), xhi = min(W, int(x1 + pad)),
        ylo = max(0, int(y0 - pad)), yhi = min(H, int(y1 + pad));
    float aa = 1.25f + min(1.8f, .025f * pixels) + soft;
    for (int y = ylo; y < yhi; y++) {
      for (int x = xlo; x < xhi; x++) {
        float d = 1e6f, outer = 1e6f, shadow = 1e6f;
        int innerSide = 0, outerSide = 0;
        for (int k = 0; k < 4; k++) {
          auto &e = edges[k];
          float z = e.a * (x + .5f) + e.b * (y + .5f) + e.c;
          if (z < d) {
            d = z;
            innerSide = k;
          }
          float w = e.w * (k == 0 ? cap : 1);
          float z2 = z + w;
          if (z2 < outer) {
            outer = z2;
            outerSide = k;
          }
          // Late sun high on the left. 3 mm relief above the substrate.
          shadow = min(shadow, z2 - (e.a * .019f + e.b * .044f) * w);
        }
        if (outer < -aa * 2 - pixels * .10f || d > aa * 2 + pixels * .14f)
          continue;
        uint8_t *p = image + 3 * (W * y + x);
        float L = p[1] * .59f + p[2] * .30f + p[0] * .11f;
        float outerCover = sat(.5f + outer / aa),
              innerCover = sat(.5f - d / aa);
        float w = max(.01f, edges[outerSide].w);
        // Dark glass, leaves, railing and foreground walls retain the plate.
        float exposure = smooth((L - 32) / 88);
        float occlusion = weight * (.08f + .92f * exposure);
        if (clip >= 0)
          occlusion *=
              smooth((x - clip - .072f * (y - (q[1] > 650 ? 805 : 335))) / 3);
        float face = outerCover * innerCover;
        float oc =
            sat(.5f + (shadow + .042f * w) / (aa * 1.5f)) * (1 - outerCover);
        float lip =
            sat(.5f + (edges[innerSide].w * .08f - d) / aa) * (1 - innerCover);
        float light = edges[outerSide].a * .52f + edges[outerSide].b * .85f;
        float bevel = sat(outerCover - sat(.5f + (outer - .04f * w) / aa));
        float shade = (.204f + .034f * sat(-d / w) + .016f * light);
        float f = occlusion * ((shade - 1) * face + bevel * .21f * light -
                               .36f * oc - .24f * lip);
        float tint = face * occlusion;
        for (int i = 0; i < 3; i++) {
          float v = p[i];
          // Carry the original shadow transitions and warm reflected light.
          float out =
              v * (1 + f) + tint * ((L - v) * .14f + float(1 - i) * 1.8f + 4.f);
          p[i] = uint8_t(min(255.f, max(0.f, out + .5f)));
        }
      }
    }
  }
}

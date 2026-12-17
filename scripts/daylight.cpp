// 1920x1080 RGB24 stream in/out. The key uses the unlit background of
// the matching model pass, constrained to panes in the finished shot.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <string>
using namespace std;
constexpr int W = 1920, H = 1080, P = 8192, Q = 4096;
struct Pixel {
  unsigned char c[3];
};
static Pixel pano[Q][P], frame[H][W];
static unsigned char reference[H][W], mask[H][W];
float mix(float a, float b, float t) { return a + (b - a) * t; }
float ramp(float a, float b, float t) {
  float f = clamp((t - a) / (b - a), 0.f, 1.f);
  return f * f * (3 - 2 * f);
}
unsigned char clipChannel(float x) { return clamp(x + .5f, 0.f, 255.f); }
// Shot mattes in units of 10px. No sky key on mirrors or closed curtains.
bool pane(int n, float x, float y, float u) {
  switch (n) {
  case 1:
    return x > 138 + 12 * u && y < 72;
  case 4:
    return x < 34 || (x > 110 && y < 78);
  case 6:
    return (x > 28 && x < 86 && y < 68) || (x > 115 && y < 67);
  case 10:
    return x > 128 && y < 93;
  case 11:
    return x > 100 && x < 142 && y < 65;
  case 12:
    return (x < 40 && y < 84) || (x > 102 && y > 7 && y < 77);
  case 14:
    return (x < 55 && y < 91) || (x >= 55 && x < 89 && y > 10 && y < 70);
  case 15:
    return x > 122 && x < 169 && y < 72;
  case 17:
    return x < 48 && y < 91;
  case 18:
    return x < 27;
  case 20:
    return x > 143 && x < 157 && y < 76;
  case 26:
    return x > 65 && x < 84 && y < 56;
  case 29:
    return x > 86 && x < 166 && y > 6 && y < 72;
  case 37:
    return x > 44 && x < 90 && y < 97;
  case 41:
    return x > 169 && y < 28;
  case 47:
    return (x > 98 && x < 125 && y < 81) || x > 158;
  case 48:
    return x > 182 && y < 93;
  case 49:
    return x > 82 && x < 109 && y > 13 && y < 71;
  default:
    return false;
  }
}
int main(int argc, char **argv) {
  if (argc != 7)
    return 1;
  int n = atoi(argv[1]), floor = atoi(argv[2]), count = atoi(argv[3]);
  ifstream keys(argv[4]);
  string line, unit, room;
  for (int i = 0; i < n; i++)
    getline(keys, line);
  float x0, y0, x1, y1, tx, ty, z = 54, fov = 83, shift = .25;
  istringstream row(line);
  if (!(row >> unit >> room >> x0 >> y0 >> x1 >> y1 >> tx >> ty))
    return 2;
  row >> z >> fov >> shift;
  bool useRef = string(argv[6]) != "-";
  if (floor >= 0 &&
      !ifstream(argv[5], ios::binary).read((char *)pano, sizeof(pano)))
    return 3;
  ifstream pass;
  if (useRef)
    pass.open(argv[6], ios::binary);
  float lens = tanf(fov * M_PI / 360),
        scale = (unit[0] == '2' ? 1.7 : 2.22) * .0254 / 18;
  // Centre the view on trees and distant hills. Keep yaw fixed in world
  // space throughout each dolly, including when a window leaves the frame.
  float aim = atan2f(ty-y0, tx-x0);
  float center = .445f;
  if (n == 1 || n == 10 || n == 11 || n == 15 || n == 20 || n == 41 || n == 48)
    center = .37f;
  if (n == 14 || n == 17 || n == 18 || n == 37) center = .53f;
  // Upper storeys look over the near garden. Use the wooded ridgeline
  // of the same HDR panorama beyond the crowns, with less translation
  // parallax at greater range. Account for off-centre glazing.
  if (floor == 2) {
    float bearing = .62f;
    switch (n) {
    // High bathroom and dining windows catch only the skyline.
    // Keep a branch tip in the narrow opening to give it depth.
    case 41: bearing = .365f; break;
    case 20: bearing = .408f; break;
    case 26: bearing = .524f; break;
    case 1: case 10: case 11: case 15: case 48:
      bearing = .515f; break;
    case 4: case 6: case 47:
      bearing = .582f; break;
    case 14: case 17: case 18: case 37:
      bearing = .698f; break;
    case 12: case 29:
      bearing = .56f; break;
    }
    center = bearing;
    scale *= .24f;
  } else if (floor == 1) {
    scale *= .68f;
  }
  float grade[256];
  for (int i = 0; i < 256; i++)
    grade[i] = mix(-8, 11, ramp(56, 192, i)) - 9 * ramp(215, 255, i);
  for (int f = 0; f < count; f++) {
    if (fread(frame, 1, sizeof(frame), stdin) != sizeof(frame))
      return 4;
    if (useRef) {
      if (!pass.read((char *)reference, sizeof(reference)))
        return 5;
      // Allow for subpixel antialiasing and slight motion of the final render.
      for (int j = 0; j < H; j++)
        for (int i = 0; i < W; i++) {
          unsigned char v = reference[j][i];
          if (v < 243 && i >= 5 && i < W - 5)
            v = max(reference[j][i - 5], reference[j][i + 5]);
          mask[j][i] = v;
        }
    }
    // Edge-on panes enter frame behind a dark jamb. Follow the jamb
    // on every scanline, including the sloping sill. Bright wall is outside.
    if (n == 18 || n == 48 || n == 41) {
      for (int j = 0; j < H; j++) {
        bool inside = false;
        for (int k = 0; k < 340; k++) {
          int i = n == 18 ? 339 - k : W - 340 + k;
          const auto p = frame[j][i].c;
          if (p[1] < 88)
            inside = true;
          mask[j][i] = inside ? 255 : 0;
        }
      }
    }
    if (n == 11 && floor > 0) {
      // Follow the open casement in bedroom 2. The dark outer frame
      // bounds the view on the right, a narrow stile on the left.
      int right = 1540;
      while (right > 1100 && frame[230][right].c[1] > 75) --right;
      while (right > 1100 && frame[230][right].c[1] <= 75) --right;
      int left = right - 60;
      while (left > 1000 && frame[230][left].c[1] > 75) --left;
      if (right - left < 105 || right - left > 148) return 7;
      for (int i = 1000; i < 1420; ++i) {
        bool open = true;
        for (int j = 649; j >= 0; --j) {
          if (j < 230 && frame[j][i].c[1] < 82) open = false;
          mask[j][i] = (open && i > left && i <= right) ? 255 : 0;
        }
      }
    }
    if (n == 48) {
      // The bedside cabinet is also dark. Keep only pixels past the
      // vertical frame and above the sloping dark sill.
      for (int i = 1820; i < W; i++) {
        bool above = false;
        for (int j = H - 1; j >= 0; j--) {
          if (frame[j][i].c[1] < 100)
            above = true;
          if (!above || !mask[240][i])
            mask[j][i] = 0;
        }
      }
    }
    if (n == 14) {
      // Scan upwards inside the moving jambs. Stop at the lintel, even
      // when the plaster above it has almost the same colour as a leaf.
      for (int i = 0; i < 900; ++i) {
        bool inPane = i < 532 - f || (i >= 702 - f && i < 866 - f);
        for (int j = 322; j >= 0; --j) {
          if (frame[j][i].c[1] < 80) inPane = false;
          mask[j][i] = inPane ? 255 : 0;
        }
      }
    }
    float t = float(f) / (count - 1), u = t * .32f + t * t * (3 - 2 * t) * .68f;
    float x = mix(x0, x1, u), y = mix(y0, y1, u), yaw = atan2f(ty - y, tx - x);
    float pan[W], vertical[W];
    for (int i = 0; i < W; i++) {
      float r = (2 * (i + .5f) / W - 1) * lens, angle = yaw + atanf(r);
      float a = cosf(angle) + (x - x0) * scale,
            b = sinf(angle) + (y - y0) * scale;
      float s = center + (atan2f(b, a) - aim) / (2 * M_PI);
      pan[i] = P * (s - floorf(s));
      vertical[i] = .5625f * lens / sqrtf((1 + r * r) * (a * a + b * b));
    }
    for (int j = 0; j < H; j++)
      for (int i = 0; i < W; i++) {
        auto p = frame[j][i].c;
        int r = p[0], g = p[1], b = p[2], lum = (r + 2 * g + b) >> 2;
        float adj = grade[lum], shadow = 1 - ramp(45, 175, lum);
        float out[] = {r + adj + .19f * (r - lum) - 3 * shadow,
                       g + adj + .19f * (g - lum),
                       b + adj + .19f * (b - lum) + 7 * shadow + 2};
        // Match the warmer directional light in the furnished reference
        // without adding colour casts to highlights or black window frames.
        if (unit[0] == '0' && (room == "living" || room == "dining")) {
          float mid = ramp(25, 110, lum) * (1 - ramp(195, 245, lum));
          float contrast = -9 * mid + 3 * ramp(212, 244, lum);
          out[0] += contrast + 5 * mid;
          out[1] += contrast;
          out[2] += contrast - 6 * mid;
        }
        if (floor >= 0 && (lum > 160 || n == 14 || n == 11) && pane(n, i * .1f, j * .1f, u)) {
          int m = (useRef || n == 18 || n == 48 || n == 41) ? mask[j][i] : 255;
          if (useRef && m < 243 && j >= 5 && j < H - 5)
            m = max(mask[j - 5][i], mask[j + 5][i]);
          if (n == 10 && i > 1810)
            m = 255;
          bool soft = n == 4 || n == 17 || n == 18 || n == 29 || n == 37 ||
                      n == 47 || n == 48;
          float low = soft ? 152 : (n == 12 ? 208 : 192);
          float high = soft ? 186 : (n == 6 || n == 10 ? 237 : 222);
          float alpha = ramp(234, 248, m) * ramp(low, high, min({r, g, b})) *
                        (1 - ramp(29, 43, r - b));
          if (n == 11) {
            // Keep the warm deck and reveals, and the fine metal balusters.
            alpha = floor > 0 && mask[j][i] ? ramp(56, 112, g) *
                    (1 - ramp(2, 10, r - g)) : 0;
          }
          if (n == 14) {
            // The new dining take already contains yellow-green foliage.
            // Follow its chroma inside the moving black jambs, preserving
            // the foreground chairs, tabletop, plank floor and balusters.
            bool deck = i < 532 - f;
            bool inside = deck || (i >= 702 - f && i < 866 - f);
            float foliage = ramp(18, 31, g-b) * (1-ramp(4, 15, r-g));
            if (j <= 322) inside = inside && mask[j][i];
            if (!inside) alpha = 0;
            else if (deck) {
              // Below the balusters preserve the warm decking. Do not
              // leave a horizontal band of the original yellow canopy.
              float timber = ramp(15, 30, r-g) * ramp(650, 680, j);
              float reveal = (i < 350 - f || j > 475) ? 1.f : ramp(5, 20, g-b);
              alpha = ramp(66, 120, g) * reveal * (1-timber);
              if (i > 340 - f && j > 475) alpha *= ramp(5, 20, g-b);
            } else if (j < 520) alpha = ramp(65, 123, g);
            else alpha = foliage * ramp(67, 114, g);
          }
          if (n == 29 && j > 500 && b < 193)
            alpha *= ramp(180, 193, b);
          if (n == 41)
            alpha *= ramp(227, 242, b);
          if (n == 18 || n == 48)
            alpha *= 1 - ramp(11, 19, r - b);
          if (n == 12)
            alpha *= 1 - ramp(8, 16, r - b);
          if (n == 4 && i > 1000 && j < 530 && r > 235)
            alpha *= 1 - ramp(16, 24, r - b);
          if (alpha > 0) {
            float slope = (1 - 2 * (j + .5f) / H - shift) * vertical[i];
            // Keep the lower edge in foliage even for a downward
            // viewing ray. Smoothly roll off below the horizon so
            // distant treetops never turn into a repeated last row.
            float v = .477f - atanf(slope) / M_PI;
            if (floor > 0) {
              float horizon = floor == 2 ? .489f : .465f;
              float angle = -atanf(slope) / M_PI;
              float span = floor == 2 ? .069f : .115f;
              float pitch = angle * (floor == 2 ? .56f : .92f);
              v = horizon + (pitch > 0 ? span * tanhf(pitch / span) : pitch);
            }
            float py = clamp(v * Q, 0.f, float(Q - 2)), px = pan[i];
            int a = int(px) % P, c = (a + 1) % P, h = int(py);
            float fx = px - int(px), fy = py - h;
            for (int k = 0; k < 3; k++) {
              auto sample = [&](int l) {
                return mix(pano[l][a].c[k], pano[l][c].c[k], fx);
              };
              float env = mix(sample(h), sample(h + 1), fy);
              // Retain cool skylight instead of clipping the open sky
              // to the plaster white of the source render.
              if (floor > 0) {
                float sky = ramp(.488f, .40f, v) * ramp(163, 228, env);
                env -= sky * (k == 0 ? 44.f : k == 1 ? 24.f : 8.f);
              }
              float glass = 29 + .92f * env + .08f * (lum - 220);
              glass -= .52f * max(0.f, glass - 233);
              out[k] = mix(out[k], glass, alpha);
            }
          }
        }
        for (int k = 0; k < 3; k++)
          p[k] = clipChannel(out[k]);
      }
    if (fwrite(frame, 1, sizeof(frame), stdout) != sizeof(frame))
      return 6;
  }
}

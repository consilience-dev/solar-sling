// Marches the view ray through one cloud, front to back. Writes light, and in alpha what still shines through.
// For a still (see still.ts) it writes how much of each kind of light there is, before colour, speed and shift.
#include <relativity>
#include <nebula-medium>
#include <nebula-light>
uniform bool uIsStill;
uniform vec3 uOrigin;         // camera in the cloud's frame
uniform mat3 uToLocal;        // world directions to the cloud's frame
uniform float uSteps;
uniform float uSoften;       // extra blur of the noise when steps are few, so that they do not skip over detail
uniform float uFootprint;     // angle of one pixel, rad
uniform vec3 uLight[2];       // directions to the brightest stars nearby, cloud frame
uniform vec4 uOccluder[4];    // solid spheres in the cloud's frame
uniform int uOccluders;
uniform sampler2D uBlueNoise;
in vec3 vRay;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outRim;

const float NOISE_TEXELS = 64.0;

float nearness(float t) { return clamp(0.3 + 1.6 * t, 0.3, 1.0); }

void main() {
  outColor = vec4(0.0, 0.0, 0.0, uIsStill ? 0.0 : 1.0);
  outRim = vec4(0.0, 0.0, 1.0, 0.0);
  // The cloud is marched where it really is, so undo the aberration of this pixel's ray first.
  vec3 seen = normalize(vRay);
  vec3 rd = uIsStill ? seen : uToLocal * relUnaberrate(seen);
  float b = dot(uOrigin, rd);
  float h = b * b - dot(uOrigin, uOrigin) + 1.0;
  if (h <= 0.0) return;
  h = sqrt(h);
  float near = max(-b - h, 0.0);
  float far = h - b;
  for (int i = 0; i < uOccluders; i++) {
    vec3 oc = uOrigin - uOccluder[i].xyz;
    float ob = dot(oc, rd);
    float oh = ob * ob - dot(oc, oc) + uOccluder[i].w * uOccluder[i].w;
    if (oh > 0.0 && -ob - sqrt(oh) > 0.0) far = min(far, -ob - sqrt(oh));
  }
  if (far <= near) return;

  float base = max((far - near) / uSteps, MIN_STEP * 2.0 / uSteps);
  float jitter = texelFetch(uBlueNoise, ivec2(gl_FragCoord.xy) & 63, 0).r;
  float t = near;
  float stride = 1.0;
  float through = 1.0;
  vec4 glow = vec4(0.0);
  vec2 rim = vec2(0.0);
  int steps = int(uSteps);
  for (int i = 0; i < MAX_STEPS; i++) {
    if (i >= steps || t >= far || through < 0.02) break;
    // Short steps are allowed early on, when gas in front hides what is behind. Later ones catch up,
    // so the march always reaches the far side. Steps also grow with distance from the camera.
    float pace = (far - t) / float(steps - i) * mix(0.35, 1.0, float(i) / float(steps));
    float dt = min(max(base * stride * nearness(t), pace), far - t);
    // The dither covers the whole of every step. Moving only the first one would leave slices behind longer steps.
    float at = t + dt * jitter;
    vec3 p = uOrigin + rd * at;
    float lod = max(uSoften, log2(max(at * uFootprint * NOISE_TEXELS, 1e-4)));
#ifdef SHADED
    // One extra look toward the star inside, and one toward each outside star.
    vec3 toStar = uStar.xyz - p;
    float reach = min(length(toStar), SHADE_REACH);
    float shade = uStar.w > 0.0 ? SHADE * coarse(p + normalize(toStar) * reach, lod) : SHADE;
    vec2 lit = vec2(0.0);
    for (int k = 0; k < 2; k++) {
      if (!isLit(k)) continue;
      float s = SHADE * coarse(p + uLight[k] * SHADE_REACH, lod);
      if (k == 0 && uStar.w <= 0.0) shade = s;
      lit[k] = exp(-s);
    }
#else
    const float shade = 0.0;
    const vec2 lit = vec2(0.0);
#endif
    Medium m = mediumAt(p, lod, shade);
    // The gas thins out around the ship, so the crew can always see a little way ahead.
    float air = mix(CLEARING, 1.0, smoothstep(0.02, 0.32, at));
    m.sigma *= air;
    m.glow *= air;
    float tau = m.sigma * dt;
    float solid = exp(-tau);
    float path = tau > 1e-4 ? (1.0 - solid) / m.sigma : dt;
    glow += through * path * m.glow;
    rim += through * path * m.glow.w * lit;
    through *= solid;
    stride = m.stride;
    t += dt;
  }
  // The last few percent are spent, so an opaque core does not leave a hard cut.
  through = max(0.0, (through - 0.02) / 0.98);
  if (uIsStill) {
    outColor = glow;
    outRim = vec4(rim, through, 0.0);
  } else {
    outColor = vec4(cloudLight(glow, rim, relDopplerApparent(seen)), through);
  }
}

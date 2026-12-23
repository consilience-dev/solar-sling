// Marches the view ray through one cloud, front to back. Writes light, and in alpha what still shines through.
#include <relativity>
#include <nebula-medium>
uniform vec3 uOrigin;         // camera in the cloud's frame
uniform mat3 uToLocal;        // world directions to the cloud's frame
uniform float uSteps;
uniform float uSoften;       // extra blur of the noise when steps are few, so that they do not skip over detail
uniform float uFootprint;     // angle of one pixel, rad
uniform vec3 uLight[2];       // directions to the brightest stars nearby, cloud frame
uniform vec3 uLightColor[2];
uniform vec4 uOccluder[4];    // solid spheres in the cloud's frame
uniform int uOccluders;
uniform vec3 uHot;
uniform vec3 uSkin;
uniform vec3 uBody;
uniform vec3 uDust;
uniform float uLightK;
uniform float uGain;
uniform sampler2D uLines; // rows: hot, skin, body; columns: ln D
uniform sampler2D uBlueNoise;
in vec3 vRay;
out vec4 outColor;

const float NOISE_TEXELS = 64.0;

// Light scattered by fine dust. Grains scatter as a power of the wavelength, and a power law keeps its colour
// when it is shifted, so only the starlight on it changes: a blackbody at D * T.
// relSurface would fade the colour to neutral outside the visible band, which turned blue clouds olive.
vec3 scatter(vec3 rgb, vec3 starlightGain) { return rgb * starlightGain; }

float nearness(float t) { return clamp(0.3 + 1.6 * t, 0.3, 1.0); }

void main() {
  outColor = vec4(0.0, 0.0, 0.0, 1.0);
  // The cloud is marched where it really is, so undo the aberration of this pixel's ray first.
  vec3 seen = normalize(vRay);
  vec3 rest = relUnaberrate(seen);
  float D = relDopplerApparent(seen);
  vec3 rd = uToLocal * rest;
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

  vec3 starlightGain = uRelBeta == 0.0 ? vec3(1.0) : relBlackbody(uLightK, D) / max(relBlackbodyTexel(uLightK).rgb, REL_MIN_CHROMA);
  // The Doppler factor depends only on direction, so each gas has one colour along the whole ray.
#ifdef LINES
  // relLine over all lines of each gas, summed ahead of time (lines.ts).
  float u = clamp((log(D) - TABLE_MIN_LN) / (TABLE_MAX_LN - TABLE_MIN_LN), 0.0, 1.0);
  u = (u * (TABLE_SIZE - 1.0) + 0.5) / TABLE_SIZE;
  float exact = pow(D, 4.0 * uRelBeam - TABLE_GAIN);
  vec3 hot = textureLod(uLines, vec2(u, 1.0 / 6.0), 0.0).rgb * exact;
  vec3 skin = textureLod(uLines, vec2(u, 0.5), 0.0).rgb * exact;
  vec3 body = textureLod(uLines, vec2(u, 5.0 / 6.0), 0.0).rgb * exact;
#else
  vec3 hot = scatter(uHot, starlightGain);
  vec3 skin = scatter(uSkin, starlightGain);
  vec3 body = scatter(uBody, starlightGain);
#endif
  vec3 dust = scatter(uDust, starlightGain);
  vec3 starlight[2];
  for (int i = 0; i < 2; i++) starlight[i] = scatter(uLightColor[i], starlightGain);

  float base = max((far - near) / uSteps, MIN_STEP * 2.0 / uSteps);
  float jitter = texelFetch(uBlueNoise, ivec2(gl_FragCoord.xy) & 63, 0).r;
  // Steps grow with distance, so what is close to the camera gets the finest ones.
  float dt = base * nearness(near);
  float t = near + dt * jitter;
  float through = 1.0;
  vec3 color = vec3(0.0);
  int steps = int(uSteps);
  for (int i = 0; i < MAX_STEPS; i++) {
    if (i >= steps || t > far || through < 0.02) break;
    vec3 p = uOrigin + rd * t;
    float lod = max(uSoften, log2(max(t * uFootprint * NOISE_TEXELS, 1e-4)));
#ifdef SHADED
    // One extra look toward the star inside, and one toward each outside star.
    vec3 toStar = uStar.xyz - p;
    float reach = min(length(toStar), SHADE_REACH);
    float shade = uStar.w > 0.0 ? SHADE * coarse(p + normalize(toStar) * reach, lod) : SHADE;
    vec3 rim = vec3(0.0);
    for (int k = 0; k < 2; k++) {
      if (uLightColor[k].r + uLightColor[k].g + uLightColor[k].b <= 0.0) continue;
      float s = SHADE * coarse(p + uLight[k] * SHADE_REACH, lod);
      if (k == 0 && uStar.w <= 0.0) shade = s;
      rim += starlight[k] * exp(-s);
    }
#else
    const float shade = 0.0;
    const vec3 rim = vec3(0.0);
#endif
    Medium m = mediumAt(p, lod, shade);
    // The gas thins out around the ship, so the crew can always see a little way ahead.
    float air = mix(CLEARING, 1.0, smoothstep(0.02, 0.32, t));
    m.sigma *= air;
    m.glow *= air;
    // Short steps are allowed early on, when gas in front hides what is behind. Later ones catch up,
    // so the march always reaches the far side.
    float pace = (far - t) / float(steps - i) * mix(0.35, 1.0, float(i) / float(steps));
    float next = max(base * m.stride * nearness(t), pace);
    // Each sample stands for the ground from half a step behind it to half a step ahead.
    float span = 0.5 * (dt + next);
    dt = next;
    float tau = m.sigma * span;
    float solid = exp(-tau);
    float path = tau > 1e-4 ? (1.0 - solid) / m.sigma : span;
    vec3 light = hot * m.glow.x + skin * m.glow.y + body * m.glow.z + dust * m.glow.w + dust * rim * m.glow.w * RIM;
    color += through * path * light;
    through *= solid;
    t += next;
  }
  // The last few percent are spent, so an opaque core does not leave a hard cut.
  through = max(0.0, (through - 0.02) / 0.98);
  outColor = vec4(color * uGain, through);
}

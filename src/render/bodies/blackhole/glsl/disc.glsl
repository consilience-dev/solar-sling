// The glowing gas. Local space: the disc lies in z = 0 and the hole spins about +z times uSense.
uniform float uSense;
uniform float uInner;        // horizon radii, already tightened by spin
uniform float uOuter;
uniform float uDiscK;        // temperature at the inner edge
uniform float uDiscGain;     // 0 = no disc
uniform float uSaturation;
uniform float uDust;         // reddening at the outer edge
uniform float uSwirl;        // streamline strength
uniform vec3 uSwirlColor;
uniform float uClock;
uniform float uTurnover;     // seconds before a sheared streak pattern is renewed
uniform float uOrbitRate;    // rad/s of the gas at r = 1
uniform vec2 uSeedShift;
uniform float uFootprint;    // size of a pixel at the hole, horizon radii
uniform sampler2D uGas;      // angle x radius: streaks, clouds, filaments, knots

#ifdef NEAR
float gFootprint = 0.01;     // size of a pixel where this ray meets the gas, horizon radii
#else
#define gFootprint uFootprint
#endif

const vec2 GAS_TEXELS = vec2(512.0, 256.0);
#ifdef NEAR
const int FINER = 2;
// Repeats round the hole (whole numbers, or there is a seam) and across, for each layer.
const vec2 FINE[FINER] = vec2[](vec2(2.0, 2.7), vec2(5.0, 7.3));
const float FINE_DEPTH = 1.1;
#endif
const float GAS_RADIAL = 0.13;   // texture repeats per horizon radius

// Two copies of the pattern, each wound up by the gas for a while and then faded out and renewed,
// so inner gas laps outer gas for ever without the streaks becoming infinitely thin.
vec4 gasPattern(float r, float angle, float height, float blur) {
  float rate = uOrbitRate * pow(r, -1.5);
  float lod = log2(max(blur * GAS_RADIAL * GAS_TEXELS.y, 1.0));
#ifdef NEAR
  // Finer strands inside the broad ones. Each fades to its own mean before a pixel is too large to show it.
  vec3 mean = textureLod(uGas, vec2(0.5), 20.0).rgb;
#endif
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 2; i++) {
    float phase = uClock / uTurnover + 0.5 * float(i);
    float age = fract(phase);
    float turn = angle - rate * (age + 0.35) * uTurnover;
    vec2 uv = vec2(turn / 6.2831853, r * GAS_RADIAL + height * 0.1) + uSeedShift +
              vec2(0.37, 0.61) * (floor(phase) + 0.5 * float(i));
    vec4 gas = textureLod(uGas, uv, lod);
#ifdef NEAR
    for (int k = 0; k < FINER; k++) {
      vec2 grain = FINE[k];
      float fineLod = log2(max(blur * GAS_RADIAL * GAS_TEXELS.y * grain.y, 1.0));
      vec3 fine = textureLod(uGas, uv * grain + 0.31 * float(k + 1), fineLod).rgb - mean;
      gas.rgb = max(gas.rgb * (1.0 + FINE_DEPTH * fine), 0.0);
    }
#endif
    sum += gas * (1.0 - abs(2.0 * age - 1.0));
  }
  return sum;
}

// Received over emitted frequency for gas on a circular orbit. `dir` is the traced direction, from
// the observer into the scene, so the light itself leaves along -dir.
float gasDoppler(float r, vec3 radial, vec3 dir) {
  float speed = sqrt(0.5 / r);
  vec3 flow = uSense * normalize(vec3(-radial.y, radial.x, 0.0) + vec3(1e-6, 0.0, 0.0));
  return sqrt((1.0 - speed * speed) * max(1.0 - 1.0 / r, 0.0)) / (1.0 + speed * dot(flow, dir));
}

vec3 gasColor(float tempK, float D, float dust) {
  vec3 hue = pow(max(relBlackbodyTexel(tempK * D).rgb, 1e-4), vec3(uSaturation));
  hue *= exp(-dust * uDust * vec3(0.06, 1.5, 4.2));
  return hue * min(pow(D, 3.0 * uRelBeam), REL_MAX_GAIN);
}

// Thin disc at one crossing. Premultiplied colour and coverage. `squeeze` is how much smaller than
// life this image is: light that went once around shows the whole disc in a hair-thin band.
vec4 thinDisc(float r, vec3 radial, vec3 dir, float shipD, float squeeze) {
  vec4 result = vec4(0.0);
  float slant = 1.0 / max(abs(dir.z), 0.12);
  float angle = uSense * atan(radial.y, radial.x);
  float x = (r - uInner) / (uOuter - uInner);
  if (uDiscGain > 0.0 && x > -0.05 && x < 1.25) {
    vec4 gas = gasPattern(r, angle, 0.0, gFootprint * slant * squeeze);
    float tempK = uDiscK * pow(max(r / uInner, 0.6), -0.75);
    float D = gasDoppler(r, radial, dir) * shipD;
    float inside = smoothstep(-0.012, 0.03, x);
    // The outer rim frays into separate filaments instead of ending on a circle.
    float rim = 1.0 - smoothstep(0.35, 1.15, x + 0.55 * (0.5 - gas.g) + 0.35 * (0.5 - gas.r));
    float streak = mix(0.12, 1.1, gas.r * gas.r) * mix(0.4, 1.35, gas.g) + 1.1 * gas.b * gas.b * (0.4 + x);
    float lane = smoothstep(0.18, 0.5, gas.r + 0.5 * gas.g + 0.35 * (1.0 - x));
    float light = pow(max(r / uInner, 0.6), -2.3) * streak * mix(0.12, 1.0, lane);
    light += 1.1 * gas.a * exp(-1.6 * max(x, 0.0));
    light += 0.75 * exp(-max(x, 0.0) * 26.0); // hot inner lip
    float cover = inside * rim * clamp(0.88 + 0.5 * gas.r + 0.4 * gas.b - 0.4 * x, 0.0, 1.0);
    cover = 1.0 - pow(1.0 - 0.97 * cover, min(slant, 3.0) * 0.75);
    vec3 color = gasColor(tempK * mix(0.86, 1.16, gas.r), D, pow(max(x, 0.0), 0.62) * (1.3 - 0.6 * gas.b));
    result = vec4(color * light * uDiscGain * cover, cover);
  }
  float zone = smoothstep(4.6, 3.6, r) * smoothstep(2.0, 2.7, r);
  if (uSwirl > 0.0 && zone > 0.0) {
    vec4 flow = gasPattern(r, angle + 2.2 * log(r), 0.0, gFootprint * slant * squeeze);
    float line = smoothstep(0.42, 0.95, flow.b) + 0.35 * flow.r * flow.r;
    result.rgb += (1.0 - result.a) * uSwirl * zone * line * uSwirlColor;
  }
  return result;
}

#ifdef THICK
uniform float uPuff;         // height over radius
uniform float uFlowRise;     // sine of the steepest angle at which there still is gas
const float FLOW_EDGE = 2.2; // in flow heights, below 2% of the density from here on
// Hot flow of a starved giant: light and coverage per unit length.
// `ends` holds the heights where this stretch of the ray begins and stops. The vertical profile is
// integrated exactly between them, so a few samples give a smooth flow without grain.
float gaussSum(float x) {
  float s = x * x;
  return sign(x) * sqrt(1.0 - exp(-s * (1.2732 + 0.147 * s) / (1.0 + 0.147 * s)));
}

vec4 thickFlow(vec3 p, vec2 ends, float len, vec3 dir, float shipD) {
  float ground = length(p.xy);
  float r = length(p);
  float x = (ground - uInner) / (uOuter - uInner);
  float tall = uPuff * ground * (1.0 + 0.25 * smoothstep(0.0, 1.0, x));
  float z = p.z / tall;
  vec2 h = ends / tall;
  if (min(h.x * h.x, h.y * h.y) > FLOW_EDGE * FLOW_EDGE && h.x * h.y > 0.0 || x > 1.3 || r < 1.02) return vec4(0.0);
  // One sample stands for the whole stretch, so it sees the gas blurred over that length.
  float blur = uFootprint + 1.1 * len * min(max(abs(h.x), abs(h.y)), 1.0);
  vec4 gas = gasPattern(max(ground, 1.0), uSense * atan(p.y, p.x), z, blur);
  float k = sqrt(mix(1.9, 0.9, gas.g));
  float span = h.y - h.x;
  float body = abs(span) < 0.02 ? exp(-k * k * z * z)
                                : 0.886227 * (gaussSum(k * h.y) - gaussSum(k * h.x)) / (k * span);
  float inside = smoothstep(-0.16, 0.14, x);
  float rim = 1.0 - smoothstep(0.1, 1.15, x + 0.5 * (0.5 - gas.g));
  float dense = body * inside * rim;
  float D = gasDoppler(max(r, 1.05), p / max(ground, 1e-3), dir) * shipD;
  float glow = pow(max(ground / uInner, 0.7), -2.3);
  float clumps = 0.05 + 3.6 * gas.r * gas.r * gas.g + 2.2 * gas.b * gas.b + 2.6 * gas.a;
  float tempK = uDiscK * pow(max(ground / uInner, 0.7), -0.75) * mix(0.8, 1.25, gas.r);
  vec3 color = gasColor(tempK, D, clamp(x, 0.0, 1.2) + 0.25 * z * z);
  return vec4(color * dense * glow * clumps * uDiscGain, dense * (0.45 + 0.9 * gas.g));
}
#endif

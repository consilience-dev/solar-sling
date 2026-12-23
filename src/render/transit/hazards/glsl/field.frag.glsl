// Force fields. They push but do not hurt, so they stay in the painted world and off the hazard colours.
// kind 0 = wind, iParams: strength.  kind 1 = dust that drags, iParams: thickness 0..1, swirl sense, belt haze flag.
// kind 2 = gravity well, iParams: soft radius.  kind 3 = gravitational waves, iParams: phase at the centre, wavelength.
#include <transit-hazard>

uniform vec3 uDust;
uniform vec3 uDustLight;
const vec3 WIND = vec3(0.62, 0.80, 1.0);
const vec3 WELL = vec3(0.42, 0.50, 1.0);

float windStreaks(float r, float angle) {
  float sum = 0.0;
  for (int k = 0; k < 2; k++) {
    // Spokes double with distance so that the spacing stays even. Two sets cross-fade and hide the seams.
    float octave = log2(max(r, 4.0) / 12.0) + 0.5 * float(k);
    float level = floor(octave);
    float blend = 1.0 - abs(2.0 * fract(octave) - 1.0);
    float count = floor(18.0 * exp2(level));
    float turns = angle / TAU * count + 0.37 * float(k);
    float cell = mod(floor(turns), count);
    float h = hash21(vec2(cell, level + 11.0 * float(k) + vArc.w));
    float span = 26.0 + 22.0 * h;
    float phase = fract((r - uSimTime * (26.0 + 16.0 * h)) / span + h * 13.0);
    float across = (fract(turns) - 0.3 - 0.4 * h) * TAU * r / count;
    float head = pow(phase, 3.5) * (1.0 - smoothstep(0.95, 1.0, phase));
    sum += blend * head * exp(-across * across / 0.09) * step(0.35, fract(h * 57.0));
  }
  return sum;
}

void main() {
  float px = fwidth(vLocal.x);
  float r = max(length(vLocal), 1e-3);
  float angle = atan(vLocal.y, vLocal.x);
  float outer = vFrame.w;
  float area = inside(r - outer, px) * inside(vFrame.z - r, px);

#ifdef OVERLAY
  float a = 0.0;
  vec3 color = WIND;
  if (vArc.z > 0.5 && vArc.z < 1.5 && vParams.z < 0.5) {
    float rims = stroke(r - outer, 1.6, px) + (vFrame.z > 0.0 ? stroke(r - vFrame.z, 1.6, px) : 0.0);
    a = 0.55 * rims * dashes(angle / TAU * floor(TAU * r / 7.0 + 0.5), 0.35);
    color = uDustLight;
  } else if (vArc.z > 2.5) {
    float wave = 2.0 * angle + TAU * r / vParams.y + vParams.x;
    float crest = abs(wrapAngle(wave)) / length(vec2(TAU / vParams.y, 2.0 / r));
    a = 0.4 * stroke(crest, 1.6, px) * area * (1.0 - smoothstep(0.85, 1.0, r / outer)) * smoothstep(12.0, 30.0, r);
    color = vec3(0.80, 0.78, 1.0);
  }
  outColor = vec4(color * a, a);
#else
  if (vArc.z < 0.5) {
    float push = 1.0 - r / outer;
    float gusts = 0.05 * fbm(vec3(vLocal / r * 5.0, r * 0.03 - uSimTime * 0.9), OCTAVES(3));
    outColor = vec4(WIND * area * (windStreaks(r, angle) * (0.12 + 0.95 * push) + gusts * push), 0.0);
  } else if (vArc.z < 1.5) {
    float width = outer - vFrame.z;
    float edge = min(outer - r, vFrame.z > 0.0 ? r - vFrame.z : outer);
    float soft = smoothstep(0.0, 0.28 * width, edge);
    // Clouds drawn out along the orbit and leaning into a slow spiral.
    vec2 dir = rotate2(vParams.y * (1.1 * log(max(r, 1.0)) - uSimTime * 0.05)) * vLocal / max(r, 1e-3);
    vec3 q = vec3(dir * (2.5 + 0.012 * outer), r * 0.055) + vArc.w;
    vec3 warped = domainWarp(q, 0.45, 2);
    float cloud = fbm(warped * 1.5, OCTAVES(4));
    float ribbons = ridgedFbm(warped * 1.1 + 7.0, OCTAVES(3));
    float dust = area * soft * vParams.x * smoothstep(0.28, 0.72, cloud + 0.2 * (ribbons - 0.4));
    vec3 color = mix(uDust, uDustLight * 0.55, ribbons * ribbons * cloud);
    float cover = clamp(0.85 * dust, 0.0, 0.85);
    outColor = vec4(color * cover, cover);
  } else if (vArc.z < 2.5) {
    float pull = vParams.x * vParams.x / (r * r + vParams.x * vParams.x);
    float wobble = 0.02 * snoise(vec3(vLocal / r * 2.0, uSimTime * 0.12));
    float rows = 7.0 * log(r) + wobble * 7.0 + uSimTime * 0.35;
    float d = abs(fract(rows) - 0.5) * r / 7.0;
    float ring = 0.6 * exp(-d * d / (px * px * 2.2)) + 0.5 * exp(-d * d / 2.0);
    float fade = area * (1.0 - smoothstep(0.55, 1.0, r / outer));
    outColor = vec4(WELL * ring * fade * (0.03 + 0.6 * sqrt(pull)), 0.0);
  } else {
    float wave = 2.0 * angle + TAU * r / vParams.y + vParams.x;
    float grain = fbm(vec3(vLocal * 0.03, uSimTime * 0.1), OCTAVES(3));
    float height = 0.5 + 0.5 * cos(wave);
    // A sharp front with finer echoes beside it.
    float crest = pow(height, 14.0) + 0.45 * pow(height, 3.0) * pow(0.5 + 0.5 * cos(wave * 7.0), 3.0);
    float fade = area * (1.0 - smoothstep(0.8, 1.0, r / outer)) * smoothstep(6.0, 26.0, r);
    vec3 color = mix(vec3(0.22, 0.07, 0.85), vec3(0.30, 0.62, 1.20), clamp(crest, 0.0, 1.0));
    float light = (0.05 + 0.52 * crest + 0.10 * height) * (0.45 + 1.1 * grain) * mix(1.0, 0.5, r / outer);
    float trough = pow(1.0 - height, 3.0);
    outColor = vec4(color * light * fade, 0.4 * trough * fade);
  }
#endif
}

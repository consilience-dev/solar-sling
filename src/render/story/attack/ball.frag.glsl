uniform sampler2D tDepth, tHeat, tCover; uniform highp sampler3D tNoise; uniform vec2 uSize, uRange;
in vec2 vAt; flat in vec4 vLook; in float vAway; flat in vec2 vSunAt; flat in vec3 vBurst;
out vec4 outColor;
vec2 gAt;
vec2 film(float i) {
  vec2 cell = vec2(mod(i, 8.0), 7.0 - floor(i / 8.0)); vec2 uv = (cell + clamp(gAt, 0.01, 0.99)) / 8.0;
  return vec2(texture(tHeat, uv).r, texture(tCover, uv).r);
}
void main() {
  // Nothing out here stops it or makes it curl: soon the fire is drawn out into straight streaks away from the blast.
  gAt = vAt; vec2 off = vAt * 2.0 - 1.0 - vBurst.xy; float gone = length(off); vec2 ray = off / max(gone, 1e-3); float torn = 1.0;
  if (vBurst.z > 0.0) {
    float along = dot(vAt * 2.0 - 1.0, ray); gAt = ((vAt * 2.0 - 1.0) - ray * along * 0.72 * vBurst.z) * 0.5 + 0.5;
    float comb = texture(tNoise, vec3(ray * 1.9, vLook.y * 0.2 + gone * 0.05)).r * 0.55 + texture(tNoise, vec3(ray * 5.3, 0.3 + gone * 0.09)).r * 0.45;
    torn = mix(1.0, smoothstep(0.30, 0.62, comb + 0.12 - 0.10 * gone * vBurst.z) * 1.5, vBurst.z) * mix(1.0, smoothstep(0.1, 1.1, gone + 0.5 * (comb - 0.5)), vBurst.z);
  }
  // A young ball is no clean disc: its front has lumps, some of them far ahead.
  if (vLook.x < 0.5) { vec2 lump = vec2(texture(tNoise, vec3(vAt * 1.5, vLook.y)).r + 0.5 * texture(tNoise, vec3(vAt * 4.1, vLook.y + 0.6)).r, texture(tNoise, vec3(vAt * 1.5, vLook.y + 0.3)).r + 0.5 * texture(tNoise, vec3(vAt * 4.1, vLook.y + 0.9)).r) - 0.75;
  gAt += lump * 0.55 * smoothstep(0.5, 0.15, vLook.x); }
  float at = clamp(vLook.x, 0.0, 0.999) * 63.0, i = floor(at); vec2 s = vLook.z < 0.2 ? vec2(1.0) : mix(film(i), film(min(i + 1.0, 63.0)), at - i);
  // Most of its square is empty. Nothing is worked out there, nor where it is behind something or torn away.
  if (max(s.r, s.g) < 0.004 || torn <= 0.0) discard;
  float z = texture(tDepth, gl_FragCoord.xy / uSize).r, n = uRange.x, f = uRange.y;
  float away = z >= 1.0 ? 1e6 : n * f / (f - z * (f - n));
  float soft = clamp((away - vAway) / (0.35 * vLook.w) + 0.3, 0.0, 1.0) * smoothstep(1.0, 0.8, vLook.x); if (soft <= 0.0 && vLook.z >= 0.2) discard;
  // The film was cut square: its haze must not show the edge.
  vec2 rim = abs(vAt * 2.0 - 1.0); float frayed = texture(tNoise, vec3(vAt * 1.3, vLook.y + 0.7)).r - 0.5; soft *= smoothstep(0.96, 0.58, max(rim.x, rim.y) + 0.45 * frayed) * smoothstep(1.0, 0.9, max(rim.x, rim.y)) * smoothstep(1.10, 0.70, length(rim) + 0.3 * frayed);
  // The film keeps its light on a scale of doublings. Hot is white, then yellow, orange, red, soot.
  float lum = (exp2(s.r * 10.32) - 1.0) / 8.0 * vLook.z; float t = log2(1.0 + lum) / 6.0;
  vec3 tint = mix(mix(vec3(1.0, 0.14, 0.02), vec3(1.0, 0.38, 0.07), smoothstep(0.02, 0.36, t)), vec3(1.0, 0.74, 0.40), smoothstep(0.36, 0.95, t));
  vec3 light = tint * min(lum, 26.0) * 0.85 + vec3(0.016, 0.014, 0.016) * s.g;
  // What is left of its haze ends in rags, not along the film's square.
  float haze = 1.0 - smoothstep(0.02, 0.2, t), rags = texture(tNoise, vec3((vAt - 0.5) * 0.9, vLook.y)).r * 0.7 + texture(tNoise, vec3(vAt * 2.3, vLook.y + 0.4)).r * 0.3;
  soft *= mix(1.0, smoothstep(0.95, 0.35, length(vAt * 2.0 - 1.0) + 1.3 * (rags - 0.5)), haze);
  // It thins out as it grows: soon the stars show through it.
  float cover = s.g * mix(0.6, 0.95, smoothstep(0.0, 0.25, t)) * mix(1.0, 0.12, smoothstep(0.45, 0.95, vLook.x)); light *= mix(1.0, 0.35, smoothstep(0.5, 1.0, vLook.x));
  // Smoke: it only glows a little, but it hides what is behind it.
  if (vLook.z < 0.2) {
    vec2 c = vAt * 2.0 - 1.0; float k = vLook.x; vec3 q = vec3(c * 0.42 / (0.7 + 0.5 * k), vLook.y + k * 0.12);
    float many = texture(tNoise, q).r * 0.6 + texture(tNoise, q * 2.7 + 0.3).r * 0.28 + texture(tNoise, q * 6.1 + 0.7).r * 0.12;
    // The side towards the sun is lit, the folds behind it are dark.
    float next = texture(tNoise, q + vec3(vSunAt * 0.05, 0.0)).r * 0.6 + texture(tNoise, q * 2.7 + 0.3 + vec3(vSunAt * 0.09, 0.0)).r * 0.28 + 0.06;
    float sunny = clamp(0.35 + 0.35 * dot(c, vSunAt) + 1.9 * (many - next), 0.0, 1.0) * many;
    cover = 0.8 * pow(0.5 / (0.5 + 1.6 * k), 2.0) * 1.6 * smoothstep(0.0, 0.5 + 0.7 * k, many + 0.32 - 0.95 * dot(c, c) - 0.25 * k) * smoothstep(0.0, 0.06, k) * smoothstep(1.0, 0.45, length(c)) * pow(1.0 - k, 1.1);
    light = (vec3(1.5, 0.42, 0.10) * pow(1.0 - k, 5.0) * many * many + vec3(0.030, 0.029, 0.033) * many + vec3(0.20, 0.185, 0.17) * sunny) * cover; soft = clamp((away - vAway) / (0.35 * vLook.w) + 0.3, 0.0, 1.0);
  }
  outColor = vec4(light, min(cover, 1.0)) * soft * torn; outColor.a = min(outColor.a, 1.0);
}

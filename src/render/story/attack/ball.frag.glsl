uniform sampler2D tDepth, tHeat, tCover; uniform highp sampler3D tNoise; uniform vec2 uSize, uRange;
in vec2 vAt; flat in vec4 vLook; in float vAway; flat in vec2 vSunAt;
out vec4 outColor;
vec2 film(float i) {
  vec2 cell = vec2(mod(i, 8.0), 7.0 - floor(i / 8.0)); vec2 uv = (cell + clamp(vAt, 0.01, 0.99)) / 8.0;
  return vec2(texture(tHeat, uv).r, texture(tCover, uv).r);
}
void main() {
  float at = clamp(vLook.x, 0.0, 0.999) * 63.0, i = floor(at); vec2 s = mix(film(i), film(min(i + 1.0, 63.0)), at - i);
  float z = texture(tDepth, gl_FragCoord.xy / uSize).r, n = uRange.x, f = uRange.y;
  float away = z >= 1.0 ? 1e6 : n * f / (f - z * (f - n));
  float soft = clamp((away - vAway) / (0.35 * vLook.w) + 0.3, 0.0, 1.0) * smoothstep(1.0, 0.8, vLook.x);
  // The film was cut square: its haze must not show the edge.
  vec2 rim = abs(vAt * 2.0 - 1.0); soft *= smoothstep(1.0, 0.72, max(rim.x, rim.y)) * smoothstep(1.15, 0.85, length(rim));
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
    cover = 0.8 * smoothstep(0.0, 0.5 + 0.7 * k, many + 0.32 - 0.95 * dot(c, c) - 0.25 * k) * smoothstep(0.0, 0.06, k) * smoothstep(1.0, 0.45, length(c)) * pow(1.0 - k, 1.1);
    light = (vec3(1.5, 0.42, 0.10) * pow(1.0 - k, 5.0) * many * many + vec3(0.030, 0.029, 0.033) * many + vec3(0.20, 0.185, 0.17) * sunny) * cover; soft = clamp((away - vAway) / (0.35 * vLook.w) + 0.3, 0.0, 1.0);
  }
  outColor = vec4(light, cover) * soft;
}

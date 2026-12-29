// What is painted and cut into the hull. p: x to the side, y forward, z up, in the size that the shape was drawn in.
uniform sampler2D tCurves; uniform vec2 uSpan;
struct Skin { float gloss, glass, belly, stripe, seam, dark, lamp, tone; vec3 light; };
vec4 curve(float y) { return texture2D(tCurves, vec2(((y - uSpan.x) / uSpan.y * 255.0 + 0.5) / 256.0, 0.25)); }
vec4 across(float x) { return texture2D(tCurves, vec2((x / 7.0 * 255.0 + 0.5) / 256.0, 0.75)); }
float pane(vec2 q, vec2 c, vec2 half1, float r) { q = abs(q - c) - half1 + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float smin3(float a, float b, float k) { float m = min(a, b); return m - k * log(1.0 + exp(-min(abs(a - b) / k, 40.0))); }
// How much of a dot of the picture a gap of half width w takes, at distance d from its middle.
float gap(float d, float w) { float px = max(fwidth(d), 1e-5); return clamp(0.5 + (w - abs(d)) / px, 0.0, 1.0) * min(1.0, 2.0 * w / px); }
float fill(float d) { return clamp(0.5 - d / max(fwidth(d), 1e-5), 0.0, 1.0); }
void cutLine(inout Skin s, float d) { s.seam = max(s.seam, gap(d, SEAM)); }
void part(inout Skin s, float d, float lot) { s.tone += (step(0.0, d) - 0.5) * lot; }
// A small thruster: a dark mouth with a bright ring.
void puff(inout Skin s, float d, float r) { s.dark = max(s.dark, fill(d - r)); s.lamp = max(s.lamp, gap(d - r * 1.25, r * 0.22)); }
// A lifter for landing: a dark round mouth with blades, a metal ring, and a faint glow deep in it.
void lifter(inout Skin s, vec2 q, float r) {
  float l = length(q), px = max(fwidth(l), 1e-5), mouth = fill(l - r), turn = atan(q.y, q.x) * 14.0 / 6.2831853, blade = abs(fract(turn + 0.6 * l / r) - 0.5) - 0.2;
  float seen = smoothstep(0.10, 0.03, px * 14.0 / (6.28 * max(l, 0.05))), rim = fill(abs(l - r * 1.06) - r * 0.06), hub = fill(l - r * 0.24);
  s.dark = max(s.dark, mouth * (1.0 - hub) * mix(0.75, smoothstep(-0.03, 0.03, blade), seen)); s.lamp = max(s.lamp, rim); cutLine(s, l - r * 1.32); part(s, l - r * 1.32, -0.12);
  s.light += vec3(0.10, 0.30, 0.55) * mouth * (1.0 - hub) * (1.0 - l / r) * 0.8;
}
// A short lamp in the belly.
void lamp(inout Skin s, vec2 q, vec2 half1) { float d = pane(q, vec2(0.0), half1, min(half1.x, half1.y)); s.light += vec3(1.0, 0.92, 0.78) * fill(d) * 4.0; s.dark = max(s.dark, fill(d - 0.03)); }

#include <common>
#include <noise>
uniform float uTime;
uniform vec3 uKey;
uniform vec3 uFill;
uniform vec3 uHazard;
// Distances where rocks start to fade, are dim, and are only dark shapes. All zero: no fading.
uniform vec3 uFade;
uniform vec3 uFadeTone;
// Brightness when dim, and as a dark shape.
uniform vec2 uFadeGain;
// Rings nearby that shine on the rocks: middle and radius, axis, light.
uniform vec4 uRing[2];
uniform vec3 uRingAxis[2];
uniform vec3 uRingLight[2];
in vec3 vWorld;
in vec3 vLocal;
in vec4 vTint;
flat in vec3 vCenter;
out vec4 outColor;

void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 toEye = normalize(cameraPosition - vWorld);
  if (dot(n, toEye) < 0.0) n = -n;
  float key = saturate1(dot(n, normalize(vec3(-0.6, 0.65, 0.35))));
  float back = saturate1(dot(n, normalize(vec3(0.3, 0.2, -1.0))));
  float rim = pow(1.0 - saturate1(dot(n, toEye)), 2.5);
  vec3 c;
  if (vTint.w < 0.5) {
    float grain = fbm(vLocal * 3.1 + vCenter * 0.13, 4);
    float crack = pow(ridgedFbm(vLocal * 1.1 + vCenter * 0.21, 3), 9.0);
    vec3 paint = vTint.rgb * (0.45 + 0.9 * grain);
    c = paint * (0.1 + 1.25 * smoothstep(0.05, 0.75, key)) + paint * uFill * (0.25 + 0.8 * back);
    // Heated cracks and an orange rim mark it as something that hurts.
    c += uHazard * (2.6 * crack + 0.8 * rim);
    if (uFade.z > 0.0) {
      // Far rocks lose colour and light, so that near ones and the gaps between them stand out.
      float d = distance(cameraPosition, vCenter);
      float dim = smoothstep(uFade.x, uFade.y, d);
      float shape = smoothstep(uFade.y, uFade.z, d);
      float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, grey * uFadeTone, 0.85 * dim) * mix(mix(1.0, uFadeGain.x, dim), uFadeGain.y, shape);
    }
  } else if (vTint.w < 1.5) {
    // Delivery capsule: cream box, warm stripe, blinking lamp.
    float stripe = smoothstep(0.02, 0.0, abs(abs(vLocal.x) - 0.22) - 0.09);
    vec3 paint = mix(vec3(0.85, 0.75, 0.6), vTint.rgb, stripe);
    c = paint * (0.22 + 0.95 * key) + paint * uFill * 0.4 * back + vTint.rgb * 0.7 * rim;
    float lamp = smoothstep(0.26, 0.12, length(vLocal - vec3(0.0, 0.62, 0.0)));
    c += vec3(1.0, 0.45, 0.12) * lamp * (1.0 + 5.0 * step(0.5, fract(uTime * 1.5 + vCenter.x)));
  } else if (vTint.w > 2.5) {
    // Wreck: scuffed plates, a few windows still lit, and edges that glow where it broke.
    vec3 q = vLocal * 9.0;
    vec3 seam = abs(fract(q) - 0.5);
    float plate = 0.75 + 0.5 * valueNoise(floor(q) * 1.7);
    float groove = smoothstep(0.5, 0.44, max(seam.x, max(seam.y, seam.z)));
    float soot = fbm(vLocal * 2.6, 4);
    vec3 paint = vTint.rgb * plate * mix(0.35, 1.1, soot) * mix(0.45, 1.0, groove);
    c = paint * (0.08 + 1.3 * key) + paint * uFill * (0.25 + 0.9 * back) + 0.35 * rim * uKey;
    float lit = step(0.86, valueNoise(floor(vLocal * 22.0) * 3.1));
    c += vec3(1.0, 0.72, 0.35) * lit * 2.4 * groove;
    float torn = smoothstep(0.62, 0.82, fbm(vLocal * 3.3 + 7.0, 3));
    c += uHazard * torn * (1.6 + 0.6 * sin(uTime * 2.3 + vLocal.x * 9.0));
  } else {
    c = vTint.rgb * (0.16 + 1.0 * key + 1.5 * pow(key, 12.0)) + vTint.rgb * uFill * (0.3 + back) + 0.6 * rim * uKey;
  }
  for (int i = 0; i < 2; i++) {
    if (uRingLight[i] == vec3(0.0)) continue;
    vec3 off = vWorld - uRing[i].xyz;
    vec3 inPlane = off - uRingAxis[i] * dot(off, uRingAxis[i]);
    // The light comes from the nearest point of the ring.
    vec3 way = uRing[i].xyz + normalize(inPlane + 1e-4) * uRing[i].w - vWorld;
    float d = length(way) / RING_REACH;
    c += (0.25 + vTint.rgb) * uRingLight[i] * saturate1(dot(n, way) / max(length(way), 1e-3)) / (1.0 + d * d * d);
  }
  outColor = vec4(c, 1.0);
}

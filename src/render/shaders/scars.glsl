// The marks that hits have left, on any body that is drawn at the place where it is hit. `render/momentum/scars.ts` fills
// the uniforms. A look calls `scarAt` before it lights its ground, and adds `glow` after.
#include <common>
#include <noise>
uniform int uScars;
uniform vec4 uScarPlace[SCARS]; // of the skin that was hit, in world axes; radius of the hollow
uniform vec4 uScarOut[SCARS];   // out of the thing there; how hot it still is, K
uniform float uScarDeep[SCARS]; // the ground may lie so far below that skin

const float SCAR_REACH = 3.0; // in radii of the hollow

/** What a glowing thing sends out at this heat, K: nothing that is seen below 800, then red, orange and nearly white. */
vec3 scarGlow(float heat) {
  float x = saturate1((heat - 800.0) / 2400.0);
  vec3 c = mix(vec3(1.0, 0.09, 0.015), vec3(1.0, 0.42, 0.1), smoothstep(0.0, 0.45, x));
  c = mix(c, vec3(1.0, 0.78, 0.5), smoothstep(0.6, 1.0, x));
  return c * x * (0.6 + 4.0 * x);
}

/** `p` is in world axes, `skin` the smooth normal there. Changes the colour and the normal of the ground. */
void scarAt(vec3 p, vec3 skin, inout vec3 color, inout vec3 n, inout vec3 glow) {
  for (int i = 0; i < uScars; i++) {
    vec3 out_ = uScarOut[i].xyz;
    float size = uScarPlace[i].w;
    vec3 d = p - uScarPlace[i].xyz;
    float over = dot(d, out_);
    vec3 beside = d - over * out_;
    float far = length(beside) / size;
    if (far > SCAR_REACH || abs(over) > uScarDeep[i] || dot(skin, out_) < 0.2) continue;
    vec3 way = beside / max(far * size, 1e-4);
    vec3 q = beside / size;
    float rough = fbm(q * 2.1 + float(i) * 7.0, 4);
    float r = far * (1.0 + 0.7 * (rough - 0.5));
    // A bowl with a raised lip. The slope of its ground leans the normal.
    float bowl = smoothstep(1.05, 0.55, r);
    float lip = exp(-18.0 * (r - 1.08) * (r - 1.08));
    float slope = 1.6 * r * (0.55 + 0.9 * rough) * smoothstep(1.1, 0.8, r) - 2.2 * (r - 1.08) * lip * step(0.9, r);
    n = normalize(n - way * slope);
    // Soot in rays, thrown out from the middle.
    float ray = valueNoise(way * 5.0 + float(i) * 3.0) * 0.7 + 0.3 * valueNoise(way * 14.0);
    float soot = smoothstep(1.0 + 2.4 * ray * ray, 0.7, r);
    // Whatever shone there is out.
    glow *= 1.0 - bowl;
    color *= mix(1.0, 0.14 + 0.3 * rough * rough, max(soot, bowl));
    color += 0.1 * lip * (0.4 + rough);
    // Hottest in the middle and in the cracks. The crust between them is the first to go dark.
    float cracks = smoothstep(0.35, 0.8, ridgedFbm(q * 1.5 + float(i) * 5.0, 4));
    float crust = mix(0.5, 1.0, max(cracks, smoothstep(0.55, 0.0, r)));
    float heat = uScarOut[i].w * mix(1.0, 0.6, min(r, 1.0)) * crust;
    glow += scarGlow(heat) * smoothstep(1.25, 0.8, r);
    // Its light on the ground round it.
    glow += scarGlow(uScarOut[i].w) * 0.12 * exp(-1.6 * far) * smoothstep(SCAR_REACH, 1.5, far);
  }
}

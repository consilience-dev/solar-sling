// A cloud of gas from its three slabs, over the sky and its stars: colour is added, alpha is how much of them is hidden.
#include <common>
#include <relativity>
uniform sampler2D uNear;
uniform sampler2D uMid;
uniform sampler2D uFar;
uniform sampler2D uGrain; // fine threads, repeating
uniform mat3 uFrame;      // columns: right, up and forward of the picture
uniform vec2 uReach;
uniform vec3 uEye;        // where the ship is in the cloud's own space; the cloud is 1 away
uniform float uTime;
uniform float uFade;
uniform float uGain;
in vec3 vRay;
out vec4 outColor;

struct Slab { vec3 light; float through; };
Slab slabAt(sampler2D map, vec2 q, float depth, float spin) {
  // The slab stands at its own distance: near ones slide and grow more than far ones.
  vec2 at = q * (depth - uEye.z) + uEye.xy;
  at /= depth;
  vec2 g = at * GRAIN_SCALE;
  // The gas creeps, too slowly to catch it moving.
  vec2 drift = textureLod(uGrain, at * 0.35 + 0.0011 * spin * uTime, 3.0).xy - 0.5;
  vec2 uv = atan(at + DRIFT * drift) / uReach * 0.5 + 0.5;
  // Its own footprint and not that of the wrapped look-up, so that no seam can show.
  vec4 t = texture(map, uv);
  if (any(greaterThan(abs(uv - 0.5), vec2(0.5)))) return Slab(vec3(0.0), 1.0);
  vec3 light = t.rgb * t.rgb * LIGHT_MOST;
  // Threads finer than the picture holds, for when the ship is close.
  float fine = texture(uGrain, g + drift).z * 0.65 + texture(uGrain, g * 2.7 - drift).z * 0.35;
  light *= 1.0 + GRAIN * (fine - 0.5);
  return Slab(light, t.a);
}

void main() {
  vec3 seen = normalize(vRay);
  vec3 d = relUnaberrate(seen);
  vec3 a = d * uFrame;
  if (a.z < 0.05) discard;
  vec2 q = a.xy / a.z;
  Slab near = slabAt(uNear, q, DEPTHS.x, 1.0);
  Slab mid = slabAt(uMid, q, DEPTHS.y, -0.8);
  Slab far = slabAt(uFar, q, DEPTHS.z, 0.6);
  vec3 light = near.light + near.through * (mid.light + mid.through * far.light);
  float through = near.through * mid.through * far.through;
  light = relSurface(light, HEAT, relDopplerApparent(seen));
  outColor = vec4(uFade * uGain * light, uFade * (1.0 - through));
}

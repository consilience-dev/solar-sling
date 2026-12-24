// Dust close to the ship. Each grain is drawn as the path it covers during one exposure.
#include <relativity>
uniform vec3 uVelocity;    // cu per second, world axes
uniform vec3 uShip;
uniform float uPxPerUnit;
uniform float uGain;
uniform vec3 uRing;
uniform vec2 uRingEdges;   // dust round a ring thins out between these distances, cu
in vec4 aMote;             // place inside the repeating box, brightness
in vec4 aGrain;            // its layer: size of the box, exposure in s, size in cu, most half px
in vec2 aLayer;            // how much light a long streak keeps, and 1 if it lies only round a ring
out vec2 vUv;
out vec3 vColor;

vec4 seen(vec3 rest) {
  return projectionMatrix * viewMatrix * vec4(relWorldPosition(rest), 1.0);
}

void main() {
  vec3 offset = (fract(aMote.xyz - uRelCamPos / aGrain.x + 0.5) - 0.5) * aGrain.x;
  vec3 world = uRelCamPos + offset;
  float dist = length(offset);
  vec4 a = seen(world);
  vec4 b = seen(world + uVelocity * aGrain.y);
  float fade = (1.0 - smoothstep(0.3, 0.5, dist / aGrain.x)) * smoothstep(5.0, 16.0, dist);
  // Keep the space around the ship clear.
  fade *= smoothstep(3.0, 9.0, length(cross(world - uShip, normalize(uVelocity))));
  fade *= 1.0 - aLayer.y * smoothstep(uRingEdges.x, uRingEdges.y, distance(world, uRing));
  float D = relDoppler(offset / max(dist, 1e-3));
  vColor = relSurface(vec3(0.42, 0.66, 1.0), 9000.0, D) * aMote.w * fade * uGain;
  vUv = position.xy;
  if (a.w < 0.6 || b.w < 0.6 || fade < 0.01) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 aspect = vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.0);
  vec2 along = (b.xy / b.w - a.xy / a.w) * aspect;
  float len = length(along);
  vec2 dir = len > 1e-5 ? along / len : vec2(1.0, 0.0);
  vec2 across = vec2(-dir.y, dir.x);
  vec4 clip = mix(a, b, position.x * 0.5 + 0.5);
  float halfPx = clamp(aGrain.z / (uPxPerUnit * dist), 0.8, aGrain.w);
  vec2 px = (across * position.y + dir * position.x) * halfPx / 540.0;
  clip.xy += px / aspect * clip.w;
  gl_Position = clip;
  // The same light spread over a longer streak is dimmer.
  vColor *= 1.0 / (1.0 + len * 540.0 / (aLayer.x * halfPx));
}

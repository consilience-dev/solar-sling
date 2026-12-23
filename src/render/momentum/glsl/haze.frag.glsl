uniform sampler2D tWorld;
uniform float uAspect;
uniform float uTime;
uniform vec2 uCenter;  // of the ship, in shares of the picture
uniform vec3 uJet;     // which way it goes on the picture, and how strong it is
uniform vec2 uBubble;  // radius in picture heights, strength
uniform float uSize;   // size of the ship in picture heights
in vec2 vUv;
out vec4 outColor;

void main() {
  vec2 q = (vUv - uCenter) * vec2(uAspect, 1.0);
  float d = length(q);
  vec2 n = q / max(d, 1e-4);
  vec2 off = vec2(0.0);
  if (uJet.z > 0.0) {
    // Hot air behind the push: a widening tongue in which everything trembles.
    float along = dot(q, uJet.xy);
    float beside = dot(q, vec2(-uJet.y, uJet.x));
    float wide = 0.7 * uSize + 0.5 * max(along, 0.0);
    float tongue = smoothstep(0.0, 0.6 * uSize, along) * smoothstep(REACH, 0.2 * REACH, along) * exp(-beside * beside / (wide * wide));
    vec2 wave = vec2(sin(q.y * 95.0 + uTime * 31.0 + 3.0 * sin(q.x * 41.0)), sin(q.x * 83.0 - uTime * 37.0 + 3.0 * sin(q.y * 47.0)));
    off += wave * tongue * uJet.z * BEND.x;
  }
  if (uBubble.y > 0.0) {
    // A lens that runs outward from the ship and bends what is behind it.
    float x = (d - uBubble.x) / WIDTH;
    off -= n * x * exp(-x * x) * uBubble.y * BEND.y;
  }
  vec2 uv = vUv + off / vec2(uAspect, 1.0);
  outColor = vec4(texture(tWorld, clamp(uv, vec2(0.0), vec2(1.0))).rgb, 1.0);
}

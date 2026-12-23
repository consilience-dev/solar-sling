// Lifts points of light (stars, glints, sparks) off the picture. The rest gets painted, then they go back on top.
uniform sampler2D tWorld;
uniform vec2 uRing; // distance at which a point of light has faded, in uv
uniform float uSoft; // brightness that still counts as part of the painting
in vec2 vUv;
out vec4 outColor;

vec3 brighterEnd(vec2 offset) {
  return max(textureLod(tWorld, vUv + offset, 0.0).rgb, textureLod(tWorld, vUv - offset, 0.0).rgb);
}

void main() {
  vec3 c = textureLod(tWorld, vUv, 0.0).rgb;
  vec2 r = uRing;
  vec2 d = 0.7071 * r;
  // Across an edge one end is as bright as the centre, so edges and planets stay in the painting.
  vec3 around = min(
    min(brighterEnd(vec2(r.x, 0.0)), brighterEnd(vec2(0.0, r.y))),
    min(brighterEnd(d), brighterEnd(vec2(d.x, -d.y)))
  );
  outColor = vec4(min(c, around + uSoft), 1.0);
}

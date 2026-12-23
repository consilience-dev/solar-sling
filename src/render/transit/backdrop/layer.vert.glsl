precision highp float;

// Fills the screen whatever the camera does; parallax happens in texture space.
uniform vec2 uExtent;
uniform vec2 uShift;
uniform vec2 uSpan;   // visible size in backdrop units
uniform float uTime;
uniform float uDrift;

in vec3 position;
out vec2 vUv;

void main() {
  vec2 q = position.xy * 0.5 * uSpan + uShift;
  q += uDrift * vec2(sin(q.y * 5.0 + uTime * 0.05), cos(q.x * 4.0 + uTime * 0.041));
  vUv = q / uExtent + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}

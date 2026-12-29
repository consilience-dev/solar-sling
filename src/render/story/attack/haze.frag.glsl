// The rags in the gas of the great blast, at half the size: in the gas, how far the shell runs ahead, how whole it is, its dust.
uniform mat4 uUnproject; uniform vec3 uEye, uBlastAt; uniform float uBlast, uShell;
in vec2 vUv; out vec4 outColor;
// Where the ray comes into a ball, or leaves it. Beside the ball it is the place at its edge, so that nothing jumps there.
vec3 onBall(vec3 o, vec3 d, vec3 mid, float r, bool leaves) { vec2 h = ballHit(o, d, uBlastAt, r); return h.y > 0.0 ? (o + d * (leaves ? h.y : max(h.x, 0.0)) - uBlastAt) / r : normalize(mid + 1e-4); }
void main() {
  vec4 near = uUnproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(near.xyz / near.w - uEye), o = uEye;
  vec3 q = uBlastAt - o; vec3 mid = d * dot(q, d) - q; float far = gasFar(uBlast), out0 = uShell * uBlast, off = length(mid); outColor = vec4(0.0);
  if (uBlast < 2.6 && off < far * 1.1) outColor.r = gasRag(onBall(o, d, mid, far, false), uBlast);
  if (uBlast < 3.6 && off < out0 * 1.3) {
    vec3 side = mid / (off + 0.25 * out0); float ahead = shellAhead(side), out1 = out0 * (1.0 + 0.22 * ahead);
    outColor.gba = vec3(ahead, shellWhole(side, uBlast), shellDust(onBall(o, d, mid, out1, true), side, off / out0, max(0.0, out1 - length(q))));
  }
}

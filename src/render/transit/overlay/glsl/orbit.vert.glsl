in vec4 iEllipse; // focus.xy, a, e
in vec4 iOrbit; // argPeri, dir, eccentric anomaly of the body, clear radius
in vec4 iColor;
uniform float uSuPerPx;
out float vAcross;
out float vBehind;
out vec2 vFromBody;
out vec2 vWorld;
flat out float vClear;
flat out vec4 vColor;

const float TAU = 6.28318530718;
const float HALF_PX = 2.5;

vec2 onEllipse(float E) {
  float b = sqrt(1.0 - iEllipse.w * iEllipse.w);
  return iEllipse.z * vec2(cos(E) - iEllipse.w, iOrbit.y * b * sin(E));
}

void main() {
  // position.x runs backwards from the body along the path it has just travelled.
  float E = iOrbit.z - TAU * position.x;
  float b = sqrt(1.0 - iEllipse.w * iEllipse.w);
  vec2 normal = normalize(vec2(b * cos(E), iOrbit.y * sin(E)));
  float side = position.y * 2.0 - 1.0;
  vec2 p = onEllipse(E) + normal * side * HALF_PX * uSuPerPx;
  vec2 fromBody = p - onEllipse(iOrbit.z);
  float c = cos(iOrbit.x);
  float s = sin(iOrbit.x);
  vAcross = side * HALF_PX;
  vBehind = position.x;
  vFromBody = fromBody;
  vClear = iOrbit.w;
  vColor = iColor;
  vWorld = iEllipse.xy + mat2(c, s, -s, c) * p;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 0.0, 1.0);
}

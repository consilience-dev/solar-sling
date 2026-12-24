uniform float uTurn; // how far the rings have gone round, rad
in vec4 aBody; // along the body in shares of its size, heat of the split, kind: 0 long, 1 split, 2 rubble; size
in vec3 aMiddle; // of its body, in world axes
in vec3 aAxis; // what it goes round, 0 for what stands still
out vec3 vWorld;
out vec3 vSmooth;
out vec3 vLocal;
out vec4 vBody;

vec3 turned(vec3 v) {
  if (dot(aAxis, aAxis) < 0.5) return v;
  float c = cos(uTurn);
  return v * c + cross(aAxis, v) * sin(uTurn) + aAxis * dot(aAxis, v) * (1.0 - c);
}

void main() {
  vWorld = aMiddle + turned(position);
  vSmooth = turned(normal);
  vLocal = position / aBody.w;
  vBody = aBody;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}

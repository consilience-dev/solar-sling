// Rocks and cargo. They belong to the navigation layer, so they stand where they really are.
in vec4 iPlace; // position, size
in vec4 iSpin;  // axis, angle
in vec4 iTint;  // colour, kind: 0 rock, 1 snack pod, 2 scrap, 3 wreck
out vec3 vWorld;
out vec3 vLocal;
out vec4 vTint;
flat out vec3 vCenter;

vec3 spin(vec3 v) {
  float s = sin(iSpin.w);
  float c = cos(iSpin.w);
  return v * c + cross(iSpin.xyz, v) * s + iSpin.xyz * dot(iSpin.xyz, v) * (1.0 - c);
}

void main() {
  vec3 p = position;
  if (iTint.w < 0.5) {
    // Every rock gets its own lumps.
    vec3 q = position * 1.7 + iSpin.xyz * 9.0;
    float lump = sin(q.x * 2.1 + q.y) * sin(q.y * 2.6 + q.z * 0.7) * sin(q.z * 2.3 + q.x * 1.3);
    p *= 0.9 + 0.24 * lump + 0.07 * sin(dot(q, vec3(4.1, 3.3, 5.2))) + 0.05 * sin(q.x * 7.0) * sin(q.y * 8.0 + q.z * 5.0);
  }
  vLocal = position;
  vWorld = iPlace.xyz + spin(p) * iPlace.w;
  vCenter = iPlace.xyz;
  vTint = iTint;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}

in vec2 aGlow; // light of its own, and which lamp it belongs to
in vec3 aPaint;
in vec4 aTint; // the ghost's colour, and how much of it shows, 0..1
in float aSolid; // 0 glass, 1 light all over
out vec3 vWorld;
out vec3 vNormal;
out vec3 vPaint;
flat out float vGlow;
flat out vec4 vTint;
flat out float vSolid;

void main() {
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  // The size is the same along every axis, so this keeps normals square to the surface.
  vNormal = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
  vPaint = aPaint;
  vGlow = aGlow.x;
  vTint = aTint;
  vSolid = aSolid;
  gl_Position = projectionMatrix * viewMatrix * world;
}

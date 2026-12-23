in vec3 aPaint;
in vec2 aGlow; // light of its own, and which lamp it belongs to: 0 always on, 1 engine, 2 belly
out vec3 vWorld;
out vec3 vNormal;
out vec3 vPaint;
flat out vec2 vGlow;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(modelMatrix) * normal;
  vPaint = aPaint;
  vGlow = aGlow;
  gl_Position = projectionMatrix * viewMatrix * world;
}

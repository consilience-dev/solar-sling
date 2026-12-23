#include <ship-common>
in float aMat;
in float aAlien;
in vec3 aLocal;
uniform vec4 uAlienPose[3]; // yaw, bob, lean, blink
uniform vec3 uAlienSeat[3];
out vec3 vWorld;
out vec3 vNormal;
out vec3 vObj;
out vec3 vLocal;
out vec3 vPart; // material, alien, blink

void main() {
  vec3 p = position;
  vec3 n = normal;
  float blink = 0.0;
  if (aAlien > -0.5) {
    int id = int(aAlien + 0.5);
    vec4 pose = uAlienPose[id];
    blink = pose.w;
    p.y *= 1.0 + pose.y;
    p.xz *= 1.0 - 0.5 * pose.y;
    float c = cos(pose.x);
    float s = sin(pose.x);
    mat3 yaw = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
    p = yaw * p;
    n = yaw * n;
    p.x += pose.z * p.y;
    p += uAlienSeat[id];
  }
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(modelMatrix) * n;
  vObj = p;
  vLocal = aLocal;
  vPart = vec3(aMat, aAlien, blink);
  gl_Position = projectionMatrix * viewMatrix * world;
}

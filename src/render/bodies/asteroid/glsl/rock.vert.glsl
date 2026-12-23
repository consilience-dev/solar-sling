#include <relativity>
in vec3 aShape1;
in vec3 aShape2;
in vec3 aNormal1;
in vec3 aNormal2;
#if defined(USE_INSTANCING) || defined(BURST)
in vec4 aRock; // shape 0..2, brightness, warmth, pattern offset
#else
uniform vec4 uRock;
#endif
#ifdef BURST
#include <burst-path>
in vec4 aSpin; // axis, radians per second
in vec3 aTint;
flat out vec3 vTint;
#endif
out vec3 vRest;
out vec3 vSmooth;
out vec3 vObj;
flat out vec4 vRock;

void main() {
#if defined(USE_INSTANCING) || defined(BURST)
  vRock = aRock;
#else
  vRock = uRock;
#endif
  vec3 p = vRock.x < 0.5 ? position : (vRock.x < 1.5 ? aShape1 : aShape2);
  vObj = p;
  vec3 n = vRock.x < 0.5 ? normal : (vRock.x < 1.5 ? aNormal1 : aNormal2);
#ifdef BURST
  vTint = aTint;
  float age = burstAge();
  float scale = vRock.x > 2.5 ? 0.0 : burstScale(age); // shape 3 marks a dust puff: no solid rock
  p = rotateAxis(p, aSpin.xyz, aSpin.w * age);
  n = rotateAxis(n, aSpin.xyz, aSpin.w * age);
  vec4 world = modelMatrix * vec4(burstPosition(age) + p * scale, 1.0);
  vSmooth = mat3(modelMatrix) * n;
#else
  #ifdef USE_INSTANCING
  mat4 model = modelMatrix * instanceMatrix;
  #else
  mat4 model = modelMatrix;
  #endif
  vec4 world = model * vec4(p, 1.0);
  vSmooth = mat3(model) * n;
#endif
  vRest = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world.xyz), 1.0);
}

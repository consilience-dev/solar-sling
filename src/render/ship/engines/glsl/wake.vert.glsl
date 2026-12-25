// The strip along the way of one engine. It faces the camera.
in vec3 aWay; // which way it runs here
in vec4 aHow; // across -1..1, half its width, its light, how much of it is boost
in vec4 aRun; // the way flown so far, its age 0..1, a seed, and how far behind the engine it is
out float vX;
out vec3 vRun;
out vec2 vLight;

void main() {
  vec3 p = (modelViewMatrix * vec4(position, 1.0)).xyz;
  vec3 way = mat3(modelViewMatrix) * aWay;
  vec3 side = normalize(cross(way, p) + vec3(1e-6, 0.0, 0.0));
  float far = length(p);
  vX = aHow.x;
  vRun = aRun.xyz;
  // It thins out close to the camera, so that it never washes over the picture.
  vLight = vec2(aHow.z * smoothstep(NEAR.x, NEAR.y, far), aHow.w);
  // Close behind the engine the fire itself is what is seen.
  vLight.x *= mix(0.12, 1.0, smoothstep(0.0, TAKES_OVER, aRun.w));
  p += side * aHow.x * max(aHow.y, LEAST * far);
  gl_Position = projectionMatrix * vec4(p, 1.0);
}

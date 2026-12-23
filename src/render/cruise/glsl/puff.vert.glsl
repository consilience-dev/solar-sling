// Soft pieces of a dust or dark cloud. Each one is moved to where it appears and scaled by 1 / D,
// with the speed iBeta, which falls to 0 as the ship gets close. The colour keeps the full shift.
#include <relativity>
uniform vec3 uShip;
in vec4 iPuff;   // centre, radius
in vec4 iLook;   // tile 0..3, turn, depth inside the cloud 0..1, 1 = dark cloud
in vec4 iCloud;  // cloud centre, radius
in float iBeta;
out vec2 vUv;
out vec2 vP;
out vec3 vTint;
out float vAlpha;
flat out vec2 vKind; // dark, closeness of the ship
out float vD;

void main() {
  vec3 offset = iPuff.xyz - uRelCamPos;
  float dist = length(offset);
  vec3 rest = offset / max(dist, 1e-3);
  float D = relDoppler(rest);
  float gamma = 1.0 / sqrt(1.0 - iBeta * iBeta);
  float along = dot(rest, uRelBetaDir);
  vec3 bent = (along + iBeta) * uRelBetaDir + (rest - along * uRelBetaDir) / gamma;
  vec3 seen = uRelCamPos + normalize(bent) * dist;
  float radius = iPuff.w / (gamma * (1.0 + iBeta * along));
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float s = sin(iLook.y);
  float c = cos(iLook.y);
  vP = position.xy;
  vec2 q = mat2(c, s, -s, c) * position.xy;
  vec3 world = seen + (right * position.x + up * position.y) * radius;
  vec2 tile = vec2(mod(iLook.x, 2.0), floor(iLook.x * 0.5));
  vUv = (tile + 0.5 + 0.47 * q) * 0.5;
  // Pieces dissolve before they reach the camera, so flying through never pops.
  vAlpha = smoothstep(0.15, 0.9, dist / iPuff.w) * (1.0 - smoothstep(2600.0, 3600.0, dist));
  float toCore = dot(normalize(iPuff.xyz - iCloud.xyz + 1e-3), normalize(vec3(-0.35, 0.45, -0.8)));
  vTint = vec3(0.5 + 0.5 * toCore, iLook.z, fract(iLook.y * 3.7));
  vKind = vec2(iLook.w, 1.0 - smoothstep(0.7, 2.4, distance(uShip, iCloud.xyz) / iCloud.w));
  vD = D;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  if (dist < 0.1 * iPuff.w || dist > 3600.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}

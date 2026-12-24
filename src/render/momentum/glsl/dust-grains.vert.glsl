// Grains that lie still in space. Each is drawn as the way it goes past in one exposure.
uniform vec3 uVelocity;     // of the ship, cu/s
uniform float uPxPerUnit;
uniform vec3 uLine[POINTS]; // middle of the tube
in vec4 aGrain;             // place in the repeating box, radius
out vec2 vP;                // along and across, in radii of the grain
flat out float vLong;       // half the length without its round ends, in the same
flat out float vLight;
flat out float vTone;

float thickness(vec3 p) {
  float least = 1e9;
  for (int i = 0; i + 1 < POINTS; i++) {
    vec3 way = uLine[i + 1] - uLine[i];
    vec3 from = p - uLine[i];
    least = min(least, length(from - way * clamp(dot(from, way) / dot(way, way), 0.0, 1.0)));
  }
  return clamp((TUBE.x - least) / TUBE.y, 0.0, 1.0);
}

void main() {
  vec3 offset = (fract(aGrain.xyz - cameraPosition / BOX + 0.5) - 0.5) * BOX;
  vec3 world = cameraPosition + offset;
  float away = length(offset);
  float light = smoothstep(CLOSE.x, CLOSE.y, away) * (1.0 - smoothstep(0.34, 0.5, away / BOX));
  light *= smoothstep(0.0, 0.3, thickness(world));
  vec4 a = projectionMatrix * viewMatrix * vec4(world, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(world + uVelocity * EXPOSURE, 1.0);
  if (light < 0.01 || a.w < 0.6 || b.w < 0.6) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 aspect = vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.0);
  vec2 along = (b.xy / b.w - a.xy / a.w) * aspect * 540.0;
  float len = length(along);
  vec2 dir = len > 1e-3 ? along / len : vec2(1.0, 0.0);
  // Across is up, for the light.
  if (dir.x < 0.0) dir = -dir;
  float px = max(LEAST_PX, aGrain.w / (uPxPerUnit * away));
  // Smaller than a pixel: as large as one, and fainter.
  vLight = light * min(1.0, 0.35 + 0.65 * aGrain.w / (uPxPerUnit * away * LEAST_PX));
  vLong = 0.5 * len / px;
  // A long streak spreads its light.
  vLight /= 1.0 + 0.12 * vLong;
  vTone = fract(aGrain.x * 37.0 + aGrain.y * 17.0);
  vP = position.xy * vec2(vLong + 1.0, 1.0);
  vec4 clip = mix(a, b, 0.5);
  vec2 off = (dir * vP.x + vec2(-dir.y, dir.x) * vP.y) * px / 540.0;
  clip.xy += off / aspect * clip.w;
  gl_Position = clip;
}

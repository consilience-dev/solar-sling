#include <noise>
#include <relativity>
uniform vec2 uResolution;
uniform float uDensity;
uniform float uRelEye;
uniform float uProgress;   // 0 at the start of the leg, 1 at its end
uniform samplerCube uGasA;  // sky.frag's maps: z is the dust in front of the far stars
uniform samplerCube uGasB;
in vec4 aStar;             // far star: direction, -1 (-2 and -3: only near the start and the end of the leg). Near star: its slot in the cell grid, random number
in vec3 aLight;            // temperature K, brightness, density at which the star appears
#ifdef PROBE
out vec3 vSeen;
#else
out vec3 vColor;
out float vSize;
#endif

void main() {
  float flux = aLight.y * smoothstep(aLight.z, aLight.z + DENSITY_FADE, uDensity);
  if (aStar.w < 0.0)
    flux *= exp(-mix(textureLod(uGasA, aStar.xyz, 0.0).z, textureLod(uGasB, aStar.xyz, 0.0).z, uProgress));
  if (aStar.w < -1.5) flux *= aStar.w > -2.5 ? 1.0 - uProgress : uProgress;
  vec3 offset = aStar.xyz * FAR_DISTANCE;
  if (aStar.w >= 0.0) {
    // The grid of cells follows the ship. A cell left behind becomes a new one ahead, and the
    // hash of its address puts the star somewhere else in it, so the field never repeats.
    vec3 cell = aStar.xyz + CELLS * floor((uRelCamPos / CELL_SIZE - aStar.xyz) / CELLS + 0.5);
    vec3 place = cell + hash33(cell + aStar.w * vec3(911.0, 577.0, 263.0));
    offset = place * CELL_SIZE - uRelCamPos;
    float dist = length(offset);
    float reach = dist / (CELLS * CELL_SIZE);
    float near = NEAR_REFERENCE / max(dist, 1.0);
    flux *= min(near * near, NEAR_MAX_GAIN) * (1.0 - smoothstep(0.32, 0.42, reach)) * smoothstep(NEAR_HIDE.x, NEAR_HIDE.y, dist);
  }
  vec3 rest = normalize(offset);
  vec3 seen = relWorldPosition(uRelCamPos + offset);
#ifdef PROBE
  vSeen = seen - uRelCamPos;
  gl_Position = vec4((float(gl_VertexID) + 0.5) / PROBE * 2.0 - 1.0, 0.0, 0.0, 1.0);
  gl_PointSize = 1.0;
#else
  float D = relDoppler(rest);
  // Aberration packs the stars ahead D * D times closer. Beyond what the eye can separate, some
  // are left out, so that the crowd stays a crowd of points and never becomes a white disc.
  float keep = min(1.0, pow(CROWD_FROM / D, CROWD_POWER));
  flux *= 1.0 - smoothstep(keep, 1.3 * keep, hash11(float(gl_VertexID) + 0.5));
  vColor = flux * uRelEye * relBlackbodyPoint(aLight.x, D);
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  vColor /= 1.0 + peak / PEAK_CAP;
  peak /= 1.0 + peak / PEAK_CAP;
  vSize = clamp(SIZE_MIN + SIZE_GAIN * sqrt(peak), SIZE_MIN, SIZE_MAX);
  gl_Position = projectionMatrix * viewMatrix * vec4(seen, 1.0);
  // On a screen with more lines a star is a finer point, not a larger disc. It sends the same light from less of the picture.
  float lines = uResolution.y / REFERENCE_HEIGHT;
  float finer = pow(max(lines, 1.0), FINER);
  gl_PointSize = max(vSize * lines / finer, SIZE_FLOOR);
  vColor *= finer * finer;
  // Too faint to see: skip the pixels.
  if (peak < CUTOFF) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif
}

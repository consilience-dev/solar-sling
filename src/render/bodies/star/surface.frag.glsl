#include <star/common>
#include <star/noise>

uniform mat3 uSpin;
uniform mat3 uNormalToWorld;
uniform int uSeed;
uniform float uPhase;       // animation phase, rad
uniform float uGranScale;   // granulation cells per radius
uniform float uGranContrast;
uniform float uLane;        // width of the dark lanes, in noise units
uniform float uSwirl;       // how far large flows drag the cells
uniform float uSpots;       // 0..1
uniform float uSpotScale;
uniform float uLimb;        // limb darkening exponent
uniform float uLimbHue;     // 0..1 how far the edge turns to the halo colour
uniform float uSilhouette;
uniform vec3 uCentre;       // world space
uniform float uWorldRadius;

in vec3 vUnit;
in vec3 vWorld;
out vec4 outColor;

void main() {
  vec3 unit = normalize(vUnit);
  vec3 toCam = isOrthographic ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
                              : normalize(cameraPosition - vWorld);
  float mu = clamp(dot(normalize(uNormalToWorld * unit), toCam), 0.0, 1.0);
  vec3 p = uSpin * unit;

  // Detail fades out before cells get smaller than a few pixels.
  float pxPerCell = uPxRadius / uGranScale * (0.35 + 0.65 * mu);

#ifdef STAR_BANDS
  vec4 big = starNoise(p * vec3(1.6, 1.6, 3.2), uSeed, uPhase);
  float lat = p.z + 0.075 * uSwirl * big.x;
  vec3 q = vec3(p.xy * 2.6, lat * 9.0) + 0.25 * uSwirl * cross(p, big.yzw);
  float streak = starNoise(q, uSeed + 11, uPhase * 1.3).x;
  float fine = starNoise(q * vec3(2.1, 2.1, 2.6) + streak, uSeed + 23, uPhase * 1.7).x;
  fine *= smoothstep(1.5, 5.0, uPxRadius / 22.0);
  float bands = 0.5 + 0.5 * sin(lat * uGranScale + 1.6 * streak);
  float heat = 0.14 + 0.36 * bands + 0.22 * fine + 0.14 * big.x;
  // Hot interior showing through breaks in the cloud deck.
  float gap = smoothstep(0.0, 0.95, fine + 0.55 * streak - 0.25 * bands);
  heat += uGranContrast * gap;
#else
  vec4 big = starNoise(p * 1.7, uSeed, uPhase * 0.35);
  vec3 q = p + uSwirl * 0.16 * cross(p, big.yzw);
  vec4 mid = starNoise(q * uGranScale * 0.42, uSeed + 11, uPhase * 0.6);
  vec3 g = q * uGranScale + uSwirl * 0.22 * mid.yzw;
  float n1 = starNoise(g * 1.9, uSeed + 37, uPhase * 1.4).x;
  float n2 = starNoise(g * 4.3 + 1.4 * n1, uSeed + 41, uPhase * 2.0).x * smoothstep(8.0, 24.0, pxPerCell);
  // Bright rising cells, each with its own heat, split by cool sinking lanes.
  vec3 cell = starCells(g + 0.2 * n1 + 0.08 * n2, uSeed + 23, uPhase);
  float cells = (0.3 + 0.36 * cell.z) * smoothstep(0.0, uLane, cell.y) + 0.55 * (0.72 - cell.x) + 0.5 * n1 + 0.36 * n2;
  cells = mix(0.55, cells, smoothstep(3.0, 9.0, pxPerCell));
  float heat = 0.62 + uGranContrast * (cells - 0.55) + 0.24 * mid.x + 0.26 * big.x;

  vec4 field = starNoise(q * uSpotScale + 0.2 * mid.yzw, uSeed + 51, uPhase * 0.25);
  float dark = field.x + 0.12 * n1;
  float edge = mix(0.75, 0.2, uSpots);
  float penumbra = smoothstep(edge, edge + 0.26, dark);
  float umbra = smoothstep(edge + 0.12, edge + 0.42, dark);
  float faculae = smoothstep(edge - 0.2, edge, dark) * (1.0 - penumbra);
  heat += 0.3 * uSpots * faculae * cells;
  heat *= 1.0 - step(0.001, uSpots) * (0.5 * penumbra + 0.36 * umbra);
#endif

  // Limb: darker and also cooler, which is what makes the disc read as a ball.
  float limb = pow(max(mu, 1e-3), uLimb);
  heat = clamp(heat * (0.5 + 0.62 * limb), 0.0, 1.15);
  float light = uIntensity * (0.17 + 1.2 * heat * heat * heat) * (0.5 + 0.5 * limb);
  vec3 color = starRamp(heat) * light;
  // Hue deepens toward the edge, where we look through cooler gas.
  color = mix(color, uHalo * max(color.r, max(color.g, color.b)), uLimbHue * pow(1.0 - mu, 2.5));

  if (uGlint > 0.0) {
    // Same coordinates as the glow quad: project this point onto the plane through the centre.
    vec3 axis = isOrthographic ? toCam : normalize(cameraPosition - uCentre);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 right = normalize(cross(up, axis));
    vec3 offset = vWorld - uCentre;
    if (!isOrthographic) {
      vec3 ray = vWorld - cameraPosition;
      offset = cameraPosition + ray * (distance(cameraPosition, uCentre) / dot(ray, -axis)) - uCentre;
    }
    color += starGlint(vec2(dot(offset, right), dot(offset, cross(axis, right))) / (uWorldRadius * uSilhouette));
  }

  outColor = vec4(color * starDoppler(isOrthographic ? -toCam : normalize(vWorld - cameraPosition)), 1.0);
}

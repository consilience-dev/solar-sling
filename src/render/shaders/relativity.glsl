// Relativistic rendering, c = 1. Spec: docs/plan/05-relativity-spec.md section 4.
// Works in vertex and fragment shaders. src/render/relativity/README.md shows how to use it.
//
// "Rest" is the frame of the scenery, "apparent" is what the moving observer sees.
// Directions are unit vectors from the observer to the source, in world space.
// D is the Doppler factor, observed frequency / emitted frequency: above 1 is blue-shifted.
// When uRelBeta is 0, D is 1 and positions, directions and painted colours come back unchanged.

uniform highp vec3 uRelBetaDir;            // unit velocity direction of the observer
uniform highp float uRelBeta;              // speed, 0 .. 0.9995
uniform highp float uRelGamma;
uniform highp float uRelBeam;              // brightness exponent scale, 1 = exact physics
uniform highp vec3 uRelCamPos;             // observer position
#ifdef REL_BOOST
// For speeds beyond uRelBeta's range, where 1 - beta is too small for a float: the Doppler factor dead
// ahead, 2 to the power of the level. src/render/crossing/level-context.ts defines REL_BOOST and sets it.
uniform highp float uRelBoost;
// The boost that directions are seen with. Smaller than uRelBoost where the view ahead is magnified: a magnified
// picture of a patch is that of a slower ship, with the colours of the fast one.
uniform highp float uRelSeen;
#endif
uniform highp sampler2D uBlackbodyLUT;     // rgb = chromaticity (max channel 1), a = log10 radiance
uniform highp sampler2D uSpectrumLUT;      // rgb = linear sRGB of a monochromatic line

// Layouts of the lookup textures, from src/render/luts/.
const highp float REL_LUT_SIZE = 256.0;
const highp float REL_BB_MIN_K = 500.0;
const highp float REL_BB_MAX_K = 500000.0;
const highp float REL_SPEC_MIN_NM = 300.0;
const highp float REL_SPEC_MAX_NM = 800.0;

// Wavelengths that stand for the red, green and blue of a painted colour.
const highp vec3 REL_RGB_NM = vec3(610.0, 550.0, 465.0);
// Turns the LUT colours of those three lines back into pure red, green and blue. Column-major.
// Computed by src/render/relativity/shiftMatrix.ts, whose test fails if these numbers go stale.
const highp mat3 REL_SHIFT_NORM = mat3(
  0.43486914, -0.00500514, -0.00060019,
  -0.01255474, 0.72617446, -0.00247609,
  0.00043939, -0.02541483, 1.36934520
);
// Distance outside 465..610 nm over which a surface's colour fades to its neutral mean.
const highp float REL_SURFACE_FADE_NM = 120.0;
// Keeps very cool lights, which have no blue at all, from dividing by zero.
const highp float REL_MIN_CHROMA = 0.02;

// Brightest result, relative to rest. Exact beaming can otherwise pass the half-float limit of
// 65504, and one infinite pixel spreads through bloom. Leaves room for sources of intensity 15.
const highp float REL_MAX_GAIN = 4096.0;

const highp float REL_LOG2_10 = 3.321928094887362;

#ifdef REL_BOOST
// 1 + cos and 1 - cos of the angle to the direction of travel, exact near both ends.
highp vec2 relHalves(highp vec3 d) {
  highp float along = dot(d, uRelBetaDir);
  highp vec3 across = d - along * uRelBetaDir;
  highp float small = dot(across, across) / (1.0 + abs(along));
  return along > 0.0 ? vec2(1.0 + along, small) : vec2(small, 1.0 - along);
}
#endif

highp vec3 relBoostDir(highp vec3 d, highp float beta) {
  highp float along = dot(d, uRelBetaDir);
  highp vec3 across = d - along * uRelBetaDir;
#ifdef REL_BOOST
  highp vec2 h = relHalves(d);
  highp float k = beta > 0.0 ? uRelSeen : 1.0 / uRelSeen;
  return normalize(0.5 * (h.x * k - h.y / k) * uRelBetaDir + across);
#endif
  return normalize((along + beta) * uRelBetaDir + across / uRelGamma);
}

// Rest direction to apparent direction: everything crowds toward the direction of travel.
highp vec3 relAberrate(highp vec3 dRest) {
  if (uRelBeta == 0.0) return dRest;
  return relBoostDir(dRest, uRelBeta);
}

// Apparent direction to rest direction, for sky shaders.
highp vec3 relUnaberrate(highp vec3 dApparent) {
  if (uRelBeta == 0.0) return dApparent;
  return relBoostDir(dApparent, -uRelBeta);
}

highp float relDoppler(highp vec3 dRest) {
  if (uRelBeta == 0.0) return 1.0;
#ifdef REL_BOOST
  highp vec2 h = relHalves(dRest);
  return 0.5 * (h.x * uRelBoost + h.y / uRelBoost);
#endif
  return uRelGamma * (1.0 + uRelBeta * dot(dRest, uRelBetaDir));
}

highp float relDopplerApparent(highp vec3 dApparent) {
  if (uRelBeta == 0.0) return 1.0;
#ifdef REL_BOOST
  highp vec2 h = relHalves(dApparent);
  highp float wide = h.y * uRelSeen * uRelSeen;
  return (h.x * uRelBoost + wide / uRelBoost) / (h.x + wide);
#endif
  return 1.0 / (uRelGamma * (1.0 - uRelBeta * dot(dApparent, uRelBetaDir)));
}

// Where a world-space vertex appears. Distance from the observer is kept, only direction changes.
highp vec3 relWorldPosition(highp vec3 worldPos) {
  if (uRelBeta == 0.0) return worldPos;
  highp vec3 offset = worldPos - uRelCamPos;
  highp float dist = length(offset);
  if (dist == 0.0) return worldPos;
  return uRelCamPos + relAberrate(offset / dist) * dist;
}

highp vec4 relBlackbodyTexel(highp float tempK) {
  highp float t = log(tempK / REL_BB_MIN_K) / log(REL_BB_MAX_K / REL_BB_MIN_K);
  highp float u = (clamp(t, 0.0, 1.0) * (REL_LUT_SIZE - 1.0) + 0.5) / REL_LUT_SIZE;
#ifdef REL_BOOST
  // Hotter than the table goes, the light we can see grows in proportion to the temperature.
  highp vec4 texel = textureLod(uBlackbodyLUT, vec2(u, 0.5), 0.0);
  texel.a += max(0.0, log(tempK / REL_BB_MAX_K)) / log(10.0);
  return texel;
#endif
  return textureLod(uBlackbodyLUT, vec2(u, 0.5), 0.0);
}

highp vec3 relSpectrum(highp float nm) {
  highp float t = (nm - REL_SPEC_MIN_NM) / (REL_SPEC_MAX_NM - REL_SPEC_MIN_NM);
  highp float u = (clamp(t, 0.0, 1.0) * (REL_LUT_SIZE - 1.0) + 0.5) / REL_LUT_SIZE;
  return textureLod(uSpectrumLUT, vec2(u, 0.5), 0.0).rgb;
}

// Brightness of an extended blackbody source at D * T relative to T, before the cap.
highp float relBlackbodyGain(highp float seenLog, highp float tempK) {
  return exp2(REL_LOG2_10 * uRelBeam * (seenLog - relBlackbodyTexel(tempK).a));
}

// Extended blackbody source (star disc, galaxy glow, accretion disk) seen with Doppler factor D.
// Colour at D * T times the brightness relative to rest. Multiply by the source's rest brightness.
highp vec3 relBlackbody(highp float tempK, highp float D) {
  highp vec4 seen = relBlackbodyTexel(D * tempK);
  return seen.rgb * min(relBlackbodyGain(seen.a, tempK), REL_MAX_GAIN);
}

// Unresolved blackbody source (point star): as above, and its solid angle shrinks by D * D.
highp vec3 relBlackbodyPoint(highp float tempK, highp float D) {
  highp vec4 seen = relBlackbodyTexel(D * tempK);
  highp float gain = relBlackbodyGain(seen.a, tempK) * pow(D, -2.0 * uRelBeam);
  return seen.rgb * min(gain, REL_MAX_GAIN);
}

// Emission line of rest wavelength lambdaNm. Multiply by the line's painted weight.
highp vec3 relLine(highp float lambdaNm, highp float D) {
  return relSpectrum(lambdaNm / D) * pow(D, 4.0 * uRelBeam);
}

// Painted colour treated as three narrow lines. They leave the visible range once D is outside
// about 0.8 .. 1.6, so lit or painted objects should use relSurface instead.
highp vec3 relShiftRGB(highp vec3 rgb, highp float D) {
  if (uRelBeta == 0.0) return rgb;
  highp vec3 seen = rgb.r * relSpectrum(REL_RGB_NM.r / D) + rgb.g * relSpectrum(REL_RGB_NM.g / D) +
                    rgb.b * relSpectrum(REL_RGB_NM.b / D);
  return max(REL_SHIFT_NORM * seen, 0.0) * pow(D, 3.0 * uRelBeam);
}

// Reflectance at rest wavelength nm of a surface whose colour is rgb: the three channels
// interpolated, fading to neutral in the ultraviolet and infrared where we know nothing.
highp float relReflectance(highp vec3 rgb, highp float nm) {
  highp float s = mix(rgb.b, rgb.g, clamp((nm - REL_RGB_NM.b) / (REL_RGB_NM.g - REL_RGB_NM.b), 0.0, 1.0));
  s = mix(s, rgb.r, clamp((nm - REL_RGB_NM.g) / (REL_RGB_NM.r - REL_RGB_NM.g), 0.0, 1.0));
  highp float outside = max(REL_RGB_NM.b - nm, nm - REL_RGB_NM.r);
  return mix(s, dot(rgb, vec3(1.0 / 3.0)), smoothstep(0.0, REL_SURFACE_FADE_NM, outside));
}

// Lit or painted surface under light of temperature lightK. rgb is the finished colour at rest,
// lighting included. A surface reflects a continuum, so infrared shifts in as red shifts out and
// the object stays visible at any speed. Exact for a grey surface under blackbody light.
highp vec3 relSurface(highp vec3 rgb, highp float lightK, highp float D) {
  if (uRelBeta == 0.0) return rgb;
  highp vec3 seen = vec3(relReflectance(rgb, REL_RGB_NM.r * D), relReflectance(rgb, REL_RGB_NM.g * D),
                         relReflectance(rgb, REL_RGB_NM.b * D));
  highp vec3 atRest = max(relBlackbodyTexel(lightK).rgb, REL_MIN_CHROMA);
  highp vec3 c = seen * relBlackbody(lightK, D) / atRest;
  return c * min(1.0, REL_MAX_GAIN / max(max(c.r, c.g), max(c.b, 1.0)));
}

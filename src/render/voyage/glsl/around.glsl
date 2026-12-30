// What a polished hull mirrors over a planet: the sky with its haze and its star, and the ground or the clouds below.
// It stands where the Titan stands in the film's own mirror, and always covers the whole way round.
uniform vec3 uUpHere;      // straight up at the ship
uniform vec3 uHigh;        // light of the sky overhead, and at its edge
uniform vec3 uEdge;
uniform vec3 uBelow;       // light that comes up from below
uniform vec3 uStarHere;    // the star's own light at the ship
uniform vec2 uDip;         // sine of how far below level the edge of the planet lies, and how soft the haze makes it
vec4 titan(vec3 from, vec3 way, float rough) {
  float rise = dot(way, uUpHere) + uDip.x;
  float soft = uDip.y + rough * 0.5;
  vec3 sky = mix(uEdge, uHigh, pow(clamp(rise + 0.02, 0.0, 1.0), 0.42));
  // The ground is never one tone: lighter and darker lands run past below.
  float patchy = 0.86 + 0.14 * sin(way.x * 9.0 + 2.0 * sin(way.z * 7.0)) * smoothstep(0.0, -0.5, rise);
  vec3 low = mix(uBelow * patchy, uEdge, exp(min(0.0, rise) * 9.0) * 0.7);
  vec3 seen = mix(low, sky, smoothstep(-soft, soft, rise));
  float c = max(dot(way, uSun), 0.0);
  float tight = mix(900.0, 30.0, smoothstep(0.0, 0.5, rough));
  seen += uStarHere * (pow(c, tight) * tight * 0.012 + pow(c, 8.0) * 0.05) * smoothstep(-0.03, 0.03, rise);
  return vec4(seen, 1.0);
}

// A tree as the light sees it. The same shape as in trees.vert.glsl.
uniform vec3 uUp;
uniform float uMetres;
uniform vec3 uShadeSide;
uniform vec3 uShadeRise;
uniform vec3 uShadeAt;
uniform vec3 uShadeSize;
uniform vec3 uAirSun;
in vec4 aTree;
in vec4 aNature;
void main() {
  vec3 east = normalize(vec3(uUp.z, 0.0, -uUp.x));
  vec3 north = cross(uUp, east);
  float turn = aNature.x * 6.2831853;
  vec2 cs = vec2(cos(turn), sin(turn));
  float wide = mix(0.8, 1.3, aNature.y);
  vec3 p = position * vec3(wide, 1.0, wide * mix(0.88, 1.12, fract(aNature.y * 7.0)));
  p.xz = vec2(cs.x * p.x - cs.y * p.z, cs.y * p.x + cs.x * p.z);
  vec3 own = aTree.xyz + mat3(east, uUp, -north) * p * aTree.w;
  vec3 here = ((modelMatrix * vec4(own, 1.0)).xyz - cameraPosition) * uMetres;
  vec3 at = vec3(dot(here, uShadeSide), dot(here, uShadeRise), dot(here, uAirSun)) - uShadeAt;
  gl_Position = vec4(at.xy / uShadeSize.x, -at.z / uShadeSize.y, 1.0);
}

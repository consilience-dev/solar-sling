// What the colour of a rock needs to know: ridges, dust in hollows, broken edges and stains.
#include <rock-shape>
uniform int uFace;
uniform float uInner;
uniform float uRim;
out vec4 outColor;
void main() {
  vec3 p = faceWay(uFace, (gl_FragCoord.xy - uRim) / uInner * 2.0 - 1.0);
  Rock rock = rockAt(p, 0.0);
  float stain = 0.5 + 0.3 * lumps(p * 2.3 * rock.r) + 0.2 * lumps(p * 7.0 * rock.r);
  outColor = vec4(clamp(0.5 + rock.ridge * 16.0 / uRough, 0.0, 1.0), rock.hollow, exp(-rock.edge * 26.0), stain);
}

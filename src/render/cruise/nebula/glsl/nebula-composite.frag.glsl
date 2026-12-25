// Lays the small cloud buffer over the scene. Around solid bodies it takes only samples that end on the same body.
#include <relativity>
uniform sampler2D uClouds;
uniform vec4 uSolid[4]; // position relative to the camera and radius, world units
uniform int uSolids;
uniform vec3 uVeil;     // colour of the air inside a cloud
uniform float uVeilOpacity;
uniform vec4 uCloud[CLOUDS]; // position relative to the camera and radius, world units
uniform vec2 uDepth;         // third and fourth column of the projection, for depth from distance
uniform vec3 uForward;
uniform mat4 uUnproject; // normalised device coordinates to a world-space ray
in vec2 vUv;
in vec3 vRay;
out vec4 outColor;

int solidAt(vec3 apparent) {
  vec3 rd = relUnaberrate(normalize(apparent));
  int found = -1;
  float best = 1e20;
  for (int i = 0; i < uSolids; i++) {
    float b = dot(uSolid[i].xyz, rd);
    float h = b * b - dot(uSolid[i].xyz, uSolid[i].xyz) + uSolid[i].w * uSolid[i].w;
    if (h > 0.0 && b - sqrt(h) > 0.0 && b - sqrt(h) < best) {
      best = b - sqrt(h);
      found = i;
    }
  }
  return found;
}
vec3 rayAt(vec2 uv) { return (uUnproject * vec4(2.0 * uv - 1.0, 0.0, 1.0)).xyz; }

// Depth of the first cloud on this line, so that rocks and cargo in front of it keep their full light.
float cloudDepth() {
  vec3 seen = normalize(vRay);
  vec3 rd = relUnaberrate(seen);
  float best = FAR;
  for (int i = 0; i < CLOUDS; i++) {
    float b = dot(uCloud[i].xyz, rd);
    float reach = FIRST_GAS * uCloud[i].w;
    float h = b * b - dot(uCloud[i].xyz, uCloud[i].xyz) + reach * reach;
    if (h > 0.0 && b + sqrt(h) > 0.0) best = min(best, b - sqrt(h));
  }
  float along = max(GUARD, best * dot(seen, uForward));
  return 0.5 + 0.5 * (uDepth.y / along - uDepth.x);
}

void main() {
  gl_FragDepth = clamp(cloudDepth(), 0.0, 1.0);
  vec2 size = vec2(textureSize(uClouds, 0));
  vec4 sum = vec4(0.0);
  float total = 0.0;
  if (uSolids == 0) {
    // A tent two texels to each side, in four bilinear taps. It cancels the texel-to-texel dither of the march.
    vec2 at = vUv * size - 0.5;
    vec2 cell = floor(at);
    vec2 f = at - cell;
    vec2 wa = 3.0 - 2.0 * f;
    vec2 wb = 1.0 + 2.0 * f;
    vec2 a = (cell - 0.5 + (2.0 - f) / wa) / size;
    vec2 b = (cell + 1.5 + f / wb) / size;
    sum = wa.x * wa.y * textureLod(uClouds, a, 0.0) + wb.x * wa.y * textureLod(uClouds, vec2(b.x, a.y), 0.0) +
          wa.x * wb.y * textureLod(uClouds, vec2(a.x, b.y), 0.0) + wb.x * wb.y * textureLod(uClouds, b, 0.0);
    total = 16.0;
  } else {
    int mine = solidAt(vRay);
    vec2 at = vUv * size - 0.5;
    vec2 corner = floor(at);
    for (int y = -1; y <= 2; y++) {
      for (int x = -1; x <= 2; x++) {
        vec2 cell = clamp(corner + vec2(x, y), vec2(0.0), size - 1.0);
        vec2 away = abs(at - cell);
        float w = max(0.0, 2.0 - away.x) * max(0.0, 2.0 - away.y);
        if (w <= 0.0) continue;
        w *= solidAt(rayAt((cell + 0.5) / size)) == mine ? 1.0 : 1e-4;
        sum += w * texelFetch(uClouds, ivec2(cell), 0);
        total += w;
      }
    }
  }
  sum /= total;
  float open = 1.0 - uVeilOpacity;
  // Alpha is what is hidden, for the stars behind that are drawn later.
  outColor = vec4(sum.rgb * open + uVeil * uVeilOpacity, 1.0 - sum.a * open);
}

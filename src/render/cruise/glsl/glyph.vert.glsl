// Icons, digits and markers of the navigation layer.
uniform float uPxPerUnit;  // tan(fov / 2) / 540
uniform float uAspect;
in vec4 iPlace;  // world position and kind of anchor: 0 = world, 1 = screen (x, y in reference px from the centre)
in vec4 iSize;   // half size in world units, minimum half size px, maximum half size px, turn rad
in vec4 iColor;
in vec2 iGlyph;  // glyph id, parameter
out vec2 vP;
out vec4 vColor;
flat out vec2 vGlyph;
flat out float vPx; // half size, px
out vec3 vScreen; // reference px from the centre times w, and w

void main() {
  vP = position.xy * 1.15;
  // Panels and plates are wider or narrower than high.
  if (iGlyph.x > 13.5 && iGlyph.x < 17.5 && iGlyph.x != 15.0) vP.x *= max(iGlyph.y, 0.01);
  vColor = iColor;
  vGlyph = iGlyph;
  float s = sin(iSize.w);
  float c = cos(iSize.w);
  vec2 corner = mat2(c, s, -s, c) * vP;
  vec2 ndcPerPx = vec2(1.0 / (540.0 * uAspect), 1.0 / 540.0);
  if (iPlace.w > 0.5) {
    vPx = iSize.y;
    gl_Position = vec4((iPlace.xy + corner * vPx) * ndcPerPx, 0.0, 1.0);
    vScreen = vec3(iPlace.xy + corner * vPx, 1.0);
    return;
  }
  vec4 clip = projectionMatrix * viewMatrix * vec4(iPlace.xyz, 1.0);
  if (clip.w < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vPx = clamp(iSize.x / (uPxPerUnit * clip.w), iSize.y, iSize.z);
  clip.xy += corner * vPx * ndcPerPx * clip.w;
  gl_Position = clip;
  vScreen = vec3(clip.xy / ndcPerPx, clip.w);
}

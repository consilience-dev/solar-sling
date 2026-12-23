// Thin circles in the navigation layer: true positions, no aberration, constant width on screen.
uniform float uPxPerUnit; // size of one reference pixel (1080 lines) at distance 1
in vec3 iCenter;
in vec4 iShape;  // radius, width px, dashes (0 = solid), dash fill
in vec4 iColor;
in vec3 iNormal; // which way it faces, or zero for along the leg
in vec2 iStyle;  // 1 = faces the camera, dash turn rad
out vec2 vBand;  // turn 0..1, signed distance from the line in px
flat out float vHalf;
out vec4 vColor;
flat out vec2 vDash;
uniform float uAspect;
out vec3 vScreen; // reference px from the centre times w, and w

void main() {
  float a = position.x * 6.28318530718 + iStyle.y;
  vec3 right = vec3(1.0, 0.0, 0.0);
  vec3 up = vec3(0.0, 1.0, 0.0);
  if (iStyle.x > 0.5) {
    right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  }
  else if (dot(iNormal, iNormal) > 0.0) {
    right = abs(iNormal.y) < 0.99 ? normalize(cross(vec3(0.0, 1.0, 0.0), iNormal)) : vec3(1.0, 0.0, 0.0);
    up = normalize(cross(iNormal, right));
    right = cross(up, iNormal);
  }
  vec3 out_ = cos(a) * right + sin(a) * up;
  float dist = distance(iCenter + out_ * iShape.x, cameraPosition);
  // Room for the soft edge and the dark outline on both sides.
  float halfWidth = (0.5 * iShape.y + 5.0) * uPxPerUnit * dist;
  vec3 world = iCenter + out_ * (iShape.x + position.y * halfWidth);
  vBand = vec2(position.x, position.y * (0.5 * iShape.y + 5.0));
  vHalf = 0.5 * iShape.y;
  vColor = iColor;
  vDash = vec2(iShape.z, iShape.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  vScreen = vec3(gl_Position.xy * vec2(540.0 * uAspect, 540.0), gl_Position.w);
}

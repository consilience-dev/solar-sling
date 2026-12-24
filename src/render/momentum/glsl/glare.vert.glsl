// A square round the middle of the star that faces the camera.
out vec2 vP; // in radii of the star
out float vAway;

void main() {
  vec4 middle = viewMatrix * vec4(modelMatrix[3].xyz, 1.0);
  vAway = length(middle.xyz) / RADIUS;
  // From close by a flat square would cut through the ball, so its edge grows to what is seen of it.
  float grown = vAway / sqrt(max(vAway * vAway - 1.0, 0.05));
  vP = position.xy * 2.0 * WIDE;
  gl_Position = projectionMatrix * (middle + vec4(vP * RADIUS * grown, 0.0, 0.0));
}

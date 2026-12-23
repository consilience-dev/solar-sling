// Every small light in the scene: fuel, glows, sparks, rings of light, wind streaks. True positions.
uniform vec3 uHeading;
in vec4 iPlace;   // position, half size
in vec4 iStretch; // direction * extra half length, kind
in vec4 iColor;   // light, coverage (0 = pure light)
in vec2 iMore;    // age 0..1, seed
out vec2 vP;
out vec4 vColor;
flat out vec3 vMore; // kind, age, seed

void main() {
  vP = position.xy;
  // Lights that pass the camera fade instead of filling the screen.
  float nearFade = smoothstep(4.0, 12.0, distance(iPlace.xyz, cameraPosition));
  vColor = iColor * vec4(vec3(nearFade), 1.0);
  vMore = vec3(iStretch.w, iMore);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 world = iPlace.xyz;
  int kind = int(iStretch.w + 0.5);
  if (kind == 1) {
    vec3 v = normalize(world - cameraPosition);
    vec3 dir = normalize(iStretch.xyz + 1e-5);
    vec3 across = normalize(cross(dir, v) + 1e-5);
    world += dir * position.x * (length(iStretch.xyz) + iPlace.w) + across * position.y * iPlace.w;
  } else if (kind == 4) {
    // Lies across the direction of travel, like a hoop.
    vec3 side = normalize(cross(uHeading, vec3(0.0, 1.0, 0.0)));
    world += (side * position.x + cross(side, uHeading) * position.y) * iPlace.w;
  } else {
    world += (right * position.x + up * position.y) * iPlace.w;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}

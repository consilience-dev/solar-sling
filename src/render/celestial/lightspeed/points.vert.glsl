// Stars that the ship flies through, and embers that leave the ring. Each stays a round point at any speed.
in vec4 aPlace;   // stars: distance from the line of flight, way round, how far along it, and 0. Embers: age, way round, spread, and 1
in vec2 aLight;   // brightness, tint
uniform vec3 uAhead, uSide, uOver;
uniform float uStretch, uRing, uTravel, uAge, uPixels, uCover, uRainbow, uPush;
out vec3 vLight;

vec3 rainbow(float t) {
  vec4 a = (vec4(t) - vec4(0.08, 0.25, 0.43, 0.60)) / vec4(0.13, 0.12, 0.10, 0.10);
  vec2 b = (vec2(t) - vec2(0.78, 0.98)) / vec2(0.12, 0.16);
  a = exp(-a * a); b = exp(-b * b);
  return a.x * vec3(0.35, 0.10, 1.10) + a.y * vec3(0.05, 0.45, 1.20) + a.z * vec3(0.05, 0.95, 0.55)
    + a.w * vec3(1.15, 0.90, 0.15) + b.x * vec3(1.30, 0.42, 0.06) + b.y * vec3(0.95, 0.05, 0.05);
}

void main() {
  float angle, light;
  float turn = aPlace.y;
  if (aPlace.w < 0.5) {
    float z = mod(aPlace.z - uTravel, 2.0 * DEEP) - DEEP;
    float away = length(vec2(aPlace.x, z));
    angle = 2.0 * atan(aPlace.x / max(away + z, 1e-4) / uStretch);
    light = aLight.x * (1.0 - smoothstep(0.75 * DEEP, DEEP, abs(z))) * clamp(9.0 / (away * away), 0.12, 2.5);
  } else {
    float life = fract(aPlace.x + uAge);
    // Some of them are blown far out into the dark.
    float blown = aLight.y > 0.5 ? 1.5 * life * life * (0.3 + abs(aPlace.z)) : 0.0;
    angle = min(uRing * (0.86 + 0.33 * life + aPlace.z * (0.04 + 0.10 * life) + blown), 3.0);
    turn += 0.05 * sin(life * 5.0 + aPlace.z * 40.0);
    light = aLight.x * uRainbow * smoothstep(0.0, 0.25, life) * (1.0 - smoothstep(0.55, 1.0, life)) * 0.42 * min(1.0, uRing / 0.52) * (1.0 + uPush);
  }
  float x = angle / uRing;
  vec3 tint = mix(vec3(0.65, 0.85, 1.5), rainbow(clamp((x - 0.72) / 0.42, 0.0, 1.0)) * 1.4 + 0.12, smoothstep(0.62, 0.86, x));
  // What is left behind is red, and dimmer the farther back it is.
  light *= uCover * exp(-max(x - 1.0, 0.0) * 1.3);
  vec3 d = uAhead * cos(angle) + (uSide * cos(turn) + uOver * sin(turn)) * sin(angle);
  vLight = tint * light * mix(vec3(1.0, 0.86, 0.75), vec3(0.85, 0.95, 1.1), aLight.y);
  // No smaller than a pixel and a half, or it would flicker as it moves.
  float wide = (1.9 + 1.5 * sqrt(light)) * uPixels * (aPlace.w > 0.5 ? 0.72 : 1.0), least = 2.4;
  vLight *= min(1.0, wide * wide / (least * least));
  gl_PointSize = max(wide, least);
  gl_Position = light < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0);
  gl_Position.z = gl_Position.w * 0.9999;
}

precision highp float;
in vec2 vLocal;
in vec2 vTrail;
flat in vec4 vShape;
flat in vec4 vStyle;
flat in vec4 vColor;
flat in vec4 vArc;
uniform float uSuPerPx;
uniform vec3 uShip;
out vec4 outColor;

const float TAU = 6.28318530718;

float line(float distPx, float halfWidth) {
  return 1.0 - smoothstep(halfWidth - 0.6, halfWidth + 0.6, abs(distPx));
}

void main() {
  if (vStyle.x > 5.5) {
    // Hot and wide at the ship, thin and faint at the tail.
    float left = max(1.0 - vTrail.x, 0.0); // multisampling can step past the end
    float width = max(vStyle.y * left, 0.6);
    float y = abs(vTrail.y);
    float core = 1.0 - smoothstep(0.35 * width - 0.6, 0.35 * width + 0.6, y);
    float soft = exp(-y * y / (width * width)) * smoothstep(2.0 * vStyle.y + 2.0, vStyle.y, y);
    float fade = pow(left, 1.3) * smoothstep(0.0, 0.03, vTrail.x);
    vec3 hot = mix(vColor.rgb, vec3(max(vColor.r, max(vColor.g, vColor.b))), 0.7 * core * left);
    float light = fade * (0.55 * soft + 0.6 * core) * vColor.a;
    light *= smoothstep(0.95, 1.5, distance(vShape.xy + vLocal, uShip.xy) / uShip.z);
    outColor = vec4(hot * light, 0.35 * light);
    return;
  }
  int kind = int(vStyle.x + 0.5);
  float r = length(vLocal);
  float angle = atan(vLocal.y, vLocal.x);
  float outerPx = (r - vShape.w) / uSuPerPx;
  float innerPx = (r - vShape.z) / uSuPerPx;
  float halfWidth = 0.5 * vStyle.y;

  // Distance past either end of the arc, in pixels.
  float cut = 1.0;
  if (vArc.y < TAU - 1e-3) {
    float mid = vArc.x + 0.5 * vArc.y;
    float off = abs(mod(angle - mid + 0.5 * TAU, TAU) - 0.5 * TAU) - 0.5 * vArc.y;
    cut = 1.0 - smoothstep(-0.6, 0.6, off * r / uSuPerPx);
  }

  float solid = 0.0;
  float light = 0.0;
  if (kind == 0) {
    solid = line(outerPx, halfWidth);
    light = exp(-abs(outerPx) / 5.0);
  } else if (kind == 1) {
    // Bright outer line, softer inner one.
    solid = max(line(outerPx, halfWidth), 0.55 * line(outerPx + vArc.w, 0.7 * halfWidth));
    light = exp(-abs(outerPx + 0.5 * vArc.w) / 6.0);
  } else if (kind == 2) {
    float inside = smoothstep(-0.6, 0.6, innerPx) * (1.0 - smoothstep(-0.6, 0.6, outerPx));
    float across = clamp((r - vShape.z) / max(vShape.w - vShape.z, 1e-3), 0.0, 1.0);
    // Arcs of light drift along a few lanes: something to be gathered here, without veiling the world.
    float lane = across * 4.0;
    float id = floor(lane);
    float flow = 0.5 + 0.5 * sin((angle + vStyle.w * (1.0 + 0.35 * id)) * (3.0 + id) + id * 2.4);
    float thread = exp(-25.0 * (fract(lane) - 0.5) * (fract(lane) - 0.5)) * smoothstep(0.35, 1.0, flow);
    light = inside * (0.05 + 0.5 * thread);
    solid = 0.75 * max(line(innerPx, halfWidth), line(outerPx, halfWidth));
  } else if (kind == 3) {
    float inside = 1.0 - smoothstep(-0.6, 0.6, outerPx);
    solid = 0.55 * line(outerPx, halfWidth);
    light = 0.28 * inside * smoothstep(0.35, 1.0, r / vShape.w);
  } else if (kind == 4) {
    // Stage edge: a line with light falling off toward the inside.
    solid = 0.7 * line(outerPx, halfWidth);
    light = 0.5 * exp(-max(-outerPx, 0.0) * uSuPerPx / max(vShape.w - vShape.z, 1e-3) * 4.0)
      * (1.0 - smoothstep(-0.6, 0.6, outerPx));
  } else {
    light = exp(-outerPx * outerPx / max(vStyle.y * vStyle.y, 1.0));
  }

  float dash = 1.0;
  if (vStyle.z > 0.0) {
    float turns = (angle + vStyle.w) / TAU * vStyle.z;
    float edge = 0.6 * vStyle.z * uSuPerPx / (TAU * max(r, 1e-3));
    float saw = abs(fract(turns) - 0.5);
    dash = 1.0 - smoothstep(0.31 - edge, 0.31 + edge, saw);
    solid *= mix(kind == 1 ? 0.35 : 0.0, 1.0, dash);
    light *= mix(0.6, 1.0, dash);
  }

  // Reaches zero before the strip ends.
  if (kind <= 1) light *= smoothstep(14.0, 5.0, abs(outerPx + 0.5 * vArc.w));

  // Bursts are meant to surround the ship. Every other line makes room for it.
  if (kind != 5) cut *= smoothstep(1.15, 1.5, distance(vShape.xy + vLocal, uShip.xy) / uShip.z);

  float glow = kind >= 2 ? 1.0 : vArc.z;
  float a = clamp(solid * vColor.a * cut, 0.0, 1.0);
  float g = light * glow * vColor.a * cut * (1.0 - a);
  vec3 rgb = vColor.rgb;
  outColor = vec4(rgb * (a + g), a + 0.25 * g);
}

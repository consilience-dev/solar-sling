precision highp float;
in vec2 vPx;
flat in vec2 vHalf;
flat in vec4 vInfo;
flat in vec4 vColor;
uniform float uTime;
uniform sampler2D uDigits;
out vec4 outColor;

const float GLYPH_TEXELS = 32.0;
const float GLOW_PX = 13.0;
const vec3 INK = vec3(0.012, 0.012, 0.05);

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float segment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
float triangle(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 e0 = b - a, e1 = c - b, e2 = a - c;
  vec2 v0 = p - a, v1 = p - b, v2 = p - c;
  vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)),
                   vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))),
                   vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
float chevron(vec2 p, float w) {
  p.y = abs(p.y);
  return segment(p, vec2(0.45, 0.0), vec2(-0.35, 0.8)) - w;
}

/** Icons of art bible section 3, in units where the icon spans about -1..1. */
float icon(int kind, vec2 q) {
  if (kind == 1) {
    float round = length(q + vec2(0.0, 0.25)) - 0.62;
    return min(round, triangle(q, vec2(-0.53, 0.05), vec2(0.53, 0.05), vec2(0.0, 0.95)) - 0.02);
  }
  if (kind == 2) {
    float bun = max(length((q - vec2(0.0, 0.12)) * vec2(1.0, 1.15)) - 0.82, 0.22 - q.y);
    float patty = box(q - vec2(0.0, -0.05), vec2(0.88, 0.13), 0.12);
    float base = box(q - vec2(0.0, -0.5), vec2(0.78, 0.2), 0.16);
    return min(bun, min(patty, base));
  }
  if (kind == 3) {
    vec2 p = abs(q);
    float hex = max(p.x * 0.866 + p.y * 0.5, p.y) - 0.78;
    return max(hex, 0.36 - length(q));
  }
  if (kind == 4) {
    vec2 p = abs(q);
    // Concave sides: outside a circle centred on the diagonal.
    return max(0.86 - length(p - vec2(1.0)), max(p.x, p.y) - 1.0) * 0.9;
  }
  if (kind == 5) {
    vec2 up = vec2(q.y, q.x);
    return min(chevron(up - vec2(0.32, 0.0), 0.16), chevron(up + vec2(0.38, 0.0), 0.16));
  }
  return min(box(q, vec2(0.8, 0.27), 0.08), box(q, vec2(0.27, 0.8), 0.08));
}

void main() {
  int kind = int(vInfo.x + 0.5);
  float param = vInfo.y;
  float glow = vInfo.z;
  float unit = max(vHalf.y, 1e-3);
  vec3 tint = vColor.rgb;
  float solid = 0.0; // opaque colour
  float ink = 0.0; // dark backing
  float light = 0.0; // added light
  float d = 1e3; // pixels to the shape's edge

  if (kind == 0) {
    d = length(vPx) - unit;
    solid = clamp(0.5 - d, 0.0, 1.0);
    ink = 0.55 * clamp(1.5 - d, 0.0, 1.0);
  } else if (kind <= 6) {
    float disc = length(vPx) - unit;
    d = icon(kind, vPx / (0.66 * unit)) * 0.66 * unit;
    solid = clamp(0.5 - d, 0.0, 1.0);
    // A dark token with a coloured edge keeps the icon readable over bright nebulae.
    solid = max(solid, 0.75 * (1.0 - smoothstep(0.4, 1.4, abs(disc + 1.0))));
    ink = 0.72 * clamp(0.5 - disc, 0.0, 1.0);
    d = disc;
  } else if (kind == 7 || kind == 8) {
    // Shaft along +x with a triangular head.
    float head = 1.7 * unit;
    float neck = vHalf.x - head;
    float shaft = box(vPx - vec2(0.5 * (neck - vHalf.x), 0.0), vec2(0.5 * (neck + vHalf.x), 0.3 * unit), 1.0);
    if (kind == 8) {
      float period = 1.5 * unit;
      float gap = abs(mod(vPx.x + vHalf.x, period) - 0.5 * period) - 0.32 * period;
      shaft = max(shaft, gap);
      neck += 0.35 * unit;
    }
    float tip = triangle(vPx, vec2(neck, unit), vec2(neck, -unit), vec2(vHalf.x, 0.0));
    d = min(shaft, tip);
    solid = clamp(0.5 - d, 0.0, 1.0);
    ink = 0.6 * clamp(2.5 - d, 0.0, 1.0);
  } else if (kind == 9) {
    d = chevron(vPx / unit, 0.17) * unit;
    solid = clamp(0.5 - d, 0.0, 1.0);
  } else if (kind == 10) {
    // Tether, ship at -x and body at +x. param = tension 0..1.
    float along = vPx.x + vHalf.x;
    float ends = smoothstep(0.0, 6.0, vHalf.x - abs(vPx.x));
    float y = abs(vPx.y);
    float core = 0.8 + 0.9 * param + 1.6 * max(param - 1.0, 0.0);
    float wave = fract(along / 74.0 - uTime * (1.4 + 1.6 * param));
    float pulse = exp(-49.0 * (wave - 0.5) * (wave - 0.5));
    float fat = core + pulse * (1.4 + 1.8 * param);
    solid = (1.0 - smoothstep(fat - 0.6, fat + 0.6, y)) * ends;
    light = ends * pow(clamp(1.0 - y / unit, 0.0, 1.0), 2.0) * (exp(-y / (3.0 + 2.5 * param)) * 0.75 + pulse * exp(-y / 6.0) * 0.7);
    float white = (1.0 - smoothstep(0.0, fat, y)) * 0.85;
    outColor = vec4(0.0);
    vec3 hue = tint;
    vec3 rgb = mix(hue, vec3(1.0), white) * solid + hue * light * (1.0 - solid);
    outColor = vec4(rgb, solid + 0.2 * light * (1.0 - solid)) * vColor.a;
    return;
  } else if (kind == 11) {
    // Speed line: bright at +x, fading to -x.
    float along = clamp((vPx.x + vHalf.x) / (2.0 * vHalf.x), 0.0, 1.0);
    float width = unit * (0.25 + 0.75 * along);
    float ends = clamp(0.5 + vHalf.x - abs(vPx.x), 0.0, 1.0);
    light = exp(-2.0 * vPx.y * vPx.y / (width * width)) * along * along * ends;
    solid = 0.5 * light;
  } else if (kind == 12) {
    d = (abs(vPx.x) + abs(vPx.y) - unit) * 0.7071;
    solid = clamp(0.5 - d, 0.0, 1.0);
    ink = 0.6 * clamp(2.5 - d, 0.0, 1.0);
  } else if (kind == 13) {
    vec2 uv = clamp(vPx / vHalf * 0.5 + 0.5, 0.02, 0.98);
    float field = texture(uDigits, vec2((uv.x + param) * GLYPH_TEXELS / float(textureSize(uDigits, 0).x), uv.y)).r;
    // The field spans 8 of 44 texels of the glyph height.
    d = (1.0 - field) * 8.0 / 44.0 * 2.0 * unit;
    float stroke = max(0.115 * unit, 0.9);
    solid = clamp(0.5 + stroke - d, 0.0, 1.0);
    // Gone before the end of the cell (d = 0.36 unit), or its square outline would show.
    ink = 0.85 * (1.0 - smoothstep(0.05 * unit, 0.24 * unit, d - stroke));
    d = 1e3;
  } else if (kind == 15) {
    // Gauge: a dark slot, filled from the left up to param.
    d = box(vPx, vHalf, unit);
    float level = vPx.x + vHalf.x - param * 2.0 * vHalf.x;
    solid = clamp(0.5 - d, 0.0, 1.0) * clamp(0.5 - level, 0.0, 1.0);
    ink = 0.8 * clamp(2.0 - d, 0.0, 1.0);
  } else if (kind == 16) {
    // Thin circle. param = line width in pixels.
    d = abs(length(vPx) - unit) - 0.5 * param;
    solid = clamp(0.5 - d, 0.0, 1.0);
    ink = 0.6 * clamp(1.8 - d, 0.0, 1.0);
  } else {
    float r = length(vPx) / unit;
    light = pow(clamp(1.0 - r, 0.0, 1.0), 2.0);
  }

  if (glow > 0.0) {
    float far = clamp(1.0 - max(d, 0.0) / GLOW_PX, 0.0, 1.0);
    light += glow * exp(-max(d, 0.0) / 4.0) * far * far * (1.0 - solid);
  }
  vec3 rgb = tint;
  vec3 dark = INK;
  float back = ink * (1.0 - solid);
  outColor = vec4(rgb * (solid + light) + dark * back, min(solid + back + 0.2 * light, 1.0)) * vColor.a;
}

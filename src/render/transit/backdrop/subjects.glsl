// The subjects of the kinds of place, painted behind the main cloud. Needs the palette, the noise and
// the place chunks, and fire(). `w` is the warp field, `h` the height field (body, silk, haze, puffs).

// Light of old stars. Every palette's bulge is golden, also where the accent is a cool colour.
const vec3 OLD_STARS = vec3(1.0, 0.50, 0.17);

vec3 oldLight(float v) {
  return mix(fire(v), OLD_STARS * pow(vec3(clamp(v, 0.0, 1.2)), vec3(0.6, 1.2, 1.7)), 0.55);
}

/** Heaped star clouds: broad mounds with a broken, brushed edge, 0..1. */
float starClouds(vec2 p, vec4 w, vec4 h) {
  float mounds = fbm(p * 5.5 + 1.1 * w.xy + 0.8 * w.zw + 21.0, 4);
  // Clumps inside the clumps, so a bright heap is grainy and never a flat patch.
  float grain = fbm(p * 27.0 + 2.2 * w.zw + 63.0, 5);
  return smoothstep(-0.50, 0.95, mounds + 0.45 * h.y + 0.25 * h.z + 0.65 * grain);
}

/**
 * A spiral galaxy laid in with the brush: arms as strands, dust on their inner edge.
 * `detail` is 0 for a far smudge and 1 for the subject of the picture. `cover` is how much sky it hides.
 */
vec3 spiral(vec2 p, vec4 place, float squash, float detail, vec4 w, vec4 h, out float cover) {
  vec2 g = p - place.xy;
  float c = cos(place.w);
  float s = sin(place.w);
  g = vec2(c * g.x + s * g.y, (-s * g.x + c * g.y) * squash) / place.z;
  float wobble = mix(0.25, 1.0, detail);
  float r = length(g) + 0.03 * h.y * wobble;
  float turn = atan(g.y, g.x) - 3.4 * log(r + 0.10);
  float ragged = detail * 0.8 * fbm(g * 4.0 + 13.0, 3);
  float arm = 0.5 + 0.5 * cos(2.0 * turn + 1.1 * h.z * wobble + ragged);
  float minor = 0.5 + 0.5 * cos(5.0 * turn + 2.0 * h.z * wobble + 1.0 + ragged);
  vec2 along = r * vec2(cos(turn), sin(turn));
  float strands = 0.5 + 1.3 * fbm(along * mix(9.0, 13.0, detail) + 3.0, 4) + 0.45 * h.y * wobble
    // Clumps that do not follow the arm keep the strands from reading as rope.
    + detail * (0.6 * fbm(along * 31.0 + 5.0, 3) + 0.9 * fbm(g * 17.0 + 2.0 * w.zw, 4));
  float disc = exp(-1.9 * r * r) * smoothstep(1.3, 0.6, r);
  float lane = smoothstep(0.25, 0.0, abs(arm - 0.42)) * smoothstep(0.12, 0.35, r);
  // Gold at the heart, the palette in the middle, young blue-white light outside: never one hue.
  vec3 middle = mixRoot(uAcc[3], uPal[3], smoothstep(0.20, 0.5, r));
  vec3 outside = mixRoot(uAcc[3], vec3(0.36, 0.48, 1.0), 0.86);
  vec3 armColor = mix(middle, outside, detail * smoothstep(0.38, 0.85, r + 0.12 * h.y));
  armColor = mix(armColor, oldLight(0.95), exp(-5.0 * r));
  armColor *= mix(armColor, vec3(1.0), 0.35);
  float light = 0.05 + 0.95 * pow(arm, 1.7) + 0.28 * minor * smoothstep(0.15, 0.5, r);
  vec3 color = armColor * disc * light * clamp(0.35 + strands, 0.12, 1.8) * (1.0 - 0.8 * lane);
  color += mix(OLD_STARS, vec3(1.0), 0.45) * 1.6 * exp(-60.0 * r * r) + oldLight(0.7) * 0.6 * exp(-9.0 * r * r);
  if (detail > 0.5) {
    // Nurseries ride the arms in uneven clumps, and dust threads cross them.
    vec2 cells = g * 15.0;
    vec2 cell = floor(cells);
    vec2 off = fract(cells) - (0.2 + 0.6 * hash22(cell + 7.0));
    vec2 pick = hash22(cell + 91.0);
    float knot = exp(-dot(off, off) / (0.006 + 0.035 * pick.y * pick.y)) * step(0.5, pick.x);
    vec3 pink = mixRoot(uAcc[2], vec3(1.0, 0.22, 0.42), 0.6);
    color += pink * knot * pow(arm, 3.0) * smoothstep(0.15, 0.4, r) * smoothstep(0.95, 0.5, r) * 0.9;
    vec3 young = mixRoot(uPal[3], vec3(0.55, 0.75, 1.0), 0.5);
    color += young * smoothstep(0.62, 0.95, strands * arm) * disc * smoothstep(0.2, 0.5, r) * 0.7;
    float threads = smoothstep(0.10, 0.0, abs(fbm(along * 22.0 + 9.0, 3) - 0.1)) * smoothstep(0.1, 0.3, r);
    color *= 1.0 - 0.5 * threads * arm;
    // A soft outer skirt, so the disc does not end on a line.
    color += mixRoot(uPal[1], uPal[2], 0.5) * 0.22 * exp(-1.1 * r * r) * (0.6 + 0.5 * h.z);
  }
  if (detail < 0.5) {
    // Far smudges are small, pale and old: never a bright coloured decal.
    float grey = dot(color, vec3(0.30, 0.55, 0.15));
    color = mix(color, grey * vec3(1.05, 0.92, 0.82), 0.62);
  }
  cover = disc;
  return color;
}

/** One broad, dry brush stroke: a loaded middle, faint bristle marks, a torn end. */
float stroke(vec2 p, vec2 dir, float offset, float width, vec4 w, vec4 h) {
  vec2 q = p + 0.20 * w.xy;
  float along = dot(q, dir);
  float d = (dot(q, vec2(-dir.y, dir.x)) - offset) / width;
  float bristles = fbm(vec2(along * 1.6, d * 6.0) + 17.0 + offset, 4);
  float torn = smoothstep(-0.45, 0.30, fbm(vec2(along * 1.4, d * 0.6) + 40.0 * offset, 3));
  return exp(-d * d) * torn * clamp(0.65 + 0.9 * bristles + 0.2 * h.y, 0.0, 1.3);
}

/** A broad ribbon of deep colour laid with a dry brush: a loaded edge, bristle streaks, a torn end. */
float ribbon(vec2 p, vec2 dir, float offset, float width, vec4 w, vec4 h) {
  vec2 q = p + 0.34 * w.xy + 0.07 * w.zw;
  float along = dot(q, dir);
  float d = (dot(q, vec2(-dir.y, dir.x)) - offset - 0.22 * sin(2.1 * along + 6.0 * offset)) / width;
  float body = exp(-d * d) * (0.65 + 0.35 * smoothstep(0.9, -0.4, d));
  float bristles = 0.5 + 0.5 * sin(d * 11.0 + h.y * 9.0 + 3.0 * w.z);
  float dry = fbm(vec2(along * 1.8, d * 5.0) + 17.0 + offset, 4);
  float torn = smoothstep(-0.55, 0.25, fbm(vec2(along * 1.5, d * 0.6) + 40.0 * offset, 3));
  return body * torn * clamp(0.30 + 0.55 * bristles + 0.75 * dry + 0.3 * h.y, 0.0, 1.4);
}

vec3 paintOpen(vec2 p, vec4 w, vec4 h) {
  // Open space is quiet, not empty. Half the skies hold one broad stroke, half two marbled ribbons.
  vec2 cross_ = normalize(uBand.xy + vec2(0.35, -0.55));
  float offset = -0.8 * uBand.z - 0.12;
  if (uSubject2.y < 0.5) return mixRoot(uPal[1], uPal[2], 0.55) * 0.26 * stroke(p, uBand.xy, uBand.z, 0.30, w, h);
  float first = ribbon(p, uBand.xy, uBand.z, 0.20, w, h);
  float second = ribbon(p, cross_, offset, 0.10, w, h);
  return mixRoot(uPal[1], uPal[2], 0.35 + 0.65 * first) * 0.26 * first + mixRoot(uPal[2], uAcc[2], 0.6) * 0.13 * second;
}

vec3 paintPlane(vec2 p, vec4 w, vec4 h) {
  // The disc of the galaxy from inside: star clouds heaped along the band, warm where it is deepest.
  float d = acrossBand(p + 0.07 * w.xy);
  float size = uSubject.z;
  float wide = exp(-d * d / (1.9 * size * size));
  float inner = exp(-d * d / (0.42 * size * size));
  float clouds = starClouds(p, w, h);
  // Strokes run with the band.
  float strand = 0.80 + 0.40 * h.y + 0.22 * sin(h.y * 22.0 + d * 30.0);
  vec3 cool = mixRoot(uPal[2], uPal[3], clouds);
  vec3 color = cool * 0.20 * wide * (0.15 + 0.85 * clouds) * strand;
  vec3 warm = mix(uPal[3] * uPal[3], oldLight(0.55 + 0.45 * clouds), 0.60);
  color += warm * 0.80 * inner * (0.12 + 0.88 * clouds * clouds) * strand;
  // The brightest heaps are nearly white.
  color += mix(OLD_STARS, vec3(1.0), 0.5) * 0.30 * inner * smoothstep(0.72, 1.0, clouds);
  // Small pink nurseries near the dust, a few to a sky.
  vec2 cells = p * 5.0;
  vec2 cell = floor(cells);
  vec2 off = fract(cells) - (0.3 + 0.4 * hash22(cell + 37.0)) + 0.10 * w.zw;
  vec2 pick = hash22(cell + 71.0);
  float size2 = 0.0015 + 0.006 * pick.y;
  float torn = smoothstep(-0.15, 0.45, fbm(p * 34.0 + 2.0 * w.zw + 5.0, 4));
  float nursery = exp(-dot(off, off) / size2) * (0.15 + 1.5 * torn);
  color += vec3(1.0, 0.16, 0.30) * step(0.72, pick.x) * inner * max(nursery, 0.0) * 0.9;
  return color;
}

vec3 paintCluster(vec2 p, vec4 w, vec4 h) {
  vec2 g = (p - uSubject.xy) / uSubject.z;
  if (uSubject2.y <= YOUNG_CLUSTER) {
    float king = pow(1.0 + dot(g, g), -1.5);
    return oldLight(0.9) * 0.42 * king + mix(OLD_STARS, vec3(1.0), 0.4) * 0.15 * pow(king, 4.0);
  }
  // A young cluster lights the thin dust around it blue.
  float king = pow(1.0 + dot(g, g) / 5.0, -1.5);
  vec3 blue = mixRoot(uPal[3], vec3(0.45, 0.70, 1.0), 0.6);
  // Fine streaks combed through it, with dark sky between them.
  float comb = 0.5 + 0.5 * sin(h.y * 26.0 + 9.0 * w.w + 6.0 * w.x);
  float streak = smoothstep(-0.15, 0.75, h.y + 0.5 * w.z + 0.30 * h.z) * (0.25 + 0.75 * comb * comb);
  return blue * blue * king * (1.9 * streak + 0.5 * pow(king, 2.0));
}

vec3 paintBulge(vec2 p, vec4 w, vec4 h) {
  // A swell of old stars. Its light is made of heaps, never of a smooth gradient.
  vec2 g = toSubject(p + 0.05 * w.zw);
  // Boxy, like the real one.
  float r = pow(pow(abs(g.x), 2.6) + pow(abs(g.y), 2.6), 1.0 / 2.6);
  float clouds = starClouds(p * 1.15 + 3.0, w, h);
  float level = exp(-2.1 * r) * (0.30 + 0.95 * clouds);
  float strand = 0.85 + 0.45 * h.y + 0.14 * sin(h.y * 24.0 + 7.0 * w.z);
  vec3 outer = mixRoot(uPal[2], uAcc[2], 0.35 + 0.4 * w.y);
  vec3 color = outer * 0.30 * exp(-1.0 * r) * (0.2 + 0.8 * clouds) * strand;
  float glow = clamp(0.18 + 1.05 * level, 0.0, 1.1);
  vec3 gold = OLD_STARS * pow(vec3(glow), vec3(0.6, 1.2, 1.7));
  color += mix(oldLight(glow), gold, 0.7) * smoothstep(0.03, 0.45, level) * strand * 0.95;
  color += mix(OLD_STARS, vec3(1.0), 0.45) * 0.75 * smoothstep(0.55, 1.05, level) * strand;
  return color;
}

vec3 paintDarkCloudSky(vec2 p, vec4 w, vec4 h) {
  // What the cloud stands in front of: a curtain of lit gas around its head, and faint starlight.
  vec2 q = p - uSubject.xy;
  float r = length(q * vec2(0.8, 1.0) + 0.16 * w.xy);
  float curtain = exp(-r * r / 0.13);
  // Contour bands with sky between them, and grain inside them: lit gas, not a glow.
  float bands = 0.5 + 0.5 * sin(h.y * 17.0 + 7.0 * w.x + 5.0 * h.z);
  float folds = smoothstep(-0.30, 0.70, h.y + 0.5 * h.z) * (0.25 + 0.75 * bands)
    * (0.45 + 0.75 * starClouds(p * 1.6 + 9.0, w, h));
  vec3 gas = mixRoot(uPal[2], uAcc[3], 0.30 + 0.35 * w.w);
  vec3 color = gas * (0.02 + 0.07 * starClouds(p, w, h));
  color += mixRoot(uPal[2], uPal[3], folds) * 0.95 * curtain * (0.02 + folds);
  color += fire(0.35 + 0.5 * folds) * 0.75 * exp(-r * r / 0.045) * (0.05 + folds);
  return color;
}

/** Threads of a blown shell. Bright on one side, torn open on the other. */
vec3 paintShell(vec3 behind, vec2 p, vec4 w, vec4 h) {
  vec2 g = p - uSubject.xy + 0.05 * w.xy + 0.03 * w.zw;
  vec2 flat_ = toSubject(uSubject.xy + g);
  // The blast ran further where the gas was thin, so the edge bulges and dents.
  float dent = fbm(g * 2.6 + 31.0, 3);
  float r = length(flat_) + 0.05 * h.z + 0.38 * dent;
  float side = dot(normalize(flat_ + 1e-4), vec2(0.8, 0.6));
  float strength = mix(0.03, 1.25, smoothstep(-0.55, 0.75, side + 1.3 * fbm(g * 3.2 + 57.0, 3)));
  float shell = exp(-pow((r - 0.86) / mix(0.07, 0.20, strength), 2.0));
  float outer = exp(-pow((r - 1.02) / 0.10, 2.0));
  float inside = smoothstep(1.0, 0.45, r);
  vec2 f = g * 7.0 + 1.1 * w.zw;
  float patchy = smoothstep(-0.25, 0.45, gnoise(g * 4.0 + 11.0) + 0.3 * h.y);
  float net = 0.90 * exp(-abs(gnoise(f)) * 15.0) + 0.60 * exp(-abs(gnoise(f * 2.3 + 40.0)) * 13.0)
    + 0.32 * exp(-abs(gnoise(f * 4.9 + 80.0)) * 11.0);
  vec3 cool = mixRoot(uPal[3], uPal[2], 0.4);
  vec3 hot = mixRoot(uAcc[3], uAcc[2], 0.35);
  // Which gas glows at the edge differs from shell to shell.
  float gas = 3.0 * uSubject2.y;
  vec3 fringe = mix(vec3(1.0, 0.13, 0.10), mix(OLD_STARS, uAcc[3], step(2.0, gas)), step(1.0, gas));
  hot = mix(hot, mixRoot(fringe, vec3(1.0), 0.15), 0.6 * step(1.0, gas));
  vec3 color = behind * mix(1.0, 0.80, inside);
  color += mix(cool, hot, smoothstep(0.62, 0.98, r)) * net * (0.2 + patchy) * (1.5 * shell * strength + 0.30 * inside * smoothstep(0.1, 0.8, patchy) * (0.3 + strength));
  // The shock runs ahead of the threads as a thin red line.
  color += fringe * outer * net * strength * 0.45;
  color += hot * shell * 0.09 * patchy * strength + cool * inside * 0.010;
  return color;
}

vec3 paintSubject(vec3 color, vec2 p, vec4 w, vec4 h) {
  for (int i = 0; i < 3; i++) {
    if (uFar[i].z > 0.0) {
      float cover;
      color += clamp(uFar[i].z * 9.0, 0.35, 0.8) * spiral(p, uFar[i], uFarSquash[i], 0.0, w, h, cover);
    }
  }
  if (uPlace == OPEN) color += paintOpen(p, w, h);
  if (uPlace == PLANE) color += paintPlane(p, w, h);
  if (uPlace == CLUSTER) color += paintCluster(p, w, h);
  if (uPlace == BULGE) color += paintBulge(p, w, h);
  if (uPlace == DARK_CLOUD) color += paintDarkCloudSky(p, w, h);
  if (uPlace == REMNANT) color = paintShell(color, p, w, h);
  if (uPlace == HALO) {
    float cover;
    vec3 disc = spiral(p, uSubject, uSubject2.x, 1.0, w, h, cover);
    color = color * (1.0 - 0.6 * cover) + disc;
  }
  return color;
}

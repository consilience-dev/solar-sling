uniform vec3 uSeed;

// Brush texture: how far a line of sight is bent, in streaks along the band.
vec3 brush(vec3 d) {
  vec3 stroke = vec3(d.x, d.y * 2.6, d.z) * STROKE_SCALE + uSeed.zxy;
  return vec3(snoise(stroke), snoise(stroke + 31.7), snoise(stroke + 67.1)) +
         0.5 * vec3(snoise(stroke * 2.3 + 11.0), snoise(stroke * 2.3 + 43.0), snoise(stroke * 2.3 + 83.0));
}

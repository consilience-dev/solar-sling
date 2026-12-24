// Near the ship the ground has the depth of any other thing, so that both hide each other. Farther out the even steps
// go by the logarithm, from here to the edge of a star system. The two meet without a step.
float groundDepth(float w, vec4 k) {
  if (w <= k.x) return k.y - k.z / max(w, 0.01);
  return (k.y - k.z / k.x) + k.w * log(w / k.x);
}

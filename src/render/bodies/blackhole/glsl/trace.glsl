// Light paths, in horizon radii. geodesic.ts holds the same maths for the tests and explains it.
const float SHADOW = 2.598076;
const float MAX_SWEEP = 9.0;

float bend(float u) { return u * (1.5 * u - 1.0); }

float hermite(float a, float b, float da, float db, float t) {
  float s = 1.0 - t;
  return s * s * (1.0 + 2.0 * t) * a + t * t * (3.0 - 2.0 * t) * b + s * s * t * da - t * t * s * db;
}

float sweepEstimate(float b) {
  float x = SHADOW / b;
  if (x >= 1.0) {
    float y = 1.0 / x;
    float turns = -log(max(1.0 - y, 1e-4)) - y - 0.5 * y * y;
    return min(MAX_SWEEP, 0.01 + 1.04 * b + 0.3 * y * y * y * y + turns);
  }
  float near = -log(max(1.0 - x, 1e-4)) - x - 0.5 * x * x;
  return min(MAX_SWEEP, 0.12 + 3.14159265 + 2.0 / b + 2.95 / (b * b) + near);
}

// Radius where the ray crosses a plane at angle psi from the observer (Beloborodov 2002), no steps.
float crossingRadius(float b, float psi) {
  float c = cos(psi);
  float k = (1.0 - c) / (2.0 * max(1.0 + c, 1e-4));
  return sqrt(k * k + b * b / max(1.0 - c * c, 1e-4)) - k;
}

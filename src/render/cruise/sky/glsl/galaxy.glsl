// The Milky Way as density functions (06-galaxy-and-systems §6). Lengths are in thousands of
// light-years, the galactic centre is the origin, y points to galactic north.

// 1 on the crest of a spiral arm, 0 between arms. Four logarithmic arms, pitch 12 degrees.
float galaxyArm(vec3 p, float R) {
  float phase = 4.0 * (atan(p.z, p.x) + uArmTurn - log(R / ARM_R0) / ARM_TAN_PITCH);
  float crest = 0.5 + 0.5 * cos(phase);
  return crest * crest * smoothstep(ARM_INNER.x, ARM_INNER.y, R) * (1.0 - smoothstep(ARM_OUTER.x, ARM_OUTER.y, R));
}

// Place in the noise field. Clouds scale with the ship's distance from the centre, so that every
// leg of the trip sees clouds of the same apparent size.
vec3 galaxyCloudSpace(vec3 p) {
  return vec3(p.x, p.y * CLOUD_FLATTEN, p.z) * CLOUD_DETAIL / (length(uShip) + CLOUD_CORE) + uSeed;
}

struct Galaxy {
  float old;    // light of old stars
  float oldK;   // its temperature
  float young;  // light of young stars
  float gas;    // glowing hydrogen
  float dust;   // optical depth per thousand light-years
};

Galaxy galaxyAt(vec3 p) {
  float R = length(p.xz);
  float y = abs(p.y);
  float r = length(vec3(p.x, p.y / BULGE_FLATTEN, p.z));
  float arm = galaxyArm(p, max(R, 1e-4));

  float disc = DISC * exp(-R / DISC_R - y / DISC_H) * (0.7 + 0.6 * arm) * smoothstep(0.0, DISC_HOLE, R);
  float bulge = BULGE * exp(-pow(r / BULGE_R, 1.2)) + BULGE_HEART * exp(-r / BULGE_HEART_R);
  float inner = NUCLEAR_DISC * exp(-R / NUCLEAR_DISC_R - y / NUCLEAR_DISC_H);
  float cusp = NUCLEUS * exp(-r / NUCLEUS_R) / (1.0 + r * r / (NUCLEUS_CORE * NUCLEUS_CORE));

  float body = fbm(galaxyCloudSpace(p), CLOUD_OCTAVES);
  float clump = smoothstep(0.4, 0.7, body);
  float ring = exp(-pow((R - MOLECULAR_R) / MOLECULAR_W, 2.0) - y / MOLECULAR_H);

  // The torus of clouds and the streams of hot gas a few light-years from the central black hole.
  float torus = exp(-pow((R - TORUS_R) / TORUS_W, 2.0) - y / TORUS_H);

  Galaxy g;
  g.old = disc + bulge + inner + cusp;
  g.oldK = (disc * DISC_K + bulge * BULGE_K + (inner + cusp) * NUCLEUS_K) / max(g.old, 1e-9);
  g.young = YOUNG * arm * exp(-R / YOUNG_R - y / YOUNG_H) * (0.4 + 1.2 * (1.0 - clump)) +
            YOUNG_CORE * ring + CUSP_YOUNG * cusp;
  float knot = smoothstep(0.56, 0.74, body);
  g.gas = GAS_ARM * arm * knot * exp(-R / YOUNG_R - y / GAS_H) + (GAS_CORE * ring + GAS_TORUS * torus) * knot;
  g.dust = DUST * (0.22 + arm) * exp(-R / DUST_R - y / DUST_H) * smoothstep(0.2, 3.0, R) * (0.06 + 2.2 * clump * clump) +
           (DUST_CORE * ring + DUST_TORUS * torus) * clump;
  return g;
}

# src/render/relativity

What the scenery looks like to a ship near light speed. The maths is in `../shaders/relativity.glsl`, the spec in `docs/plan/05-relativity-spec.md`.

**May import:** `contracts`, `core`, `three`, and `sim/index.ts` (pure helpers only)

| File                        | Holds                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `uniforms.ts`               | `installRelativityLUTs(shared)` once at startup and after context loss, `setRelativity(shared, betaVec, camPos, exactBeaming)` every frame |
| `reference.ts`              | the GLSL in TypeScript, for tests                                                                                                          |
| `shiftMatrix.ts`            | computes the `REL_SHIFT_NORM` constant of the chunk                                                                                        |
| `testfield.ts`, `*.shot.ts` | the test sky and the `rel-*` shots                                                                                                         |

## Which colour function

`D` is the Doppler factor, above 1 for things ahead.

| Source                                            | Call                                                         |
| ------------------------------------------------- | ------------------------------------------------------------ |
| Point star                                        | `flux * relBlackbodyPoint(tempK, D)`                         |
| Star disc, galaxy glow, accretion disk            | `radiance * relBlackbody(tempK, D)`                          |
| Glowing gas                                       | `weight * relLine(nm, D)`, summed over its lines             |
| Lit or painted object: planet, rock, gate, pickup | `relSurface(litColour, lightK, D)`                           |
| Self-luminous colour made of narrow lines (neon)  | `relShiftRGB(rgb, D)`. It goes black outside D = 0.8 to 1.6. |
| Player's ship, its effects, navigation aids       | nothing: they move with the camera                           |

## World object

Move the vertex, and take `D` from the **rest** direction. Pass the rest position on, not the moved one.

```glsl
// vertex
#include <relativity>
out vec3 vRest;
void main() {
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  vRest = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world), 1.0);
}
```

```glsl
// fragment
#include <relativity>
in vec3 vRest;
out vec4 outColor;
void main() {
  vec3 lit = vec3(0.5);  // your shading, done with rest-frame positions and normals
  float D = relDoppler(normalize(vRest - uRelCamPos));
  outColor = vec4(relSurface(lit, 5800.0, D), 1.0);
}
```

Set `frustumCulled = false`. Scenery behind the ship is magnified by `1 / D` (14 times at 0.99c), so an edge that must bend smoothly there has to be that much shorter than 3 degrees at rest.

## Sky

A sky shader goes the other way: the pixel's ray is what the observer **sees**, so undo the aberration and look up the sky there.

```glsl
#include <relativity>
in vec3 vRay;  // world-space view ray
out vec4 outColor;
void main() {
  vec3 seen = normalize(vRay);
  vec3 rest = relUnaberrate(seen);
  float D = relDopplerApparent(seen);
  float glow = exp(-20.0 * rest.y * rest.y);  // any function of the rest direction
  outColor = vec4(glow * relBlackbody(4500.0, D), 1.0);
}
```

## Checks

`npm run shots -- --filter rel-` draws the pictures and fails if the GPU disagrees with the maths: `rel-markers-*` compares 64 points on screen with `core/lorentz.aberrate`, `rel-doppler-chart` compares every function with `reference.ts`, and `rel-rest-identity` compares a resting frame with one drawn without the chunk.

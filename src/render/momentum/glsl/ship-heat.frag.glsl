// After three's emissive chunk: metal that a star shines on from near by chars, and then glows from the side that faces it.
{
  float facing = dot(inverseTransformDirection(normal, viewMatrix), uHeatWay);
  float soak = clamp(uHeat * 1.25 - (0.5 - 0.5 * facing) * 0.85, 0.0, 1.0);
  diffuseColor.rgb *= 1.0 - 0.8 * smoothstep(0.1, 0.7, uHeat);
  totalEmissiveRadiance += mix(vec3(1.1, 0.07, 0.01), vec3(4.2, 1.7, 0.42), soak * soak) * soak;
}

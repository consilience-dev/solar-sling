// A blade of the elastic field, in the pale light of the stall's dish. It is a line at rest and a sheet under load.
uniform float uTime;
uniform float uOpen;
uniform float uCalm; // how much of the load is shown, 0 to 1
uniform vec2 uLoad; // the push toward the right wing and toward the roof, -1 to 1
in vec2 vUnit;
flat in float vBlade;
in vec3 vWorld;
in vec3 vNormal;
out vec4 outColor;

void main() {
  vec3 toEye = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - abs(dot(normalize(vNormal), toEye)), 9.0);
  // The upright blade holds the ship from sliding to its wings, the other one from sliding to roof and belly.
  float load = min(1.0, abs(vBlade < 0.5 ? uLoad.x : uLoad.y));
  float edge = pow(abs(vUnit.x), 7.0);
  // Threads of gas that run along the blade and are pressed together by the load.
  float run = vUnit.y * 5.0 - uTime * (2.0 + 5.0 * load);
  float threads = pow(0.5 + 0.5 * sin(vUnit.x * 22.0 + 1.5 * sin(run)), 6.0);
  float pulse = 0.6 + 0.4 * sin(run * 1.7);
  float ends = smoothstep(1.0, 0.8, abs(vUnit.y));
  float light = REST * (1.0 * edge + 0.8 * rim + 0.03)
    + FULL * load * uCalm * (0.06 + 0.8 * edge + 0.5 * rim + 0.22 * threads * pulse);
  vec3 color = mix(vec3(0.3, 0.75, 1.0), vec3(0.72, 1.0, 1.0), load);
  outColor = vec4(color * light * ends * uOpen, 1.0);
}

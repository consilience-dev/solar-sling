// The glare of each mouth, which faces the camera, and the ring that a boost throws back.
in vec4 aAt; // the middle of the mouth, and its radius
in vec2 aKind; // 0 glare or 1 ring, and a seed
out vec2 vP;
flat out vec2 vKind;
out float vK;

void main() {
  vP = position.xy;
  vKind = aKind;
  float r = aAt.w;
  if (aKind.x < 0.5) {
    vec4 p = modelViewMatrix * vec4(aAt.xyz + vec3(0.0, 0.0, 0.3 * r), 1.0);
    float size = length(modelViewMatrix[0].xyz) * r;
    vec3 back = normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
    // Glare does not shine through the hull from ahead.
    vK = smoothstep(-0.35, 0.25, dot(back, -normalize(p.xyz)));
    p.xyz *= 1.0 - 2.2 * size / length(p.xyz);
    p.xy += position.xy * size * REACH;
    gl_Position = projectionMatrix * p;
    return;
  }
  float gone = 1.0 - uSurge;
  vK = uSurge > 0.001 ? uSurge * uSurge : 0.0;
  float wide = r * (1.4 + 9.0 * sqrt(gone));
  vec3 q = aAt.xyz + vec3(position.xy * wide, r * (0.4 + 17.0 * gone));
  gl_Position = vK > 0.0 ? projectionMatrix * modelViewMatrix * vec4(q, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}

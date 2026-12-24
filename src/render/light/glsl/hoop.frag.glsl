precision highp float;

// An aid for the pilot, so its light keeps its colour at any speed.
uniform vec3 uTint;
out vec4 outColor;

void main() { outColor = vec4(uTint, 1.0); }

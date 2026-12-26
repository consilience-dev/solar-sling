in vec2 vAt; in vec3 vLight; out vec4 outColor;
void main() { float r = 1.0 - dot(vAt, vAt); if (r <= 0.0) discard; outColor = vec4(vLight * r, 0.0); }

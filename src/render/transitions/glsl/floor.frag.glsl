precision highp float;
/*
 * The painted sky of the map as a plane below the stage. Seen straight down it is exactly the picture the map
 * shows; as the view tilts up it lies down like an ocean, and the sky of the flight rises over its horizon.
 */
uniform sampler2D tPainting;
uniform vec2 uTan;      // tangents of half the field of view, horizontal and vertical
uniform mat3 uView;     // camera axes to map axes
uniform vec2 uCover;    // the painting's size in picture heights
uniform vec2 uSlide;    // how far the ship has moved over it, picture heights
uniform float uZoom;
uniform vec2 uFade;     // distance at which the plane starts and stops dissolving
uniform vec2 uRim;       // share of the painting at which it starts and stops dissolving at its own edges
uniform float uTorn;
uniform float uOpacity;
in vec2 vUv;
out vec4 outColor;

void main() {
  vec3 ray = uView * vec3((2.0 * vUv - 1.0) * uTan, -1.0);
  if (ray.z > -1e-3) discard;
  // In picture heights: 0.5 is the edge of the picture when looking straight down.
  vec2 q = ray.xy / -ray.z / (2.0 * uTan.y);
  float far = length(q);
  q = q * uZoom + uSlide;
  vec2 uv = q / uCover;
  vec3 c = texture(tPainting, uv + 0.5).rgb;
  // Bright clouds reach further out than the dark between them, so the edge is a shoreline and not a line.
  float cloud = dot(min(textureLod(tPainting, uv + 0.5, 3.0).rgb, 1.0), vec3(0.3, 0.5, 0.2));
  float rim = 2.0 * max(abs(uv.x), abs(uv.y)) + uTorn * (0.12 - sqrt(cloud) * 0.6);
  far *= 1.0 + uTorn * (0.45 - sqrt(cloud) * 1.3);
  float keep = (1.0 - smoothstep(uFade.x, uFade.y, far)) * (1.0 - smoothstep(uRim.x, uRim.y, rim));
  outColor = vec4(c, uOpacity * keep);
}

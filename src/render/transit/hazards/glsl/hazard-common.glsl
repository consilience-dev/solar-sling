// Shared by every hazard shader. OVERLAY is defined for the crisp gameplay pass, otherwise it is the HDR world pass.
// Output is premultiplied: alpha 0 adds light, alpha 1 covers.
#include <common>
#include <noise>
/** Noise detail. Lower quality tiers drop the finest octaves. */
#define OCTAVES(n) max(n - DROPPED_OCTAVES, 2)
in vec2 vLocal;
flat in vec4 vFrame;
flat in vec4 vArc;
flat in vec4 vParams;
flat in vec4 vMore;
uniform float uSimTime;
uniform float uCalm; // 1 with reduced flashing
uniform vec2 uShip;
uniform vec3 uHazard;
uniform vec3 uLoss;
uniform vec3 uGain;
out vec4 outColor;

float wrapAngle(float a) { return mod(a + PI, TAU) - PI; }

/** 1 where the signed distance d (su) is negative, one pixel soft. */
float inside(float d, float px) { return 1.0 - smoothstep(-0.6, 0.6, d / px); }

/** A line at d = 0, `width` pixels wide. */
float stroke(float d, float width, float px) {
  return 1.0 - smoothstep(0.5 * width - 0.6, 0.5 * width + 0.6, abs(d) / px);
}

/** Diagonal warning stripes fixed to the hazard. */
float hatch(vec2 p, float spacing, float duty, float px) {
  float s = abs(fract((p.x + p.y) * 0.70710678 / spacing) - 0.5) * spacing;
  return 1.0 - smoothstep(-0.7, 0.7, (s - 0.5 * duty * spacing) / px);
}

/** Premultiplied warning colour: stripes of `a` over a faint dark ground, so they also read on an orange nebula. */
vec4 warning(vec3 color, float a, float ground) {
  return vec4(color * a, max(a, ground));
}

/** 1 dash, 0 gap, along a coordinate that counts dashes. */
float dashes(float turns, float duty) {
  return 1.0 - smoothstep(0.5 * duty - 0.05, 0.5 * duty + 0.05, abs(fract(turns) - 0.5));
}

/** Distance from this pixel to the ship. */
float shipDistance() { return length(vFrame.xy + vLocal - uShip); }

/** Stripes thin out right around the ship so they never hide it. */
float clearShip() { return mix(0.12, 1.0, smoothstep(1.4, 4.0, shipDistance())); }

/** A slow or fast throb, held still with reduced flashing. */
float throb(float rate) { return mix(0.5 + 0.5 * sin(uSimTime * rate), 0.6, uCalm); }

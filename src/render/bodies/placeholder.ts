import {
  Color,
  GLSL3,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  Vector4,
} from 'three';
import type { BodySpec, BodyVisual } from '@/contracts';
import { PALETTES } from '../core/palettes';
import type { BodyView, RenderContext } from '../core/types';
import fragment from './placeholder.glsl?raw';

const TUNING = {
  segments: 48,
  lights: 4,
  starGlow: 6,
  neutronGlow: 14,
  rim: 0.6,
  holeRim: 2.5,
  night: 0.25,
};

const VERTEX = `out vec3 vWorld;
out vec3 vNormal;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/** Rough star colour for placeholders only. Real stars use the blackbody lookup texture. */
export function roughStarColor(tempK: number, out = new Color()): Color {
  const t = Math.min(40000, Math.max(1500, tempK)) / 6500;
  out.setRGB(Math.min(1, t ** -1.6), Math.min(1, t ** 0.9, t ** -0.7), Math.min(1, t ** 2.2));
  return out;
}

const srgb = (value: string) => new Color().setStyle(value, SRGBColorSpace);

interface Look {
  color: Color;
  emissive: Color;
  rim: Color;
}

function lookFor(visual: BodyVisual): Look {
  const look: Look = { color: new Color(0, 0, 0), emissive: new Color(0, 0, 0), rim: new Color() };
  switch (visual.type) {
    case 'star':
      roughStarColor(visual.tempK, look.emissive).multiplyScalar(TUNING.starGlow);
      look.rim.set(0, 0, 0);
      break;
    case 'neutronStar':
      look.emissive.setRGB(0.6, 0.8, 1).multiplyScalar(TUNING.neutronGlow);
      look.rim.set(0, 0, 0);
      break;
    case 'blackHole':
      look.rim.copy(PALETTES.amber[3]!).multiplyScalar(TUNING.holeRim);
      break;
    case 'planet':
      look.color.copy(srgb(visual.palette[1]));
      look.rim.copy(srgb(visual.palette[2])).multiplyScalar(TUNING.rim);
      break;
    case 'asteroid':
      look.color.copy(srgb(visual.tint));
      look.rim.copy(look.color).multiplyScalar(TUNING.rim);
      break;
    case 'station':
      look.color.copy(PALETTES.teal[3]!);
      look.emissive.copy(PALETTES.teal[2]!);
      look.rim.copy(PALETTES.teal[4]!).multiplyScalar(TUNING.rim);
      break;
  }
  return look;
}

/** A plain sphere tinted by type; black holes are a black disc with a bright edge. */
export function createPlaceholderView(
  _body: BodySpec,
  visual: BodyVisual,
  ctx: RenderContext,
): BodyView {
  const { color, emissive, rim } = lookFor(visual);
  const positions = Array.from({ length: TUNING.lights }, () => new Vector4());
  const colors = Array.from({ length: TUNING.lights }, () => new Vector3());
  const hole = visual.type === 'blackHole';
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: ctx.glsl(fragment),
    uniforms: {
      uColor: { value: color },
      uEmissive: { value: emissive },
      uRim: { value: rim },
      uNight: { value: new Color(TUNING.night, TUNING.night, TUNING.night) },
      uLightPos: { value: positions },
      uLightColor: { value: colors },
    },
    defines: hole ? { SELF_LIT: '' } : {},
  });
  const geometry = new SphereGeometry(1, TUNING.segments, TUNING.segments / 2);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    object: mesh,
    update(frame, radius) {
      mesh.scale.setScalar(radius);
      for (let i = 0; i < TUNING.lights; i++) {
        const light = frame.lights[i];
        const { x = 0, y = 0, z = 0 } = light?.position ?? {};
        positions[i]!.set(x, y, z, light?.intensity ?? 0);
        colors[i]!.set(light?.color.r ?? 0, light?.color.g ?? 0, light?.color.b ?? 0);
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

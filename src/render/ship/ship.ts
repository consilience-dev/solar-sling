import {
  BackSide,
  Color,
  FrontSide,
  GLSL3,
  Group,
  type IUniform,
  Matrix3,
  Matrix4,
  Mesh,
  Object3D,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  type Side,
  Vector3,
  Vector4,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import type { BodyViewFrame, RenderContext } from '../core/types';
import {
  ALIEN_SEATS,
  buildDomeGeometry,
  buildHullGeometry,
  buildOutlineGeometry,
  buildTrailGeometry,
  NOZZLES,
} from './geometry';
import domeFrag from './glsl/dome.frag.glsl?raw';
import domeVert from './glsl/dome.vert.glsl?raw';
import hullFrag from './glsl/hull.frag.glsl?raw';
import hullVert from './glsl/hull.vert.glsl?raw';
import outlineFrag from './glsl/outline.frag.glsl?raw';
import outlineVert from './glsl/outline.vert.glsl?raw';
import shieldFrag from './glsl/shield.frag.glsl?raw';
import shieldVert from './glsl/shield.vert.glsl?raw';
import common from './glsl/ship-common.glsl?raw';
import spriteFrag from './glsl/sprite.frag.glsl?raw';
import spriteVert from './glsl/sprite.vert.glsl?raw';
import trailFrag from './glsl/trail.frag.glsl?raw';
import trailVert from './glsl/trail.vert.glsl?raw';
import { type Emission, Sprite, SpritePool } from './sprites';
import { TrailHistory } from './trail-history';

export interface ShipVisualState {
  /** Speed as a fraction of c. */
  beta: number;
  /** Rapidity. */
  w: number;
  /** Unit direction of travel, world axes. */
  heading: Vector3;
  /** -1..1, +1 = right of the heading (same sign as the sim inputs). */
  steer: number;
  boosting: boolean;
  tethered: boolean;
  /** Unit direction from the ship to the anchor body, world axes. */
  tetherDir: Vector3 | null;
  /** 0..1 */
  heat: number;
  invuln: boolean;
  /** 0..1 */
  hullFraction: number;
  mode: 'transit' | 'cruise';
  /**
   * Drawn size, default 1 (2 units across). Enlarges the ship and its effects around the position,
   * but not the trail's length. May change every frame.
   */
  scale?: number;
  /**
   * Only for the camera transitions, which fly the ship through the map's axes (+Z toward the map camera):
   * 0 = tilted toward the map camera, 1 = level with the map plane. Replaces the attitude that modeBlend gives.
   */
  level?: number;
}

export interface ShipView {
  /** Root object. The owning scene sets its position every frame, never its rotation or scale. */
  readonly object: Object3D;
  update(s: ShipVisualState, frame: BodyViewFrame): void;
  dispose(): void;
}

const TUNING = {
  maxDt: 0.1,
  /** Transit tilts the saucer toward the bottom of the screen so the dome shows from straight above. */
  transitTilt: 0.86,
  /** Cruise lifts the nose a little so the chase camera sees the top deck and the dome. */
  cruisePitch: 0.13,
  boostPitch: 0.1,
  bankAngle: 0.62,
  tetherBank: 0.34,
  /** Exponential approach rates, 1/s. */
  bankRate: 9,
  boostRate: 7,
  shieldRate: 10,
  tetherRate: 12,
  boostStretch: 0.09,
  bobHeight: 0.035,
  bobRate: 2.1,
  /** Rim-light laps per second at rest and per unit of rapidity. */
  chaseBase: 0.25,
  chasePerW: 0.8,
  outlinePx: 1.9,
  minOutlinePx: 1.1,
  /** Ships narrower than this many pixels get a contour up to `smallOutline` times wider. */
  smallShipPx: 60,
  smallOutline: 1.6,
  /** Widest dome contour, as a share of the ship's width on screen. */
  domeOutlineShare: 0.03,
  /** Moving faster than this (units/s, about three times light speed in Cruise) plus some slack is a relocation. */
  jumpSpeed: 450,
  jumpSlack: 4,
  /** Share of the bank removed when flying sideways in Transit, where it would tip the disc edge-on. */
  sidewaysBankCut: 0.55,
  referenceHeight: 1080,
  trailPoints: 64,
  trailStart: 0.8,
  trailMin: 1.6,
  trailMax: 15,
  trailPower: 1.6,
  trailBoost: 1.25,
  /** The chase camera sits close behind, so the trail is shorter there. */
  cruiseTrail: 0.62,
  /** World units per second the trail streams when the owner keeps the ship still. */
  idleStream: 60,
  nearFade: 5,
  /** Smallest half-width of a trail ribbon on screen, pixels. */
  trailMinHalfPx: 2.8,
  /** sideways offset, head half-width, tail half-width, brightness */
  ribbons: [
    [0, 0.66, 0.34, 0.6],
    [-0.34, 0.17, 0.07, 1],
    [0.34, 0.17, 0.07, 1],
  ],
  thrustIdle: 0.3,
  flareSize: 0.42,
  flareBrightness: 0.55,
  shieldRadius: 1.42,
  shieldSteady: 0.62,
  shieldHit: 1.15,
  shieldHitDecay: 5,
  shieldPulse: 0.12,
  puffRate: 26,
  steerDeadZone: 0.12,
  sparkRate: 34,
  smokeRate: 9,
  damageStart: 0.5,
  boostSparks: 14,
  hoopSquash: -0.62,
  keyDirection: [-0.45, 0.75, 0.5],
  keyColor: [1, 0.93, 0.86],
  /** Share of light that always comes from beside the camera, so a backlit ship never turns black. */
  keyShare: 0.34,
  blinkPeriod: 3.7,
  blinkLength: 0.14,
};

/** Soft mint, peach-coral and lilac: clear of the reserved gameplay colours. */
const SKINS = [new Color(0.3, 0.8, 0.2), new Color(1.0, 0.27, 0.12), new Color(0.46, 0.2, 0.95)];

const approach = (from: number, to: number, rate: number, dt: number) =>
  to + (from - to) * Math.exp(-rate * dt);
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);

export function createShip(ctx: RenderContext): ShipView {
  ctx.registerChunk('ship-common', common);
  const T = TUNING;
  const rng = makeRng(derive(0, 'ship-fx'));

  const root = new Object3D();
  root.name = 'ship';
  const body = new Group();
  root.add(body);

  const lightDir = [0, 1, 2, 3].map(() => new Vector4());
  const lightColor = [0, 1, 2, 3].map(() => new Vector3());
  const pose = [0, 1, 2].map(() => new Vector4());
  const nozzles = NOZZLES.map(() => new Vector3());
  const trailPoints = new Float32Array(T.trailPoints * 3);
  const u = {
    uLightDir: { value: lightDir },
    uLightColor: { value: lightColor },
    uBody: { value: new Matrix3() },
    uChase: { value: 0 },
    uThrust: { value: T.thrustIdle },
    uHot: { value: 0 },
    uDamage: { value: 0 },
    uFlicker: { value: 1 },
    uTether: { value: new Vector3() },
    uSkin: { value: SKINS },
    uAlienPose: { value: pose },
    uAlienSeat: { value: ALIEN_SEATS.map((p) => new Vector3(...p)) },
    uOutlinePx: { value: T.outlinePx },
    uDomeOutlinePx: { value: T.outlinePx },
    uTrail: { value: trailPoints },
    uNozzle: { value: nozzles },
    uRibbon: { value: T.ribbons.map((r) => new Vector4().fromArray(r)) },
    uUp: { value: new Vector3(0, 0, 1) },
    uDrop: { value: new Vector3(0, 0, 1) },
    uScale: { value: 1 },
    uMinHalfPx: { value: T.trailMinHalfPx },
    uNearFade: { value: T.nearFade },
    uSpeed: { value: 0 },
    uBoost: { value: 0 },
    uLength: { value: 1 },
    uRadius: { value: T.shieldRadius },
    uShield: { value: 0 },
  };
  const uniforms: Record<string, IUniform> = { ...ctx.shared, ...u };

  const material = (vert: string, frag: string, glow: boolean, side: Side = FrontSide) =>
    new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms,
      defines: { TRAIL_POINTS: T.trailPoints },
      vertexShader: ctx.glsl(vert),
      fragmentShader: ctx.glsl(frag),
      side,
      // Glow shaders write light plus coverage, so one blend mode serves both fire and smoke.
      transparent: glow,
      premultipliedAlpha: glow,
      depthWrite: !glow,
    });

  const sprites = new SpritePool();
  const mesh = (parent: Object3D, name: string, order: number, m: Mesh) => {
    m.name = name;
    m.renderOrder = order;
    m.frustumCulled = false;
    parent.add(m);
    return m;
  };
  const meshes = [
    mesh(
      body,
      'outline',
      0,
      new Mesh(buildOutlineGeometry(), material(outlineVert, outlineFrag, false, BackSide)),
    ),
    mesh(body, 'hull', 1, new Mesh(buildHullGeometry(), material(hullVert, hullFrag, false))),
    mesh(
      root,
      'trail',
      2,
      new Mesh(
        buildTrailGeometry(T.trailPoints, T.ribbons.length),
        material(trailVert, trailFrag, true),
      ),
    ),
    mesh(body, 'dome', 3, new Mesh(buildDomeGeometry(), material(domeVert, domeFrag, true))),
    mesh(root, 'sprites', 4, new Mesh(sprites.geometry, material(spriteVert, spriteFrag, true))),
    mesh(
      root,
      'shield',
      5,
      new Mesh(new PlaneGeometry(2, 2), material(shieldVert, shieldFrag, true)),
    ),
  ];
  // Ribbons twist as they turn to face the camera, so both sides must draw.
  (meshes[2]!.material as ShaderMaterial).side = 2;
  const shield = meshes[5]!;

  const history = new TrailHistory();
  const lastPos = new Vector3();
  const moved = new Vector3();
  const fwd = new Vector3();
  const up = new Vector3();
  const drop = u.uDrop.value;
  const right = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const basis = new Matrix4();
  const twist = new Quaternion();
  const AXIS_X = new Vector3(1, 0, 0);
  const AXIS_Z = new Vector3(0, 0, 1);
  const emission: Emission = {
    kind: Sprite.Puff,
    position: a,
    velocity: b,
    life: 1,
    size: 0.1,
    growth: 0,
    stretch: 0,
    brightness: 1,
    seed: 0,
  };

  let started = false;
  let size = 1;
  let bank = 0;
  let boost = 0;
  let wasBoosting = false;
  let shieldLevel = 0;
  let shieldHit = 0;
  let wasInvuln = false;
  let chase = 0;
  let puffDebt = 0;
  let sparkDebt = 0;
  let smokeDebt = 0;

  const emit = (e: Partial<Emission>) => {
    emission.seed = rng.float();
    emission.stretch = 0;
    emission.brightness = 1;
    Object.assign(emission, e);
    emission.size *= size;
    emission.growth *= size;
    sprites.emit(emission);
  };
  /** Ship-local coordinates into a scratch vector, world axes, at the drawn size. */
  const local = (out: Vector3, x: number, y: number, z: number) =>
    out.set(x, y, z).multiplyScalar(size).applyQuaternion(body.quaternion);

  function orient(s: ShipVisualState, frame: BodyViewFrame): void {
    const m = clamp01(frame.modeBlend);
    up.set(0, Math.sin(T.transitTilt) * (1 - m) + m, Math.cos(T.transitTilt) * (1 - m)).normalize();
    // Dropped along the Transit view axis, so the nozzles line up with the path on screen despite the tilt.
    drop.set(0, m, 1 - m).normalize();
    if (s.level !== undefined) {
      const tilt = T.transitTilt * (1 - s.level);
      up.set(0, Math.sin(tilt), Math.cos(tilt));
      drop.copy(AXIS_Z);
    }
    fwd.copy(s.heading).addScaledVector(drop, -s.heading.dot(up) / drop.dot(up));
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1).addScaledVector(up, up.z);
    fwd.normalize();
    right.crossVectors(fwd, up);
    u.uUp.value.copy(up);
    basis.makeBasis(right, up, a.copy(fwd).negate());
    body.quaternion.setFromRotationMatrix(basis);
    const pitch = T.cruisePitch * m + T.boostPitch * boost;
    body.quaternion
      .multiply(twist.setFromAxisAngle(AXIS_X, pitch))
      .multiply(twist.setFromAxisAngle(AXIS_Z, -bank));
    body.scale
      .set(1 - T.boostStretch * 0.5 * boost, 1 - T.boostStretch * boost, 1 + T.boostStretch * boost)
      .multiplyScalar(size);
    body.position.copy(up).multiplyScalar(Math.sin(frame.time * T.bobRate) * T.bobHeight * size);
    u.uBody.value.setFromMatrix4(basis.makeRotationFromQuaternion(body.quaternion));
  }

  function light(frame: BodyViewFrame): void {
    let total = 0;
    for (let i = 0; i < 3; i++) total += frame.lights[i]?.intensity ?? 0;
    for (let i = 0; i < 3; i++) {
      const l = frame.lights[i];
      const dir = lightDir[i]!;
      if (!l || total <= 0) {
        dir.set(0, 1, 0, 0);
        continue;
      }
      a.subVectors(l.position, root.position).normalize();
      dir.set(a.x, a.y, a.z, ((1 - T.keyShare) * l.intensity) / total);
      lightColor[i]!.set(l.color.r, l.color.g, l.color.b);
    }
    a.fromArray(T.keyDirection).normalize().transformDirection(frame.camera.matrixWorld);
    lightDir[3]!.set(a.x, a.y, a.z, total > 0 ? T.keyShare : 1);
    lightColor[3]!.fromArray(T.keyColor);
  }

  function crew(s: ShipVisualState, frame: BodyViewFrame): void {
    // Passengers turn to the camera; the pilot watches the road and leans into the turn.
    a.setFromMatrixPosition(frame.camera.matrixWorld);
    if ((frame.camera as { isOrthographicCamera?: boolean }).isOrthographicCamera) {
      a.set(0, 0, 1).transformDirection(frame.camera.matrixWorld);
    } else a.sub(root.position);
    a.applyQuaternion(twist.copy(body.quaternion).invert());
    const toCamera = Math.atan2(-a.x, -a.z);
    const t = frame.time;
    const pilotYaw = -s.steer * 0.5 + 0.12 * Math.sin(t * 0.7);
    for (let i = 0; i < 3; i++) {
      const wobble = i === 1 ? 0.05 : 0.025;
      const blink = (t + i * 1.3 + 0.5) % (T.blinkPeriod + i * 0.6);
      pose[i]!.set(
        i === 0 ? pilotYaw : toCamera,
        wobble * Math.sin(t * (i === 1 ? 7 : 3) + i * 2) - 0.08 * boost,
        -bank * 0.35,
        blink < T.blinkLength ? Math.sin((blink / T.blinkLength) * Math.PI) : 0,
      );
    }
  }

  function particles(s: ShipVisualState, dt: number): void {
    const scale = ctx.quality.tier === 'low' ? 0.4 : ctx.quality.tier === 'medium' ? 0.7 : 1;
    const push = Math.abs(s.steer) > T.steerDeadZone ? Math.abs(s.steer) : 0;
    puffDebt = push > 0 ? puffDebt + push * T.puffRate * scale * dt : 0;
    for (; puffDebt >= 1; puffDebt--) {
      // Gas leaves on the outside of the turn.
      const side = -Math.sign(s.steer);
      const fore = rng.chance(0.65) ? -0.3 : 0.35;
      local(a, side * 0.98, 0.03, fore + rng.range(-0.05, 0.05));
      local(b, side * rng.range(2.4, 3.6), rng.range(-0.25, 0.35), rng.range(-0.2, 0.5));
      emit({ kind: Sprite.Puff, life: rng.range(0.3, 0.5), size: 0.09, growth: 0.62 });
    }
    if (s.boosting && !wasBoosting) {
      local(a, 0, 0, 1);
      // Rings are squashed along the path so they look like hoops the ship has jumped through.
      b.copy(fwd).multiplyScalar(-3 * size);
      emit({ kind: Sprite.Shock, life: 0.5, size: 0.5, growth: 4.6, stretch: T.hoopSquash });
      b.copy(fwd).multiplyScalar(-9 * size);
      emit({ kind: Sprite.Shock, life: 0.45, size: 0.3, growth: 3, stretch: T.hoopSquash });
      for (let i = 0; i < T.boostSparks * scale; i++) {
        local(a, rng.range(-0.5, 0.5), 0, 1);
        local(b, rng.range(-3, 3), rng.range(-1, 1.4), rng.range(4, 9));
        emit({
          kind: Sprite.Spark,
          life: rng.range(0.25, 0.55),
          size: 0.05,
          growth: 0,
          stretch: 5,
        });
      }
    }
    const hurt = clamp01((T.damageStart - s.hullFraction) / T.damageStart);
    sparkDebt += hurt > 0 ? (0.4 + 0.6 * hurt) * T.sparkRate * scale * dt : 0;
    smokeDebt += hurt > 0 ? (0.4 + 0.6 * hurt) * T.smokeRate * scale * dt : 0;
    for (; sparkDebt >= 1; sparkDebt--) {
      local(a, 0.55 + rng.range(-0.08, 0.08), 0.24, -0.35 + rng.range(-0.08, 0.08));
      local(b, rng.range(-1.2, 3), rng.range(1.2, 3.8), rng.range(-1.6, 1.8));
      emit({
        kind: Sprite.Spark,
        life: rng.range(0.18, 0.5),
        size: 0.05,
        growth: 0,
        stretch: 4,
      });
    }
    for (; smokeDebt >= 1; smokeDebt--) {
      local(a, 0.55, 0.25, -0.35);
      local(b, rng.range(0, 0.5), rng.range(0.4, 1), rng.range(1, 2));
      emit({ kind: Sprite.Smoke, life: rng.range(0.5, 0.9), size: 0.1, growth: 0.5 });
    }
  }

  return {
    object: root,

    update(s, frame) {
      const dt = Math.min(Math.max(frame.dt, 0), T.maxDt);
      const m = clamp01(frame.modeBlend);
      size = s.scale ?? 1;
      u.uScale.value = size;
      u.uRadius.value = T.shieldRadius * size;
      if (!started) {
        started = true;
        lastPos.copy(root.position);
        history.reset(s.heading);
      }
      moved.subVectors(root.position, lastPos);
      lastPos.copy(root.position);
      if (moved.length() > T.jumpSpeed * Math.max(frame.dt, 0) + T.jumpSlack) {
        moved.set(0, 0, 0);
        history.reset(s.heading);
        sprites.clear();
      }

      boost = approach(boost, s.boosting ? 1 : 0, T.boostRate, dt);
      a.set(0, 0, 0);
      if (s.tethered && s.tetherDir) a.copy(s.tetherDir);
      const lean = s.tethered ? Math.sign(a.dot(right)) * T.tetherBank : 0;
      const room = 1 - T.sidewaysBankCut * (1 - m) * Math.abs(s.heading.x);
      bank = approach(bank, (s.steer * T.bankAngle + lean) * room, T.bankRate, dt);
      orient(s, frame);

      // Tether glow follows the anchor around the rim, in ship-local axes.
      a.set(0, 0, 0);
      if (s.tethered && s.tetherDir) {
        a.copy(s.tetherDir).applyQuaternion(twist.copy(body.quaternion).invert());
      }
      u.uTether.value.lerp(a, 1 - Math.exp(-T.tetherRate * dt));

      light(frame);
      crew(s, frame);

      if (s.invuln && !wasInvuln) shieldHit = 1;
      wasInvuln = s.invuln;
      shieldHit = approach(shieldHit, 0, T.shieldHitDecay, dt);
      shieldLevel = approach(shieldLevel, s.invuln ? 1 : 0, T.shieldRate, dt);
      const calm = ctx.quality.reducedFlashing;
      const pulse = calm ? 0 : T.shieldPulse * Math.sin(frame.time * 13);
      u.uShield.value =
        shieldLevel * (T.shieldSteady + pulse + (calm ? 0 : T.shieldHit * shieldHit));
      shield.visible = u.uShield.value > 0.01;

      const speed = clamp01(s.beta);
      chase = (chase + (T.chaseBase + T.chasePerW * s.w) * dt) % 1;
      u.uChase.value = chase;
      const thrust = clamp01(T.thrustIdle + 0.45 * speed + 0.5 * boost);
      u.uThrust.value = thrust;
      u.uSpeed.value = speed;
      u.uBoost.value = boost;
      u.uHot.value = clamp01(s.heat);
      u.uDamage.value = clamp01(
        (T.damageStart - s.hullFraction) / T.damageStart +
          (s.hullFraction < T.damageStart ? 0.45 : 0),
      );
      const height = ctx.shared.uResolution.value.y;
      const cam = frame.camera as { isOrthographicCamera?: boolean };
      const far = cam.isOrthographicCamera
        ? 1
        : Math.max(a.setFromMatrixPosition(frame.camera.matrixWorld).distanceTo(root.position), 1);
      const widthPx = (frame.camera.projectionMatrix.elements[5]! * height * size) / far;
      const boldness = 1 + (T.smallOutline - 1) * clamp01(2 - (2 * widthPx) / T.smallShipPx);
      u.uOutlinePx.value =
        boldness * Math.max(T.minOutlinePx, (T.outlinePx * height) / T.referenceHeight);
      u.uDomeOutlinePx.value = Math.min(u.uOutlinePx.value, widthPx * T.domeOutlineShare);
      u.uFlicker.value = calm ? 0 : 1;

      history.advance(moved, s.heading, T.idleStream * speed * dt);
      const reach = T.trailMin + (T.trailMax - T.trailMin) * speed ** T.trailPower;
      const start = T.trailStart * size;
      const length = Math.min(
        reach * (1 + (T.cruiseTrail - 1) * m) * (1 + (T.trailBoost - 1) * boost),
        TrailHistory.maxLength - start,
      );
      u.uLength.value = length;
      history.resample(trailPoints, T.trailPoints, start, start + length);

      for (let i = 0; i < nozzles.length; i++) {
        const n = nozzles[i]!;
        n.fromArray(NOZZLES[i]!).multiply(body.scale).applyQuaternion(body.quaternion);
        n.add(body.position);
        const big = i === 0 ? 1.35 * boost : 1;
        sprites.setFlare(
          i,
          n,
          T.flareSize * size * big * (0.7 + 0.6 * thrust),
          T.flareBrightness * (0.35 + thrust) * (i === 0 ? boost : 1),
        );
      }
      particles(s, dt);
      wasBoosting = s.boosting;
      sprites.update(dt, moved);
    },

    dispose() {
      root.removeFromParent();
      for (const m of meshes) {
        m.geometry.dispose();
        (m.material as ShaderMaterial).dispose();
      }
      body.clear();
      root.clear();
    },
  };
}

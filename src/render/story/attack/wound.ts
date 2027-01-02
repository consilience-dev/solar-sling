import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  Data3DTexture,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshStandardMaterial,
  type Object3D,
  RedFormat,
  RepeatWrapping,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { Faces, strut } from '../study/armour';
import { plating } from '../study/hull';
import { HULLS } from '../study/look';
import { warship } from '../study/warship';
import { brims, DEEPEST, HEAT7, PARTED } from './brims';
import { lipEdge, meltedLips } from './lips';
import { COLD, COOLS, EMBERS, MOLTEN, moltenMetal } from './melt';
import {
  APART,
  BEAM_WAY,
  BREAKS,
  CUT,
  CUT_FACE,
  CUT_RUN,
  FIRE,
  hasRim,
  PIECES,
  PROPOSED,
  pieceOf,
  piecePose,
  SHOT,
  shipPose,
  TANK,
  WHEN,
} from './script';
import { cellPose, cells, SHATTER } from './shatter';
import { weld } from './weld';

/** The home ship as something that can be cut, broken and blown to its plates, all from the time alone. */

/** The brightest that sunlight may be on the hull. */
const TUNING = {
  /** How black the last fire leaves the hull, at least and at most. */
  /**
   * Where it breaks in the newer film: how far from the edge plates still come off, how few, fewer further in, and how
   * fast they fly. The hangar is dark so long after. How fast the edges cool, and how black the fire leaves the paint.
   */
  sheds: {
    deep: 1.2,
    least: 0.45,
    fewer: 0.3,
    fast: [1.5, 12],
    dark: 0.3,
    cools: 0.28,
    charred: [0.05, 0.6],
    /** How fast what flew off goes cold. */
    chills: 1,
    /** Nearly all of it is dust. The few that are left are sheets: how rare they are, and how large and thin those are. */
    sheets: { rare: 0.965, size: 1.5, thin: 0.07 },
    dust: [0.03, 0.09],
  },
  /** What hangs in the cut is burnt this dark. */
  rag: 0.3,
  /** How much of its shine a loose rag keeps in its scratches after the blast. */
  bare: 0.25,
  /** The finest layer of plates: how large a point of the picture may be, in cells, for it to begin and to be all there. */
  finer: { from: 0.055, to: 0.02, stained: 0.5 },
  charred: { least: 0.5, most: 0.93 },
  /**
   * Beside the cut: how far the metal melts, how long the heat takes to get there, how deep the edge sinks at least and
   * how much more in its tongues, the lot above which a plate still tears off, and how short edges must be to bend.
   */
  melt: {
    reach: 1.15,
    spreads: 3,
    /** The edge sinks a little, runs down in places, and draws back from the gap, so that one sees the fire inside. */
    sinks: [0.02, 0.14],
    back: 0.36,
    torn: 0.93,
    edge: 0.26,
    near: 0.95,
    drawn: 1.6,
    coarse: 0.6,
    /** Further out the plates are only bent and torn: how far, how high they curl, how crooked, how much is torn away, and how far out the skin lies. A cold wound is torn only so far out. */
    plates: { reach: 2.9, curl: 1.1, crooked: 0.5, gone: 0.36, edge: 0.4, skin: 1.6, cold: 1.3 },
  },
  /** The melted edge: how deep the heat goes at first and later, how much stays, how fast it cools. */
  pours: {
    wide: 0.5,
    fresh: 3.5,
    side: 4,
    first: 0.1,
    more: 0.2,
    stays: 0.72,
    cools: 0.35,
  },
  /** Inside the middle hull: how far the rooms reach, how hot the far wall is, and how bright the fires in the rooms. */
  inside: { rooms: 1.62, half: [1.7, 1.0], wall: 0.5, fire: 5 },
  /** In the mix for his window only this share of the loose small plates is left. */
  mixed: 0.18,
  /** A place is open from 0.62 down. The first pass leaves out a little more. */
  margin: 0.7,
  glint: 1.5,
  /** The hangar's opening: how wide its paint is, how thick its lamps, how long, and how far apart. */
  door: { paint: 0.03, lamp: 0.014, long: 0.06, each: 0.55 },
  /** The hall behind it: its middle, its size, and how deep it is. */
  hall: { at: new Vector3(-4.35, -0.55, 2.9), long: 4.4, high: 0.95, half: 1.8, deep: 3.1 },
  /** Seconds after the last blast until nothing glows inside: thick metal takes longer. */
  embers: PROPOSED.space ? 40 : 8,
  /** How dark the white paint of the hall is then. */
  hallBurnt: 0.06,
  hallLit: 2.6,
} as const;

const n = (x: number) => x.toFixed(4);
const vec = (p: Vector3) => `vec3(${p.toArray().map(n).join(', ')})`;
/** Without weight no edge sinks. */
const SINKS = PROPOSED.space ? [0, 0] : TUNING.melt.sinks;
/** How far back the fire inside has come. */
const FRONT = `mix(${n(FIRE.from)}, ${n(FIRE.to)}, clamp((uT - ${n(WHEN.spread)}) / ${n(WHEN.spreadEnd - WHEN.spread)}, 0.0, 1.0))`;

/** The grid of numbers that all soft noise here is read from: it repeats after so many. */
const GRID = 32;

/** Once she is gone the wreck is drawn as PG last saw it, without the melting. */
const KEEPS = `(uT >= ${n(SHOT.s64)})`;
/** A plate beside the cut peels off its frame: the side towards the cut stands up, and the sheet is crooked. */
const CURLS = `
    float offC = dot(c - ${vec(CUT.from)}, ${vec(CUT_FACE)}), uC = dot(c - ${vec(CUT.from)}, ${vec(CUT_RUN)});
    float ageC = uT - (${n(WHEN.sweep)} + clamp(uC, 0.0, 1.0) * ${n(WHEN.sweepEnd - WHEN.sweep)});
    if (bLoose < 0.5 && aBit.w < 1.5 && ageC > 0.0 && uC > -0.02 && uC < 1.02 && abs(offC) < ${n(TUNING.melt.plates.reach)} && length(vec2(c.x - (c.x < -2.45 ? -4.4 : c.x > 2.6 ? 3.9 : 0.0), c.y + 0.1)) > ${n(TUNING.melt.plates.skin)} && dot(c, ${vec(BEAM_WAY)}) < 0.0) {
      vec3 r = brk(c + 0.77), q = p - c, up = normalize(vec3(c.x - (c.x < -2.45 ? -4.4 : c.x > 2.6 ? 3.9 : 0.0), c.y + 0.1, 0.0) + 0.001);
      float k = smoothstep(${n(TUNING.melt.plates.reach)}, 0.9, abs(offC)) * smoothstep(0.0, 0.35, ageC) * (0.35 + 0.65 * r.x);
      vec3 side = ${vec(CUT_FACE)} * sign(offC), run = ${vec(CUT_RUN)} / length(${vec(CUT_RUN)});
      float in1 = clamp(0.25 - dot(q, side), 0.0, 0.9), along = clamp(dot(q, run), -0.9, 0.9), high = dot(q, up);
      // What stands on it is pressed flat, then the sheet curls, twists and folds.
      p -= up * high * 0.8 * k;
      p += up * k * ${n(TUNING.melt.plates.curl)} * in1 * (0.5 + in1) + side * k * 0.5 * in1 * in1;
      p += up * k * ${n(TUNING.melt.plates.crooked)} * ((r.y - 0.5) * 1.6 * along + (r.z - 0.3) * along * along);
      p += k * 0.4 * (vec3(soft3(p * 2.3), soft3(p * 2.3 + 11.0), soft3(p * 2.3 + 23.0)) - 0.5);
      bCurl = smoothstep(0.0, 0.02, k);
    }`;
/** In the newer film this carries how far a place is from the torn edge of its part. */
const PIECE =
  'vPiece = uBreak.w > 0.5 ? 100.0 + (uT > uBreak.w ? edgeAt(position, bCell) : 9.0) : aPiece;';
/** A part that does not come off. */
const NEVER = 1e9;
/** In the newer film plates fly off the torn edges, each as fast as it left. */
const SHEDS = `float ago = uBreak.w > 0.5 ? uT - uBreak.w : -1.0;
    if (ago > -0.5) {
      bCell = cellAt(c); bEdge = edgeAt(c, bCell);
      if (ago > 0.0 && when > 1e8 && bEdge < ${n(TUNING.sheds.deep)} && lot > ${n(TUNING.sheds.least)} + ${n(TUNING.sheds.fewer)} * max(0.0, bEdge)) {
        when = uBreak.w + 0.05 * r.x; spin = 1.6;
        go = s * mix(${n(TUNING.sheds.fast[0])}, ${n(TUNING.sheds.fast[1])}, r.y * r.y);
      }
    }`;
/** Moves each bit of the ship. Must be the same for its look, its lamps and its shadow. */
const VERTEX = (rim: boolean) => `
  attribute vec4 aBit; attribute float aPiece; uniform highp sampler3D tGrain;
  uniform mat4 uPieces[${PIECES.length}]; uniform float uT;
  vec3 brk(vec3 p) { return fract(sin(vec3(dot(p, vec3(12.99, 78.23, 37.72)), dot(p, vec3(39.35, 11.14, 83.16)), dot(p, vec3(73.16, 52.24, 9.15)))) * 43758.5453); }
  ${PROPOSED.space ? `${PARTED}\n${SHATTER}` : ''}
  mat3 bTurn; vec3 bShift; float bLoose; float bCurl = 0.0;
  void bReady() {
    vec3 c = aBit.xyz; bool frame = aBit.w > 1.5; float lot = frame ? aBit.w - 2.0 : aBit.w;
    vec3 r = brk(c + 0.31), s = brk(c * 1.7 + 4.0) * 2.0 - 1.0;
    float when = 1e9; vec3 go = vec3(0.0); float spin = 1.0; float bent = 0.0; vec3 bend = vec3(0.0);
    // Slabs that the beam passes close by are bent up by the heat, away from the cut. A few tear off.
    float off = dot(c - ${vec(CUT.from)}, ${vec(CUT_FACE)}), u = dot(c - ${vec(CUT.from)}, ${vec(CUT_RUN)});
    if (!frame && u > -0.03 && u < 1.03 && abs(off) < 1.05) {
      when = ${n(WHEN.sweep)} + u * ${n(WHEN.sweepEnd - WHEN.sweep)} + 0.02 + 0.3 * r.x * r.x;
      vec3 out0 = normalize(vec3(c.x - (c.x < -2.45 ? -4.4 : c.x > 2.6 ? 3.9 : 0.0), c.y + 0.1, 0.0) + 0.001);
      if (lot > (${KEEPS} ? 0.78 : ${n(TUNING.melt.torn)})) { go = out0 * (0.7 + 6.0 * r.y * r.y * r.y) + s * 0.5; spin = 1.5; }
      else {
        // The plates lean away from the cut a little. Their metal itself runs: see melted().
        bent = smoothstep(0.0, 0.7, uT - when) * (1.05 - abs(off)) * (0.35 + 0.65 * r.y) * (${KEEPS} ? 1.0 : 0.25); bend = out0 * 0.16 + ${vec(CUT_FACE)} * sign(off) * 0.10; when = 1e9;
      }
    }
    // Where the ship gives way, plates come loose slowly.
    float gap = min(abs(c.z + 5.6), abs(c.z - 7.4)); float at = c.z < 1.0 ? ${n(WHEN.breakFore)} : ${n(WHEN.breakAft)};
    if (${PROPOSED.space ? 'uBreak.w < 0.5 && ' : ''}when > 1e8 && gap < 1.5 && lot > 0.72 + 0.18 * gap) { when = at + 2.0 * r.x; go = vec3(c.xy * 0.12, 0.0) + s * 0.35; spin = 0.7; }
    ${PROPOSED.space ? SHEDS : ''}
    // The blast throws out all that is near it, and tears plates from the rest.
    vec3 way = c - ${vec(TANK)}; float far = length(way); way /= max(far, 0.01);
    float reach = frame ? 7.5 : 17.0; float k = clamp(far / reach, 0.0, 1.0);
    if (aPiece < 4.5 && uT > ${n(WHEN.blast)} && lot > smoothstep(0.35, 1.0, k) * 0.96 && k < 1.0) {
      float t0 = ${n(WHEN.blast)} + far * 0.012;
      if (when > t0 || uT - when < 0.0) { when = t0; go = vec3(0.0); }
      float hard = mix(15.0, 2.2, sqrt(k)) * (0.35 + 1.1 * r.y * r.y);
      go += (way + s * 0.35) * hard * step(t0, uT); spin = mix(2.6, 0.8, k);
      when = t0;
    }
    float age = max(0.0, uT - when); bLoose = step(1e-4, age);
    vec3 axis = bLoose > 0.5 || bent <= 0.0 ? normalize(s + 0.01) : normalize(cross(bend, ${vec(CUT_RUN)}) + s * 0.004 + 1e-5); float a = age * spin * (0.4 + 2.2 * r.z) + (1.0 - bLoose) * bent * 0.75; float ca = cos(a), sa = sin(a), oc = 1.0 - ca;
    bTurn = mat3(oc * axis.x * axis.x + ca, oc * axis.x * axis.y + axis.z * sa, oc * axis.z * axis.x - axis.y * sa,
      oc * axis.x * axis.y - axis.z * sa, oc * axis.y * axis.y + ca, oc * axis.y * axis.z + axis.x * sa,
      oc * axis.z * axis.x + axis.y * sa, oc * axis.y * axis.z - axis.x * sa, oc * axis.z * axis.z + ca);
    // Torn metal is flat and crooked: no bit that flies is still the block that it was.
    if (bLoose > 0.5) bTurn = bTurn * mat3(r.x < 0.4 ? 0.22 : 1.0, 0.7 * s.y, 0.4 * s.z, 0.6 * s.x, r.x >= 0.4 && r.x < 0.75 ? 0.22 : 1.0, 0.0, 0.0, 0.5 * s.y, r.x >= 0.75 ? 0.3 : 0.8);
    // Most of what the blast tears off is hardly more than dust. A few pieces are large.
    if (bLoose > 0.5 && when >= ${n(WHEN.blast)}) bTurn *= s.z < 0.35 ? 0.16 + 0.2 * r.y : s.z < 0.8 ? 0.6 : 1.0;
    ${PROPOSED.space ? `if (uBreak.w > 0.5 && bLoose > 0.5) { float one = fract(r.z * 37.0); bTurn = one > ${n(TUNING.sheds.sheets.rare)} ? bTurn * mat3(${n(TUNING.sheds.sheets.size)}, 0.0, 0.0, 0.0, ${n(TUNING.sheds.sheets.thin)}, 0.0, 0.0, 0.0, ${n(TUNING.sheds.sheets.size)}) : bTurn * mix(${n(TUNING.sheds.dust[0])}, ${n(TUNING.sheds.dust[1])}, r.y); }` : ''}
    // The bridge's own tower stands where these slabs would be, until the last blast.
    if (abs(c.x + 0.45) < 1.05 && c.y > 1.8 && c.y < 3.2 && abs(c.z - 7.0) < 2.0 && uT < ${n(WHEN.blast)}) bTurn = mat3(0.0);
    if (bLoose > 0.5 && uT >= ${n(SHOT.s62)} && uT < ${n(SHOT.s64)} && r.z > ${n(TUNING.mixed)}) bTurn = mat3(0.0);
    mat4 m = uPieces[int(aPiece + 0.5)]; ${PROPOSED.space ? 'if (ago > 0.0) m = uPieces[0] * uShardPose[bCell];' : ''}
    bShift = (m * vec4(c + go * age + bend * bent, 1.0)).xyz - mat3(m) * (bTurn * c); bTurn = mat3(m) * bTurn;
  }
  float soft3(vec3 x) { return textureLod(tGrain, (x + 0.5) / ${GRID}.0, 0.0).r; }
  /**
   * Metal beside the cut melts from the edge outward, as the heat spreads. Its steps and boxes slump into one skin, the
   * edge sinks in and is drawn into tongues, and further out the plates only sag.
   */
  vec3 melted(vec3 p) {
    ${PROPOSED.space ? 'if (uBreak.w > 0.5 && uT > uBreak.w && bLoose < 0.5) return bentBy(p, bCell, uT - uBreak.w);' : ''}
    if (${KEEPS}) return p;
    vec3 c = aBit.xyz; float off = dot(p - ${vec(CUT.from)}, ${vec(CUT_FACE)}), u = dot(p - ${vec(CUT.from)}, ${vec(CUT_RUN)});
    float gapZ = min(abs(p.z - ${n(BREAKS[0])}), abs(p.z - ${n(BREAKS[1])})), broke = ${PROPOSED.space ? 'broke7(p, aPiece)' : `uT - (p.z < 1.0 ? ${n(WHEN.breakFore)} : ${n(WHEN.breakAft)})`};
    bool tears = broke > 0.0 && gapZ < ${n(TUNING.melt.drawn)}, runs = u > -0.03 && u < 1.03 && abs(off) < ${n(TUNING.melt.reach)} && aBit.w < 1.5 && uT > ${n(WHEN.sweep)};
    ${rim ? CURLS : ''}
    // Most of the ship stays as it is, and costs nothing more.
    if (bLoose < 0.5 && !tears && !runs) return p;
    vec3 grow = vec3(soft3(p * 1.9), soft3(p * 1.9 + 11.0), soft3(p * 1.9 + 23.0)) - 0.5;
    // What flies is crumpled by the blow that tore it off.
    if (bLoose > 0.5) { vec3 q = p - c; vec3 e = normalize(brk(c * 2.3) - 0.5); float l = dot(q, e); return p + (cross(e, vec3(0.3, 0.8, 0.5)) * l * l * 0.7 + grow * 0.35) * min(1.0, length(q) * 2.0); }
    // Where the ship breaks, the metal is drawn out before it parts: long tongues, bent all ways, over the torn edge.
    if (tears) {
      ${
        PROPOSED.space
          ? `// Without weight nothing is drawn into tongues: the end only buckles, softly.
      float k9 = smoothstep(${n(DEEPEST + 0.8)}, 0.3, fromEnd7(p.z, aPiece)) * smoothstep(0.0, 1.2, broke);
      return p + (vec3(soft7(p * 0.45 + 3.0), soft7(p * 0.45 + 17.0), 0.5) - 0.5) * 0.7 * k9;`
          : ''
      }
      float k = smoothstep(${n(TUNING.melt.drawn)}, 0.15, gapZ) * smoothstep(0.0, 1.2, broke), way = sign(p.z - (p.z < 1.0 ? ${n(BREAKS[0])} : ${n(BREAKS[1])}));
      float turn = atan(p.y, p.x - (p.x < -2.45 ? -4.4 : p.x > 2.6 ? 3.9 : 0.0)), strip = soft3(vec3(turn * 5.0, p.x * 0.7, 3.0)), strip2 = soft3(vec3(turn * 13.0, p.x * 0.7, 9.0));
      vec3 out2 = vec3(cos(turn), sin(turn), 0.0);
      p.z -= way * k * k * (1.5 * smoothstep(0.42, 0.85, strip) - 0.5 * smoothstep(0.55, 0.2, strip) + 0.4 * (strip2 - 0.5));
      p += out2 * k * k * (0.9 * (strip2 - 0.45) + 0.5 * (strip - 0.4)) + grow * 0.35 * k;
    }
    if (!runs) return p;
    float age = uT - (${n(WHEN.sweep)} + clamp(u, 0.0, 1.0) * ${n(WHEN.sweepEnd - WHEN.sweep)}); if (age < 0.0) return p;
    vec3 out0 = normalize(vec3(p.x - (p.x < -2.45 ? -4.4 : p.x > 2.6 ? 3.9 : 0.0), p.y + 0.1, 0.0) + 0.001);
    float front = ${n(TUNING.melt.reach)} * (0.45 + 0.55 * smoothstep(0.0, ${n(TUNING.melt.spreads)}, age)) * (0.75 + 0.9 * (grow.x + 0.5) - 0.2), d = abs(off) / front;
    float hot = smoothstep(1.0, 0.25, d) * smoothstep(0.0, 0.45, age) * smoothstep(-0.03, 0.02, u) * smoothstep(1.03, 0.98, u);
    // Steps between plates, and what stands on them, go down.
    p -= out0 * dot(p - c, out0) * 0.75 * hot;
    float lobe = soft3(vec3(u * 30.0, sign(off) * 5.0, p.y * 0.8)), fine = soft3(vec3(u * 84.0, sign(off) * 9.0, 2.0));
    float edge = hot * hot;
    p -= out0 * edge * (${n(SINKS[0])} + ${n(SINKS[1])} * smoothstep(0.52, 0.8, lobe) + 0.07 * fine);
    p += ${vec(CUT_FACE)} * sign(off) * edge * (${n(rim ? 0 : TUNING.melt.back)} * smoothstep(0.72, 0.42, lobe) - 0.12 * (fine - 0.5));
    return p + (vec3(soft3(p * 0.8 + 3.0), soft3(p * 0.8 + 17.0), soft3(p * 0.8 + 29.0)) - 0.5) * 0.09 * hot;
  }`;
/** The look of the beam that PG liked: lips that flow, then crust and cracks, then blue and straw where it was only hot. */
const POURS = `
          float from9 = max(0.0, ragged - 0.95), creeps = ${n(TUNING.pours.first)} + ${n(TUNING.pours.more)} * (1.0 - exp(-age2 / 1.5));
          // The ship is thick: the lips flow for seconds, and the crust glows for minutes.
          float t9 = 1.06 * exp(-from9 / creeps) * mix(${n(TUNING.pours.stays)}, 1.0, exp(-age2 * ${n(TUNING.pours.cools)})) * smoothstep(0.0, 0.2, age2);
          if (uCold.x > 0.5) t9 = patchy(t9, pf(vShip * 6.0));
          outgoingLight = tempered(outgoingLight, t9) + molten(t9, abs(dot(normal, normalize(vViewPosition))));
          heat1 = 0.0;`;
/** The far wall inside: soot, with a dull glow behind the frames. The rooms in front of it are real. */
const FAR_WALL = `
          float low8 = smoothstep(0.9, 1.7, dot(vShip - ${vec(CUT.from)}, ${vec(BEAM_WAY)}) - dot(vShip - ${vec(CUT.from)}, ${vec(CUT_RUN)}) * ${n(CUT.to.clone().sub(CUT.from).dot(BEAM_WAY))});
          float glow8 = pf(vShip * 0.9 + vec3(0.0, 0.0, uT * 0.25)), frame8 = smoothstep(0.03, 0.07, abs(fract(vShip.z * 1.6) - 0.5));
          outgoingLight = outgoingLight * 0.25 + embers(${n(TUNING.inside.wall)} * glow8 * 0.5 * low8 + 0.8 * exp(-max(0.0, cutAge(vShip)) * 0.5)) * (1.0 + 2.5 * exp(-max(0.0, cutAge(vShip)) * 0.7)) * burn * (0.35 + 0.65 * frame8);
          if (false)`;
/** Fires in the rooms light their floors and walls. The light flickers, and is stronger in some rooms. */
const FIRELIGHT = `
        float deep8 = length(vec2((vShip.x - 0.1) / ${n(TUNING.inside.half[0])}, vShip.y / ${n(TUNING.inside.half[1])}));
        if (gl_FrontFacing && deep8 < 1.0 && vLoose < 0.5 && uCold.x < 0.5 && uT > ${n(WHEN.pierce)} && uT < ${n(WHEN.blast)}) {
          vec3 room8 = floor(vec3(vShip.x * 0.8, vShip.y * 2.5 + 0.02, (vShip.z + 8.6) / 0.62)); float lot8 = fract(sin(dot(room8, vec3(12.7, 78.2, 37.7))) * 4375.5);
          float beat8 = 0.75 + 0.25 * sin(uT * (6.0 + 9.0 * lot8) + lot8 * 40.0);
          if (lot8 >= 0.3) outgoingLight += diffuseColor.rgb * mix(vec3(1.0, 0.20, 0.03), vec3(1.0, 0.42, 0.12), lot8) * ${n(TUNING.inside.fire)} * lot8 * beat8 * (0.4 + 0.9 * pf(vShip * 2.0 - vec3(0.0, uT * 0.5, 0.0))) * smoothstep(1.0, 0.8, deep8);
        }`;
/** The wound lies in the top of the ship. Where it reaches the side it ends, and does not run down it like a curtain. */
const SIDE = `{ vec3 from8 = vShip - ${vec(CUT.from)}; float down8 = dot(from8, ${vec(BEAM_WAY)}) - dot(from8, ${vec(CUT_RUN)}) * ${n(CUT.to.clone().sub(CUT.from).dot(BEAM_WAY))};
          float far8 = abs(dot(from8, ${vec(CUT_FACE)}));
          if (far8 > 0.8 && down8 > 0.25) gCut += ${n(TUNING.pours.side)} * smoothstep(0.8, 1.1, far8) * max(0.0, down8 - 0.25 - 0.5 * pf(vShip * 1.6)); }`;
/** Where the ship parts, the metal has run back in round bays: see brims.ts. */
const BAYS = `float age7 = broke7(vShip, vPiece), back7 = vLoose < 0.5 ? ran7(vShip, vPiece, age7) : -9.0;
        if (uBreak.w > 0.5) { age7 = uT - uBreak.w; back7 = age7 > 0.0 && vLoose < 0.5 ? -(vPiece - 100.0 - 0.1 + 1.5 * (pf(vShip * 1.3 + 2.0) - 0.5) + 0.8 * (pf(vShip * 4.1) - 0.5)) : -9.0; }
        if (back7 > 0.0) discard;`;
/** Toward the edge of a bay the plates are hot, and burnt dark behind that. */
const LIP = `if ((uBreak.w > 0.5 ? age7 > 0.0 : uT > ${n(WHEN.breakAft)}) && vLoose < 0.5 && (back7 > -1.5 || gCut < 5.0)) {
          // The edge that the beam cut is as thick, and just as hot still.
          float t7 = max(back7 > -1.5 ? heat7(-back7, age7, vShip) : 0.0, gCut < 5.0 ? heat7((gCut - 1.0) * ${n(TUNING.pours.wide * 0.6)}, age7, vShip) : 0.0);
          if (uBreak.w > 0.5) t7 *= exp(-age7 * ${n(TUNING.sheds.cools)});
          outgoingLight = tempered(outgoingLight, t7) + molten(t7, abs(dot(normal, normalize(vViewPosition))));
        }`;
/** Bits of those plates are gone, with ragged edges. */
const TEARS = `float off9 = abs(dot(vShip - ${vec(CUT.from)}, ${vec(CUT_FACE)})), k9 = smoothstep(uCold.x > 0.5 ? ${n(TUNING.melt.plates.cold)} : ${n(TUNING.melt.plates.reach)}, 0.8, off9) * step(0.0, cutAge(vShip)) * step(gCut, 60.0);
        // It only matters whether a place is gone. The finer noise is read only where the coarse one leaves that open.
        if (k9 > 0.0 && vLoose < 0.5) {
          float gone9 = 0.22 + ${n(TUNING.melt.plates.gone * 0.55)} * k9, left9 = 0.6 * pf(vShip * vec3(2.1, 2.1, 1.3) + 4.0);
          if (left9 < gone9) left9 += 0.28 * pf(vShip * 6.0);
          if (left9 < gone9) left9 += 0.12 * pf(vShip * 17.0);
          gTorn = left9 < gone9 ? 0.0 : min(gTorn, 9.0);
        }`;

/** The wound's edge must be the same line for the hull and for the lip that lies on it. */
const WIDE = lipEdge(
  TUNING.pours.wide,
  'texture',
  `sign(dot(p - ${vec(CUT.from)}, ${vec(CUT_FACE)}))`,
);
/** How open the ship is at a place at rest: 0 in the middle of the cut, 1 at its edge. */
const OPEN = (rim: boolean) => `
  uniform highp sampler3D tGrain; uniform float uT; varying float vLoose; ${PROPOSED.space ? `varying float vPiece; ${PARTED}\n${HEAT7}` : ''}
  float openAt(vec3 p, float rough) {
    float u = dot(p - ${vec(CUT.from)}, ${vec(CUT_RUN)});
    if (u < -0.02 || u > 1.02) return 99.0;
    float age = uT - (${n(WHEN.sweep)} + max(u, 0.0) * ${n(WHEN.sweepEnd - WHEN.sweep)});
    if (u < 0.03) age = uT - ${n(WHEN.pierce)};
    if (age < 0.0) return 99.0;
    float wide = ${rim ? WIDE : `${n(CUT.width)} * (0.25 + 0.75 * smoothstep(0.0, 0.5, age)) * (0.7 + 0.8 * rough)`};
    float end = u < 0.0 ? -u : max(0.0, u - 1.0);
    return length(vec2(dot(p - ${vec(CUT.from)}, ${vec(CUT_FACE)}), end * 17.0)) / wide;
  }
  float cutAge(vec3 p) { return uT - (${n(WHEN.sweep)} + clamp(dot(p - ${vec(CUT.from)}, ${vec(CUT_RUN)}), 0.0, 1.0) * ${n(WHEN.sweepEnd - WHEN.sweep)}); }`;

export interface Wound {
  uT: { value: number };
  uPieces: { value: Matrix4[] };
  uBreak: { value: Vector4 };
  uShard: { value: Vector4[] };
  uShardPose: { value: Matrix4[] };
  tGrain: { value: Data3DTexture };
}

/** Numbers by lot on the grid. Read between its corners it is the same soft noise that paint is made of. */
function grain(): Data3DTexture {
  const rng = makeRng(derive(0, 'attack-grain'));
  const t = new Data3DTexture(
    Uint8Array.from({ length: GRID ** 3 }, () => rng.float() * 256),
    ...([GRID, GRID, GRID] as const),
  );
  Object.assign(t, { format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter });
  Object.assign(t, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping });
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
/** Takes a piece out of a shader for another. Says so if it is not there. */
export function swap(shader: string, from: RegExp, to: string): string {
  if (!from.test(shader))
    throw new Error(`The paint of the hull has changed: ${from} is not in it`);
  return shader.replace(from, () => to);
}
/** Soft noise, read from the grid. */
const SMOOTH = `float pn3(vec3 x) { vec3 i = floor(x), f = x - i; return texture(tGrain, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${GRID}.0).r; }`;
/** The paint of a hull is worked out for every pixel of every layer. This makes it cheap without changing its look. */
export function lighter(shader: string): string {
  const quick = swap(shader, /float pn3\(vec3 x\) \{[\s\S]*?f\.z\); \}/, SMOOTH);
  // This ship has no holes from the start, so it need not look for them.
  return swap(quick, /for \(int i = 0; i < 8; i\+\+\) if \(uTorn[\s\S]*?gTorn \+= [^;]*;/, '');
}

/** Round the hangar's opening: a thin line of paint, and small lamps with dark between them. */
function doorway(shader: string): string {
  const { paint, lamp, each, long } = TUNING.door;
  const thin = swap(
    shader,
    /smoothstep\(0\.17 \+ gPix, 0\.17, gDoor\)/,
    `smoothstep(${n(paint)} + gPix, ${n(paint)}, gDoor)`,
  );
  return swap(
    thin,
    /totalEmissiveRadiance \+= uGlow \* 1\.6 \* smoothstep\(0\.05 \+ gPix, 0\.05, gDoor\);/,
    `if (gDoor < 1.0) {
      vec2 dq = abs(vShip.zy - uDoor.xy) - uDoor.zw; float along = (dq.y > dq.x ? vShip.z : vShip.y) / ${n(each)};
      totalEmissiveRadiance += ${PROPOSED.space ? '(uBreak.w > 0.5 && uT > uBreak.w - 0.4 ? 0.0 : 1.0) * ' : ''}uGlow * 0.8 * smoothstep(${n(lamp)} + gPix, ${n(lamp)}, abs(gDoor - ${n(lamp * 2)})) * smoothstep(${n(long / 2)} + gPix, ${n(long / 2)}, abs(fract(along) - 0.5) * ${n(each)});
    }`,
  );
}
/** The hall's own light: each surface lit by the lamps under the roof, less with distance, and dark in the corners. */
function hallLight(m: MeshStandardMaterial): void {
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  const { at, long, high, half, deep } = TUNING.hall;
  m.customProgramCacheKey = () => `${key} hall`;
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r);
    s.fragmentShader = swap(
      s.fragmentShader,
      /if \(uWindows > 0\.0/,
      `{ vec3 p = vShip - ${vec(at)}, face = normalize(vFace); float sum = 0.0;
        for (int i = 0; i < 5; i++) for (int k = 0; k < 2; k++) {
          vec3 l = vec3(${n(-half)} + ${n(deep)} * (k == 0 ? 0.3 : 0.75), ${n(high / 2 - 0.03)}, ((float(i) + 0.5) / 5.0 - 0.5) * ${n(long)}) - p; float d2 = dot(l, l);
          sum += max(0.0, abs(dot(face, l)) / sqrt(d2)) * (0.35 + 0.65 * max(0.0, l.y / sqrt(d2))) / (d2 + 0.12);
        }
        // Near the floor's edges and behind crates little light comes back.
        float corner = smoothstep(0.0, 0.22, p.y + ${n(high / 2)}) * 0.5 + 0.5; corner *= 0.45 + 0.55 * smoothstep(0.0, 0.35, ${n(long / 2)} - abs(p.z));
        totalEmissiveRadiance *= diffuseColor.rgb * (0.05 + 0.34 * sum) * corner; }
      if (uWindows > 0.0`,
    );
  };
}

/** ?flood=0 leaves the ship without its floodlights. */
const FLOODS = !/[?&]flood=0/.test(globalThis.location?.search ?? '');
/**
 * The ship's floodlights: lamps on short arms along the shoulders of the hulls, above and below, that wash the plates, as
 * on a ship at sea. They stand at even places, so a dot asks only the two next to it, however many there are.
 */
const FLOOD = {
  /** Middle of each row's hull (x, y), its side, how high its lamps stand, and where the arm starts. */
  rows: [
    { x: -4.4, y: -0.5, side: -1, high: 0.98, foot: 0.7 },
    { x: 0, y: 0, side: -1, high: 0.98, foot: 0.7 },
    { x: 0, y: 0, side: 1, high: 0.98, foot: 0.7 },
    { x: 3.9, y: -0.2, side: 1, high: 0.68, foot: 0.42 },
  ],
  /** Apart along the ship, and the place of the first. */
  ...{ every: 2.6, first: -8, many: 14 },
  /** How wide the hull is there. No lamp at 0. */
  wide: [
    [0, 0, 0, 0, 0, 1.41, 1.59, 1.69, 2.01, 2.03, 1.56, 1.57, 1.84, 0],
    [1.05, 1.29, 1.41, 1.58, 1.45, 1.5, 1.59, 0, 0, 0, 0, 0, 0, 0],
    [1.09, 1.29, 1.47, 1.5, 1.5, 1.54, 1.48, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0.9, 0.94, 1.08, 1.14, 0.83, 0.97, 1.5, 1.61, 1.07, 0, 0, 0],
  ],
  ...{ arm: 0.1, much: 4.2, muchNew: 3, near: 0.14, color: [1.0, 0.6, 0.3] },
  /** The blue in the light of their glass, by which the shader of all lamps knows them. */
  glass: 1.277,
  /** Half the size of a lamp's housing. */
  size: [0.03, 0.022, 0.085],
} as const;
/** In the new look the rows run on to the stern: how wide the hulls are there, row by row, from place `from` on. */
const STERN = {
  from: 10,
  wide: [
    [1.56, 1.57, 1.84, 1.41],
    [2.11, 2.1, 1.76, 1.37],
    [2.11, 2.1, 1.76, 1.37],
    [1.07, 1.73, 1.59, 1.4],
  ],
} as const;
const FLOOD_WIDE = FLOOD.wide.map((r, i) =>
  r.map((w, k): number => (HULLS && k >= STERN.from ? STERN.wide[i]![k - STERN.from]! : w)),
);
/** In the new look her engines light what stands round them: where their fire is, its colour, how strong, and how soft it is close by. */
const DRIVE = {
  at: [
    [0.85, 0, 19.4],
    [-0.85, 0, 19.4],
    [-3.7, -0.55, 18.6],
    [-5.05, -0.6, 17.8],
    [3.9, -0.2, 18],
  ] as [number, number, number][],
  color: new Vector3(0.3, 0.62, 1),
  ...{ much: 3.4, near: 0.5, from: 8 },
} as const;
/**
 * In the new look a lamp at the foot of each large fin washes it, as on the tail of an airliner: the fin's foot (x, y), its lean and
 * its side, as in the plan of the ship, and where along the ship the lamps stand.
 */
const TAIL = {
  fins: [
    { x: 5.9, y: -0.6, lean: -0.42, side: -1, z: [8.4, 10.2] },
    { x: 5.6, y: -0.6, lean: -0.42, side: -1, z: [12.4, 14.2] },
    { x: 4.2, y: 0.4, lean: 1.15, side: 1, z: [11, 13.4, 15] },
  ],
  ...{ out: 0.55, above: 0.42, much: 0.42, near: 0.05 },
} as const;
const TAIL_LAMPS = (HULLS ? TAIL.fins : []).flatMap((f) => {
  const [c, s] = [Math.cos(f.lean), Math.sin(f.lean)];
  const [out, up] = [new Vector3(f.side * c, s, 0), new Vector3(-f.side * s, c, 0)];
  return f.z.map((z, i) => {
    // The later ones stand further out, along the slant of the fin.
    const foot = new Vector3(f.side * f.x, f.y, z).addScaledVector(out, TAIL.out * (1 + 0.8 * i));
    return { foot, up, at: foot.clone().addScaledVector(up, TAIL.above) };
  });
});
const TAILED = HULLS
  ? `if (uT < ${n(WHEN.pierce)} && vShip.z > ${n(DRIVE.from - 1)}) {
  vec3 at9[${TAIL_LAMPS.length}] = vec3[${TAIL_LAMPS.length}](${TAIL_LAMPS.map((l) => vec(l.at)).join(', ')}); vec3 up9[${TAIL_LAMPS.length}] = vec3[${TAIL_LAMPS.length}](${TAIL_LAMPS.map((l) => vec(l.up)).join(', ')});
  vec3 face9 = normalize(vFace); float sum9 = 0.0;
  for (int i = 0; i < ${TAIL_LAMPS.length}; i++) { vec3 l9 = at9[i] - vShip; float far9 = dot(l9, l9); sum9 += smoothstep(0.5, 0.95, dot(face9, up9[i])) * max(0.0, dot(face9, l9)) / sqrt(far9) / (far9 + ${n(TAIL.near)}); }
  totalEmissiveRadiance += diffuseColor.rgb * ${vec(new Vector3(...FLOOD.color))} * (sum9 * ${n(FLOOD.muchNew * TAIL.much)});
}
`
  : '';
const DRIVEN = HULLS
  ? `if (uT < ${n(WHEN.pierce)} && vShip.z > ${n(DRIVE.from)}) {
  vec3 fires8[${DRIVE.at.length}] = vec3[${DRIVE.at.length}](${DRIVE.at.map((p) => vec(new Vector3(...p))).join(', ')}); vec3 face8 = normalize(vFace); float sum8 = 0.0;
  for (int i = 0; i < ${DRIVE.at.length}; i++) { vec3 l8 = fires8[i] - vShip; float far8 = dot(l8, l8); sum8 += max(0.0, dot(face8, l8) / sqrt(far8) + 0.12) / (far8 + ${n(DRIVE.near)}); }
  totalEmissiveRadiance += (diffuseColor.rgb + 0.04) * ${vec(DRIVE.color)} * (sum8 * ${n(DRIVE.much)});
}
`
  : '';
const FLOODED = `${DRIVEN}${TAILED}if (uT < ${n(WHEN.pierce)}) {
  int row7 = vShip.x < -2.6 ? 0 : vShip.x > 2.55 ? 3 : vShip.x < 0.0 ? 1 : 2;
  vec4 hull7 = uFloodRow[row7]; float up7 = vShip.y > hull7.y ? 1.0 : -1.0; vec3 face7 = normalize(vFace), aim7 = normalize(vec3(hull7.z * 0.55, up7, 0.0));
  float at7 = vShip.z / ${n(FLOOD.every)} - 0.5, sum7 = 0.0;
  for (int i = 0; i < 2; i++) {
    int k7 = int(floor(at7)) + i - (${FLOOD.first}); if (k7 < 0 || k7 >= ${FLOOD.many}) continue;
    float wide7 = uFloodWide[row7 * ${FLOOD.many} + k7]; if (wide7 == 0.0) continue;
    vec3 l7 = vec3(hull7.x + hull7.z * (wide7 + ${n(FLOOD.arm)}), hull7.y + up7 * hull7.w, (float(k7 + (${FLOOD.first})) + 0.5) * ${n(FLOOD.every)}) - vShip;
    float far7 = dot(l7, l7), d7 = sqrt(far7), on7 = 1.0;
    if (uT > ${n(WHEN.warn)}) on7 = 0.55 + 0.45 * step(0.4, fract(sin(floor(uT * 11.0) * 91.7 + float(k7 * 7 + row7)) * 4375.5));
    sum7 += on7 * smoothstep(0.3, 0.85, dot(l7, aim7) / d7) * max(0.0, dot(face7, l7) / d7) / (far7 + ${n(FLOOD.near)});
  }
  totalEmissiveRadiance += diffuseColor.rgb * ${vec(new Vector3(...FLOOD.color))} * (sum7 * ${n(HULLS ? FLOOD.muchNew : FLOOD.much)});
}
`;
const floodUniforms = {
  uFloodRow: { value: FLOOD.rows.map((r) => new Vector4(r.x, r.y, r.side, r.high)) },
  uFloodWide: { value: FLOOD_WIDE.flat() },
};

/** The lamps themselves: a housing on an arm, and the glass under it. */
function floodLamps(): Group {
  const steel = new Faces(false);
  const glass = new Group();
  const bright = new MeshBasicMaterial();
  bright.color.setRGB(3.4, 2.3, FLOOD.glass);
  const [a, b, c] = FLOOD.size;
  const box = (at: Vector3, turn: number, down: number, h: number) =>
    new BoxGeometry(a * 2, h * 2, c * 2)
      .translate(0, down, 0)
      .rotateZ(turn)
      .translate(at.x, at.y, at.z);
  const housings: BufferGeometry[] = [];
  FLOOD.rows.forEach((r, i) => {
    FLOOD_WIDE[i]!.forEach((w, k) => {
      if (w === 0) return;
      for (const up of [1, -1]) {
        const z = (k + FLOOD.first + 0.5) * FLOOD.every;
        const at = new Vector3(r.x + r.side * (w + FLOOD.arm), r.y + up * r.high, z);
        const foot = new Vector3(r.x + r.side * (w - 0.12), r.y + up * r.foot, z);
        for (const s of [-1, 1])
          strut(foot.clone().setZ(z + s * 0.05), at.clone().setZ(z + s * 0.05), 0.01, steel, 0.6);
        const turn = up * r.side * 0.5 + (up < 0 ? Math.PI : 0);
        housings.push(box(at, turn, b * 1.2, b));
        const pane = new Mesh(box(at, turn, -0.004, 0.006), bright);
        pane.userData.isLight = true;
        glass.add(pane);
      }
    });
  });
  for (const { foot, up, at } of TAIL_LAMPS) {
    for (const k of [-1, 1])
      strut(
        foot.clone().setZ(foot.z + k * 0.05),
        at.clone().setZ(at.z + k * 0.05),
        0.01,
        steel,
        0.6,
      );
    const turn = Math.atan2(-up.x, up.y);
    housings.push(box(at, turn, b * 1.2, b));
    const pane = new Mesh(box(at, turn, -0.004, 0.006), bright);
    pane.userData.isLight = true;
    glass.add(pane);
  }
  const dark = plating({ color: '#6b7078', cell: 0.5, rough: 0.5, metal: 0.6, wear: 0.6 });
  glass.add(new Mesh(steel.done(), dark));
  for (const g of housings) glass.add(new Mesh(g, dark));
  return glass;
}

function breakable(m: MeshStandardMaterial, uniforms: Wound, rim: boolean): void {
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.side = DoubleSide;
  m.customProgramCacheKey = () => `${key} wound ${rim}`;
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r);
    Object.assign(s.uniforms, uniforms, floodUniforms, { uCold: COLD });
    s.fragmentShader = doorway(lighter(s.fragmentShader));
    if (FLOODS)
      s.fragmentShader = `uniform vec4 uFloodRow[${FLOOD.rows.length}]; uniform float uFloodWide[${FLOOD.rows.length * FLOOD.many}];
${swap(s.fragmentShader, /if \(uWindows > 0\.0/, `${FLOODED}      if (uWindows > 0.0`)}`;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${VERTEX(rim)}\nvarying float vLoose; varying float vCurl; ${PROPOSED.space ? 'varying float vPiece;' : ''}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nbReady(); vLoose = bLoose; objectNormal = bTurn * objectNormal;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\ntransformed = bTurn * melted(position) + bShift; vCurl = bCurl; ${PROPOSED.space ? PIECE : ''}`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying float vCurl;\n${OPEN(rim)}\n${COOLS}\n${MOLTEN}\n${EMBERS}`,
      )
      .replace(
        'if (gTorn < 0.62) discard;',
        `${PROPOSED.space ? BAYS : ''}
        float gCut = abs(dot(vShip - ${vec(CUT.from)}, ${vec(CUT_FACE)})) < ${rim ? '3.4' : '2.0'} ? openAt(vShip, pf(vShip * 2.6)) : 99.0;
        ${rim ? SIDE : ''} float gHot = 1.0, gNew = 0.0;
        if (gCut < 60.0) { gHot = exp(-max(0.0, cutAge(vShip)) * 0.62); gNew = exp(-max(0.0, cutAge(vShip)) * 1.7); gTorn = min(gTorn, 0.62 * gCut); }
        // What has torn loose is a rag of metal, not a block.
        if (vLoose > 0.5) { gTorn = min(gTorn, 0.06 + 1.0 * pf(vShip * 3.2 + 7.0) + 0.3 * pf(vShip * 7.0)); gHot = uT < ${n(WHEN.blast)} ? 0.6 * gHot : 0.012; ${PROPOSED.space ? `if (uBreak.w > 0.5 && uT > uBreak.w) gHot = 0.5 * exp(-(uT - uBreak.w) * ${n(TUNING.sheds.chills)});` : ''} gNew = 0.0; diffuseColor.rgb *= ${n(TUNING.rag)} * (0.4 + 0.9 * pf(vShip * 5.0 + 2.0)); }
        float gAtCut = gTorn;
        ${rim ? TEARS : ''}
        if (gTorn < 0.62) discard;
        // Only the edge of the cut is hot. A plate that is torn beside it has cold edges.
        gTorn = max(gTorn, min(gAtCut, 9.0));
        // How far the metal here has melted, 0 to 1, and the shape of its skin.
        float gMelt = 0.0; vec3 gFlow = vec3(0.0);
        if (!${KEEPS} && gCut < 3.9 && vLoose < 0.5) {
          float age1 = max(0.0, cutAge(vShip)); gMelt = smoothstep(1.7 + 1.5 * smoothstep(0.0, ${n(TUNING.melt.spreads)}, age1), 1.05, gCut + 1.3 * (pf(vShip * 1.7 + 5.0) - 0.5)) * smoothstep(0.0, 0.25, age1);
          if (gMelt > 0.0) {
          vec3 q = vShip * 26.0; float f0 = pn3(q) + 0.45 * pn3(q * 2.3);
          gFlow = vec3(pn3(q + vec3(0.18, 0, 0)) + 0.45 * pn3((q + vec3(0.18, 0, 0)) * 2.3), pn3(q + vec3(0, 0.18, 0)) + 0.45 * pn3((q + vec3(0, 0.18, 0)) * 2.3), pn3(q + vec3(0, 0, 0.18)) + 0.45 * pn3((q + vec3(0, 0, 0.18)) * 2.3)) - f0;
          }
        }`,
      )
      .replace(
        'diffuseColor.rgb *= 1.0 - 0.78 * line * uSeam;',
        `diffuseColor.rgb *= 1.0 - 0.78 * line * uSeam * (1.0 - gMelt); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.05, 0.048) + 0.05 * gFlow.x, gMelt * 0.9);
        // Close by, a finer layer: small panels, hatches, and stains that run aft from the joints.
        ${m.defines?.SKIN === undefined ? '' : '#define near2 0.0'}
        ${m.defines?.SKIN === undefined ? '' : '//'}float near2 = smoothstep(${n(TUNING.finer.from)}, ${n(TUNING.finer.to)}, gPix / uCell);
        if (near2 > 0.0) {
          vec4 tiny = plates(at + 9.1, vec2(uCell * 0.19, uCell * 0.10)); float lot2 = ph(vec2(tiny.z, 6.0)), wTiny = uCell * 0.0032, eTiny = length(tiny.xy);
          float some2 = step(ph(vec2(floor(at.x / uCell * 0.8), floor(at.y / uCell * 1.7) + 4.0)), 0.62) * near2;
          float seam2 = (1.0 - smoothstep(wTiny, wTiny + gPix, eTiny)) * min(1.0, 2.0 * wTiny / gPix);
          diffuseColor.rgb *= 1.0 - some2 * (0.55 * seam2 + 0.16 * lot2 + (lot2 > 0.94 ? 0.45 : 0.0));
          float run2 = pf(vec3(at.x * 0.55, at.y * 6.5, big.z * 0.37) / uCell), patch2 = run2 > 0.46 ? pf(vShip * 0.9 / uCell + 11.0) : 0.0;
          diffuseColor.rgb *= 1.0 - near2 * ${n(TUNING.finer.stained)} * smoothstep(0.46, 0.72, run2) * smoothstep(0.36, 0.6, patch2);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.052, 0.028), near2 * 0.4 * smoothstep(0.60, 0.80, run2) * smoothstep(0.5, 0.7, patch2));
        }`,
      )
      .replace(
        '* ember * ember * 1.6;',
        '* ember * ember * 2.6 * gHot * (1.0 + 7.0 * gNew); totalEmissiveRadiance += vec3(9.0, 6.4, 3.4) * gNew * smoothstep(1.25, 0.62, gTorn); totalEmissiveRadiance *= 1.0 - uCold.x * step(gTorn, 3.0);',
      )
      .replace(
        'roughnessFactor = mix(roughnessFactor, 0.08, gVisor);',
        'roughnessFactor = mix(mix(roughnessFactor, 0.08, gVisor), 0.62 + 0.3 * abs(gFlow.y), gMelt);',
      )
      .replace(
        'normal = normalize(normal + uSeam * (normalMatrix * (gU * tilt.x + gV * tilt.y))); }',
        `normal = normalize(normal + uSeam * (1.0 - gMelt) * (normalMatrix * (gU * tilt.x + gV * tilt.y)));
          if (gMelt > 0.0) {
            // One skin, not plates: it follows the hull, with runs and lumps, and rolls over at the edge.
            float side = sign(dot(vShip - ${vec(CUT.from)}, ${vec(CUT_FACE)})), bead = smoothstep(1.9, 1.0, gCut);
            vec3 hull1 = normalize(vec3(vShip.x - (vShip.x < -2.45 ? -4.4 : vShip.x > 2.6 ? 3.9 : 0.0), vShip.y + 0.1, 0.0) + 0.001);
            vec3 skin = normalize(hull1 - gFlow * 0.7 - ${vec(CUT_FACE)} * side * (1.5 * bead * bead - 0.5 * bead)); vec3 seen = normalize(normalMatrix * skin);
            normal = normalize(mix(normal, gl_FrontFacing ? seen : -seen, 0.85 * gMelt));
          } }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (gMelt > 0.0) {
          // White at the edge, then yellow, orange and a dull red, under a dark crust that opens in cracks.
          // The heat falls evenly with the distance from the edge: it is in the metal, not a picture of fire on it.
          float age2 = max(0.0, cutAge(vShip)), ragged = gCut + 0.5 * (pf(vShip * 5.0 + 1.0) - 0.5) + 0.25 * (pf(vShip * 13.0) - 0.5), deep1 = smoothstep(1.5, 0.98, ragged), scale2 = pn3(vShip * vec3(21.0, 21.0, 27.0)) * 0.6 + pn3(vShip * 47.0) * 0.4;
          // Thick places keep it, thin ones are dark soon. Hollows see each other's light and look hotter than ridges.
          float heat1 = pow(deep1, 2.2) * cooled(age2, 0.06 + 0.5 * pow(pn3(vShip * 0.9), 2.0)) * 1.2 + 0.5 * exp(-age2 * 1.3) * gMelt * smoothstep(2.6, 1.3, ragged);
          heat1 *= (0.9 - 0.3 * gFlow.x - 0.3 * gFlow.z) * (1.0 - 0.35 * scale2 * smoothstep(0.3, 3.0, age2));
          // Free rags in the gap are thin: they shine to both sides and go dark first, from their tips.
          heat1 *= mix(1.0, 0.25 + 0.75 * smoothstep(0.35, 1.25, gCut + 0.7 * (pn3(vShip * 2.1 + 3.0) - 0.5)), smoothstep(0.4, 3.0, age2));
          heat1 *= 0.62 + 0.42 * abs(dot(normal, normalize(vViewPosition)));
          // What glows is black by itself: no light from the sun mixes into it. Beyond the narrow edge it is dark, burnt steel.
          ${rim ? POURS : ''}
          outgoingLight *= 1.0 - 0.9 * smoothstep(0.05, 0.4, heat1);
          outgoingLight += embers(clamp(heat1, 0.0, 1.3)) * 1.9;
        }
        // Light that polished plates throw back may be bright, but not as bright as a lamp.
        outgoingLight = min(outgoingLight, vec3(${n(TUNING.glint)} + 9.0 * gMelt) + totalEmissiveRadiance);
        ${rim ? FIRELIGHT : ''}
        // The inside, seen through a tear: decks, and fire behind them. It smoulders, until it runs back to the stern.
        if (!gl_FrontFacing && vLoose < 0.5 && uT > ${n(WHEN.pierce)} && (abs(vShip.x) < 2.3 || uT > ${n(WHEN.blast)})) {
          // The back of a plate that has peeled off is black with soot. The fire is behind it, not on it.
          float burn = ${rim ? `(dot(vShip, ${vec(BEAM_WAY)}) < 0.0 && abs(dot(vShip - ${vec(CUT.from)}, ${vec(CUT_FACE)})) < ${n(TUNING.melt.plates.reach + 0.6)} ? 0.0 : 1.0) * ` : ''}(1.0 - smoothstep(0.02, 0.12, vCurl)) * ${PROPOSED.space ? '(uBreak.w > 0.5 ? exp(-max(0.0, age7) * 0.9) : 1.0) * ' : ''} smoothstep(${n(WHEN.pierce)}, ${n(WHEN.pierce + 1)}, uT) * (1.0 - smoothstep(${n(WHEN.blast + 1)}, ${n(WHEN.blast + TUNING.embers)}, uT));
          float deck = smoothstep(0.30, 0.36, abs(fract(vShip.y * 2.2) - 0.5));
          float blaze = pf(vShip * 1.3 + vec3(0.0, 0.0, uT * 0.7));
          ${rim ? FAR_WALL : ''}
          outgoingLight = outgoingLight * 0.35 + embers(1.35 * smoothstep(0.40, 0.82, blaze)) * burn * 1.9 * (1.0 - 0.95 * deck) * mix(1.0, 0.35, smoothstep(${n(WHEN.sweep + 1)}, ${n(WHEN.rightDark)}, uT));
          float past = ${FRONT} - vShip.z; float ran = step(${n(WHEN.spread)}, uT) * smoothstep(-0.6, 0.5, past);
          // Beams and floors are black against it, with a dull glow left in the thick parts.
          float fine = pf(vShip * 5.3 + 3.0), left1 = exp(-max(past, 0.0) * 0.55);
          outgoingLight = outgoingLight * mix(1.0, 0.25 + 0.4 * left1, ran) + embers((0.42 + 0.9 * left1) * smoothstep(0.38, 0.70, 0.55 * blaze + 0.45 * fine)) * ran * ${rim ? 'low8 * ' : ''}(0.9 + 1.4 * left1) * (1.0 - 0.9 * deck) * (1.0 - smoothstep(${n(WHEN.blast + 1)}, ${n(WHEN.blast + TUNING.embers)}, uT));
        }
        // Where the ship broke apart the ends are black with soot, and their edges glow for a while.
        if (uT > ${n(WHEN.blast)} && vLoose > 0.5) {
          // A rag of plate went through the fire: black, blistered, with bare steel only in scratches.
          float blister = 0.6 * pf(vShip * 6.0 + 1.0) + 0.4 * pf(vShip * 19.0);
          outgoingLight *= mix(0.05, 0.30, smoothstep(0.5, 0.75, blister)) + ${n(TUNING.bare)} * smoothstep(0.62, 0.70, pf(vShip * vec3(3.0, 3.0, 23.0)));
          // No paint is left on it, so its scratches are grey.
          ${PROPOSED.space ? 'outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.3, 0.6, 0.1))), outgoingLight, 0.15) * 0.5;' : ''}
        }
        if ((uT > ${n(WHEN.blast)}${PROPOSED.space ? ' || (uBreak.w > 0.5 && age7 > 0.0)' : ''}) && vLoose < 0.5) {
          float gap = ${PROPOSED.space ? 'max(0.0, -back7)' : `min(abs(vShip.z - ${n(BREAKS[0])}), abs(vShip.z - ${n(BREAKS[1])}))`}, burnt = pf(vShip * 2.3 + 3.0);
          float soot1 = smoothstep(2.6, 0.5, gap + 1.6 * (burnt - 0.5)), cool = exp(-max(0.0, uT - ${n(WHEN.blast)}) * 0.16)${PROPOSED.space ? ' * (uBreak.w > 0.5 ? exp(-age7 * 0.4) : 1.0)' : ''};
          float hot1 = smoothstep(0.95, 0.1, gap + 1.5 * (pf(vShip * 5.0) - 0.45)), vein = smoothstep(0.55, 0.75, pf(vShip * 6.5 + 9.0)) * soot1;
          // The fire went over all of it: black, with streaks away from the tears, and bare only where a plate shielded another.
          float lick = pf(vec3(vShip.xy * 1.7, vShip.z * 0.35) + 5.0), char1 = smoothstep(${n(WHEN.blast)}, ${n(WHEN.blast + 1)}, uT) * mix(${n(TUNING.charred.least)}, ${n(TUNING.charred.most)}, smoothstep(0.30, 0.62, 0.6 * lick + 0.4 * burnt));
          ${PROPOSED.space ? `if (uBreak.w > 0.5) char1 = smoothstep(0.0, 0.8, age7) * mix(${n(TUNING.sheds.charred[0])}, ${n(TUNING.sheds.charred[1])}, smoothstep(0.30, 0.62, 0.6 * lick + 0.4 * burnt));` : ''}
          outgoingLight *= 1.0 - char1;
          outgoingLight = outgoingLight * (1.0 - 0.9 * soot1) + embers((hot1 * (0.25 + burnt) + 0.5 * vein) * pow(cool, 0.5 + 5.0 * pf(vShip * 1.3 + 6.0)));
        }
        ${PROPOSED.space ? LIP : ''}
        #include <opaque_fragment>`,
      );
  };
}

/** All that shines on the ship: windows, lines, engines. They flash when the beam comes, and go out behind it. */
function lamps(uniforms: Wound, rim: boolean): ShaderMaterial {
  return new ShaderMaterial({
    ...{ glslVersion: GLSL3, uniforms: { ...uniforms }, side: DoubleSide },
    vertexShader: `${VERTEX(rim).replaceAll('attribute', 'in')} in vec3 color; ${HULLS ? 'in vec4 aPlate; out vec3 vFire;' : ''} out vec3 vLight; out vec3 vShip; out float vLoose;
      void main() {
        bReady(); vShip = position; vLoose = bLoose; vec3 c = aBit.xyz; float lot = fract(aBit.w * 7.31);
        float engine = ${HULLS ? 'step(5.5, aPlate.w); vFire = vec3(aPlate.xy, engine)' : 'step(8.0, color.b)'};
        float u = clamp((6.4 - c.z) / 15.9, 0.0, 1.0); float at = ${n(WHEN.sweep)} + u * ${n(WHEN.sweepEnd - WHEN.sweep)};
        float age = uT - at;
        // A line of windows goes white as the beam runs past inside.
        float flash = exp(-abs(age) * 7.0) * step(0.4, lot) * step(${n(WHEN.pierce)}, uT) + 1.5 * exp(-pow((uT - ${n(WHEN.pierce + 0.12)} - 0.02 * abs(c.z - 6.4)) * 14.0, 2.0)) * step(abs(c.z - 6.0), 5.0);
        // Half of those beside the cut go with it. The right side holds a while, then goes dark from the stern to the nose.
        float dies = ${n(WHEN.blast)} + 1.5 * lot;
        if (c.x > 2.6) dies = mix(${n(WHEN.rightDark)}, ${n(WHEN.rightOut)}, clamp((12.0 - c.z) / 22.0, 0.0, 1.0)) + 0.35 * lot;
        else if (c.z < -7.0) dies = ${n(WHEN.blast + 1)} + 1.6 * lot;
        else if (c.x > -2.45 && lot < 0.7) dies = at + 0.15 + 1.6 * lot * lot;
        float flick = step(0.5, fract(sin(floor(uT * 11.0) * 91.7 + lot * 77.0) * 4375.5));
        float on = uT < dies - 0.5 ? 1.0 : uT < dies ? flick : 0.0;
        // Darkness runs out from the cut, room by room. What is far enough from it comes back.
        float ran = age * 5.0 - abs(c.x - 0.4) - 0.6 * lot; on *= 1.0 - step(0.0, ran) * step(ran, 3.0 + 3.0 * lot) * (ran < 0.5 ? flick : 1.0);
        // The shield draws on the lamps while it holds.
        float drawn = step(${n(WHEN.beam)}, uT) * step(uT, ${n(WHEN.pierce)}) + step(${n(WHEN.warn)}, uT) * step(uT, ${n(WHEN.warnEnd + 0.9)});
        on *= 1.0 - 0.45 * drawn * flick * step(lot, 0.6);
        // They falter as the claw drops in beside the ship.
        on *= 1.0 - 0.8 * step(${n(WHEN.warp + 0.1)}, uT) * step(uT, ${n(WHEN.warp + 0.1)} + 0.9 * lot) * flick;
        if (engine > 0.5) { on = 1.0 - smoothstep(${n(WHEN.pierce)}, ${n(WHEN.pierce + 1.4)}, uT) * (0.6 + 0.4 * flick); on *= step(uT, ${n(WHEN.pierce + 2)}); flash = 0.0; }
        // Rooms inside: dark to the eye until the cut opens them. Some keep their light for a while.
        if (abs(c.x) < 0.95 && abs(c.y) < 0.72) {
          float out1 = ${n(WHEN.breakAft)} + 4.0 * lot; flash *= 0.3;
          on = lot < 0.55 ? step(uT, at + 0.4) : uT < out1 ? 0.75 + 0.25 * step(0.25, fract(sin(floor(uT * 9.0 + lot * 9.0) * 91.7 + lot * 77.0) * 4375.5)) : 0.0;
        }
        on *= 1.0 - bLoose;
        // Without its reactor nothing is lit for long.
        on *= step(uT, ${n(WHEN.blast + 1.2)} + 1.5 * lot);
        ${PROPOSED.space ? `if (uBreak.w > 0.5) { float out7 = uBreak.w - 2.2 * fract(lot * 5.3) + 0.1 + 1.3 * lot * lot; on *= uT < out7 - 0.4 * lot ? 1.0 : uT < out7 ? flick : 0.0; }` : ''}
        // The alarm: most windows turn red, from the nose back, and breathe together.
        float red = step(engine, 0.5) * step(${n(WHEN.alarm)} + 1.8 * step(lot, 0.14) + (c.z + 12.0) * 0.1 + 0.25 * fract(lot * 13.0), uT);
        float glow = dot(color, vec3(0.3, 0.5, 0.2)) * (1.05 + 0.35 * sin((uT - ${n(WHEN.alarm)}) * 4.2 - c.z * 0.12));
        // The hall for the boats keeps its white light.
        vec3 hall1 = abs(c - ${vec(TUNING.hall.at)}); if (hall1.x < 1.75 && hall1.y < 0.48 && hall1.z < 2.2) { red = 0.0; on = step(uT, ${n(WHEN.breakAft)}); flash = 0.0; }
        // Floodlights stay as they are in an alarm, and fail with the shield.
        if (abs(color.b - ${n(FLOOD.glass)}) < 0.001) { red = 0.0; flash = 0.0; on = step(uT, ${n(WHEN.pierce)}) * (uT > ${n(WHEN.warn)} ? 0.55 + 0.45 * flick : 1.0); }
        vLight = mix(color, vec3(1.9, 0.085, 0.045) * glow, red) * on * (c.x > 2.6 ? 1.0 + 0.9 * red : 1.0) * (1.0 + 2.0 * flash) + vec3(9.0, 8.0, 7.0) * flash;
        // The tower under the bridge has walls and windows of its own.
        if (abs(c.x + 0.45) < 1.1 && c.y > 1.75 && abs(c.z - 6.9) < 2.0) vLight = vec3(0.0);
        gl_Position = dot(vLight, vec3(1.0)) == 0.0 && c.y > 1.75 && uT < ${n(WHEN.blast)} ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(bTurn * melted(position) + bShift, 1.0);
      }`,
    fragmentShader: `${OPEN(rim).replaceAll('varying', 'in')} in vec3 vLight; in vec3 vShip; ${HULLS ? 'in vec3 vFire;' : ''} out vec4 outColor;
      void main() { if (openAt(vShip, 0.5) < 1.0) discard; outColor = vec4(vLight + 0.004, 1.0); ${HULLS ? INSIDE_ENGINE : ''} }`,
  });
}

/** The wall of an engine's chamber has cooling ribs along it, and its floor is a plate of small flames. */
const INSIDE_ENGINE = `if (vFire.z > 0.5) {
  float turn1 = abs(fract(vFire.x * 48.0) - 0.5), wide1 = fwidth(vFire.x * 48.0), isFloor = step(vFire.y, -1.29);
  float rib1 = mix(0.55 + 0.9 * smoothstep(0.12, 0.30, turn1), 1.0, smoothstep(0.35, 0.9, wide1));
  float jets1 = mix(0.55 + 0.9 * smoothstep(0.40, 0.12, turn1), 1.0, smoothstep(0.35, 0.9, wide1));
  outColor.rgb *= mix(rib1, jets1, isFloor);
}`;
function shadow(uniforms: Wound, rim: boolean): MeshDepthMaterial {
  const m = new MeshDepthMaterial({ side: DoubleSide });
  m.customProgramCacheKey = () => `wound shadow ${rim}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX(rim)}`)
      .replace(
        '#include <begin_vertex>',
        'bReady(); vec3 transformed = bTurn * melted(position) + bShift;',
      );
  };
  return m;
}

/**
 * Fills in how far away the whole parts of the hull are, before anything is painted, so that what they hide costs
 * nothing. Paint is dear and a hull has many layers. It has the cut's holes too, and leaves out the hangar.
 */
function firstPass(uniforms: Wound, rim: boolean): ShaderMaterial {
  return new ShaderMaterial({
    ...{ glslVersion: GLSL3, uniforms: { ...uniforms, uCold: COLD }, colorWrite: false },
    ...{ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 },
    vertexShader: `${VERTEX(rim).replaceAll('attribute', 'in')} out vec3 vShip; out float vLoose; ${PROPOSED.space ? 'out float vPiece;' : ''}
      void main() { bReady(); vShip = position; vLoose = bLoose; ${PROPOSED.space ? PIECE : ''} gl_Position = projectionMatrix * modelViewMatrix * vec4(bTurn * melted(position) + bShift, 1.0); }`,
    fragmentShader: `${OPEN(rim).replaceAll('varying', 'in')} in vec3 vShip; uniform vec2 uCold;
      ${SMOOTH}
      float pf(vec3 p) { return pn3(p) * 0.5 + pn3(p * 2.1 + 3.0) * 0.25 + pn3(p * 4.3 + 7.0) * 0.13 + pn3(p * 8.9 + 1.0) * 0.12; }
      void main() {
        if (vLoose > 0.5) discard;
        if (vShip.x < -4.6 && vShip.z > -1.0 && vShip.z < 8.0) discard;
        ${PROPOSED.space ? `if (uBreak.w > 0.5 ? uT > uBreak.w && vPiece - 100.0 < 0.9 : uT > ${n(WHEN.breakAft)} && fromEnd7(vShip.z, vPiece) < ${n(DEEPEST)}) discard;` : ''}
        // The same holes as in the paint, a little wider, so that nothing behind an edge goes missing.
        float u = dot(vShip - ${vec(CUT.from)}, ${vec(CUT_RUN)}), off = abs(dot(vShip - ${vec(CUT.from)}, ${vec(CUT_FACE)}));
        if (u < -0.12 || u > 1.12 || off > ${rim ? '3.4' : '2.0'}) return;
        float gCut = openAt(vShip, pf(vShip * 2.6)), gTorn = 9.0;
        ${rim ? SIDE : ''}
        gTorn = min(gTorn, 0.62 * gCut);
        ${rim ? TEARS : ''}
        if (gTorn < ${n(TUNING.margin)}) discard;
      }`,
  });
}

/** Decks, beams and pipes inside, which show where the ship breaks. */
const ROOMS = (rim: boolean) => [
  { x: 0, y: 0, w: rim ? TUNING.inside.rooms : 0.98, h: 0.8, from: -8.6, to: 6.2 },
];
export function guts(rim: boolean): Group {
  const rng = makeRng(derive(0, 'attack-guts'));
  const fit = makeRng(derive(0, 'attack-rooms-inside'));
  const f = new Faces(false);
  const up = new Vector3(0, 1, 0);
  const hulls = [
    { x: 0, y: 0, w: 1.5, h: 1.05, at: [-5.6, 7.4] },
    { x: -4.35, y: -0.55, w: 1.45, h: 0.95, at: [7.4] },
    { x: 3.9, y: -0.2, w: 0.85, h: 0.65, at: [7.4] },
  ];
  for (const { x, y, w, h, at } of hulls)
    for (const z of at) {
      for (let i = 0; i < 70; i++) {
        const back = rng.range(-1.6, 1.6);
        const [px, py] = [x + rng.range(-w, w), y + rng.range(-h, h) * 0.95];
        const long = rng.range(0.4, 1.7);
        const from = new Vector3(px, py, z + back - long / 2);
        const to = from.clone().add(new Vector3(rng.normal() * 0.12, rng.normal() * 0.12, long));
        strut(from, to, rng.range(0.018, 0.06), f, rng.range(0.3, 1));
      }
      // Decks end in ragged edges.
      for (let d = 0; d < 5; d++)
        for (let k = 0; k < 9; k++) {
          const py = y - h + ((d + 0.5) / 5) * 2 * h;
          const wide = w * (0.98 - 0.3 * Math.abs((py - y) / h));
          const [x0, x1] = [x - wide + (k / 9) * 2 * wide, x - wide + ((k + 0.94) / 9) * 2 * wide];
          for (const s of [-1, 1]) {
            const [z0, z1] = [z + s * rng.range(0.05, 0.9), z + s * 2.2];
            const q = [
              new Vector3(x0, py, z0),
              new Vector3(x1, py, z0 + rng.range(-0.15, 0.15)),
              new Vector3(x1, py, z1),
              new Vector3(x0, py, z1),
            ];
            f.slab(q, up, 0.05, 0.01, rng.range(0.4, 0.9));
          }
        }
    }
  const lamps: { at: Vector3; w: number }[] = [];
  // All along the cut: floors, walls between rooms, and a lamp in most rooms. The beam slices them with the hull.
  for (const { x, y, w, h, from, to } of ROOMS(rim)) {
    const [floors, long] = [4, 0.62];
    for (let z = from; z < to; z += long)
      for (let d = 0; d < floors; d++) {
        const py = y - h + ((d + 0.5) / floors) * 2 * h;
        const half = w * (1 - 0.28 * Math.abs((py - y) / h));
        const tall = (2 * h) / floors;
        const flat = (x0: number, x1: number) => [
          new Vector3(x0, py, z),
          new Vector3(x1, py, z),
          new Vector3(x1, py, z + long * 0.985),
          new Vector3(x0, py, z + long * 0.985),
        ];
        f.slab(flat(x - half, x + half), up, 0.03, 0.006, rng.range(0.5, 1));
        if (d === floors - 1) continue;
        // What is in the rooms: lockers and bunks, pipes under the ceiling, and beams that hang loose at the cut.
        const box = (px: number, w: number, high: number, at: number, l: number) =>
          f.slab(
            [
              new Vector3(px - w / 2, py + 0.03, at),
              new Vector3(px + w / 2, py + 0.03, at),
              new Vector3(px + w / 2, py + 0.03, at + l),
              new Vector3(px - w / 2, py + 0.03, at + l),
            ],
            ...([up, high, 0.008, fit.range(0.35, 1.25)] as const),
          );
        for (let i = fit.int(3, 7); i > 0; i--)
          box(
            x + fit.range(-half, half) * 0.9,
            fit.range(0.05, 0.2),
            fit.range(0.05, 0.25),
            z + fit.range(0.05, long * 0.6),
            fit.range(0.06, 0.24),
          );
        for (let i = 0; i < 4; i++) {
          const px = x + half * (-0.8 + i * 0.53) + fit.normal() * 0.04;
          const [a, b] = [z, z + long].map((q) => new Vector3(px, py + tall * 0.9, q));
          strut(a!, b!, fit.range(0.014, 0.03), f, fit.range(0.4, 1.1));
        }
        if (fit.float() < 0.7) {
          const a = new Vector3(x + fit.range(-0.4, 0.4), py + tall, z + fit.range(0, long));
          const hang = new Vector3(
            fit.normal() * 0.16,
            -tall * fit.range(0.3, 1),
            fit.normal() * 0.2,
          );
          strut(a, a.clone().add(hang), fit.range(0.012, 0.03), f, fit.range(0.4, 0.9));
        }
        const wall = (x0: number, x1: number, z0: number, z1: number) =>
          f.slab(
            [
              new Vector3(x0, py, z0),
              new Vector3(x1, py, z0),
              new Vector3(x1, py + tall, z1),
              new Vector3(x0, py + tall, z1),
            ],
            new Vector3(0, 0, 1),
            0.025,
            0.004,
            rng.range(0.45, 1),
          );
        wall(x - half, x + half * rng.range(-0.1, 1), z, z);
        for (const s of [-0.55, 0, 0.55])
          if (rng.float() < 0.7)
            lamps.push({ at: new Vector3(x + s * half, py + tall * 0.86, z + long / 2), w: 0.16 });
      }
  }
  const m = plating({ color: '#6a6660', cell: 0.35, wear: 0.8, metal: 0.6 });
  m.vertexColors = true;
  const inside = new Group();
  inside.add(new Mesh(f.done(), m));
  for (const [k, warm] of [new Color(3.4, 2.5, 1.5), new Color(1.5, 2.3, 3.2)].entries()) {
    const own = lamps.filter((_, i) => (i % 5 === 0) === (k === 1));
    const mesh = new InstancedMesh(
      new BoxGeometry(1, 1, 1),
      new MeshBasicMaterial({ color: warm }),
      own.length,
    );
    const one = new Matrix4();
    own.forEach(({ at, w }, i) => {
      mesh.setMatrixAt(i, one.makeScale(w, 0.014, w * 1.3).setPosition(at));
    });
    inside.add(mesh);
  }
  return inside;
}

/** Plates near the cut are made of many small faces, so that they can run. */
export const meltable =
  (rim: boolean) =>
  ([x, y, z]: readonly [number, number, number], reach: number): number | null => {
    const p = new Vector3(x, y, z).sub(CUT.from);
    const [off, u] = [Math.abs(p.dot(CUT_FACE)), p.dot(CUT_RUN)];
    const gap = Math.min(...BREAKS.map((at) => Math.abs(z - at)));
    const torn = gap - reach < TUNING.melt.drawn ? TUNING.melt.coarse : null;
    if (u < -0.08 || u > 1.08 || off - reach > (rim ? TUNING.melt.plates.reach : TUNING.melt.near))
      return torn;
    if (rim && off - reach > 0.75) return Math.min(torn ?? 1, TUNING.melt.plates.edge);
    return Math.min(torn ?? 1, TUNING.melt.edge * (1 + 2 * Math.max(0, off - 0.5)));
  };

function parts(g: BufferGeometry): void {
  const bit = g.getAttribute('aBit');
  const piece = new Float32Array(bit.count);
  for (let i = 0; i < bit.count; i++)
    piece[i] = pieceOf(bit.getX(i), bit.getY(i), bit.getZ(i), bit.getW(i) % 1);
  g.setAttribute('aPiece', new Float32BufferAttribute(piece, 1));
}

export interface HomeShip {
  group: Group;
  uniforms: Wound;
  triangles: number;
  update(t: number): void;
}
/** The round rims of the bays, which go wherever their plates go. A plate that flies off has none. */
function partedRims(steel: BufferGeometry[], uniforms: Wound): Mesh {
  const m = new MeshStandardMaterial({ color: '#141312', metalness: 0.4, roughness: 0.8 });
  m.customProgramCacheKey = () => 'parted rims';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uCold: COLD });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${VERTEX(false)}\nvarying vec3 vShip; varying float vPiece;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        'bReady(); vShip = position; vPiece = aPiece; vec3 objectNormal = bTurn * normalize(normal);',
      )
      .replace(
        '#include <begin_vertex>',
        `float grown7 = bLoose > 0.5 ? 0.0 : smoothstep(0.5, 1.4, broke7(position, aPiece));
        vec3 transformed = grown7 <= 0.0 ? vec3(0.0) : bTurn * (melted(position) + normal * grown7) + bShift;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform highp sampler3D tGrain; uniform float uT; varying vec3 vShip; varying float vPiece;\n${PARTED}\n${HEAT7}\n${MOLTEN}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float t7 = 1.1 * heat7(0.0, broke7(vShip, vPiece), vShip);
        outgoingLight = tempered(min(outgoingLight, vec3(0.8)), t7) + molten(t7, abs(dot(normal, normalize(vViewPosition))));
        #include <opaque_fragment>`,
      );
  };
  const mesh = new Mesh(brims(steel, uniforms.tGrain.value.image.data as Uint8Array), m);
  mesh.frustumCulled = false;
  return mesh;
}
function oneShip(rim: boolean): HomeShip {
  const uniforms: Wound = {
    uT: { value: 0 },
    uPieces: { value: PIECES.map(() => new Matrix4()) },
    uBreak: { value: new Vector4() },
    uShard: { value: cells.map(({ at, weight }) => new Vector4(at.x, at.y, at.z, weight)) },
    uShardPose: { value: cells.map(() => new Matrix4()) },
    tGrain: { value: grain() },
  };
  // In the fight they turn and fire, and come from fight.ts.
  const whole = warship('home', [], 1, !PROPOSED.fight);
  whole.add(guts(rim));
  if (FLOODS) whole.add(floodLamps());
  const group = new Group();
  const cast = shadow(uniforms, rim);
  let triangles = 0;
  const steel: BufferGeometry[] = [];
  const first = firstPass(uniforms, rim);
  // The hangar's hall is made without plating, so it could not be cut. It gets some, and keeps its warm light.
  const hall = plating({ color: '#ffffff', cell: 0.55, rough: 0.6, metal: 0.1, wear: 0.8 });
  hall.emissive.set('#ffdcae');
  hall.vertexColors = true;
  hallLight(hall);
  for (const { geometry, material: own, isLight } of weld(whole, true, meltable(rim))) {
    parts(geometry);
    if (!isLight) steel.push(geometry);
    const isHall = !isLight && (own as MeshStandardMaterial).emissiveIntensity !== 1;
    const material = isHall ? hall : own;
    triangles += geometry.getAttribute('position').count / 3;
    if (!isLight) breakable(material as MeshStandardMaterial, uniforms, rim);
    const mesh = new Mesh(geometry, isLight ? lamps(uniforms, rim) : material);
    mesh.customDepthMaterial = cast;
    mesh.castShadow = mesh.receiveShadow = !isLight;
    mesh.frustumCulled = false;
    group.add(mesh);
    if (isLight) continue;
    const before = new Mesh(geometry, first);
    before.frustumCulled = false;
    before.renderOrder = -1;
    group.add(before);
  }
  const melts: Object3D[] = [moltenMetal(uniforms)];
  if (rim) melts.push(meltedLips(steel, uniforms, TUNING.pours.wide));
  group.add(...melts);
  const rims = PROPOSED.space && !rim ? partedRims(steel, uniforms) : null;
  if (rims) group.add(rims);
  return {
    ...{ group, uniforms, triangles },
    update(t) {
      uniforms.uT.value = t;
      const { since } = APART;
      if (since === null)
        uniforms.uBreak.value.set(WHEN.breakFore, WHEN.breakAft, WHEN.breakAft, 0);
      else {
        uniforms.uBreak.value.set(NEVER, NEVER, NEVER, t - since);
        cells.forEach((c, i) => {
          cellPose(c, since, uniforms.uShardPose.value[i]!);
        });
      }
      for (const m of melts)
        m.visible = (since ?? 0) <= 0 && (m !== melts[0] || COLD.value.x < 0.5);
      if (rims) rims.visible = t > WHEN.breakAft;
      const isLit =
        since !== null
          ? since < -TUNING.sheds.dark
          : t < WHEN.breakAft + 0.4 || (t < WHEN.breakAft + 1.5 && Math.sin(t * 47) > 0.2);
      // Its white paint has burnt like the rest.
      if (PROPOSED.space) hall.color.setScalar(t > WHEN.blast ? TUNING.hallBurnt : 1);
      hall.emissiveIntensity = isLit ? TUNING.hallLit : 0.02;
      uniforms.uPieces.value.forEach((m, i) => {
        if (since === null) piecePose(i, t, m);
        else shipPose(t, m);
      });
    },
  };
}

/**
 * The ship, twice: as it is in most of the film, and with the cut seen from above (shot 35), where its edge melts to a
 * thick rim, plates beside it are bent, and the rooms below are open. Only one of them is there at a time.
 */
export function breakableShip(): HomeShip {
  const plain = oneShip(false);
  const rim = oneShip(true);
  const group = new Group().add(plain.group, rim.group);
  return {
    ...{ group, uniforms: plain.uniforms, triangles: Math.max(plain.triangles, rim.triangles) },
    update(t) {
      const isRim = hasRim(t) || COLD.value.x > 0.5;
      plain.update(t);
      if (isRim) rim.update(t);
      plain.group.visible = !isRim;
      rim.group.visible = isRim;
    },
  };
}

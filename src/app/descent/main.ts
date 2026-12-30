import '@/ui/fonts';
import '@/ui/tokens.css';
import './descent.css';
import { defaultQuality } from '@/render/core/quality';
import { OwnTiles, openVoyage, type Planetary, sunOf, type TileSource } from '@/render/voyage';
import { makeRay } from '@/render/voyage/ray';
import { ground, voyage } from '@/sim';
import { HelperTiles } from '../voyage/tiles';
import { PLANET, storySystem } from './world';

/** One unbroken flight in Taren's ship: from orbit, through the air and the clouds, to just over the ground. */

const TUNING = {
  step: 1 / 120,
  longestFrame: 0.25,
  start: { height: 400_000, place: [0, 0] as [number, number] },
  camera: { fov: 78, distance: 330, height: 62, angle: -5, stiffness: 0.55 },
};

const query = new URLSearchParams(location.search);
const isStepped = query.has('step');
const byId = (id: string) => document.getElementById(id)!;
const host = byId('view');
const canvas = document.createElement('canvas');
host.append(canvas);

voyage.SYSTEMS.splice(0, voyage.SYSTEMS.length, storySystem(Number(query.get('seed')) || undefined));
const planet = voyage.findBody(PLANET).body;
const { files: _, paint, ...rest } = ground.groundFor(planet)!;
const planetary: Planetary[] = [
  { body: PLANET, paint, sun: sunOf(planet), spec: { ...rest, maps: [] } },
];
const own = new ground.Ground(planetary[0]!.spec);
const grounds: voyage.Grounds = (id) => (id === PLANET ? own : undefined);

const { game, view } = await openVoyage(canvas, defaultQuality('high'), undefined, makeRay);
let tiles: TileSource = new OwnTiles(planetary, isStepped ? 1000 : 1);
if (!isStepped)
  tiles = new HelperTiles(planetary, () => {
    tiles = new OwnTiles(planetary);
    view.load({ tiles, maps: {}, grounds });
  });
view.load({ tiles, maps: {}, grounds });
view.setCameraValues(TUNING.camera);
const resize = () =>
  game.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), devicePixelRatio || 1);
addEventListener('resize', resize);
resize();

let state = voyage.createVoyage(PLANET, grounds, TUNING.start.height, TUNING.start.place);
let time = 0;

function frame(dt: number): void {
  time += dt;
  const info = { alpha: 1, dt, time };
  view.update(state, info, PLANET);
  game.render(info);
}

Object.assign(window, {
  descent: {
    view,
    game,
    planet,
    frame,
    voyage,
    own,
    paint,
    get state() {
      return state;
    },
    /** Puts the ship anywhere: `down` is how many degrees below level it looks, `way` which way round, from north. */
    put(height: number, place: [number, number], down = 0, way = 0) {
      const up = voyage.directionAt(...place);
      const north = voyage.levelAt(up, [0, 1, 0]);
      const east = [
        north[1] * up[2] - north[2] * up[1],
        north[2] * up[0] - north[0] * up[2],
        north[0] * up[1] - north[1] * up[0],
      ];
      const [c, s] = [Math.cos((way * Math.PI) / 180), Math.sin((way * Math.PI) / 180)];
      const toward = north.map((n, i) => n * c + east[i]! * s) as voyage.Vec;
      state = voyage.createVoyage(PLANET, grounds, height, place, toward);
      const lean = Math.tan((down * Math.PI) / 180);
      state.nose = voyage.unitOf(state.nose.map((x, i) => x - lean * state.up[i]!) as voyage.Vec);
      state.up = voyage.levelAt(state.nose, state.up);
      state.v = state.nose.map((x) => x * 100) as voyage.Vec;
      view.jump();
    },
    settle(most = 40) {
      const info = { alpha: 1, dt: 1e-3, time };
      for (let i = 0; i < most; i++) {
        time = info.time += 0.1;
        view.update(state, info, PLANET);
        if (view.status.waiting === 0) break;
      }
      frame(1e-3);
      return view.status.waiting;
    },
  },
});
if (isStepped) frame(0);

import { SRGBColorSpace, Texture } from 'three';
import { type Planetary, sunOf } from '@/render/voyage';
import { GROUND_MAPS } from '@/render/voyage/looks';
import { ground, voyage } from '@/sim';

/**
 * A file of the page, unpacked by the browser itself. It holds its bytes as base64 text, because the host of the page
 * refuses to hand out binary files of a kind that it does not know.
 */
const files = new Map<string, Promise<Uint8Array>>();
/** Each file is fetched once, for the ground of Mars stays when another star is opened. */
function inflated(url: string): Promise<Uint8Array> {
  const known = files.get(url) ?? inflate(url);
  files.set(url, known);
  return known;
}
async function inflate(url: string): Promise<Uint8Array> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const packed = Uint8Array.from(atob((await answer.text()).trim()), (c) => c.charCodeAt(0));
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export interface Loaded {
  planets: Planetary[];
  grounds: voyage.Grounds;
  maps: Record<string, Texture>;
  /** The measured heights, by body. */
  heights: Record<string, readonly ground.HeightMap[]>;
}

/**
 * Everything that the flight will ever fetch, before it starts: the measured heights and the picture of Mars. `tell`
 * hears the share that is there, 0 to 1.
 */
export async function loadGrounds(tell: (share: number) => void): Promise<Loaded> {
  const worlds = voyage.SYSTEMS.flatMap((s) =>
    s.bodies.flatMap((b) => {
      const own = ground.groundFor(b);
      return own ? [[b, own] as const] : [];
    }),
  );
  const urls = Object.values(GROUND_MAPS);
  const whole = worlds.reduce((n, [, w]) => n + w.files.length, urls.length);
  let there = 0;
  const step = <T>(x: T): T => {
    tell(++there / whole);
    return x;
  };
  const planets = await Promise.all(
    worlds.map(async ([body, { files: parts, paint, ...rest }]): Promise<Planetary> => {
      const maps = await Promise.all(
        parts.map(async ({ file, ...head }) =>
          step(ground.unpackHeights(await inflated(`./ground/${file}`), head)),
        ),
      );
      return { body: body.id, paint, spec: { ...rest, maps }, sun: sunOf(body) };
    }),
  );
  const maps: Record<string, Texture> = {};
  await Promise.all(
    urls.map(async (url) => {
      const answer = await fetch(`./${url}`);
      const picture = await createImageBitmap(await answer.blob(), { imageOrientation: 'flipY' });
      const texture = new Texture(picture);
      texture.colorSpace = SRGBColorSpace;
      texture.flipY = false;
      texture.needsUpdate = true;
      maps[url] = step(texture);
    }),
  );
  const own = new Map(planets.map((p) => [p.body, new ground.Ground(p.spec)]));
  const heights = Object.fromEntries(planets.map((p) => [p.body, p.spec.maps]));
  return { planets, maps, heights, grounds: (id) => own.get(id) };
}

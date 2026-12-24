import { RepeatWrapping, SRGBColorSpace, Texture } from 'three/webgpu';
import { type GroundSpec, unpackHeights, WORLD_GROUNDS } from '@/sim/ground';

/** A file of the page. It holds its bytes as base64 text, because the page's host refuses unknown binary files. */
async function inflated(url: string): Promise<Uint8Array> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const packed = Uint8Array.from(atob((await answer.text()).trim()), (c) => c.charCodeAt(0));
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The measured heights of Mars that the flight page has too. */
export async function loadMars(tell: (share: number) => void) {
  const { files, paint, ...rest } = WORLD_GROUNDS.mars!;
  let there = 0;
  const maps = await Promise.all(
    files.map(async ({ file, ...head }) => {
      const map = unpackHeights(await inflated(`./ground/${file}`), head);
      tell(++there / files.length);
      return map;
    }),
  );
  const spec: GroundSpec = { ...rest, maps };
  const picture = await createImageBitmap(await (await fetch('./ground/mars-color.jpg')).blob());
  const colors = new Texture(picture);
  colors.colorSpace = SRGBColorSpace;
  colors.flipY = false;
  colors.wrapS = RepeatWrapping;
  colors.needsUpdate = true;
  return { spec, paint, colors };
}

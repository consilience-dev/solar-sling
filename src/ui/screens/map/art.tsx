import { useLayoutEffect, useRef } from 'preact/hooks';
import type { ArchetypeId, RegionId } from '@/contracts';
import { inSlices } from './slices';
import { markSketch, paperSketch, type Sketch, sceneSketch } from './system-paint';

const TUNING = {
  /** Paintings are made at these sizes in pixels and scaled by the page. */
  mark: 168,
  scene: [420, 232],
  paper: [240, 480],
} as const;

interface Painting {
  canvas: HTMLCanvasElement;
  done: boolean;
  waiting: (() => void)[];
}
interface Task {
  sketch: Sketch;
  image: ImageData;
  row: number;
  finish: () => void;
}

/** Each picture is painted once and then copied. There are few enough to keep them all. */
const paintings = new Map<string, Painting>();
const tasks: Task[] = [];
let busy = false;

/** Paints one row of the first picture in the queue. */
function work(): boolean {
  const task = tasks[0];
  if (task) {
    task.sketch.row(task.row++, task.image.data);
    if (task.row >= task.sketch.height) {
      tasks.shift();
      task.finish();
    }
  }
  busy = tasks.length > 0;
  return busy;
}

function painting(key: string, make: () => Sketch, urgent: boolean): Painting | null {
  const known = paintings.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const sketch = make();
  canvas.width = sketch.width;
  canvas.height = sketch.height;
  const image = ctx.createImageData(sketch.width, sketch.height);
  const entry: Painting = { canvas, done: false, waiting: [] };
  paintings.set(key, entry);
  const finish = () => {
    sketch.finish(image.data);
    ctx.putImageData(image, 0, 0);
    entry.done = true;
    for (const tell of entry.waiting.splice(0)) tell();
  };
  const task = { sketch, image, row: 0, finish };
  if (urgent) tasks.unshift(task);
  else tasks.push(task);
  if (!busy) {
    busy = true;
    inSlices(work);
  }
  return entry;
}

function Painted({
  id,
  make,
  class: name,
  urgent = false,
}: {
  id: string;
  make: () => Sketch;
  class: string;
  urgent?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const art = el && painting(id, make, urgent);
    if (!art) return;
    const show = () => {
      el.width = art.canvas.width;
      el.height = art.canvas.height;
      el.getContext('2d')?.drawImage(art.canvas, 0, 0);
      el.dataset.painted = '';
    };
    if (art.done) return show();
    delete el.dataset.painted;
    art.waiting.push(show);
    return () => {
      art.waiting = art.waiting.filter((w) => w !== show);
    };
  }, [id]);
  return <canvas class={`map-art ${name}`} ref={ref} />;
}

const scene = (id: ArchetypeId, region: RegionId) =>
  [`${id} ${region}`, () => sceneSketch(id, region, ...TUNING.scene)] as const;

/** The small painting of a kind of system on the chart. */
export const SystemMark = ({ id }: { id: ArchetypeId }) => (
  <Painted id={id} make={() => markSketch(id, TUNING.mark)} class="map-mark" />
);

/** The large painting at the top of the menu. */
export function SystemPicture({ id, region }: { id: ArchetypeId; region: RegionId }) {
  const [key, make] = scene(id, region);
  return <Painted id={key} make={make} class="map-picture" urgent />;
}

/** The sheet that the menu is printed on. */
export const Paper = ({ region }: { region: RegionId }) => (
  <Painted
    id={`paper ${region}`}
    make={() => paperSketch(region, ...TUNING.paper)}
    class="map-paper"
    urgent
  />
);

/** Paints a picture ahead of time, so that it is there when its system is picked. */
export function prepare(id: ArchetypeId, region: RegionId): void {
  painting(...scene(id, region), false);
}

import {
  CanvasTexture,
  Group,
  LinearFilter,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Texture,
} from 'three';
import { toOverlay } from '../core/overlay';

const TUNING = {
  font: 'italic 800 46px "Exo 2 Variable", "Exo 2", "Arial Black", sans-serif',
  height: 72,
  padding: 20,
  outline: 9,
  /** Height on screen as a share of the screen. */
  size: 0.03,
  capacity: 12,
};

/** A canvas does not wait for a font, so it has to be there before the first sign is drawn. */
export const signFont = (): Promise<unknown> => document.fonts.load(TUNING.font);

/** One-word signs in the world, always the same size on screen. `begin`, `add` any number, `end`. */
export class Labels {
  readonly object = new Group();
  private readonly textures = new Map<string, Texture>();
  private readonly pool: Sprite[] = [];
  private used = 0;

  constructor() {
    for (let i = 0; i < TUNING.capacity; i++) {
      const sprite = new Sprite(
        new SpriteMaterial({ sizeAttenuation: false, depthTest: false, transparent: true }),
      );
      sprite.renderOrder = 12;
      sprite.visible = false;
      this.pool.push(sprite);
      this.object.add(sprite);
    }
    toOverlay(this.object);
  }

  begin(): void {
    this.used = 0;
  }
  end(): void {
    for (let i = this.used; i < this.pool.length; i++) this.pool[i]!.visible = false;
  }

  /** `tanHalf` is tan(fov / 2), which keeps the size the same when the view widens. */
  add(
    text: string,
    color: string,
    x: number,
    y: number,
    z: number,
    tanHalf: number,
    alpha = 1,
    scale = 1,
  ) {
    const sprite = this.pool[this.used];
    if (!sprite || alpha <= 0.01) return;
    this.used++;
    const texture = this.texture(text, color);
    const image = texture.image as { width: number; height: number };
    const h = 2 * tanHalf * TUNING.size * scale;
    sprite.material.map = texture;
    sprite.material.opacity = alpha;
    sprite.position.set(x, y, z);
    sprite.scale.set((h * image.width) / image.height, h, 1);
    // The sign hangs below its anchor.
    sprite.center.set(0.5, 1);
    sprite.visible = true;
  }

  /** Half the width of a sign, in reference pixels (540 from the middle to the top). */
  halfWidth(text: string, color: string): number {
    const image = this.texture(text, color).image as { width: number; height: number };
    return (540 * TUNING.size * image.width) / image.height;
  }

  private texture(text: string, color: string): Texture {
    const key = `${text}|${color}`;
    const known = this.textures.get(key);
    if (known) return known;
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d')!;
    g.font = TUNING.font;
    canvas.width = Math.ceil(g.measureText(text).width) + 2 * TUNING.padding;
    canvas.height = TUNING.height;
    g.font = TUNING.font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = TUNING.outline;
    g.strokeStyle = '#0a0820';
    g.strokeText(text, canvas.width / 2, canvas.height / 2);
    g.fillStyle = color;
    g.fillText(text, canvas.width / 2, canvas.height / 2);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;
    this.textures.set(key, texture);
    return texture;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const s of this.pool) s.material.dispose();
    for (const t of this.textures.values()) t.dispose();
  }
}

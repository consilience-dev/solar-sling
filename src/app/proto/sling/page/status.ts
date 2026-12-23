import type { PadState, Pads } from './pad';

const LIGHTS: ReadonlyArray<[string, (p: PadState) => boolean]> = [
  ['A', (p) => p.a],
  ['B', (p) => p.b],
  ['Y', (p) => p.y],
  ['RT', (p) => p.rt],
  ['Stick', (p) => p.steer !== 0],
];

/** Says whether the page sees a controller: large under a card, small in the corner during play. */
export class PadStatus {
  private readonly root = document.createElement('div');
  private readonly text = document.createElement('span');
  private readonly lights = LIGHTS.map(([name]) => {
    const light = document.createElement('i');
    light.textContent = name;
    return light;
  });

  constructor(mount: HTMLElement) {
    this.root.className = 'pad';
    this.root.append(this.text, ...this.lights);
    mount.append(this.root);
  }

  update({ link, state }: Pads, isLarge: boolean, isMuted: boolean): void {
    const isConnected = link.status === 'connected';
    const text = {
      connected: isLarge && isConnected ? `Controller connected: ${link.name}` : 'Controller',
      none: isLarge ? 'No controller found. Press any button on it.' : 'No controller',
      blocked: isLarge
        ? "This page's frame blocks controllers. Use the keyboard."
        : 'Controller blocked',
    }[link.status];
    // Browsers may want a click or a key before any sound, and a controller is neither to some of them.
    const wanted = isMuted && isConnected ? `${text}. Click once for sound.` : text;
    if (this.text.textContent !== wanted) this.text.textContent = wanted;
    const name = `pad ${link.status}${isLarge ? ' large' : ''}`;
    if (this.root.className !== name) this.root.className = name;
    LIGHTS.forEach(([, isOn], i) => {
      this.lights[i]!.hidden = !isConnected;
      this.lights[i]!.className = isOn(state) ? 'on' : '';
    });
  }
}

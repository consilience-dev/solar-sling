const TUNING = {
  /** Each kind of thing is named this many times. */
  times: 3,
  /** Shares of the picture kept clear at its edges; labels past them do not show. */
  edge: { x: 0.05, top: 0.2, bottom: 0.05 },
  /** Seconds a thing has to stay on the screen to count as named. */
  read: 1.2,
};

export interface Named {
  /** Tells one thing from the next, so each uses up one of the three times. */
  id: string;
  label: string;
  /** Its colour, and what is counted. */
  kind: string;
  /** Shares of the screen from the top left, just above the thing. */
  x: number;
  y: number;
}

/** One word beside a thing in the world, the first three times that kind of thing appears. */
export class Labels {
  private readonly nodes = new Map<string, HTMLElement>();
  private readonly seconds = new Map<string, number>();
  private readonly named = new Map<string, Set<string>>();

  constructor(private readonly mount: HTMLElement) {}

  private mayName(kind: string, id: string): boolean {
    const done = this.named.get(kind);
    return !done || done.has(id) || done.size < TUNING.times;
  }

  update(things: readonly Named[], dt: number, top: number = TUNING.edge.top): void {
    const seen = new Set<string>();
    const shown = new Set<string>();
    for (const { id, label, kind, x, y } of things) {
      const { edge } = TUNING;
      if (x < edge.x || x > 1 - edge.x || y < top || y > 1 - edge.bottom) continue;
      // One word per kind at a time: a belt is one danger, however many rocks it has.
      if (shown.has(kind) || !this.mayName(kind, id)) continue;
      shown.add(kind);
      seen.add(id);
      const time = (this.seconds.get(id) ?? 0) + dt;
      this.seconds.set(id, time);
      if (time > TUNING.read) {
        const done = this.named.get(kind) ?? new Set();
        this.named.set(kind, done.add(id));
      }
      let node = this.nodes.get(id);
      if (!node) {
        node = document.createElement('span');
        node.className = `label ${kind}`;
        node.textContent = label;
        this.mount.append(node);
        this.nodes.set(id, node);
      }
      node.style.left = `${(x * 100).toFixed(2)}%`;
      node.style.top = `${(y * 100).toFixed(2)}%`;
    }
    for (const [id, node] of this.nodes) {
      if (seen.has(id)) continue;
      node.remove();
      this.nodes.delete(id);
    }
  }

  clear(): void {
    for (const node of this.nodes.values()) node.remove();
    this.nodes.clear();
    this.seconds.clear();
  }
}

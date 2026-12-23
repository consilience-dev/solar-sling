const TUNING = {
  /** Shares of the picture kept clear at its edges; labels past them do not show. */
  edge: { x: 0.03, top: 0.2, bottom: 0.03 },
};

export interface Named {
  id: string;
  label: string;
  /** Its colour. */
  kind: string;
  /** Shares of the screen from the top left, just above the thing. */
  x: number;
  y: number;
}

/** One word beside each thing in the world. */
export class Labels {
  private readonly nodes = new Map<string, HTMLElement>();

  constructor(private readonly mount: HTMLElement) {}

  update(things: readonly Named[], top: number = TUNING.edge.top): void {
    const seen = new Set<string>();
    for (const { id, label, kind, x, y } of things) {
      const { edge } = TUNING;
      if (x < edge.x || x > 1 - edge.x || y < top || y > 1 - edge.bottom) continue;
      seen.add(id);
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
  }
}

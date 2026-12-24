/** Which course the player is on, and which one is on its way. Knows no picture and no ship. */

interface Way {
  /** Whether a course can be opened at once. */
  isHere(course: number): boolean;
  /** Brings what a course needs. It rejects when that does not arrive. */
  fetch(course: number): Promise<void>;
  /** Begin on it. */
  open(course: number): void;
  /** It did not come, and the course from before is still there. */
  failed(): void;
}

export class CoursePicker {
  /** The course that was picked last, whether or not it is here. The next one counts from it. */
  wanted: number;
  /** Goes up with every pick, so that a course that comes late is known to be no longer wanted. */
  private picks = 0;
  isWaiting = false;

  constructor(
    /** The course that is open. */
    private current: number,
    private readonly way: Way,
  ) {
    this.wanted = current;
  }

  /** Opens a course now if it is here, and otherwise as soon as it has come, unless another is picked by then. */
  pick(course: number): void {
    const pick = ++this.picks;
    this.wanted = course;
    this.isWaiting = !this.way.isHere(course);
    if (!this.isWaiting) {
      this.open(course);
      return;
    }
    const arrive = (hasCome: boolean): void => {
      if (pick !== this.picks) return;
      this.isWaiting = false;
      if (hasCome) this.open(course);
      else {
        this.wanted = this.current;
        this.way.failed();
      }
    };
    this.way.fetch(course).then(
      () => arrive(true),
      () => arrive(false),
    );
  }

  private open(course: number): void {
    this.current = course;
    this.way.open(course);
  }
}

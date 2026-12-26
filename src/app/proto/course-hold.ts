/**
 * The D-pad in the middle of a flight: a press shows which course it leads to, and only holding it goes there, since a
 * thumb that slips off a stick must not end a flight. Knows nothing of the page.
 */

const TUNING = {
  /** Held for so long it goes there, s. */
  hold: 0.5,
  /** After a shorter press the name stays up so long, s. */
  stays: 1.2,
};

export class CourseHold {
  private button = -1;
  private course = 0;
  private held = 0;
  private left = 0;
  /** What to tell the player, or null. */
  line: string | null = null;

  /** A button has just gone down that leads to a course. */
  press(button: number, course: number, line: string): void {
    this.button = button;
    this.course = course;
    this.line = line;
    this.held = 0;
    this.left = TUNING.stays;
  }

  drop(): void {
    this.button = -1;
    this.line = null;
  }

  /** The course to go to, once, when the button has been held for long enough. */
  update(isHeld: (button: number) => boolean, dt: number): number | null {
    if (this.line === null) return null;
    if (this.button >= 0 && isHeld(this.button)) {
      this.held += dt;
      if (this.held < TUNING.hold) return null;
      this.drop();
      return this.course;
    }
    // Let go too early. Only another press begins again.
    this.button = -1;
    this.left -= dt;
    if (this.left <= 0) this.line = null;
    return null;
  }
}

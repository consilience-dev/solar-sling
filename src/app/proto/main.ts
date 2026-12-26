import '@/ui/fonts';
import './proto.css';
import type { GrooveSign } from '@/render/momentum/groove-sign';
import { ghosts, map, momentum } from '@/sim';
import { isStarAhead, type RingAim } from '@/sim/map';
import type { ResultData } from '@/ui/race';
import { padCode } from '../controls/bindings';
import {
  aim,
  Controls,
  type Device,
  type Engine,
  type Held,
  noHands,
  nothingHeld,
} from '../controls/input';
import {
  type Flight,
  fitTuning,
  gasRound,
  gaugesOf,
  HULL,
  hasBoosts,
  isFreeFlight,
  isHeldByGas,
  isPastEdge,
  isTooFast,
  keepFresh,
  lightShareOf,
  ringsOf,
  roomOf,
  sideOfGate,
  slingOffer,
  spentOf,
  swingsToward,
  toModel,
} from './adapter';
import { Ahead, isOnWay } from './approach';
import { Coach, Drills } from './coach';
import { COURSE_BUTTONS, type Command, commandsFor, HAS_SHIPS, SHAKES } from './commands';
import { copyState } from './copy';
import { CourseHold } from './course-hold';
import { CoursePicker } from './course-picker';
import {
  BOWL_AT,
  buildCourse,
  CORNER_AT,
  chooseCourse,
  courseBefore,
  courseTitle,
  FIRST_RINGS,
  FLANK_AT,
  FREE_FLIGHT,
  FURNACE_AT,
  fetchCourse,
  GLIDE_AT,
  HAIRPIN_AT,
  isFetched,
  LADDER,
  LESSONS_AT,
  LIGHTHOUSE_AT,
  nextCourse,
  otherSystem,
  PAIR_AT,
  ROW,
  tipOf,
} from './courses';
import { arrivalSeconds, crossingAhead, crossingSeconds, lightYearsFor } from './crossing';
import { FlingMeter, throwAhead, withTrueGas } from './fling';
import { GhostRace, type RivalLine } from './ghost-race';
import { GhostWatch } from './ghost-watch';
import { type Bounce, bounceOf, climbOf, grooveLine, grooveOf } from './groove';
import { Hints } from './hints';
import { Hud, type Readout } from './hud';
import { flyLesson, LessonDesk } from './lessons';
import { GATE, RingLock } from './lock';
import { HeldAhead, holdOf, loopOf } from './loop';
import { resultData, type Split } from './race-result';
import { openRealView } from './real-view';
import { type FlightReport, uncounted } from './results';
import { flyRow, type RowMove } from './row';
import { SketchView } from './sketch-view';
import { Sound } from './sound';
import { TryShips } from './try-ships';
import {
  applySettings,
  cameraValues,
  loadSettings,
  type Settings,
  saveSettings,
  sliderValues,
  turningFor,
} from './tune';
import type { FlightView, Gauges } from './view';

const TUNING = {
  /** The model's tick, real seconds. */
  step: 1 / 120,
  /** A frame longer than this is not caught up on, so a stall cannot fling the ship ahead, s. */
  longestFrame: 0.1,
  /** Rapidity at the start: 66% of light speed. */
  entryW: 0.8,
  /**
   * A full tank, unlike the model's own start: somebody who leans on thrust for the whole flight and takes
   * the wisps on the way should still have control at the last ring.
   */
  model: { startFuel: 100 } satisfies Partial<momentum.FlightTuning>,
  firstSeed: LIGHTHOUSE_AT,
  /** Seconds to read why the ship is being carried back, in the middle of flying. */
  edgeToast: 4,
  /** Why a press did nothing, s. */
  refusal: 1.8,
  /** What the gas does, on entering it, s. */
  gasToast: 3,
  /** s */
  failedToast: 6,
  backToast: 2,
  chargeToast: 6,
  /** The way to a surface is flown ahead once in so many frames. */
  landingEvery: 3,
  /** And why a line has parted, s. The pilot lines up with the gate in the next second. */
  partedToast: 1,
  flungToast: 3,
  /** A race that takes so many times its par has gone wrong: the page says how to start over. */
  lostAfterPars: 2,
  /** In a small window the text of the moves folds away after so long in flight, s. */
  readDrills: 6,
  /** Seconds a card ignores the controller, so that a last dodge does not skip the results. */
  cardGuard: 0.7,
  /** Stick travel that counts as a press in the delay check. */
  push: 0.3,
  /** Seconds the end of a flight is left on screen before the card comes up. */
  cardDelay: 0.6,
  /** On the row the next try begins by itself, so long after the end of this one, s. */
  rowAgain: 1.2,
  /** Frames at the start of a flight that the frame-time figures leave out. */
  warmFrames: 30,
  /**
   * The gravity drive is built and stays swappable, but PG asked to try Rocket League pointing first
   * (10:27 UTC). It is offered only when the page's address ends in one of these.
   */
  bothEngines: ['engines', 'manual'],
  /** With this ending to its address the page draws the plain sketch, as it does where WebGL is missing. */
  sketch: 'sketch',
  /** With this one it has no loop of its own: a check steps the clock and looks at single frames. */
  manual: 'manual',
  /**
   * PG wants the race first and the lessons kept ready (24 December, 06:51 UTC). With this ending to its address the page
   * starts with the first lesson and shows the way to the others. Without it nothing leads to them.
   */
  lessons: 'lessons',
  /** The end of the sling's grip is told so long before, s. */
  gripTold: 1.2,
  /** With one of these endings to its address the page starts with that course. */
  courses: {
    rings: FIRST_RINGS,
    corner: CORNER_AT,
    glide: GLIDE_AT,
    flank: FLANK_AT,
    hairpin: HAIRPIN_AT,
    /** Two stars that go round each other. */
    pair: PAIR_AT,
    /** The true catch, in the bowl of a fed star. */
    bowl: BOWL_AT,
    furnace: FURNACE_AT,
  } as Readonly<Record<string, number>>,
};

const ENGINE_TOAST: Record<Engine, string> = {
  rocket: 'Rocket League pointing: turn the nose, thrust pushes along it',
  drive: 'Gravity drive: hold a way to push there, thrust pushes ahead',
};

const SKIM_TOAST = 'Belly skim. Dodge is back';
const BREAK_TOAST = 'Rock broken. The dodge is back, and there is fuel in it';
const PARTED_TOAST = 'The line parted: too fast to hold';
const SLING_TOASTS = {
  dry: 'Tank empty. The line let go',
  none: 'Tank empty. The sling holds only when you are slow',
  star: 'A star is in the way of the line. Point the nose to the other side',
  slow: 'Too slow for the sling. It turns speed, and there is none',
  thin: 'No gas here for the sling to grip',
};
/** On the test page with a star to hold. */
const STAR_TOASTS = {
  dry: 'Charge used up. The star let go',
  parted: 'Too far from the star to hold it',
  pole: 'Too near the pole of the star to hold it',
  high: 'Off the ring. The star let go',
  rim: 'Too near the rim. The star let go',
};
const NEAR_TOAST = 'Close. Pass a rock belly first and the dodge comes back';
const LANDING_TOAST = 'Come down slower than 40, belly first, to glide';
const LET_GO_TOAST = 'Let go of the trigger. Out here nothing slows you down';
const CHARGE_TOAST = 'Fly close to the star to charge. Then the gate opens';
const NO_COURSE = 'Could not load that course. Check the connection and try again';
const FREE_TOAST = 'The gas is the safe way. Turn the nose out of it and burn to fly free';
const HELD_TOAST = 'The gas holds you. Point the nose across it to get out';
const GUIDE_TIP =
  'You know the safe way now, so its arrows are gone. There are faster ones. Sliders bring the arrows back.';
const GLIDE_TOAST = 'Glide. Keep the belly toward the hull';
const BOUNCE_TOAST = 'Bounce. Come down on the hull more softly to glide';
const GAS_TOASTS = {
  mist: 'Mist slows and steadies you, and fills the tank',
  dust: 'Ring dust. It slows and steadies the ship, and fills the tank',
  stream: 'Stream. It carries you along',
  top: 'The whirlpool. Its top can be flown, its glowing middle stops a ship',
};
const MIRE_TOAST = 'Thick gas stops the ship. Nose to the open side, and burn your way out';
const EMPTY_TOAST = 'Tank empty. The reactor alone gives a quarter thrust, up to 160';
const EDGE_TOAST = 'Edge of the course. The current carries you back in';

/** While the result is up these choose and press its buttons. */
const RESULT_KEYS: ReadonlySet<string> = new Set([
  ...['Enter', 'NumpadEnter', 'Space'],
  ...['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
]);
/** And these while another flight is watched. */
const WATCH_KEYS: ReadonlySet<string> = new Set(['Space', 'ArrowLeft', 'Escape']);
const NO_KEYS: ReadonlySet<string> = new Set();

/** What the page's address ends in. A check may ask for more than one thing, as in `#manual-pair`. */
const PAGE: string = import.meta.env.VITE_PROTO_PAGE ?? '';
const ENDINGS = (window.location.hash.slice(1) || PAGE).split('-');
const IS_BOWL = ENDINGS.includes('bowl') || ENDINGS.includes('furnace');
// The bowl has the strong line, unless its address asks for another.
const LOOP = loopOf(ENDINGS) ?? (IS_BOWL ? loopOf([...ENDINGS, 'loop']) : null);
const HOLD = holdOf(ENDINGS);
/** Why the star lets go of a ship. */
const LETS_GO = {
  dry: 'Your charge runs out',
  pole: 'You are too near its pole',
  far: 'You are too far out',
  high: 'You are drifting off the ring',
};
/** On the start card of the bowl: what is true there and left out so far. */
const BOWL_LINE =
  'Test page: a star that can truly hold a ship. The hold takes speed, not charge. Two rings of X-rays shine on the star, the collector takes that light too, and the gate asks for more of it than at the Lighthouse. Left out so far: the gas on one circle wearing thin after two or three laps, and a field that is stronger close to the star. No medals or crew times here.';
/** Its light comes from the caps, and they hide behind the limb of the star. */
const CAPS_LINE = 'The gate will still be shut. Go round again, high enough to see a glowing ring';
/** On that of any other test page. SLING is the button. */
const TEST_LINE = [
  'Test page:',
  LOOP &&
    `the sling holds at full speed, and swings you round ${LOOP.slingLong ? 'wide, on a longer line' : 'in half a second'}.`,
  LOOP?.slingFling &&
    'Where green arrows run past a green swirl, the gas there comes at you: throw onto it, and it flings you past 600.',
  HOLD &&
    `${LOOP ? 'Beside' : 'beside'} the star, hold SLING and it takes hold of the star itself.`,
  'No medals or crew times here.',
]
  .filter(Boolean)
  .join(' ');
const HAS_LESSONS = ENDINGS.includes(TUNING.lessons);
/** Designs of the gate that are not in the game yet, to be tried: `#bladegate` and `#ringgate`. */
const NEW_GATE = ENDINGS.includes('bladegate')
  ? 'iris'
  : ENDINGS.includes('ringgate')
    ? 'rings'
    : null;
/** The course that the page opens with. */
const FIRST_SEED = HAS_LESSONS
  ? LESSONS_AT
  : (ENDINGS.map((ending) => TUNING.courses[ending]).find((seed) => seed !== undefined) ??
    TUNING.firstSeed);

const share = (w: number): number => Math.tanh(w);

const chargeOf = (s: Readonly<Flight>): Readout['charge'] =>
  ghosts.isSystem(s.leg)
    ? {
        ...{ level: s.charge / map.asksOf(s.leg), light: s.light / map.asksOf(s.leg) },
        ...{ isFolded: s.folded > 0, takes: (s.hold?.cost ?? 0) / map.asksOf(s.leg) },
      }
    : null;

const aheadOf = ({ charge, light, leg }: Readonly<Flight>) => {
  const asks = map.asksOf(leg);
  return crossingAhead({ charge: charge / asks, light: light / asks }, lightYearsFor(asks));
};

/** The numbers of a flight for the display. */
const readout = (s: Readonly<Flight>, crossing: Readout['crossing']): Readout => ({
  crossing,
  lightShare: lightShareOf(s),
  hull: s.hull,
  hullOf: s.leg.isSafe ? 0 : HULL,
  hits: s.hits,
  charge: chargeOf(s),
  ...ringsOf(s),
  ownSpeed: Math.hypot(s.vx, s.vy, s.vz),
  seconds: momentum.clockOf(s),
  added: s.penalty,
  isDry: s.isDry,
  fuel: s.fuel / s.tuning.maxFuel,
});

class Page {
  private readonly controls: Controls<Command>;
  private readonly hud: Hud;
  /** The picture of a course is being built, and of which one so far. */
  private isDrawing = false;
  private pictures = 0;
  /** Seconds since the last frame that was drawn. */
  private undrawn = 0;
  /** How many of the waiting events the sound has had. */
  private heard = 0;
  private readonly sound = new Sound();
  private readonly coach = new Coach();
  private readonly bothEngines = TUNING.bothEngines.some((e) => ENDINGS.includes(e));
  private readonly tuning: momentum.FlightTuning = { ...momentum.FLIGHT_TUNING, ...TUNING.model };
  /** A test pilot that flies in place of the hands, for checks and pictures. */
  private pilot: momentum.Pilot | null = null;
  private seed = FIRST_SEED;
  /** Seconds for which the page still says that a course did not come. */
  private failedFor = 0;
  private flight: Flight;
  private readonly prev: Flight;
  private readonly lock: RingLock;
  private readonly held: Held = nothingHeld();
  private readonly hands = noHands();
  private readonly gauges: Gauges = { fuel: 1, boosts: 0 };
  private readonly events: momentum.FlightEvent[] = [];
  private carry = 0;
  private flying = false;
  /** The page lost the keyboard in mid-flight; the flight waits for a key or a click. */
  private paused = false;
  private endedFor = 0;
  private cardSince = Number.NEGATIVE_INFINITY;
  /** What the turning was last set for. */
  private device: Device = 'keys';
  private padTicks = 0;
  private ticks = 0;
  /** Frames since the last look at a surface ahead, and whether there was one. */
  private readonly landing = { frames: 0, isAhead: false };
  private readonly ahead = new Ahead();
  /** Where the ship crosses the plane of the next ring with hands off. */
  private aim: RingAim | null = null;
  private hasBegun = false;
  private readonly drills = new Drills();
  private readonly hold = new CourseHold();
  /** The player has been to the lessons in this visit. */
  private isLearning = false;
  private readonly ships: TryShips;
  private readonly lessons = new LessonDesk(
    {
      again: () => this.restart(this.seed),
      next: () => this.restart(this.next()),
      show: () => this.showMove(),
      skip: () => this.stopWatching(),
      open: (number) => this.restart(number),
    },
    HAS_LESSONS,
  );
  /** How the race stood at each ring. */
  private readonly splits: Split[] = [];
  private missed = 0;
  /** This flight has been past the edge, and the player was told what it does. */
  private edgeTold = false;
  /** What a pilot is told near the gate of a system, and which line of that was the last. */
  private readonly hints = new Hints();
  private hinted: string | null = null;
  private lostTold = false;
  /** Seconds flown since free flight or the row was chosen. */
  private drilled = 0;
  /** The rules changed in the middle of this flight. */
  private isPractice = false;
  /** This course is flown with the sling of the test page. */
  private isTest = false;
  private readonly heldAhead = new HeldAhead();
  private readonly fling = new FlingMeter();
  /** A sling has ended, and what the gas did through it is still to be told. */
  private isFlung = false;
  /** How the ship lies to the ring of a fed star. */
  private groove: GrooveSign | null = null;
  /** What the last catch there was like. */
  private bounce: Bounce | null = null;
  /** The other ships, and the best on each course since the page was opened. */
  private readonly race = new GhostRace(TUNING.entryW, TUNING.model);
  /** The course of this flight. */
  private recorder: ghosts.FlightRecorder | null = null;
  /** The flight that ended last, written down. */
  private lastRun: ghosts.GhostRun | null = null;
  /** Another flight that is being watched in place of the player's. */
  private watching: GhostWatch | null = null;
  /** The pilot's flights along the row, once they were asked for. */
  private readonly rows: Partial<Record<RowMove, ghosts.GhostRun | null>> = {};
  /** What came of the flight that ended last, to come back to. */
  private lastResult: ResultData | null = null;
  private showFrames = false;
  private pointing: Record<Engine, number> = { rocket: 0, drive: 0 };
  private frames = 0;
  private frameSum = 0;
  private frameWorst = 0;

  constructor(
    private readonly view: FlightView,
    hudRoot: HTMLElement,
    private settings: Settings,
  ) {
    if (!this.bothEngines) this.settings.engine = 'rocket';
    this.controls = new Controls(commandsFor(settings.againButton));
    this.hud = new Hud(
      hudRoot,
      this.settings,
      {
        start: () => {
          this.controls.release();
          this.begin();
        },
        again: () => this.restart(this.seed),
        next: () => this.restart(this.next()),
        system: (course) => this.restart(course),
        rings: () => this.restart(FIRST_RINGS),
        free: () => this.restart(FREE_FLIGHT),
        learn: () => this.restart(this.lessons.first),
        change: (settings) => this.change(settings),
        listen: (listener) => this.controls.listen(listener),
        ghosts: () => this.race.rivals(),
        toggleGhost: (id) => this.race.toggle(id),
        pasteRun: async (text) => (await this.race.paste(text)).words,
        runCode: () => this.runCode(),
        watch: (id) => this.watch(id),
        row: () => this.restart(ROW),
        watchRow: (move) => this.watchRow(move),
      },
      this.bothEngines,
      this.lessons,
    );
    applySettings(this.settings, this.tuning);
    this.ships = new TryShips(view);
    if (HAS_SHIPS) void this.ships.start();
    void this.tryGate();
    this.setControls();
    this.flight = this.newFlight();
    this.lock = new RingLock(this.flight.leg);
    this.prev = {
      ...this.flight,
      nose: [0, 0, 1],
      up: [0, 1, 0],
      right: [1, 0, 0],
      push: [0, 0, 0],
      keel: [0, 0, 0],
      gas: [0, 0, 0],
    };
    copyState(this.prev, this.flight);
    this.showCamera();
    window.addEventListener('resize', () => this.view.resize());
    // Inside a frame the keyboard goes elsewhere with one click outside it. A ship must not fly on unsteered.
    const pause = (): void => {
      if (this.flying && this.flight.outcome === null) this.paused = true;
    };
    const resume = (): void => {
      this.paused = false;
    };
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pause();
    });
    window.addEventListener('keydown', resume);
    window.addEventListener('keydown', (e) => this.watchKey(e));
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.hud.delay.isOpen) this.hud.closeDelay();
    });
    window.addEventListener('pointerdown', resume);
    this.showStart();
  }

  /** A new flight, and its picture ordered. Until that is built the flight waits. */
  /** The sling of the test page, in a system, whatever the sliders say. */
  private fitSling(): void {
    this.tuning.slingGrip = 0;
    // They are not among the settings of the race, not even at 0.
    for (const name of ['starField', 'starPrice', 'starAmps', 'starSlide', 'slingLong'] as const)
      delete this.tuning[name];
    delete this.tuning.slingFling;
    this.tuning.ceiling = momentum.FLIGHT_TUNING.ceiling;
    this.tuning.slingPull = this.settings.slingPull;
    if (this.isTest) Object.assign(this.tuning, LOOP, HOLD);
  }

  private newFlight(): Flight {
    const picked = chooseCourse(this.seed, this.settings.rocks);
    const course = LOOP?.slingFling ? withTrueGas(picked) : picked;
    const leg = buildCourse(course);
    fitTuning(this.tuning, leg);
    this.isTest = (LOOP ?? HOLD) !== null && ghosts.isSystem(leg);
    this.fitSling();
    this.hud.hasBoosts = hasBoosts(leg);
    this.lessons.start(this.seed);
    this.isLearning ||= this.lessons.current !== null;
    this.hud.isQuiet = this.coach.isQuiet = this.lessons.current !== null;
    this.view.setPushMark(this.lessons.hasPushMark);
    // Without rings there is nothing for the camera to look at but where the nose points.
    this.view.setCamera(isFreeFlight(leg) ? 'free' : this.settings.camera);
    this.isDrawing = true;
    const picture = ++this.pictures;
    this.view
      .load(leg)
      .catch((error) => console.error('The course could not be drawn.', error))
      .finally(() => {
        // Another course may have been opened since.
        if (picture === this.pictures) this.isDrawing = false;
      });
    const flight = momentum.createFlight(leg, TUNING.entryW, this.tuning);
    // The pilot of a lesson shows its move before the flight, and nobody flies along.
    if (this.lessons.current || this.isTest) this.race.leave();
    else this.race.start(course, flight);
    // Free flight never ends, so there is no run to keep.
    this.recorder =
      isFreeFlight(leg) || this.isTest
        ? null
        : new ghosts.FlightRecorder(flight, course, this.pilotView());
    return flight;
  }

  private readonly picker = new CoursePicker(FIRST_SEED, {
    isHere: (seed) => isFetched(chooseCourse(seed, this.settings.rocks)),
    fetch: (seed) => fetchCourse(chooseCourse(seed, this.settings.rocks)),
    open: (seed) => this.open(seed),
    failed: () => {
      this.failedFor = TUNING.failedToast;
      // Mid-flight it goes on where it was. From a card there is nothing to go on with.
      if (!this.flying || this.flight.outcome !== null) this.open(this.seed);
    },
  });

  /** Nothing flies until the course has come and its picture is there. */
  private get loading(): boolean {
    return this.isDrawing || this.picker.isWaiting;
  }

  /** What the pilot sees by, for somebody who watches the run later. */
  private pilotView(): ghosts.PilotView {
    const [lookX, lookY] = this.controls.look();
    return { freeCam: this.settings.camera === 'free', lookX, lookY };
  }

  private async tryGate(): Promise<void> {
    if (!NEW_GATE) return;
    const { createGate } = await import('@/render/celestial/gate');
    this.view.setGate?.((ctx) => createGate(NEW_GATE, ctx));
  }

  private begin(): void {
    // Called from a click or a key, which is when a browser lets a page start its sound.
    this.sound.start(this.seed);
    this.hud.hideCard();
    this.flying = true;
    if (this.lessons.wantsShow) this.showMove();
  }

  private next(): number {
    return nextCourse(this.picker.wanted, this.isLearning, HAS_LESSONS);
  }

  /** A new flight, now if the course is here, and otherwise as soon as it has been fetched. */
  private restart(seed: number): void {
    // Now and not when the course comes: by then the player may hold the engine on.
    this.controls.release();
    this.failedFor = 0;
    this.picker.pick(seed);
    if (this.picker.isWaiting) this.hud.hideCard();
  }

  private open(seed: number): void {
    if (seed !== this.seed) this.drilled = 0;
    this.seed = seed;
    this.flight = this.newFlight();
    this.lock.reset(this.flight.leg);
    copyState(this.prev, this.flight);
    this.carry = 0;
    this.endedFor = 0;
    this.edgeTold = false;
    this.hasBegun = false;
    this.hints.reset();
    this.hinted = null;
    this.lostTold = false;
    this.isPractice = false;
    this.paused = false;
    this.pointing = { rocket: 0, drive: 0 };
    this.ticks = 0;
    this.padTicks = 0;
    this.frames = 0;
    this.frameSum = 0;
    this.frameWorst = 0;
    this.splits.length = 0;
    this.coach.newFlight();
    this.sound.reset();
    this.lastRun = null;
    this.lastResult = null;
    this.watching = null;
    this.begin();
  }

  private setControls(): void {
    const { deadzone, sensitivity, keys, buttons } = this.settings;
    this.controls.feel = { deadzone, sensitivity };
    this.controls.keys = keys;
    this.controls.buttons = buttons;
    this.controls.setCommands(commandsFor(this.settings.againButton));
  }

  private showCamera(): void {
    const { settings, view } = this;
    this.lock.isFree = settings.camera === 'free';
    view.setCamera(isFreeFlight(this.flight.leg) ? 'free' : settings.camera);
    view.setCameraValues(cameraValues(settings));
    view.setRoofRules({ ring: settings.ringRoof, free: settings.freeRoof });
    view.setFreeLooks(settings.freeLooks);
    view.setEdgeRush(settings.edgeRush);
    view.setWorldIsDown(settings.worldIsDown);
    view.setWheels(settings.wheels);
    view.setGuide(settings.guide !== 'off');
  }

  /** The camera button: the ring ahead, or free. */
  private pressCamera(): void {
    const { lock } = this;
    lock.press(this.flight);
    this.change({ ...this.settings, camera: lock.isFree ? 'free' : 'ring' });
    this.hud.setSettings(this.settings);
    const onStar = this.flight.leg.gates[lock.index]?.light;
    const ring = onStar ? 'the star' : `ring ${lock.index + 1}`;
    const target = lock.index === GATE ? 'the big gate' : ring;
    this.hud.notice({ kind: 'camera', name: lock.isFree ? 'Free camera' : `Camera on ${target}` });
  }

  /** Works at once, also in the middle of a flight, but such a flight then counts as practice. */
  private applyRules(): void {
    const { outcome, seconds } = this.flight;
    const isChanged = applySettings(this.settings, this.tuning, this.device);
    this.fitSling();
    if (isChanged && seconds > 0 && outcome === null) this.isPractice = true;
  }

  private change(settings: Settings): void {
    this.settings = settings;
    this.applyRules();
    this.setControls();
    this.showCamera();
    this.view.setPicture(settings.picture);
    saveSettings(settings);
  }

  private command(now: number): void {
    for (const command of this.controls.commands()) {
      if (command === 'tune') this.hud.togglePanel();
      else if (command === 'mute')
        this.hud.toast(this.sound.toggle() ? 'Sound off' : 'Sound on', now);
      else if (command === 'frames') this.showFrames = !this.showFrames;
      else if (command === 'fire') this.hud.toast(this.ships.nextFire(), now);
      else if (command.startsWith('ship')) {
        if (HAS_SHIPS)
          this.ships
            .press(command as 'ship')
            .then((name) => this.hud.toast(name, performance.now() / 1000));
      } else if (this.watching) this.commandWatch(this.watching, command);
      else if (this.hud.cardUp) {
        // With a card up, R, Enter, A and Menu start or restart; N and View take the next course.
        const isPad = this.controls.device === 'pad';
        if (isPad && now - this.cardSince < TUNING.cardGuard) continue;
        if (isPad && this.hud.isResultUp && command !== 'again') {
          // The result has buttons of its own to choose from.
          if (command === 'go') this.hud.press();
          else if (command === 'next') this.hud.move(1);
          else if (command === 'back') this.hud.move(-1);
          continue;
        }
        if (command === 'again' || command === 'go') {
          if (this.flight.seconds > 0) this.restart(this.seed);
          else {
            this.controls.release();
            this.begin();
          }
        } else if (command === 'next') this.restart(this.next());
      } else if (this.isHolding(command)) {
        // It goes there once it has been held for long enough.
      } else if (command === 'show' || command === 'back') {
        if (this.lessons.current) this.showMove();
      } else if (command === 'go') {
        if (this.lessons.isDone) this.restart(this.next());
      } else if (command === 'again') this.restart(this.seed);
      else if (command === 'next') this.restart(this.next());
      else if (command === 'camera') {
        if (isFreeFlight(this.flight.leg)) continue;
        this.pressCamera();
      } else if (command === 'engine' && this.bothEngines) {
        this.change({
          ...this.settings,
          engine: this.settings.engine === 'rocket' ? 'drive' : 'rocket',
        });
        this.hud.setSettings(this.settings);
        this.hud.toast(ENGINE_TOAST[this.settings.engine], now);
      }
    }
  }

  /** A button of the D-pad that leads to another course has just gone down in the middle of a flight. */
  private isHolding(command: Command): boolean {
    if (command !== 'next' && command !== 'back') return false;
    const button = COURSE_BUTTONS[command];
    if (!this.isPadDown(button)) return false;
    // There it shows the move of the lesson.
    if (command === 'back' && this.lessons.current) return false;
    const course = command === 'next' ? this.next() : courseBefore(this.picker.wanted);
    if (course === null) return true;
    this.hold.press(
      button,
      course,
      `Hold ${this.hud.padNameOf(button)} for ${courseTitle(course)}`,
    );
    return true;
  }

  private readonly isPadDown = (button: number): boolean =>
    this.controls.seen().has(padCode(button));

  /** The D-pad held in the middle of a flight goes to the course that it names. */
  private holdOn(dt: number): void {
    if (this.hud.cardUp || this.watching) this.hold.drop();
    const course = this.hold.update(this.isPadDown, dt);
    if (course !== null) this.restart(course);
  }

  /** Shows another flight of this course in place of the player's, until it is closed or raced. */
  private watch(id: string): void {
    const run = this.race.runOf(id);
    const line = this.race.rivals().find((rival) => rival.id === id);
    if (!run || !line) return;
    this.openWatch(run, line, () => {
      this.race.against(id);
      this.restart(this.seed);
    });
  }

  /** Shows how a pilot takes the row that the player is trying. */
  private watchRow(move: RowMove): void {
    this.rows[move] ??= flyRow(move, TUNING.entryW, TUNING.model);
    const run = this.rows[move];
    if (run) this.openWatch(run, { name: `a pilot take the row by a ${move}`, canRace: false });
  }

  /** Shows the move of a lesson before the player's first try, and whenever they ask. */
  private showMove(): void {
    const isFree = this.settings.camera === 'free';
    const run = flyLesson(this.seed, TUNING.entryW, TUNING.model, isFree);
    if (!run) return;
    this.lessons.show();
    this.openWatch(run, null);
  }

  private openWatch(
    run: ghosts.GhostRun,
    line: Pick<RivalLine, 'name' | 'canRace' | 'shows'> | null,
    race = (): void => {},
  ): void {
    const watch = GhostWatch.of(run, this.flight.leg);
    if (!watch) return;
    this.sound.start(this.seed);
    this.watching = watch;
    this.jump();
    if (line) this.hud.watch(watch, line, { race, close: () => this.stopWatching() });
  }

  /** Back to the card that it was opened from, or to a new try at the row or a lesson. */
  private stopWatching(): void {
    if (this.seed === ROW || this.lessons.current) {
      this.restart(this.seed);
      return;
    }
    this.watching = null;
    this.jump();
    this.showCamera();
    if (this.lastResult) this.hud.showResult(this.lastResult);
    else this.showStart();
  }

  /** The picture and the sound go to another moment or another flight. */
  private jump(): void {
    this.view.jump();
    this.sound.reset();
  }

  private commandWatch(watch: GhostWatch, command: Command): void {
    if (this.lessons.current) this.stopWatching();
    else if (command === 'go') this.hud.watchBar.togglePause();
    else if (command === 'camera') watch.changeSeat();
    else if (command === 'again') watch.again();
    else if (command === 'back') watch.back();
    else if (command === 'next') this.stopWatching();
  }

  private watchKey(e: KeyboardEvent): void {
    const { watching } = this;
    if (!watching || !WATCH_KEYS.has(e.code)) return;
    e.preventDefault();
    if (this.lessons.current) this.stopWatching();
    else if (e.code === 'ArrowLeft') watching.back();
    else if (e.repeat) return;
    else if (e.code === 'Space') this.hud.watchBar.togglePause();
    else this.stopWatching();
  }

  /** A frame of the flight that is watched: it is drawn, sounded and read like the player's own. */
  private frameWatch(watch: GhostWatch, dt: number, now: number, draw: boolean): void {
    // A map that is new to the page has to be there first.
    watch.frame(this.loading ? 0 : dt);
    if (watch.hasJumped) this.jump();
    const { prev, flight, alpha, view } = watch;
    this.sound.frame(flight, watch.events, 0);
    this.sound.ticks(this.view.buoysPassed(), this.view.buoyStep(), this.view.buoySide());
    this.events.push(...watch.events);
    const own = isFreeFlight(flight.leg) ? 'free' : this.settings.camera;
    this.view.setCamera(view ? (view.isFree ? 'free' : 'ring') : own);
    this.ahead.update(flight, null, dt * watch.rate);
    this.undrawn += dt;
    if (draw && !this.loading) {
      // While it is paused only the watcher's own eye may move.
      const frame = { alpha, dt: watch.isPaused ? 0 : this.undrawn * watch.rate, time: now };
      this.view.setShips([]);
      this.view.setLock(watch.lock.index);
      this.view.setDriftWarning(false);
      this.view.setApproach(null);
      this.view.setAim(null);
      this.view.setHeld(null);
      this.view.setGroove(null);
      this.view.setThrow(null);
      // It is the teacher of the glide, and so belongs to the showing.
      this.view.setLanding(this.lessons.current ? momentum.landingAhead(flight) : null);
      this.view.setAhead(this.ahead.taken);
      const [x, y] = view ? [view.lookX, view.lookY] : this.controls.look();
      this.view.look(x, y);
      this.view.update(prev, flight, frame, this.events, gaugesOf(flight, this.gauges));
      this.undrawn = 0;
      this.events.length = 0;
    }
    this.hud.prompt(null);
    this.hud.showDrills(null);
    this.hud.update(readout(flight, null), now);
    this.hud.watchBar.update(this.controls.device);
    this.lessons.update(this.hud.handNames(), watch, dt);
    if (this.lessons.current && watch.isOver && this.lessons.isDue(dt)) this.stopWatching();
  }

  /** One tick of the model with whatever is held right now. */
  private tick(): void {
    const s = this.flight;
    copyState(this.prev, s);
    this.controls.step();
    this.controls.read(this.held);
    aim(
      this.held,
      {
        engine: this.settings.engine,
        invertPitch: this.settings.invertPitch,
        cameraRight: this.view.cameraRight(),
        cameraUp: this.view.cameraUp(),
      },
      this.hands,
    );
    // The ship flies on exactly the hands that are recorded, to 1/128 of the stick.
    const input = ghosts.roundInput(this.pilot ? this.pilot(s) : toModel(this.hands), this.tuning);
    momentum.stepFlight(s, input, TUNING.step);
    this.recorder?.step(input, this.pilotView());
    if (s.tuning.slingFling && this.fling.step(s, TUNING.step)) this.isFlung = true;
    this.lessons.see(s);
    if (isFreeFlight(s.leg)) keepFresh(s);
    this.lock.follow(s);
    if (s.events.some(({ type }) => type === 'back')) {
      // The ship did not fly there, so nothing is drawn in between.
      copyState(this.prev, s);
      this.view.jump();
    }
    if (this.lock.misses.length > this.missed) this.hud.notice({ kind: 'missed' });
    this.missed = this.lock.misses.length;
    if (isFreeFlight(s.leg)) {
      this.drills.see(s.events, s, s.stall > 0);
      if (s.leg.wisps.length > 0 && s.wisps === s.leg.wisps.length) this.drills.done.row = true;
    }
    for (const event of s.events) {
      this.events.push(event);
      this.coach.saw(event);
      const { type } = event;
      if (this.settings.rumble && this.device === 'pad') {
        const shake = SHAKES[type];
        if (shake) this.controls.shake(shake);
      }
    }
    this.ticks += 1;
    if (this.device === 'pad') this.padTicks += 1;
    this.pointing[this.settings.engine] += TUNING.step;
  }

  /** The card before the first flight. */
  private showStart(): void {
    const side = sideOfGate(this.flight.leg);
    const { seed } = this;
    const line = this.flight.leg.whirlpool ? BOWL_LINE : TEST_LINE;
    this.hud.testLine = this.isTest ? line : null;
    this.hud.showStart(
      ...([this.settings.engine, courseTitle(seed)] as const),
      ...([otherSystem(seed), side, tipOf(seed)] as const),
    );
  }

  /** The ring that comes next, or the gate behind them all. */
  private lockedRing(): Readonly<momentum.FlightGate> {
    const { leg } = this.flight;
    return this.lock.index === GATE ? leg.destination : leg.gates[this.lock.index]!;
  }

  /** Whether the engine alone can still bring the ship through the ring that is locked. */
  private watchApproach(isFlying: boolean, dt: number): void {
    const { leg } = this.flight;
    const { index } = this.lock;
    const ring = this.lockedRing();
    const { ahead } = this;
    // A star to charge at is not flown through, so there is no way to miss it.
    const hasRing = !isFreeFlight(leg) && !leg.gates[index]?.light;
    ahead.update(isFlying && !this.loading ? this.flight : null, hasRing ? ring : null, dt);
    this.view.setAhead(ahead.taken);
    // Where the mark says where to push, a gate in the same amber would say it twice, and in another place.
    const isTold = this.settings.approach && !this.lessons.hasPushMark;
    this.view.setApproach(isTold ? ahead.approach : null);
    this.view.setDriftWarning(
      ahead.approach === 'fast' && !this.flight.hold && !this.lessons.hasPushMark,
    );
    // At a star the next ring is the gate behind it.
    const next = hasRing ? index : GATE;
    const hasAim = isFlying && !this.loading && !isFreeFlight(leg) && !this.lessons.hasPushMark;
    this.aim = hasAim ? ahead.aimAt(this.flight, hasRing ? ring : leg.destination) : null;
    const rim = leg.whirlpool && isFlying ? ahead.whirlpoolIn(this.flight) : null;
    this.view.setAim(this.aim && { ...this.aim, ring: next, isBlocked: rim !== null });
    this.groove =
      leg.whirlpool && isFlying && !this.loading
        ? grooveOf(
            this.flight,
            ahead.wayOf(this.flight),
            rim !== null,
            { invertPitch: this.settings.invertPitch },
            this.bounce,
            this.heldAhead.lap,
          )
        : null;
    this.view.setGroove(this.groove);
    this.heldAhead.update(
      this.isTest && isFlying && !this.loading ? this.flight : null,
      dt,
      climbOf(this.flight),
    );
    this.view.setHeld(this.heldAhead.way);
    const canThrow = this.isTest && isFlying && !this.loading;
    this.view.setThrow(canThrow ? throwAhead(this.flight, toModel(this.hands)) : null);
  }

  /** After a sling onto moving gas: what that gave, over the ship and in a line of words. */
  private tellFling(now: number): void {
    if (!this.isFlung) return;
    this.isFlung = false;
    const words = this.fling.words();
    if (!words) return;
    this.view.flung(this.fling.given);
    this.hud.toast(words, now, TUNING.flungToast);
  }

  /** What a pilot has to know while the line is out on the test page, or null. A hit comes before all else. */
  private gripLine(): { words: string; isAlarm: boolean } | null {
    const { way, met, isStar, ends: why } = this.heldAhead;
    const { hold, sling, outcome, t, mist, leg } = this.flight;
    if (!this.flying || outcome !== null) return null;
    const calm = (words: string) => ({ words, isAlarm: false });
    const inBowl = leg.whirlpool ? grooveLine(this.flight, this.groove) : null;
    if (inBowl) return calm(inBowl.replace('SLING', this.hud.slingName()));
    const rim = leg.whirlpool && !sling ? this.ahead.whirlpoolIn(this.flight) : null;
    const { isMired } = this.flight as Partial<momentum.Flight>;
    if (!hold && !isMired && rim !== null && rim < TUNING.gripTold)
      return calm(`The whirlpool is ${rim.toFixed(1)} s ahead. Nose out of it, and burn`);
    if (this.flight.holdWaits) return calm('Keep holding. The star is about to catch you');
    if (!sling && !hold) {
      if (isStarAhead(this.flight))
        return calm(`The star is in reach. Hold ${this.hud.slingName()}`);
      return this.isShutOut()
        ? calm(
            this.flight.leg.whirlpool
              ? CAPS_LINE
              : 'The gate will still be shut. Go round again, lower',
          )
        : null;
    }
    if (met && met.t - t < TUNING.gripTold) {
      const left = Math.max(0, met.t - t).toFixed(1);
      const what = met.what === 'rock' ? 'a rock' : `the ${met.what}`;
      // Who was aimed into the face goes there without the line as well.
      const isFull = hold && -hold.pull > 0.95 * hold.most;
      const late = isFull ? 'You took hold too late' : 'Let the stick go';
      const advice = hold?.side ? late : 'Let go';
      return {
        words: `You hit ${what} in ${left} s. ${advice}`,
        isAlarm: true,
      };
    }
    const flings = this.flight.tuning.slingFling && sling ? this.fling.holding() : null;
    if (flings) return calm(flings);
    const ends = way?.endsIn ?? null;
    if (hold && this.groove?.isMissed)
      return calm('Not this pass: the swing takes you into the rim. Hold on for another lap');
    const isClear = hold ? this.groove?.isClear : null;
    // Whoever is on the way out lets the star go, and need not be told that it will.
    if (isClear && (ends === null || why === 'high') && !this.isShutOut())
      return calm('The rim is clear. Let go when the white mark is on the gate');
    if (ends === null || ends > TUNING.gripTold) {
      if (this.groove?.steadies)
        return calm(
          `The ${this.controls.device === 'pad' ? 'stick' : 'nose'} against the swing steadies it: follow the arrow`,
        );
      if (hold?.isSliding) return calm('Too fast to hold this low');
      const waits = this.groove?.waits;
      if (waits)
        return calm(`${waits === 'steady' ? 'Steady. ' : ''}Hold on and wait for the gate`);
      if (isClear === false)
        return calm(
          `To leave: ${this.controls.device === 'pad' ? 'stick' : 'steer'} toward the arrow until the rim is clear`,
        );
      return hold && this.isShutOut() ? calm('Let go now and the gate is still shut') : null;
    }
    if (isStar) return calm(`The star lets go in ${ends.toFixed(1)} s. ${LETS_GO[why ?? 'far']}`);
    // It is the gas that takes the speed, and with it the turn.
    if (mist > 0) return calm("The star's gas is slowing you. Let go");
    return calm(
      ends > 0.1 ? `The swing ends in ${ends.toFixed(1)} s` : 'The swing is over. Let go',
    );
  }

  /** Why the star has let go of the ship. */
  private partedToast(): string {
    const { ends } = this.heldAhead;
    if (ends === 'pole' || ends === 'high') return STAR_TOASTS[ends];
    return this.flight.leg.whirlpool ? STAR_TOASTS.rim : STAR_TOASTS.parted;
  }

  /** On the test page: whether the ship, with hands off from now on, gets to the gate before that is open. */
  private isShutOut(): boolean {
    const { aim, flight } = this;
    if (!this.isTest || !aim?.isThrough || map.isGateOpen(flight) || !ghosts.isSystem(flight.leg))
      return false;
    const charge = this.ahead.chargeIn(flight, aim.seconds);
    return charge !== null && charge < map.asksOf(flight.leg);
  }

  /** What the ship will do at a surface ahead, and how to glide on it the first times that there is one. */
  private watchLanding(isFlying: boolean, now: number): void {
    const { landing } = this;
    landing.frames += 1;
    if (!isFlying || this.loading) landing.isAhead = false;
    else if (landing.frames < TUNING.landingEvery) return;
    landing.frames = 0;
    const next = isFlying && !this.loading ? momentum.landingAhead(this.flight) : null;
    // Once it glides there is nothing left to foretell.
    this.view.setLanding(this.flight.gliding >= 0 ? null : next);
    if (next && !landing.isAhead && this.coach.explain('landing'))
      this.hud.toast(LANDING_TOAST, now, TUNING.edgeToast);
    landing.isAhead = next !== null;
  }

  /** A gate that was missed, and light that no longer helps. */
  private hintGate(s: Readonly<Flight>, dt: number, now: number): void {
    const hint = this.hints.see(s, map.isGateOpen(s), aheadOf(s).rate, dt);
    if (hint !== null && hint !== this.hinted) this.hud.toast(hint, now, TUNING.chargeToast);
    this.hinted = hint;
  }

  /** Points out what a dodge is for and what brings it back. */
  private hintDodge(dt: number, now: number): void {
    const s = this.flight;
    const isFlying = this.flying && !this.paused && s.outcome === null;
    const danger = isFlying && !this.loading ? this.view.rockAhead() : null;
    this.watchApproach(isFlying, dt);
    this.watchLanding(isFlying, now);
    const isGate = this.lock.index === GATE;
    const move = this.coach.prompt(
      // On the sling the ship does not go straight on, so no rock ahead is one to dodge.
      {
        isRocked: danger !== null && !s.sling && !s.hold && !s.holdWaits,
        isTooLate: !s.hold && !s.holdWaits && isTooFast(s, this.ahead.approach, isGate),
      },
      { hasDodge: s.dodgeReady >= 1 && s.dodgeSafe <= 0, line: slingOffer(s) },
      dt,
    );
    const isAstray = !swingsToward(s, this.hands, this.lockedRing());
    this.hud.prompt(move, isGate, isAstray, danger);
    this.hud.offerBack(isFlying ? s : null);
    // A prompt covers a line of words, so this one waits for its end.
    if (isFlying && LADDER.includes(this.seed)) {
      const speed = Math.hypot(s.vx, s.vy, s.vz);
      // To a ship that flies away from its ring it is the wrong advice.
      const canShow = move === null && s.offer === null && isOnWay(s, this.lockedRing());
      if (this.coach.letGo(this.hands.thrust > 0, speed, dt, canShow))
        this.hud.toast(LET_GO_TOAST, now, TUNING.edgeToast);
    }
    if (isFlying && ghosts.isSystem(s.leg)) {
      const isHeld = this.hands.thrust > 0 && isHeldByGas(s);
      if (map.isGateOpen(s)) this.hud.takeBack(HELD_TOAST);
      if (this.coach.heldByGas(isHeld, dt, move === null && s.offer === null))
        this.hud.toast(HELD_TOAST, now, TUNING.edgeToast);
      if (!this.lessons.current) this.hintGate(s, dt, now);
      this.tellFling(now);
    }
    for (const event of this.heard > 0 ? this.events.slice(this.heard) : this.events) {
      const { type, cause } = event;
      if (type === 'flipReset' || type === 'dodgeReady') this.hud.notice({ kind: 'charge' });
      if (type === 'hit') this.hud.notice({ kind: 'hit' });
      if (type === 'gate' && event.index !== undefined && !s.leg.gates[event.index]?.light) {
        // The first ghost of the list is the one to beat.
        const [gap] = this.race.gaps(event.index, momentum.clockOf(s));
        this.hud.ring(gap);
        if (gap) this.splits.push({ ring: event.index, name: gap.name, seconds: gap.seconds });
      }
      if (type === 'back') {
        // What the last line said was about the place that the ship has left.
        const place = event.index === undefined ? 'the start' : `ring ${event.index + 1}`;
        this.hud.toast(`Back at ${place}`, now, TUNING.backToast);
      }
      if (type === 'chainBreak') this.hud.toast(`Chain of ${event.chain} ended`, now);
      // The star has the ship now, and what the gas does is no longer the news.
      if (type === 'sling' && s.hold) {
        this.bounce = bounceOf(s);
        for (const words of [...Object.values(GAS_TOASTS), HELD_TOAST]) this.hud.takeBack(words);
      }
      if (type === 'mire') this.hud.toast(MIRE_TOAST, now, TUNING.edgeToast);
      if (type === 'mistIn') {
        const gas = gasRound(s);
        if (!s.hold && this.coach.meetsGas(gas))
          this.hud.toast(GAS_TOASTS[gas], now, TUNING.gasToast);
      }
      if (type === 'glide' && this.coach.explain('glide')) {
        this.hud.toast(GLIDE_TOAST, now, TUNING.edgeToast);
      }
      if (type === 'bounce' && this.coach.explain('bounce')) {
        this.hud.toast(BOUNCE_TOAST, now, TUNING.edgeToast);
      }
      if (type === 'empty') {
        this.hud.notice({ kind: 'empty' });
        this.hud.toast(EMPTY_TOAST, now, TUNING.edgeToast);
      }
      if (type === 'break' && this.coach.explain('break')) {
        this.hud.toast(BREAK_TOAST, now, TUNING.edgeToast);
      }
      if (type === 'slingEnd' && cause === 'dry')
        this.hud.toast(
          this.heldAhead.isStar ? STAR_TOASTS.dry : SLING_TOASTS.dry,
          now,
          TUNING.edgeToast,
        );
      if (type === 'slingEnd' && cause === 'parted' && this.heldAhead.isStar)
        this.hud.toast(this.partedToast(), now, TUNING.edgeToast);
      else if (type === 'slingEnd' && cause === 'parted' && this.coach.explain('parted'))
        this.hud.toast(PARTED_TOAST, now, TUNING.partedToast);
      if (type === 'slingNo' && event.why && event.why !== 'wait')
        this.hud.refuse(
          SLING_TOASTS[event.why === 'dry' ? 'none' : event.why],
          now,
          TUNING.refusal,
        );
      if (type === 'dodgeEmpty') this.hud.toast('Dodge is not back yet', now);
      else if (type === 'flipReset' && cause === 'skim' && this.coach.explain('skim')) {
        this.hud.toast(SKIM_TOAST, now, TUNING.edgeToast);
      } else if (type === 'nearMiss' && s.dodgeReady < 1 && this.coach.explain('nearMiss')) {
        this.hud.toast(NEAR_TOAST, now, TUNING.edgeToast);
      }
    }
  }

  /** Which of keys and controller is in use, and whether the controller came, went or was pressed. */
  private followDevice(now: number): void {
    const { device } = this.controls;
    const status = this.controls.padStatus();
    if (device !== this.device) {
      this.device = device;
      this.applyRules();
    }
    this.hud.showDevice(device, status);
    const news = this.controls.controllerNews();
    if (news === 'joined') this.hud.toast(`${status.name} connected`, now);
    if (news === 'left') {
      this.hud.toast('Controller lost', now);
      if (this.flying && this.flight.outcome === null) this.paused = true;
    }
    if (this.controls.padPressed() && this.paused) {
      // The press only ends the pause.
      this.paused = false;
      this.controls.release();
      this.controls.commands();
    }
  }

  /**
   * Advances by `dt` real seconds and draws. `now` is the page's clock in seconds. A check that only wants
   * the last frame of many passes `draw` as false for the others.
   */
  frame(dt: number, now: number, draw = true): void {
    this.controls.read(this.held);
    this.followDevice(now);
    const isChecking = this.checkDelay(dt, now);
    if (!isChecking) this.command(now);
    this.holdOn(dt);
    const s = this.flight;
    const { watching } = this;
    this.controls.leave(watching ? WATCH_KEYS : this.hud.isResultUp ? RESULT_KEYS : NO_KEYS);
    this.hud.showPause(this.paused);
    this.failedFor = Math.max(0, this.failedFor - dt);
    const { isWaiting, wanted } = this.picker;
    const failed = this.failedFor > 0 ? NO_COURSE : null;
    const grip = this.gripLine();
    if (grip?.isAlarm) this.hud.say(grip.words, true);
    else
      this.hud.say(
        isWaiting
          ? `Loading ${courseTitle(wanted)}`
          : (failed ?? this.hold.line ?? grip?.words ?? null),
      );
    if (watching) {
      this.controls.settle();
      this.frameWatch(watching, dt, now, draw);
      return;
    }
    const isOver = (): boolean => s.outcome !== null || this.lessons.isOver;
    if (this.flying && !isChecking && !this.paused && !this.loading && !isOver()) {
      this.carry += Math.min(dt, TUNING.longestFrame);
      // The steps go on until they reach past this moment, so that the ship is drawn where it is now. Stopping
      // before it would draw the ship a step, 8 ms, behind the hands.
      while (this.carry > 0 && !isOver()) {
        this.tick();
        this.carry -= TUNING.step;
      }
      if (!this.edgeTold && isPastEdge(s)) {
        this.edgeTold = true;
        this.hud.toast(EDGE_TOAST, now, TUNING.edgeToast);
      }
      if (
        !this.lostTold &&
        !isFreeFlight(s.leg) &&
        momentum.clockOf(s) > TUNING.lostAfterPars * momentum.parOf(s)
      ) {
        this.lostTold = true;
        this.hud.toast(`Twice the par. ${this.hud.startsOver()}`, now, TUNING.edgeToast);
      }
      this.drilled += dt;
      if (++this.frames > TUNING.warmFrames) {
        this.frameSum += dt * 1000;
        this.frameWorst = Math.max(this.frameWorst, dt * 1000);
      }
    } else {
      this.controls.settle();
      if (this.lessons.isOver) {
        const { verdict } = this.lessons;
        if (this.lessons.isDue(dt)) this.restart(verdict === 'passed' ? this.next() : this.seed);
      } else if (s.outcome !== null && !this.hud.cardUp) {
        this.endedFor += dt;
        if (this.seed === ROW) {
          if (this.endedFor >= TUNING.rowAgain) this.restart(ROW);
        } else if (this.endedFor >= TUNING.cardDelay) {
          this.finish();
          this.cardSince = now;
        }
      }
    }
    this.race.work(this.flying && !this.paused && !this.loading && s.outcome === null);
    this.hintDodge(dt, now);
    // Events wait for the next frame that is drawn, but each is heard once.
    this.sound.frame(s, this.heard > 0 ? this.events.slice(this.heard) : this.events, 0);
    this.sound.ticks(this.view.buoysPassed(), this.view.buoyStep(), this.view.buoySide());
    this.heard = this.events.length;
    this.undrawn += dt;
    if (draw && !this.loading) {
      const alpha = s.outcome === null ? 1 + this.carry / TUNING.step : 1;
      const frame = { alpha, dt: this.undrawn, time: now };
      const from = this.prev.seconds;
      this.view.setShips(this.race.ships(from + (s.seconds - from) * alpha));
      this.view.setLock(this.lock.index);
      this.view.look(...this.controls.look());
      this.view.update(this.prev, s, frame, this.events, gaugesOf(s, this.gauges));
      this.undrawn = 0;
    }
    if (draw) {
      this.events.length = 0;
      this.heard = 0;
    }
    const isSystem = ghosts.isSystem(s.leg);
    // What a crossing is comes with the race. A lesson has enough to say.
    const hasCrossing = isSystem && !this.lessons.current;
    const arrival = arrivalSeconds(momentum.clockOf(s), s.charge, map.asksOf(s.leg));
    this.hud.update(readout(s, hasCrossing ? { ...aheadOf(s), arrival } : null), now);
    if (isSystem) this.tellMarks(s, now);
    this.hud.refreshGhosts();
    this.hud.showFrames(this.showFrames, this.frameMean(), this.frameWorst);
    this.hud.showDrills(
      isFreeFlight(s.leg) && !this.hud.cardUp ? this.drills.done : null,
      this.seed === ROW ? { taken: s.wisps, of: s.leg.wisps.length } : null,
      this.drilled > TUNING.readDrills && !this.paused,
    );
    this.lessons.update(this.hud.handNames(), null, dt, !this.hud.cardUp);
    this.hud.showKeys(this.controls.seen(), this.controls.stick());
  }

  /** In a system: what to do there, as the flight begins, and each mark that the charge passes. */
  private tellMarks(s: Readonly<Flight>, now: number): void {
    if (s.seconds > 0 && !this.hasBegun) {
      this.hasBegun = true;
      // The first arrival is by the safe way. After it there is a faster one to find.
      const isFirst = this.settings.guide === 'first';
      if (!s.leg.whirlpool && this.coach.explain(isFirst ? 'charge' : 'flyFree'))
        this.hud.toast(isFirst ? CHARGE_TOAST : FREE_TOAST, now, TUNING.chargeToast);
    }
    const asks = map.asksOf(s.leg);
    const share = s.charge / asks;
    for (const { name, gaps } of this.race.splits({
      charge: share,
      seconds: momentum.clockOf(s),
    })) {
      // A doubling saves one level of the crossing.
      const level = 2 ** Math.floor(Math.log2(share));
      const far = lightYearsFor(asks);
      const saved =
        level > 1 ? { saved: crossingSeconds(level / 2, far) - crossingSeconds(level, far) } : {};
      this.hud.notice({ kind: 'split', name, gap: gaps[0], ...saved });
    }
  }

  /** While the delay check is open every press is a tap, and none flies the ship. */
  private checkDelay(dt: number, now: number): boolean {
    const { delay } = this.hud;
    if (!delay.isOpen) return false;
    this.controls.commands();
    const isDown =
      this.controls.seen().size > 0 || Math.hypot(...this.controls.stick()) > TUNING.push;
    delay.update(isDown, dt, now, this.view.framesBehind());
    return true;
  }

  private frameMean(): number {
    const counted = this.frames - TUNING.warmFrames;
    return counted > 0 ? this.frameSum / counted : 0;
  }

  report(): FlightReport {
    const s = this.flight;
    return {
      course: courseTitle(this.seed),
      charge: ghosts.isSystem(s.leg) ? s.charge : null,
      asks: map.asksOf(s.leg),
      outcome: s.outcome ?? 'flying',
      seconds: momentum.clockOf(s),
      returns: s.returns,
      par: momentum.parOf(s),
      hits: s.hits,
      hull: s.hull,
      hullOf: HULL,
      isSafe: s.leg.isSafe ?? false,
      ...ringsOf(s),
      goneBackFor: this.lock.goneBackFor,
      longestChain: s.longestChain,
      ...spentOf(s),
      dodges: s.dodges,
      stalls: s.stalls,
      driftRemoved: s.driftRemoved,
      sling: {
        pull: s.tuning.slingPull,
        reach: s.tuning.slingReach,
        slings: s.slings,
        fuel: s.slingFuel,
      },
      rocksBroken: s.rocksBroken,
      flipResets: s.flipResets,
      gateResets: s.gateResets,
      distanceResets: s.distanceResets,
      skims: s.skims,
      nearMisses: s.nearMisses,
      glides: s.glides,
      bounces: s.bounces,
      stabiliser: this.settings.stabiliser,
      hints: this.coach.shown,
      entrySpeed: share(s.entryW),
      endSpeed: share(s.w),
      topSpeed: share(s.topW),
      pointing: { ...this.pointing },
      camera: this.settings.camera,
      misses: [...this.lock.misses],
      isPractice: this.isPractice,
      isTest: this.isTest,
      picture: this.settings.picture,
      device: this.padTicks > this.ticks / 2 ? 'pad' : 'keys',
      turning: turningFor(this.settings, this.device),
      frameMean: this.frameMean(),
      frameWorst: this.frameWorst,
      sliders: sliderValues(this.settings),
    };
  }

  private finish(): void {
    this.flying = false;
    this.controls.release();
    const s = this.flight;
    this.lastRun =
      this.recorder?.finish({
        // Until there is a field for a name. "Pilot" is a simulated ghost.
        name: '',
        rung: 'player',
        when: Math.floor(Date.now() / 1000),
      }) ?? null;
    const report = this.report();
    const rivals = this.race.rivals();
    const race = this.race.finish(this.lastRun, !uncounted(report));
    const { splits } = this;
    const canWatch = (id: string): boolean => {
      const run = this.race.runOf(id);
      return run !== null && GhostWatch.of(run, s.leg) !== null;
    };
    const result = resultData({ report, flight: s, rivals, race, splits, canWatch });
    // The next flights are for finding a better way.
    const isShown =
      report.charge !== null && s.outcome === 'arrived' && this.settings.guide === 'first';
    if (isShown) {
      this.change({ ...this.settings, guide: 'off' });
      this.hud.setSettings(this.settings);
    }
    this.lastResult = isShown ? { ...result, tip: GUIDE_TIP } : result;
    this.hud.showResult(this.lastResult);
  }

  /** Hands the ship to the one who can fly this flight of a lesson. */
  flyLesson(): void {
    this.fly(this.lessons.pilot());
  }

  /** Hands the ship to a test pilot, or back to the keys. */
  fly(pilot: momentum.Pilot | null): void {
    this.pilot = pilot;
  }

  /** The last run as a line of text, or null. */
  runCode(): string | null {
    return this.lastRun && ghosts.writeRunCode(this.lastRun);
  }

  /** For checks without a person: the state in brief. */
  brief(): Record<string, unknown> {
    const s = this.flight;
    return {
      course: this.seed,
      seconds: s.seconds,
      x: s.x,
      y: s.y,
      z: s.z,
      vx: s.vx,
      vy: s.vy,
      vz: s.vz,
      w: s.w,
      nose: [...s.nose],
      up: [...s.up],
      hull: s.hull,
      hits: s.hits,
      gates: s.gates,
      dodgeReady: s.dodgeReady,
      outcome: s.outcome,
      cardUp: this.hud.cardUp,
      charge: s.charge,
      out: roomOf(s),
      aim: this.aim && { ...this.aim },
      sling: s.sling && { ...s.sling },
      hold: s.hold && { ...s.hold },
      held: this.heldAhead.way && {
        ...this.heldAhead.way,
        places: this.heldAhead.way.places.length,
      },
      ...gaugesOf(s, { fuel: 0, boosts: 0 }),
    };
  }
}

const viewHost = document.querySelector<HTMLElement>('#view');
const hudRoot = document.querySelector<HTMLElement>('#hud');
if (!viewHost || !hudRoot) throw new Error('The page is missing #view or #hud');

/** The game's own renderer, or the plain sketch where there is no WebGL or the address asks for it. */
async function openView(host: HTMLElement, picture: Settings['picture']): Promise<FlightView> {
  if (!ENDINGS.includes(TUNING.sketch)) {
    try {
      return await openRealView(host, picture);
    } catch (error) {
      console.warn('The full picture could not start, so the sketch is drawn instead.', error);
    }
  }
  return new SketchView(host);
}

const settings = loadSettings();
// Side by side with the view, which takes longer. Without either there is no page, and the front door says so.
const firstCourse = fetchCourse(chooseCourse(FIRST_SEED, settings.rocks));
const [view] = await Promise.all([openView(viewHost, settings.picture), firstCourse]);
const page = new Page(view, hudRoot, settings);

if (ENDINGS.includes(TUNING.manual)) {
  let now = 0;
  Object.assign(window, {
    __proto: {
      /** Flies on for `seconds` and draws only every `every`th frame and the last one. */
      advance(seconds: number, frameSeconds = 1 / 60, every = 1): void {
        let n = 0;
        for (let left = seconds; left > 1e-9; left -= frameSeconds) {
          now += frameSeconds;
          page.frame(frameSeconds, now, left - frameSeconds <= 1e-9 || ++n % every === 0);
        }
      },
      brief: () => page.brief(),
      pilot(name: 'straight' | 'casual' | 'careful' | null): void {
        const pilots = {
          straight: momentum.straightPilot,
          casual: momentum.casualPilot,
          careful: momentum.carefulPilot,
        };
        page.fly(name ? pilots[name]() : null);
      },
      lesson: () => page.flyLesson(),
      report: () => page.report(),
      runCode: () => page.runCode(),
    },
  });
  page.frame(0, now);
} else {
  let last = 0;
  const loop = (ms: number): void => {
    const now = ms / 1000;
    // First, so that an error in one frame does not end the flight.
    requestAnimationFrame(loop);
    const dt = last > 0 ? now - last : 0;
    last = now;
    page.frame(dt, now);
  };
  requestAnimationFrame(loop);
}

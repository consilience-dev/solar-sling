import '@/ui/fonts';
import './practice.css';
import { CAMERA_VALUES } from '@/render/momentum';
import { momentum } from '@/sim';
import { type Commands, padPreset } from '../controls/bindings';
import { aim, Controls, noHands, nothingHeld } from '../controls/input';
import { gaugesOf, toModel } from '../proto/adapter';
import { SHAKES } from '../proto/commands';
import { copyState } from '../proto/copy';
import { openRealView } from '../proto/real-view';
import { Sound } from '../proto/sound';
import { TryShips } from '../proto/try-ships';
import type { FlightView, Gauges } from '../proto/view';
import { PracticeHud } from './hud';
import {
  type Body,
  bendSwing,
  bodyIn,
  driveFar,
  flightAt,
  followWay,
  heatAfter,
  isHot,
  isOut,
  isStarInReach,
  keepUp,
  landingWords,
  levelOut,
  pullShare,
  retune,
  SEEN_MAP,
  SPOTS,
  speedOf,
  wordsFor,
} from './rules';
import { load, ROWS, type Settings, save } from './settings';

type Command = 'go' | 'no' | 'panel' | 'again' | 'watch' | 'up' | 'down' | 'left' | 'right';

const TUNING = {
  step: 1 / 120,
  /** A longer frame is not caught up on, s. */
  longestFrame: 0.1,
  deadzone: 0.2,
  /** A D-pad held down in the settings goes on after so long, and then so often, s. */
  held: { first: 0.4, next: 0.1 },
  /** A right stick pushed less than this is not looking anywhere. */
  idle: 0.05,
  /** The way to the hull is flown ahead once in so many frames. */
  landingEvery: 3,
  /** The same words do not come again within so long, s. */
  again: 1.5,
  /** From the flash of a ship that burns up to a fresh one, s. */
  burnt: 1.8,
};

const COMMANDS: Commands<Command> = {
  keys: {
    Enter: 'go',
    KeyT: 'panel',
    KeyR: 'again',
    KeyC: 'watch',
    BracketLeft: 'left',
    BracketRight: 'right',
    Digit8: 'up',
    Digit9: 'down',
  },
  pad: { 3: 'watch', 8: 'again', 9: 'panel', 12: 'up', 13: 'down', 14: 'left', 15: 'right' },
  shared: { 0: 'go', 1: 'no' },
};
const ARROWS: Partial<Record<Command, number>> = { left: 14, right: 15 };

class Practice {
  private readonly controls = new Controls(COMMANDS);
  private readonly hud: PracticeHud;
  private readonly sound = new Sound();
  private readonly ships: TryShips;
  private readonly held = nothingHeld();
  private readonly hands = noHands();
  private readonly gauges: Gauges = { fuel: 1, boosts: 0 };
  private readonly events: momentum.FlightEvent[] = [];
  private spot = 0;
  private flight = flightAt(SPOTS[0]!, load());
  private readonly prev = structuredClone({
    ...this.flight,
    leg: null,
  }) as unknown as typeof this.flight;
  private carry = 0;
  private frames = 0;
  private repeat = 0;
  private landing: momentum.Landing | null = null;
  private watched: Body | null = null;
  private heat = 0;
  /** Seconds until a ship that has burnt up is there again. 0 while it flies. */
  private burnt = 0;
  private wasOut = false;
  private lastSaid = { words: '', at: 0 };

  constructor(
    private readonly view: FlightView,
    root: HTMLElement,
    private settings: Settings,
  ) {
    this.hud = new PracticeHud(root, {
      go: () => this.begin(),
      change: (row, by) => this.change(row, by),
      close: () => this.closeMenu(),
    });
    this.ships = new TryShips(view);
    this.controls.buttons = padPreset('bumpers');
    view.setCamera('free');
    view.setCameraValues(CAMERA_VALUES);
    view.setFreeLooks('nose');
    view.setShips([]);
    view.setEdgeRush(true);
    this.goTo(0);
    this.wear();
    this.fit();
    window.addEventListener('resize', () => view.resize());
  }

  private wear(): void {
    const command = `ship${this.settings.ship}` as 'ship0';
    void this.ships.press(command);
  }

  private fit(): void {
    this.controls.feel = {
      deadzone: TUNING.deadzone,
      sensitivity: this.settings.sensitivity,
    };
    this.view.setPicture(this.settings.picture);
    this.view.setLookStays?.(this.settings.lookStays);
  }

  private begin(): void {
    // A browser lets a page make sound only from a press on it. If it does not take this one, a click later does.
    this.sound.start(1);
    if (this.settings.isMuted) this.sound.toggle();
    this.controls.release();
    this.hud.hideCard();
    this.goTo(this.spot);
  }

  private get isFar(): boolean {
    return SPOTS[this.spot]!.isFar === true;
  }

  private goTo(spot: number): void {
    this.spot = (spot + SPOTS.length) % SPOTS.length;
    const { name, tell } = SPOTS[this.spot]!;
    this.flight = flightAt(SPOTS[this.spot]!, this.settings);
    copyState(this.prev, this.flight);
    this.carry = 0;
    this.events.length = 0;
    this.wasOut = false;
    this.heat = this.burnt = 0;
    this.view.setHeat?.(0, false);
    this.watched = null;
    this.view.setWatch?.(null);
    this.view.jump();
    this.sound.reset();
    this.hud.goTo(name, tell);
  }

  private change(row: number, by: -1 | 1): void {
    const before = this.settings;
    this.settings = { ...before, ...ROWS[row]!.turn(before, by) };
    retune(this.flight, this.settings, this.isFar);
    if (this.settings.ship !== before.ship) this.wear();
    if (this.settings.isMuted !== before.isMuted) this.sound.toggle();
    this.fit();
    save(this.settings);
    this.hud.showMenu(this.settings);
  }

  private closeMenu(): void {
    this.hud.closeMenu();
    this.controls.release();
  }

  private command(dt: number): void {
    const { hud, controls } = this;
    for (const command of controls.commands()) {
      if (hud.isCardUp) {
        if (command === 'go') this.begin();
      } else if (hud.isMenuOpen) {
        if (command === 'panel' || command === 'no') this.closeMenu();
        else if (command === 'up') hud.move(-1, this.settings);
        else if (command === 'down') hud.move(1, this.settings);
        else if (command === 'left') this.change(hud.chosen, -1);
        else if (command === 'right' || command === 'go') this.change(hud.chosen, 1);
        this.repeat = -TUNING.held.first;
      } else if (command === 'panel') hud.openMenu(this.settings);
      else if (command === 'watch') this.watch();
      else if (command === 'again') this.goTo(this.spot);
      else if (command === 'left') this.goTo(this.spot - 1);
      else if (command === 'right') this.goTo(this.spot + 1);
    }
    if (!hud.isMenuOpen || !ROWS[hud.chosen]!.share) return;
    // Held on a slider it goes on.
    const isHeld = (command: 'left' | 'right') => controls.seen().has(`pad${ARROWS[command]}`);
    const by = isHeld('left') ? -1 : isHeld('right') ? 1 : 0;
    if (by === 0) return;
    this.repeat += dt;
    if (this.repeat < TUNING.held.next) return;
    this.repeat = 0;
    this.change(hud.chosen, by);
  }

  private tick(): void {
    const s = this.flight;
    copyState(this.prev, s);
    this.controls.step();
    this.controls.read(this.held);
    // There is no ring to go back to.
    this.held.back = false;
    aim(
      this.held,
      {
        engine: 'rocket',
        invertPitch: this.settings.invertPitch,
        cameraRight: this.view.cameraRight(),
        cameraUp: this.view.cameraUp(),
      },
      this.hands,
    );
    if (this.isFar) driveFar(s, this.settings.slowsDown, TUNING.step);
    if (s.sling) {
      bendSwing(s, this.hands, TUNING.step);
      followWay(s, TUNING.step);
      // The stick has done its work. Only a dodge out of the sling still asks where it points.
      if (!this.hands.dodge) this.hands.pitch = this.hands.yaw = 0;
    } else if (!s.sling && !s.hold && this.held.roll === 0) levelOut(s, TUNING.step);
    momentum.stepFlight(s, toModel(this.hands), TUNING.step);
    keepUp(s);
    this.heat = heatAfter(this.heat, s, TUNING.step);
    if (this.heat >= 1) this.burnUp();
    for (const event of s.events) {
      this.events.push(event);
      const shake = SHAKES[event.type];
      if (shake && this.controls.device === 'pad') this.controls.shake(shake);
    }
  }

  /** What stands in the middle of the picture. Null for empty space. */
  private inView(): Body | null {
    const [r, u] = [this.view.cameraRight(), this.view.cameraUp()];
    return bodyIn(this.flight, [
      r[1] * u[2] - r[2] * u[1],
      r[2] * u[0] - r[0] * u[2],
      r[0] * u[1] - r[1] * u[0],
    ]);
  }

  /** Keeps the camera on what is in the middle of the picture. Again: the free camera, straight ahead. */
  private watch(): void {
    const had = this.watched;
    this.watched = had ? null : this.inView();
    this.view.setWatch?.(this.watched);
    if (this.watched) this.hud.say(`Locked on to ${this.watched.name}`);
    else this.hud.say(had ? 'Free camera' : 'Nothing to lock on to');
  }

  private burnUp(): void {
    const s = this.flight;
    this.burnt = TUNING.burnt;
    this.landing = s.hold = s.sling = null;
    s.events = [{ type: 'wreck', x: s.x, y: s.y, z: s.z }];
    this.hud.sayNow(null);
    this.hud.say('The star burned you up. Here is a new ship');
  }

  private tell(now: number): void {
    const s = this.flight;
    if (this.events.some(({ type }) => type === 'sling' || type === 'glide')) this.hud.hush();
    for (const event of this.events) {
      const words = wordsFor(event);
      if (!words) continue;
      if (words === this.lastSaid.words && now - this.lastSaid.at < TUNING.again) continue;
      this.lastSaid = { words, at: now };
      this.hud.say(words);
    }
    const out = isOut(s);
    if (out && !this.wasOut)
      this.hud.say('Edge of the practice area. You are being carried back in');
    this.wasOut = out;
    if (isHot(this.heat) && !s.hold)
      this.hud.sayNow('Hot! Turn away from the star or you will burn up');
    else if (s.hold)
      this.hud.sayNow(
        s.hold.isSliding
          ? 'Too fast to stay this close, so you are sliding out'
          : `Circling the star. Stick ${this.settings.invertPitch ? 'forward' : 'back'}: farther out. Let go of {sling} to leave`,
      );
    else if (s.sling)
      this.hud.sayNow('Left stick bends the swing any way. Let go of {sling} to fly off');
    else if (isStarInReach(s)) this.hud.sayNow('The star is in reach: hold {sling} to circle it');
    else this.hud.sayNow(this.landing && landingWords(this.landing));
  }

  private light(): void {
    const { held, hud, flight: s } = this;
    const [lookX, lookY] = this.controls.look();
    const did = (type: string) => this.events.some((event) => event.type === type);
    hud.light('thrust', held.thrust > 0);
    hud.light('reverse', held.reverse > 0);
    hud.light('turn', held.x !== 0 || held.y !== 0);
    hud.light('roll', held.roll !== 0);
    hud.light('look', Math.hypot(lookX, lookY) > TUNING.idle);
    hud.light('watch', this.watched !== null);
    hud.light('boost', held.boost || did('boost'));
    hud.light('dodge', did('dodge') || (s.dodgeSafe > 0 && s.stall === 0));
    hud.light('stop', s.stall > 0);
    hud.light('sling', s.sling !== null);
    hud.light('grab', s.hold !== null);
    hud.light('glide', s.gliding >= 0);
  }

  frame(dt: number, now: number): void {
    const { hud, controls, view } = this;
    controls.read(this.held);
    hud.showPad(controls.padStatus(), dt);
    if (controls.controllerNews() === 'left' && !hud.isCardUp) {
      hud.say('Controller lost. Press any button on it');
      if (!hud.isMenuOpen) hud.openMenu(this.settings);
    }
    this.command(dt);
    const isFlying = !hud.isCardUp && !hud.isMenuOpen;
    if (isFlying) {
      this.carry += Math.min(dt, TUNING.longestFrame);
      while (this.carry > 0 && this.burnt === 0) {
        this.tick();
        this.carry -= TUNING.step;
      }
      if (this.burnt === 0) {
        this.tell(now);
        this.light();
      } else {
        controls.settle();
        this.carry = 0;
        this.burnt -= Math.min(dt, TUNING.longestFrame);
        if (this.burnt <= 0) this.goTo(this.spot);
      }
    } else controls.settle();
    const s = this.flight;
    if (++this.frames % TUNING.landingEvery === 0) {
      this.landing =
        isFlying && this.burnt === 0 && s.gliding < 0 ? momentum.landingAhead(s) : null;
      view.setLanding(this.landing);
    }
    this.sound.frame(s, this.events, 0);
    const alpha = 1 + this.carry / TUNING.step;
    const [x, y] = controls.look();
    view.look(x, y);
    view.setHeat?.(this.heat, this.burnt > 0);
    const pick = this.watched ?? (isFlying && !s.hold ? this.inView() : null);
    view.setPick?.(pick && { ...pick, isHeld: this.watched !== null });
    // On the start card and in the settings the ship stands still.
    const frame = { alpha, dt: isFlying ? dt : 0, time: now };
    view.update(this.prev, s, frame, this.events, gaugesOf(s, this.gauges));
    this.events.length = 0;
    hud.update(
      {
        speed: speedOf(s),
        topSpeed: s.tuning.topSpeed,
        pull: pullShare(s),
        dodge: s.dodgeReady,
        heat: this.heat,
      },
      isFlying ? dt : 0,
    );
  }

  brief() {
    const s = this.flight;
    return {
      ...{ x: s.x, y: s.y, z: s.z, speed: speedOf(s), top: s.tuning.topSpeed, spot: this.spot },
      ...{ sling: s.sling && { ...s.sling }, hold: s.hold && { ...s.hold }, gliding: s.gliding },
      ...{ heat: this.heat, burnt: this.burnt },
      ...{ watched: this.watched?.name ?? null },
      ...{ card: this.hud.isCardUp, menu: this.hud.isMenuOpen },
    };
  }
}

const host = document.querySelector<HTMLElement>('#view')!;
const root = document.querySelector<HTMLElement>('#page')!;
const settings = load();
const loading = document.createElement('p');
loading.textContent = 'Loading the star and the asteroids…';
loading.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;margin:0';
document.body.append(loading);
try {
  const view = await openRealView(host, settings.picture);
  // Before the map is there, since it is built for it.
  view.setPlain?.(true);
  await view.load(SEEN_MAP);
  const page = new Practice(view, root, settings);
  loading.remove();
  if (window.location.hash === '#manual') {
    let now = 0;
    const step = (seconds: number): void => {
      now += seconds;
      page.frame(seconds, now);
    };
    Object.assign(window, {
      __practice: {
        advance(seconds: number, frameSeconds = 1 / 60): void {
          for (let left = seconds; left > 1e-9; left -= frameSeconds) step(frameSeconds);
        },
        brief: () => page.brief(),
      },
    });
    page.frame(0, now);
  } else {
    let last = 0;
    const loop = (ms: number): void => {
      requestAnimationFrame(loop);
      const now = ms / 1000;
      page.frame(last > 0 ? now - last : 0, now);
      last = now;
    };
    requestAnimationFrame(loop);
  }
} catch (error) {
  console.error(error);
  loading.textContent = 'The picture could not start. This page needs WebGL 2 in the browser.';
}

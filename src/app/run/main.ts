import '@/ui/fonts';
import '../crossing/crossing.css';
import './run.css';
import { fetchedMap, mapOf } from '@/pieces';
import { defaultQuality } from '@/render/core/quality';
import { openRun, type RunStage } from '@/render/run';
import { crossing, momentum, starRun } from '@/sim';
import { createRaceDisplay, type FlightData } from '@/ui/race';
import { createApproachDisplay } from '@/ui/race/approach';
import { createCrossingDisplay } from '@/ui/race/crossing';
import { createTimeline } from '@/ui/race/timeline';
import type { Commands } from '../controls/bindings';
import { aim, Controls, isTouched, noHands, nothingHeld } from '../controls/input';
import { Approaching, chartPlan } from '../crossing/approaching';
import { displayNow, displayPlan } from '../crossing/choices';
import { heardOf } from '../crossing/heard';
import { Joins } from '../crossing/joins';
import { fillMoment, newMoment } from '../crossing/moment';
import { arrivalOf, nextStarOf, starBeside } from '../crossing/next-star';
import { HULL } from '../proto/adapter';
import { crossingAhead } from '../proto/crossing';
import { el } from '../proto/dom';
import { Hints } from '../proto/hints';
import { keyboardRows, padRows, withoutBoosts } from '../proto/hud';
import { Sound } from '../proto/sound';
import { applySettings, cameraValues, loadSettings } from '../proto/tune';
import { flyCrew, racersOf } from './rivals';
import { fetchSystems, RACE, RunSession, runLine, runTuning, runUp } from './session';
import { type OtherRun, timelineOf } from './timeline';

/** The race as one flight: every system, its gate, a crossing and the arrival, with no cut and no loading between. */

const TUNING = {
  /** A longer frame than this is not caught up on, s. */
  longestFrame: 0.1,
  pixelRatio: 1.5,
  /** The flight's readouts fade for so long before the crossing's come, or its speed would seem to fall, s. */
  readoutsGo: 0.4,
  /** Full speed of the ship, cu/s, is so much of the speed of light. */
  lightAt: { speed: 600, share: 0.05 },
};

/** Which system the ship is in, or turning in to, from 0. */
const stageOf = ({ results }: starRun.StarRun): number => Math.ceil(results.length / 2);

type Command = 'run' | 'section' | 'go' | 'mute';
const COMMANDS: Commands<Command> = {
  keys: { KeyR: 'run', Enter: 'go', KeyT: 'section', KeyM: 'mute' },
  pad: { 8: 'run', 9: 'section' },
  shared: { 0: 'go' },
};

const host = document.getElementById('view')!;
const overlay = document.getElementById('display')!;
const page = document.getElementById('page')!;

async function start(): Promise<void> {
  const canvas = el('canvas');
  host.append(canvas);
  const systems = RACE.sections.filter((s) => s.type === 'system');
  const [{ game, view }] = await Promise.all([
    openRun(canvas, defaultQuality('high'), {
      stages: systems.length,
      hasOpening: RACE.opening !== undefined,
    }),
    fetchSystems(RACE),
  ]);
  const settings = loadSettings();
  const tuning = runTuning();
  const session = new RunSession(RACE, tuning);
  const controls = new Controls<Command>(COMMANDS);
  controls.keys = settings.keys;
  controls.buttons = settings.buttons;
  controls.feel = { deadzone: settings.deadzone, sensitivity: settings.sensitivity };
  const sound = new Sound();
  const race = createRaceDisplay(overlay, { again: () => {}, next: () => {}, watch: () => {} });
  const cross = createCrossingDisplay(overlay);
  const approaching = new Approaching(overlay, controls);
  const timeline = createTimeline(overlay);
  const held = nothingHeld();
  const hands = noHands();
  const moment = newMoment();
  const joins = new Joins();
  const hints = new Hints();
  let pilot: momentum.Pilot | null = null;
  let isFlying = false;
  let section: starRun.Section['type'] | null = null;
  let flown: momentum.Flight | null = null;
  /** Off only in checks, to fly on without a picture. */
  let draws = true;
  let since = 0;
  /** How the crossing now flown is shown, for its last picture. Null outside of one. */
  let arrivesAs: crossing.Showing | null = null;
  /** Time left for the flight's readouts to fade, s. */
  let leaving = 0;
  let clock = 0;

  /** The sliders and the way the ship turns go by the settings of the flight's page and by the device in use. */
  const settle = () => {
    applySettings(settings, tuning, controls.device);
    // A run rests the sky and gives nothing for a chain, whatever the page says.
    Object.assign(tuning, { ringChain: false });
  };
  settle();
  for (const one of [...view.flights, ...view.crossings])
    one.setCameraValues(cameraValues(settings));
  for (const flight of view.flights) {
    flight.setCamera('free');
    flight.setFreeLooks(settings.freeLooks);
    flight.setRoofRules({ ring: settings.ringRoof, free: settings.freeRoof });
    flight.setWorldIsDown(settings.worldIsDown);
  }

  const fly = (s: momentum.Flight): momentum.FlightInput => {
    controls.step();
    controls.read(held);
    if (pilot) return pilot(s);
    const { right, up } = view.flight.cameraAxes();
    return aim(
      held,
      {
        engine: 'rocket',
        invertPitch: settings.invertPitch,
        cameraRight: right,
        cameraUp: up,
      },
      hands,
    );
  };

  const line = el('p', 'line');
  const button = (text: string, does: () => void) => {
    const node = el('button', '', text);
    node.type = 'button';
    node.onclick = () => {
      node.blur();
      does();
    };
    return node;
  };
  const copy = button('Copy', () => {
    navigator.clipboard.writeText(line.textContent ?? '').then(
      () => {
        copy.textContent = 'Copied';
      },
      () => {
        // Refused inside a frame: the line is selected, for the player's own copy.
        getSelection()?.selectAllChildren(line);
        copy.textContent = 'Selected';
      },
    );
  });
  const keyRows = () => {
    const rows =
      controls.device === 'pad'
        ? padRows(settings, controls.padStatus().names)
        : keyboardRows(settings);
    // Everybody comes into a system without boosts.
    return withoutBoosts(rows).map(([caps, does]) => ({
      keys: caps.map(({ name }) => name),
      does,
    }));
  };
  const go = button('Go', () => begin());
  go.className = 'go';
  /** The first system's chart, to be read before the race and not in its three seconds. */
  const firstChart = el('div', 'first-chart');
  const words = el(
    'div',
    'words',
    el('h1', '', 'Two stars'),
    el(
      'p',
      '',
      'The race begins as you brake. Pick your side of the star, or leave it to the computer.',
    ),
    el('p', '', 'Fly close to the star to charge the drive. The gate opens when it holds enough.'),
    el('p', '', 'More charge makes the crossing after the gate shorter. Is it worth the time?'),
    go,
  );
  const card = el('section', 'card is-start', el('div', 'start', words, firstChart));
  page.append(
    card,
    el('div', 'result', line, copy),
    el(
      'div',
      'again',
      button('Again (R)', () => restart()),
      button('This part (T)', () => restartSection()),
    ),
  );

  const show = (what: 'choices' | 'crossing' | 'result') => {
    page.dataset.shows = what;
  };

  /** The ship comes out of a crossing before its mark, and turns on the way there. */
  const before = runUp(RACE);
  const picture: Parameters<Approaching['update']>[3] = {
    arriveAt: (mark, shell) =>
      view.crossing.arriveAt(mark, { ...shell, before: shell.before + before }),
  };

  const readouts = overlay.firstElementChild as HTMLElement;
  function fadeReadouts(dt: number): void {
    if (leaving <= 0) return;
    leaving -= dt;
    const isGone = leaving <= 0;
    readouts.style.opacity = isGone ? '' : `${leaving / TUNING.readoutsGo}`;
    if (!isGone) return;
    overlay.classList.remove('is-leaving');
    race.show(false);
  }

  /** The picture and the display follow the section being flown. `dt` is the frame in which it may have changed, s. */
  function follow(dt = 0): void {
    const { run, flight } = session;
    if (session.isThere && flown !== flight) {
      flown = flight;
      section = 'system';
      const stage = stageOf(run);
      if (arrivesAs) {
        // Its last moment, from which the flight goes on.
        fillMoment(moment, arrivesAs, run.moment, arrivesAs.total);
        view.cross(moment, { alpha: 1, dt: 0, time: clock });
        view.arrive();
      } else {
        view.show('flight', stage);
        view.flight.jump();
      }
      arrivesAs = null;
      cross.show(false);
      approaching.hide();
      sound.crossing(null);
      leaving = 0;
      readouts.style.opacity = '';
      overlay.classList.remove('is-leaving');
      hints.reset();
      race.prompt(null);
      race.show(isFlying);
      return;
    }
    if (session.isThere || !run.crossing || (section === 'crossing' && since >= 0)) return;
    const isOpening = starRun.isOpening(run);
    // Begun again, a crossing has no gate to come from.
    if (section === 'system' && flight.outcome !== null && !isOpening) {
      // The flight's camera first goes with the ship as far as the gate, which it passed within this frame.
      const toGate = Math.max(0, dt - session.shown);
      view.crossing.look(...controls.look());
      view.flight.update(flight, flight, { alpha: 1, dt: toGate, time: clock }, []);
      sound.frame(flight, session.events, 0);
      session.events.length = 0;
      view.leave(flight);
    } else {
      view.show('crossing', isOpening ? -1 : (run.results.length - 1) / 2);
      view.crossing.jump();
    }
    section = 'crossing';
    since = 0;
    // Behind the start card stands the first picture of the opening, and its readouts wait.
    if (!isFlying) return;
    joins.start();
    if (isOpening) race.show(false);
    else {
      leaving = TUNING.readoutsGo;
      overlay.classList.add('is-leaving');
    }
    cross.show(true);
    const { crossing: c } = run;
    const { before: lastRun, showing } = session;
    // Nobody has gained anything on anybody before the first system.
    const racers = isOpening ? undefined : racersOf(run, crew, lastRun);
    const next = starRun.awaitedSystem(run);
    const shown = displayPlan(crossing, c, { racers, showing });
    cross.start({ ...shown, isLast: next === null }, isOpening);
    const chart = next && charts.get(next);
    const last = session.arrivalBefore;
    approaching.hide();
    if (chart) approaching.start(chart, last ? [{ name: 'Last time', ...last }] : []);
  }

  function begin(): void {
    if (isFlying) return;
    sound.start(1);
    isFlying = true;
    // The opening begins now, with its readouts.
    if (starRun.isOpening(session.run)) since = -1;
    controls.release();
    race.show(session.isThere);
    race.keys(keyRows());
    show('crossing');
  }
  function restart(): void {
    timeline.show(null);
    session.restart();
    since = -1;
    arrivesAs = null;
    isFlying = false;
    begin();
  }
  function restartSection(): void {
    if (starRun.isOver(session.run)) {
      restart();
      return;
    }
    session.restartSection();
    since = -1;
    arrivesAs = null;
    show('crossing');
  }

  const data = (s: momentum.Flight): FlightData => {
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    const { lightAt } = TUNING;
    const { run } = session;
    const ahead = run.plan.sections[2 * stageOf(run) + 1];
    return {
      speed,
      // The clock and the charge show only on a course, which a system is.
      rings: { taken: 0, of: 0 },
      charge: { level: s.charge, light: s.light, isFolded: s.folded > 0 },
      crossing: ahead?.type === 'crossing' ? crossingAhead(s, ahead.lightYears) : null,
      seconds: starRun.shipClock(session.run),
      fuel: s.fuel / s.tuning.maxFuel,
      isReserve: s.isDry,
      hull: 0,
      hullOf: 0,
      hits: s.hits,
      lightShare: (speed / lightAt.speed) * lightAt.share,
    };
  };

  function drawFlight(dt: number): void {
    const { flight, prev, events } = session;
    const frame = { alpha: session.alpha, dt, time: clock };
    const isOpen = momentum.isOpen(flight);
    // The skies of the crossing are painted meanwhile, a strip in each frame.
    view.crossing.idle(frame);
    view.flight.setLock(isOpen ? -1 : 0);
    view.flight.look(...controls.look());
    view.flight.update(prev, flight, frame, events);
    sound.frame(flight, events, 0);
    for (const { type } of events) if (type === 'hit') race.notice({ kind: 'hit' });
    events.length = 0;
    const shown = data(flight);
    race.update(shown);
    const hint = hints.see(flight, isOpen, shown.crossing?.rate ?? null, dt);
    race.prompt(hint ? [hint] : null);
    if (draws) game.render(frame);
  }

  /** The pilot's own last run, and before there is one the run of the best of the crew. */
  function toCompare(): OtherRun | null {
    const { before } = session;
    if (before) return { name: 'Last time', isOwn: true, results: before };
    const [best] = crew;
    return best ? { name: best.name, isOwn: false, results: best.results } : null;
  }

  function drawCrossing(dt: number, took: number): void {
    const { run, showing } = session;
    arrivesAs = showing;
    const isThere = starRun.isOver(run);
    if (isThere) since += dt;
    fillMoment(moment, showing, run.moment, isThere ? showing.total + since : session.shown);
    joins.see(showing, moment.seconds, took);
    const frame = { alpha: 1, dt, time: clock };
    const { approach } = run;
    view.crossing.look(...controls.look());
    if (approach && isFlying) approaching.update(approach, run.moment, settings.keys, picture);
    view.cross(moment, frame);
    sound.crossing(heardOf(run.crossing!, run.moment));
    cross.update(displayNow(run.moment, starRun.shipClock(run)), dt);
    if (draws) game.render(frame);
    if (isThere && !cross.isTalking() && page.dataset.shows !== 'result') {
      line.textContent = `${runLine(run)} · ${joins}`;
      copy.textContent = 'Copy';
      cross.show(false);
      timeline.show(timelineOf(run, toCompare()));
      show('result');
    }
  }

  /** `took` is the true time since the last frame, however long, for the line of the result. */
  function frame(dt: number, took = dt): void {
    clock += dt;
    controls.settle();
    controls.read(held);
    settle();
    for (const command of controls.commands()) {
      if (command === 'mute') sound.toggle();
      else if (command === 'run') restart();
      else if (command === 'section') restartSection();
      else if (starRun.isOver(session.run)) restart();
      else begin();
    }
    follow();
    const waits = !isFlying;
    if (waits) showFirstChart();
    if (!waits) {
      // The list of keys is for the start. What is seen on an arrival stands clear.
      if ((session.run.system && isTouched(held)) || session.run.results.length > 0)
        race.keys(null);
      session.steer(held);
      session.advance(dt, fly);
      follow(dt);
    }
    fadeReadouts(dt);
    if (section === 'crossing') drawCrossing(waits ? 0 : dt, took);
    else drawFlight(waits ? 0 : dt);
  }

  const fit = () =>
    game.resize(
      Math.max(1, host.clientWidth),
      Math.max(1, host.clientHeight),
      Math.min(devicePixelRatio || 1, TUNING.pixelRatio),
    );
  addEventListener('resize', fit);
  fit();
  race.show(false);
  cross.show(false);
  show('choices');

  // Whom the player meets on the boards of the crossing. They fly the same system in the same
  // ship, before the page is up.
  const crew = flyCrew(RACE, tuning);

  // Everything is built while the start card is up, so that nothing is left to build on the way.
  const legs = systems.map((one) => session.legOf(one));
  /** By the system that a crossing comes to. */
  const charts = new Map(
    systems.map((one, i) => [one, nextStarOf(mapOf(one.map)!.name, legs[i]!)?.chart ?? null]),
  );
  const preview = createApproachDisplay(firstChart);
  let previewFor: typeof controls.device | null = null;
  /** The keys it names are those of the device in use. */
  function showFirstChart(): void {
    if (previewFor === controls.device) return;
    previewFor = controls.device;
    const chart = charts.get(systems[0]!);
    const shell = arrivalOf(legs[0]!);
    if (!chart || !shell) return;
    preview.start(chartPlan(chart, shell, controls, settings.keys));
    preview.update({ mark: shell.own, isLocked: false, others: [] });
  }
  const stages = legs.map((leg, i): RunStage => {
    const out = RACE.sections[2 * i + 1];
    if (out?.type !== 'crossing') throw new Error('A race ends with an arrival');
    const shell = arrivalOf(leg);
    return {
      ...{ leg, lightYears: out.lightYears },
      ...(shell && {
        arrival: { course: [...shell.course], up: [...shell.up], before: shell.before + before },
        star: starBeside(leg, shell),
      }),
    };
  });
  await view.load(stages, HULL, RACE.opening?.lightYears);

  let last: number | null = null;
  const loop = (ms: number) => {
    const took = last === null ? 0 : (ms - last) / 1000;
    last = ms;
    frame(document.hidden ? 0 : Math.min(TUNING.longestFrame, took), took);
    requestAnimationFrame(loop);
  };
  // For checks without a graphics card (tools/run-frames.mjs): the page draws only when told to, `step(dt)`, flies on
  // without a picture with `skip(dt)`, and a pilot may fly it.
  Object.assign(window, {
    step: frame,
    skip: (dt: number) => {
      draws = false;
      frame(dt);
      draws = true;
    },
    flyAs: (name: 'cadet' | 'pilot' | 'ace' | 'legend') => {
      // A line is for one system, so each flight gets a pilot of its own.
      let at: momentum.Flight['leg'] | null = null;
      let own: momentum.Pilot | null = null;
      pilot = (s) => {
        if (at !== s.leg || !own) {
          at = s.leg;
          const { map } = systems[legs.indexOf(at)]!;
          own = momentum.linePilot(fetchedMap(map)!.lines!()[name]);
        }
        return own(s);
      };
    },
    session,
  });
  if (location.hash === '#step') frame(0);
  else requestAnimationFrame(loop);
}

start().catch((error: unknown) => {
  console.error(error);
  page.dataset.shows = 'choices';
  page.replaceChildren(el('section', 'card', 'This page needs WebGL 2, and could not start here.'));
});

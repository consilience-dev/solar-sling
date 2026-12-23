import { derive, makeRng } from '@/core';
import { run as runLogic } from '@/sim';
import { bests, missesSpicyPaint, seat } from '@/ui/screens/ending/state';
import { EMPTY_HUD, menuHud } from '../hud';
import type { GameContext, Mode } from '../types';

const TUNING = {
  /** How long autoplay looks at a menu before it chooses. */
  autoplayTicks: 30,
};

const nothing = () => {};

export const titleMode = (game: GameContext): Mode => ({
  enter() {
    game.deps.store.hud.value = { ...EMPTY_HUD, mode: 'title' };
    game.deps.moves.over('title');
  },
  tick: nothing,
  frame: nothing,
  exit: nothing,
});

/** Runs `choose` once autoplay has waited a moment. */
function patient(game: GameContext, choose: () => void) {
  let waited = 0;
  return {
    restart: () => {
      waited = 0;
    },
    tick: () => {
      if (!game.autoplay || ++waited < TUNING.autoplayTicks) return;
      waited = 0;
      choose();
    },
  };
}

export interface MapMode extends Mode {
  choose(nodeId: number): void;
}

export function mapMode(game: GameContext): MapMode {
  const choose = (nodeId: number) => {
    const { run, map } = game.session;
    if (!runLogic.canTravel(run, map, nodeId)) return;
    runLogic.chooseDestination(run, map, nodeId);
    game.go('cruise');
  };
  const autoplay = patient(game, () => {
    const { run, map } = game.session;
    const routes = map.edges.filter((e) => e.from === run.nodeId);
    const turn = (bearing: number) => Math.abs(bearing - run.exitBearing);
    routes.sort((a, b) => turn(a.bearing) - turn(b.bearing));
    if (routes[0]) choose(routes[0].to);
  });
  return {
    enter() {
      const { run, map } = game.session;
      autoplay.restart();
      game.deps.content.beforeChoice?.(map, run);
      game.publish();
      game.deps.store.hud.value = menuHud(game.session, 'map', game.session.balance);
      // With one way on there is nothing to choose, and nothing to explain.
      if (map.edges.filter((e) => e.from === run.nodeId).length > 1)
        game.deps.coach.openMenu('route');
    },
    tick: autoplay.tick,
    frame: nothing,
    exit: nothing,
    choose,
  };
}

export interface UpgradeMode extends Mode {
  choose(card: number | null): void;
  /** Pays for new cards, if the offer allows it. */
  reroll(): void;
}

export function upgradeMode(game: GameContext): UpgradeMode {
  const choose = (card: number | null) => {
    const { run } = game.session;
    if (card !== null && !run.offer?.cards[card]) return;
    const accepted = runLogic.acceptCard(run, card, game.session.balance);
    game.deps.store.hud.value = menuHud(game.session, 'upgrade', game.session.balance);
    if (run.phase === 'upgrade') game.publish();
    else game.followRun();
    // Last, because opening the map clears older messages.
    if (accepted && card !== null) game.deps.crew.say('upgrade');
  };
  const reroll = () => {
    const { run, spec } = game.session;
    const { reroll: price } = run.offer ?? {};
    if (!price) return;
    // Every draw has its own stream, and a run that is continued later gets the same one.
    const { config, history, res } = run;
    const rng = makeRng(derive(config.seed, 'reroll', history.length, res.scrap, price.scrap));
    if (!runLogic.rerollOffer(run, spec!, rng, game.session.balance)) return;
    game.publish();
    game.deps.store.hud.value = menuHud(game.session, 'upgrade', game.session.balance);
  };
  const autoplay = patient(game, () => {
    const card = game.session.run.offer?.cards.findIndex((c) => c.affordable) ?? -1;
    choose(card < 0 ? null : card);
  });
  return {
    enter() {
      const { run, map } = game.session;
      // A run that was continued comes here without having flown the system.
      game.session.spec ??= game.deps.content.system(map, run.nodeId);
      const { spec } = game.session;
      autoplay.restart();
      // Each stage draws from its own stream, so a run that is continued later sees the same cards.
      const rng = makeRng(derive(run.config.seed, 'offers', run.history.length));
      if (!run.offer) runLogic.makeOffer(run, spec, rng, game.session.balance);
      game.publish();
      game.deps.store.hud.value = menuHud(game.session, 'upgrade', game.session.balance);
      if (spec.archetype === 'outpost') game.deps.crew.say('outpost', spec);
      const isShop = run.offer?.cards.some(({ cost }) => cost.scrap + cost.exotic > 0);
      game.deps.coach.openMenu(isShop ? 'shop' : 'cards');
    },
    tick: autoplay.tick,
    frame: nothing,
    exit: nothing,
    choose,
    reroll,
  };
}

export const endingMode = (game: GameContext): Mode => ({
  enter() {
    const { run, map, progress } = game.session;
    game.deps.tally.publish();
    // The records from before this run, so the ending can say that they fell.
    bests.value = progress?.bestsFor(run) ?? { score: null, daily: null };
    missesSpicyPaint.value = progress?.missesSpicyPaint(run) ?? false;
    progress?.end(run, map);
    seat.value = run.status === 'won' ? runLogic.tableFor(run, map, game.session.balance) : null;
    game.publish();
    game.deps.store.hud.value = menuHud(game.session, 'ending', game.session.balance);
    game.deps.crew.ending(game.session.run);
  },
  tick: nothing,
  frame: nothing,
  exit: nothing,
});

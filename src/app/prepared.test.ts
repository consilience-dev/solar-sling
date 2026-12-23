import { describe, expect, it, vi } from 'vitest';
import type { BalanceConfig, Certificate } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { generateLeg } from '@/gen/leg';
import { generateSystem, homeSystem } from '@/gen/systems';
import { run as runLogic } from '@/sim';
import { doggyBag } from '@/ui/screens/upgrade';
import { describe as describeMenu } from './debug/choices';
import { generatedContent } from './generated';
import { preparedContent } from './prepared';
import { CONFIG, headlessGame, tickUntil } from './test-kit';
import type { GenKit } from './worker/engine';
import { type StartHost, sliceHost } from './worker/host';
import { StageService } from './worker/service';

/** The real generators with a made-up certificate, because a proof takes seconds. */
const kit: GenKit = {
  // biome-ignore lint/correctness/useYield: one step is enough here
  *system({ node, ...ctx }, balance) {
    const spec = (node.layer === 0 ? homeSystem : generateSystem)(node, { ...ctx, balance });
    const certificate = { ok: true, ace: { dw: 0.42 }, passThroughLanes: [2] };
    return {
      spec,
      certificate: certificate as unknown as Certificate,
      attempts: 1,
      usedFallback: false,
    };
  },
  leg: (map, fromNode, balance) => generateLeg(map, fromNode, { balance }),
  fallback: ({ node, ...ctx }, balance) =>
    (node.layer === 0 ? homeSystem : generateSystem)(node, { ...ctx, balance }),
};
/** With hunger switched on, so that the rules about it can be tested as well. */
const HUNGRY: BalanceConfig = {
  ...DEFAULT_BALANCE,
  difficulty: {
    ...DEFAULT_BALANCE.difficulty,
    main: { ...DEFAULT_BALANCE.difficulty.main, hungerMul: 1, starve: 'death' },
  },
};
/** Never answers. */
const silent: StartHost = () => ({ kind: 'slices', send: () => {}, dispose: () => {} });

function setup(host: StartHost = sliceHost(kit)) {
  let time = 0;
  const content = preparedContent(
    DEFAULT_BALANCE,
    (onChange) =>
      new StageService({
        balance: DEFAULT_BALANCE,
        kit,
        hosts: [host],
        onChange,
        now: () => time,
      }),
  );
  const game = headlessGame({ content, balance: HUNGRY });
  game.startRun(CONFIG);
  return {
    game,
    content,
    wait: (ms: number) => {
      time += ms;
    },
  };
}
type Setup = ReturnType<typeof setup>;

/** Ends the stage in flight and flies on to the next system. */
function flyOn({ game }: Setup, entryQuality = 1) {
  if (game.isChoosingLane) game.chooseLane(1);
  game.transitState!.outcome = 'exited';
  tickUntil(game, () => game.mode === 'upgrade', 1000);
  game.chooseUpgrade(null);
  const { run, map } = game.session;
  const closed = game.deps.store.data.value.closedNodes!;
  const route = map.edges.find((e) => e.from === run.nodeId && !closed.includes(e.to))!;
  game.chooseDestination(route.to);
  const s = game.cruiseState!;
  Object.assign(s, { outcome: 'arrived', arrivedNode: route.to, entryQuality });
  tickUntil(game, () => game.mode !== 'cruise', 1000);
}

describe('prepared content', () => {
  it('starts at home at once, whatever the background does', () => {
    const { game } = setup(silent);
    expect([game.isPlotting, game.isChoosingLane]).toEqual([false, true]);
  });

  it('gives the same map as the generators alone', () => {
    const { game } = setup();
    expect(game.session.map).toEqual(generatedContent(DEFAULT_BALANCE).map(CONFIG));
  });

  it('shows "plotting course" until the layout is there, and flies the hand-checked one in the end', () => {
    const world = setup(silent);
    const { game, wait, content } = world;
    flyOn(world);
    expect([game.mode, game.isPlotting, game.isChoosingLane, game.isFlying]).toEqual([
      'transit',
      true,
      false,
      false,
    ]);
    expect(describeMenu(game)?.title).toBe('Plotting course');
    game.chooseLane(1);
    game.tick();
    expect(game.transitState).toBeNull();
    wait(1000);
    game.tick();
    expect([game.isPlotting, game.isChoosingLane]).toEqual([false, true]);
    expect(game.session.spec!.nodeId).toBe(game.session.run.nodeId);
    expect(content.service.report().stages.late).toBe(1);
  });

  it('can be left while plotting', () => {
    const world = setup(silent);
    flyOn(world);
    world.game.abandonRun();
    expect([world.game.mode, world.game.isPlotting]).toEqual(['ending', false]);
    world.game.startRun(CONFIG);
    expect(world.game.isChoosingLane).toBe(true);
  });

  it('enters by the certified lane after a poor approach, and records the certified gain', async () => {
    const world = setup();
    const { game, content } = world;
    // Slices run on timers, so the background gets its turn between the ticks.
    await vi.waitFor(() => expect(content.service.report().prepared.length).toBeGreaterThan(3));
    flyOn(world, 0);
    await vi.waitFor(() => {
      game.tick();
      expect(game.transitState).not.toBeNull();
    });
    const { nodeId } = game.session.run;
    expect(content.defaultLane!(nodeId)).toBe(2);
    expect(game.transitState!.x).toBeCloseTo(game.session.spec!.entryLanes[2]!.offset, 0);
    game.transitState!.outcome = 'exited';
    tickUntil(game, () => game.mode !== 'transit', 1000);
    expect(game.session.run.history.at(-1)!.dwAce).toBe(0.42);
  });

  it('asks for the speed on entry, with what the tailwind adds', () => {
    const { game, content } = setup();
    const { run } = game.session;
    const update = vi.spyOn(content.service, 'update');
    run.perks.push('tailwind');
    content.follow!();
    expect(update.mock.lastCall![0].w).toBeCloseTo(run.w + 0.02, 12);
  });

  it('refreshes the closed routes when the background has learned something', () => {
    const world = setup(silent);
    const { game, content } = world;
    game.chooseLane(1);
    game.transitState!.outcome = 'exited';
    tickUntil(game, () => game.mode === 'upgrade', 1000);
    game.session.run.res.snacks = 5;
    game.chooseUpgrade(null);
    const { run, map } = game.session;
    expect(game.deps.store.data.value.closedNodes).toEqual([]);
    const open = map.nodes.find((n) => n.layer === 1 && !n.lifeline && n.archetype !== 'outpost')!;
    // With few enough snacks, one system is a dead end once it is known to give no speed.
    content.aceGainOf = (id) => (id === open.id ? 0 : 3);
    const closed = () => runLogic.closedNodes(run, map, content.aceGainOf!, HUNGRY);
    while (closed().length === 0 && run.res.snacks > 0) run.res.snacks -= 0.05;
    content.onChange!();
    expect(game.deps.store.data.value.closedNodes).toEqual([open.id]);
    game.chooseDestination(open.id);
    expect(game.mode).toBe('map');
  });

  it('hands a guest the rations of a lifeline kiosk and tells the shop', () => {
    const { game, content } = setup();
    const { run } = game.session;
    content.kioskRations = () => 2;
    game.chooseLane(1);
    game.session.spec = { ...game.session.spec!, archetype: 'outpost' };
    const s = game.transitState!;
    s.res.snacks = 1;
    s.outcome = 'docked';
    tickUntil(game, () => game.mode === 'upgrade', 1000);
    expect(run.res.snacks).toBeGreaterThanOrEqual(3);
    expect(doggyBag.value).toBeCloseTo(run.res.snacks - 1, 9);
  });
});

import type { BalanceConfig, RunState } from '@/contracts';
import { run as runLogic } from '@/sim';
import type { ContentSource } from './content';
import { generatedContent, standInFor } from './generated';
import type { StageService } from './worker';

/**
 * Generated content whose systems come from the background service, each with a certificate that says it
 * can be flown. The map and the lifelines are the same as in `generatedContent`.
 */
export function preparedContent(
  balance: BalanceConfig,
  createService: (onChange: () => void) => StageService,
): ContentSource & { service: StageService } {
  const service = createService(() => source.onChange?.());
  let run: RunState | null = null;
  const entryW = () => runLogic.entryRapidity(run!, balance);
  const summary = () => {
    const { phase, nodeId, targetNodeId } = run!;
    return { phase, nodeId, targetNodeId, w: entryW() };
  };
  /** Systems flown as a stand-in: their certificate is about another layout. */
  const standIns = new Set<number>();
  const { map, beforeChoice, kioskRations } = generatedContent(balance);

  const source: ContentSource & { service: StageService } = {
    service,
    map,
    beforeChoice,
    kioskRations,
    report: () => service.report(),
    begin(galaxy, newRun) {
      run = newRun;
      standIns.clear();
      service.begin(galaxy, summary());
    },
    follow() {
      if (run) service.update(summary());
    },
    system(_, nodeId) {
      const stage = service.stage(nodeId, entryW());
      if (!stage) return null;
      const standIn = standInFor(stage.spec);
      if (standIn) standIns.add(nodeId);
      return standIn ?? stage.spec;
    },
    leg: (_, fromNode) => service.leg(fromNode),
    defaultLane: (nodeId) =>
      standIns.has(nodeId) ? undefined : service.certificateOf(nodeId)?.passThroughLanes[0],
    aceGainOf: (nodeId) => (standIns.has(nodeId) ? null : service.aceGainOf(nodeId)),
  };
  return source;
}

import type { BalanceConfig, RunState } from '@/contracts';
import { run as runLogic } from '@/sim';
import type { ContentSource } from './content';
import { generatedContent } from './generated';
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
  const { map, beforeChoice, kioskRations } = generatedContent(balance);

  const source: ContentSource & { service: StageService } = {
    service,
    map,
    beforeChoice,
    kioskRations,
    report: () => service.report(),
    begin(galaxy, newRun) {
      run = newRun;
      service.begin(galaxy, summary());
    },
    follow() {
      if (run) service.update(summary());
    },
    system(_, nodeId) {
      return service.stage(nodeId, entryW())?.spec ?? null;
    },
    leg: (_, fromNode) => service.leg(fromNode),
    defaultLane: (nodeId) => service.certificateOf(nodeId)?.passThroughLanes[0],
    aceGainOf: service.aceGainOf,
  };
  return source;
}

import { Button, Panel, Screen } from '../../components/controls';

/** Placeholder. */
export function CodexScreen({ onClose }: { onClose: () => void }) {
  return (
    <Screen label="Codex" onBack={onClose} dim modal>
      <Panel>
        <h2 class="ui-heading">Codex</h2>
        <Button autofocus onClick={onClose}>
          Back
        </Button>
      </Panel>
    </Screen>
  );
}

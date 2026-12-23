import { Button, Panel, Screen } from '../../components/controls';

export function SettingsScreen({ onClose }: { onClose: () => void }) {
  return (
    <Screen label="Settings" onBack={onClose} dim modal>
      <Panel>
        <h2 class="ui-heading">Settings</h2>
        <Button autofocus onClick={onClose}>
          Back
        </Button>
      </Panel>
    </Screen>
  );
}

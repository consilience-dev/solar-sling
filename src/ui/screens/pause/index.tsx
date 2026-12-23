import { Button, Panel, Screen } from '../../components/controls';
import { useOverlay, useStore } from '../../context';

export function PauseScreen() {
  const { actions } = useStore();
  const overlay = useOverlay();
  const resume = () => actions.pause(false);
  return (
    <Screen label="Paused" onBack={resume} dim modal>
      <Panel>
        <h2 class="ui-heading">Paused</h2>
        <Button variant="primary" autofocus onClick={resume}>
          Resume
        </Button>
        <Button onClick={() => (overlay.value = 'settings')}>Settings</Button>
      </Panel>
    </Screen>
  );
}

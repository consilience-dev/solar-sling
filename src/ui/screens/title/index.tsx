import { Button, Panel, Screen } from '../../components/controls';
import { useOverlay, useStore } from '../../context';

export function TitleScreen() {
  const { actions } = useStore();
  const overlay = useOverlay();
  const start = () =>
    actions.startRun({ seed: null, difficulty: 'main', length: 'full', daily: false });
  return (
    <Screen label="Solar Sling" onBack={() => {}}>
      <Panel>
        <h1 class="ui-heading">Solar Sling</h1>
        <Button variant="primary" autofocus onClick={start}>
          New run
        </Button>
        <Button onClick={() => (overlay.value = 'codex')}>Codex</Button>
        <Button onClick={() => (overlay.value = 'settings')}>Settings</Button>
      </Panel>
    </Screen>
  );
}

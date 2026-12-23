import './pause.css';
import { useSignal } from '@preact/signals';
import { Button, Panel, Screen } from '../../components/controls';
import { useOverlay, useStore } from '../../context';

export function PauseScreen() {
  const { actions } = useStore();
  const overlay = useOverlay();
  const confirming = useSignal(false);
  const resume = () => actions.pause(false);
  const cancel = () => {
    confirming.value = false;
  };

  if (confirming.value) {
    return (
      <Screen key="confirm" label="Abandon this run?" onBack={cancel} dim modal>
        <Panel class="pause pause--ask">
          <h2 class="ui-heading">Abandon this run?</h2>
          <p>The crew turns back hungry, and this journey is over.</p>
          <Button autofocus onClick={cancel}>
            Keep flying
          </Button>
          <Button variant="danger" onClick={() => actions.abandonRun()}>
            Abandon run
          </Button>
        </Panel>
      </Screen>
    );
  }
  return (
    <Screen key="pause" label="Paused" onBack={resume} dim modal>
      <Panel class="pause">
        <h2 class="ui-heading">Paused</h2>
        <Button variant="primary" autofocus onClick={resume}>
          Resume
        </Button>
        <Button
          onClick={() => {
            overlay.value = 'settings';
          }}
        >
          Settings
        </Button>
        <Button
          onClick={() => {
            overlay.value = 'codex';
          }}
        >
          Codex
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            confirming.value = true;
          }}
        >
          Abandon run
        </Button>
      </Panel>
    </Screen>
  );
}

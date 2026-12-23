import { Button, Panel, Screen } from '../../components/controls';
import { useStore } from '../../context';

/** Placeholder. */
export function EndingScreen() {
  const store = useStore();
  return (
    <Screen label="Run over" dim>
      <Panel>
        <h2 class="ui-heading">Run over</h2>
        <Button autofocus onClick={() => store.actions.backToTitle()}>
          Back to title
        </Button>
      </Panel>
    </Screen>
  );
}

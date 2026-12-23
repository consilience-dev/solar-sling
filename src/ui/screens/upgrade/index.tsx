import { Button, Panel, Screen } from '../../components/controls';
import { useStore } from '../../context';

/** Placeholder. */
export function UpgradeScreen() {
  const store = useStore();
  return (
    <Screen label="Upgrades" dim>
      <Panel>
        <h2 class="ui-heading">Upgrades</h2>
        <Button autofocus onClick={() => store.actions.chooseUpgrade(null)}>
          Skip
        </Button>
      </Panel>
    </Screen>
  );
}

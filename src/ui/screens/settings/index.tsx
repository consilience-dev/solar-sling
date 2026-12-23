import './settings.css';
import type { QualityTier } from '@/contracts';
import { Button, Panel, Screen } from '../../components/controls';
import { type Choice, ChoiceField, SliderField, SwitchField } from '../../components/fields';
import { useStore } from '../../context';

const TIERS: ReadonlyArray<Choice<QualityTier>> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'ultra', label: 'Ultra' },
];

const CONTROLS = [
  {
    device: 'Keyboard',
    anchor: 'Space',
    steer: 'A D or arrows',
    boost: 'W, Up or Shift',
    pause: 'Esc or P',
  },
  { device: 'Mouse', anchor: 'Hold left', steer: 'Point (cruise)', boost: '–', pause: 'Button' },
  { device: 'Gamepad', anchor: 'A', steer: 'Left stick', boost: 'X or RT', pause: 'Start' },
  { device: 'Touch', anchor: 'Hold', steer: 'Drag (cruise)', boost: '–', pause: 'Button' },
];

function ControlHints() {
  return (
    <section>
      <h3>Controls</h3>
      <table class="settings-controls">
        <thead>
          <tr>
            <td />
            <th scope="col">Anchor</th>
            <th scope="col">Steer</th>
            <th scope="col">Boost</th>
            <th scope="col">Pause</th>
          </tr>
        </thead>
        <tbody>
          {CONTROLS.map((c) => (
            <tr key={c.device}>
              <th scope="row">{c.device}</th>
              <td>{c.anchor}</td>
              <td>{c.steer}</td>
              <td>{c.boost}</td>
              <td>{c.pause}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="settings-note">In cruise, Space or gamepad A boosts, and W and S pitch.</p>
    </section>
  );
}

export function SettingsScreen({ onClose }: { onClose: () => void }) {
  const { quality, volumes, actions } = useStore();
  const q = quality.value;
  const v = volumes.value;
  return (
    <Screen label="Settings" onBack={onClose} dim modal list>
      <Panel class="settings">
        <header class="settings-head">
          <h2 class="ui-heading">Settings</h2>
          <Button autofocus onClick={onClose}>
            Done
          </Button>
        </header>
        <div class="settings-body" data-interactive="">
          <section>
            <h3>Picture</h3>
            <ChoiceField
              label="Quality"
              choices={TIERS}
              value={q.tier}
              onChange={(tier) => actions.setQuality({ tier })}
            />
            <SliderField
              label="Glow"
              value={q.bloom}
              onChange={(bloom) => actions.setQuality({ bloom })}
            />
            <SwitchField
              label="Painterly brush strokes"
              checked={q.painterly}
              onChange={(painterly) => actions.setQuality({ painterly })}
            />
            <SwitchField
              label="Pixel mode"
              checked={q.pixelMode}
              onChange={(pixelMode) => actions.setQuality({ pixelMode })}
            />
            <SwitchField
              label="Exact physics brightness"
              note="True to relativity: blinding ahead, black behind"
              checked={q.exactBeaming}
              onChange={(exactBeaming) => actions.setQuality({ exactBeaming })}
            />
          </section>
          <section>
            <h3>Sound</h3>
            <SliderField
              label="Master"
              value={v.master}
              onChange={(master) => actions.setVolumes({ ...v, master })}
            />
            <SliderField
              label="Music"
              value={v.music}
              onChange={(music) => actions.setVolumes({ ...v, music })}
            />
            <SliderField
              label="Effects"
              value={v.sfx}
              onChange={(sfx) => actions.setVolumes({ ...v, sfx })}
            />
            <h3>Comfort</h3>
            <SwitchField
              label="Reduce flashing"
              checked={q.reducedFlashing}
              onChange={(reducedFlashing) => actions.setQuality({ reducedFlashing })}
            />
            <SliderField
              label="Screen shake"
              value={q.shake}
              onChange={(shake) => actions.setQuality({ shake })}
            />
          </section>
          <ControlHints />
        </div>
      </Panel>
    </Screen>
  );
}

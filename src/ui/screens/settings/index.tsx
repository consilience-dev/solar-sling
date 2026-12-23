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
    title: 'Slingshot controls',
    columns: ['Anchor', 'Reel in, out', 'Steer', 'Boost'],
    rows: [
      ['Keyboard', 'Space', 'W S, ↑ ↓', 'A D, ← →', 'Shift'],
      ['Mouse', 'Hold left', 'Wheel', '–', 'Right button'],
      ['Gamepad', 'A', 'Right stick', 'Left stick', 'B, X or RT'],
      ['Touch', 'Hold', 'Drag up, down', '–', '–'],
    ],
  },
  {
    title: 'Cruise controls',
    columns: ['Steer', 'Dodge', 'Boost', 'Target cam'],
    rows: [
      ['Keyboard', 'WASD, arrows', 'Space', 'Shift', 'C'],
      ['Mouse', 'Point', 'Left button', 'Right button', '–'],
      ['Gamepad', 'Left stick', 'A', 'B, X or RT', 'Y'],
      ['Touch', 'Drag', 'Double-tap', '–', '–'],
    ],
  },
];

function ControlHints() {
  return (
    <>
      {CONTROLS.map(({ title, columns, rows }) => (
        <section key={title}>
          <h3>{title}</h3>
          <table class="settings-controls">
            <thead>
              <tr>
                <td />
                {columns.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([device, ...keys]) => (
                <tr key={device}>
                  <th scope="row">{device}</th>
                  {keys.map((k, i) => (
                    <td key={columns[i]}>{k}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <p class="settings-note">
        Pause with Esc, P, gamepad Start or the pause button. Dodge goes the way you are steering.
      </p>
    </>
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
        <div class="settings-body" data-interactive="" data-nav-scroll="">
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

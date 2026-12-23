import './controls.css';
import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import {
  assign,
  type BoundDevice,
  type Cap,
  type ControlOptions,
  canBind,
  capsOf,
  codeName,
  codesAt,
  DEFAULT_BINDINGS,
  DEFAULT_OPTIONS,
  type Device,
  isPadUsed,
  listen,
  MAX_CODES,
  OPTION_LIMITS,
  type PadNames,
  type Place,
  placesOf,
  readPad,
  type Scope,
  unassign,
} from '../../bindings';
import { Button, Panel, Screen } from '../../components/controls';
import { type Choice, ChoiceField, SliderField, SwitchField } from '../../components/fields';
import { useStore } from '../../context';
import { actionName, TEXT, TOUCH_ROWS } from './text';

const TUNING = {
  pollMs: 50,
  /** The controller button that takes a binding away: X, or Square. */
  removeButton: 2,
};

/** In this order the two columns come out even. */
const SECTIONS: readonly Scope[] = ['cruise', 'common', 'transit'];

const DEVICES: ReadonlyArray<Choice<Device>> = [
  { value: 'desk', label: TEXT.devices.desk },
  { value: 'pad', label: TEXT.devices.pad },
  { value: 'touch', label: TEXT.devices.touch },
];
const NAMES: ReadonlyArray<Choice<ControlOptions['padNames']>> = [
  { value: 'auto', label: TEXT.auto },
  { value: 'xbox', label: 'Xbox' },
  { value: 'playstation', label: 'PlayStation' },
];

/** The cap that waits for a new key. No codes means one more beside the others. */
interface Waiting {
  at: Place;
  codes: readonly string[];
}
const idOf = ({ scope, action }: Place) => `${scope}.${action}`;
const isWaiting = (w: Waiting | null, at: Place, codes: readonly string[]) =>
  w !== null && idOf(w.at) === idOf(at) && w.codes.join() === codes.join();

interface RowProps {
  at: Place;
  device: BoundDevice;
  caps: readonly Cap[];
  isFull: boolean;
  waiting: Waiting | null;
  onChange: (codes: readonly string[]) => void;
  onRemove: (codes: readonly string[]) => void;
}

/** One action and its key caps. Each cap is a button that waits for the key to put in its place. */
function Row({ at, device, caps, isFull, waiting, onChange, onRemove }: RowProps) {
  const name = actionName(at);
  const isAdding = isWaiting(waiting, at, []);
  return (
    <li class="binds-row">
      <span>{name}</span>
      <span class="binds-caps">
        {caps.map((cap, i) => {
          const isOn = isWaiting(waiting, at, cap.codes);
          return (
            <span key={i} class="binds-slot">
              <button
                type="button"
                class={`bind ${isOn ? 'is-waiting' : ''}`}
                aria-label={`${name}: ${cap.name}. Change it`}
                data-bind={cap.codes.join(' ')}
                data-place={idOf(at)}
                onClick={() => onChange(cap.codes)}
              >
                {isOn ? TEXT.waiting[device] : cap.name}
              </button>
              {caps.length > 1 && !waiting && (
                // Out of the way of the arrow keys, which have Delete for this.
                <button
                  type="button"
                  class="bind-remove"
                  tabIndex={-1}
                  aria-label={`${name}: take ${cap.name} away`}
                  onClick={() => onRemove(cap.codes)}
                >
                  ×
                </button>
              )}
            </span>
          );
        })}
        {!isFull && (
          <button
            type="button"
            class={`bind bind--add ${isAdding ? 'is-waiting' : ''}`}
            aria-label={`${name}: add one more`}
            onClick={() => onChange([])}
          >
            {isAdding ? TEXT.waiting[device] : '+'}
          </button>
        )}
      </span>
    </li>
  );
}

/** Every action with the keys, buttons and sticks that do it. */
function BindingLists({ device, say }: { device: BoundDevice; say: (text: string) => void }) {
  const { controls } = useStore();
  const { bindings } = controls;
  const names: PadNames = controls.padNames.value;
  const waiting = useSignal<Waiting | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const binds = bindings.value[device];
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => () => stop.current?.(), []);

  const change = (at: Place, codes: readonly string[]) => {
    stop.current?.();
    waiting.value = { at, codes };
    say(`${TEXT.press[device]}: ${actionName(at)}. ${TEXT.cancel[device]}`);
    const end = (text: string) => {
      stop.current = null;
      waiting.value = null;
      say(text);
    };
    const take = (code: string) => {
      if (!canBind(device, code)) {
        // Still waiting: the player only has to press another one.
        stop.current = listen(device, take, () => end(''));
        say(TEXT.reserved);
        return;
      }
      const name = codeName(code, controls.padNames.peek());
      const result = assign(bindings.peek()[device], at, codes, code);
      if (!result.ok) {
        end(`${name} is all that ${actionName(result.holder)} has. Change that one first.`);
        return;
      }
      bindings.value = { ...bindings.peek(), [device]: result.binds };
      const others = result.from.map((p) => {
        const now = capsOf(codesAt(result.binds, p), controls.padNames.peek());
        return `${actionName(p)} now has ${now.map((c) => c.name).join(', ')}.`;
      });
      end([`${actionName(at)}: ${name}.`, ...others].join(' '));
    };
    stop.current = listen(device, take, () => end(''));
  };
  const remove = (at: Place, codes: readonly string[]) => {
    const now = bindings.peek();
    const next = unassign(now[device], at, codes);
    if (next === now[device]) {
      say(`${actionName(at)} needs at least one.`);
      return;
    }
    bindings.value = { ...now, [device]: next };
    say(`${actionName(at)}: one less.`);
  };

  // Delete on a cap, or X on the controller, takes it away.
  const removeFocused = useRef(() => {});
  removeFocused.current = () => {
    const cap = document.activeElement as HTMLElement | null;
    if (waiting.peek() || !cap?.dataset.bind || !root.current?.contains(cap)) return;
    const at = placesOf(binds).find((p) => idOf(p) === cap.dataset.place);
    if (at) remove(at, cap.dataset.bind.split(' '));
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && !e.repeat) removeFocused.current();
    };
    window.addEventListener('keydown', key);
    let was = true;
    const timer = setInterval(() => {
      const pad = readPad();
      if (pad) controls.padId.value = pad.id ?? '';
      const isDown = pad?.buttons[TUNING.removeButton]?.pressed === true;
      if (isDown && !was) removeFocused.current();
      // A press that was just bound is still down, so it is not one to remove with.
      was = isDown || waiting.peek() !== null;
    }, TUNING.pollMs);
    return () => {
      window.removeEventListener('keydown', key);
      clearInterval(timer);
    };
  }, [controls, waiting]);

  return (
    <div class="binds" ref={root} data-nav-hold={waiting.value ? '' : undefined}>
      {SECTIONS.map((scope) => (
        <section key={scope}>
          <h3>{TEXT.scopes[scope]}</h3>
          <ul>
            {placesOf(binds)
              .filter((at) => at.scope === scope)
              .map((at) => (
                <Row
                  key={idOf(at)}
                  at={at}
                  device={device}
                  caps={capsOf(codesAt(binds, at), names)}
                  isFull={codesAt(binds, at).length >= MAX_CODES}
                  waiting={waiting.value}
                  onChange={(codes) => change(at, codes)}
                  onRemove={(codes) => remove(at, codes)}
                />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Options({ device, say }: { device: BoundDevice; say: (text: string) => void }) {
  const { bindings, options, padId } = useStore().controls;
  const now = options.value;
  const set = (patch: Partial<ControlOptions>) => {
    options.value = { ...options.peek(), ...patch };
  };
  const reset = () => {
    bindings.value = { ...bindings.peek(), [device]: structuredClone(DEFAULT_BINDINGS[device]) };
    const { mouseSteer, stickDeadZone, stickSensitivity, invertY } = DEFAULT_OPTIONS;
    set(device === 'desk' ? { mouseSteer, invertY } : { stickDeadZone, stickSensitivity, invertY });
    say(TEXT.wasReset);
  };
  return (
    <section class="controls-options">
      {device === 'pad' && padId.value === '' && <p>{TEXT.noPad}</p>}
      {device === 'pad' ? (
        <>
          <ChoiceField
            label={TEXT.names}
            choices={NAMES}
            value={now.padNames}
            onChange={(padNames) => set({ padNames })}
          />
          <SliderField
            label={TEXT.sensitivity}
            value={now.stickSensitivity}
            limits={OPTION_LIMITS.stickSensitivity}
            onChange={(stickSensitivity) => set({ stickSensitivity })}
          />
          <SliderField
            label={TEXT.deadZone}
            value={now.stickDeadZone}
            limits={OPTION_LIMITS.stickDeadZone}
            onChange={(stickDeadZone) => set({ stickDeadZone })}
          />
        </>
      ) : (
        <SwitchField
          label={TEXT.mouseSteer}
          note={TEXT.mouseSteerNote}
          checked={now.mouseSteer}
          onChange={(mouseSteer) => set({ mouseSteer })}
        />
      )}
      <SwitchField
        label={TEXT.invert}
        checked={now.invertY}
        onChange={(invertY) => set({ invertY })}
      />
      <Button onClick={reset}>{TEXT.reset[device]}</Button>
    </section>
  );
}

const TouchList = () => (
  <div class="binds">
    <section>
      <ul>
        {TOUCH_ROWS.map(([name, gesture]) => (
          <li key={name} class="binds-row">
            <span>{name}</span>
            <span>{gesture}</span>
          </li>
        ))}
      </ul>
    </section>
  </div>
);

/** Choose an action, press the new key or button, and it is in use at once. */
export function ControlsScreen({ onClose }: { onClose: () => void }) {
  // Opened with a controller: its button is still down.
  const pad = readPad();
  const device = useSignal<Device>(pad && isPadUsed(pad) ? 'pad' : 'desk');
  const message = useSignal('');
  const say = (text: string) => {
    message.value = text;
  };
  const shown = device.value;
  const names: PadNames = useStore().controls.padNames.value;
  const how =
    shown === 'pad' ? TEXT.howPad(codeName(`Pad${TUNING.removeButton}`, names)) : TEXT.how;
  return (
    <Screen label={TEXT.title} onBack={onClose} dim modal>
      <Panel class="controls">
        <header class="controls-head">
          <h2 class="ui-heading">{TEXT.title}</h2>
          <Button variant="primary" autofocus onClick={onClose}>
            Done
          </Button>
        </header>
        <ChoiceField
          label="Device"
          choices={DEVICES}
          value={shown}
          onChange={(next) => {
            device.value = next;
            say('');
          }}
        />
        {shown !== 'touch' && (
          <p class="controls-say" role="status">
            {message.value || how}
          </p>
        )}
        <div class="controls-body" data-interactive="" data-nav-scroll="">
          {shown === 'touch' ? (
            <TouchList />
          ) : (
            <>
              <BindingLists key={shown} device={shown} say={say} />
              <Options device={shown} say={say} />
            </>
          )}
          <p class="controls-note">{TEXT.fixed}</p>
        </div>
      </Panel>
    </Screen>
  );
}

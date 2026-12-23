import './fields.css';
import { useId } from 'preact/hooks';

export interface Choice<T extends string> {
  value: T;
  label: string;
  note?: string;
}

/** Pick one of a few. Left and right change the choice; up and down leave the group. */
export function ChoiceField<T extends string>({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: ReadonlyArray<Choice<T>>;
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset class="field-choice">
      <legend>{label}</legend>
      <div class="field-options">
        {choices.map((c) => (
          <label key={c.value}>
            <input
              type="radio"
              name={name}
              value={c.value}
              checked={c.value === value}
              onChange={() => onChange(c.value)}
            />
            <span class="field-option">
              <b>{c.label}</b>
              {c.note && <small>{c.note}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SwitchField({
  label,
  note,
  checked,
  onChange,
}: {
  label: string;
  note?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label class="field-row">
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        class="field-switch"
        checked={checked}
        aria-checked={checked}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
    </label>
  );
}

/** A 0..1 setting shown as a percentage. */
export function SliderField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const percent = Math.round(value * 100);
  return (
    <label class="field-row">
      <span>{label}</span>
      <span class="field-slider">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={percent}
          aria-valuetext={`${percent}%`}
          style={`--fill: ${percent}%`}
          onInput={(e) => onChange(Number(e.currentTarget.value) / 100)}
        />
        <output class="ui-num">{percent}</output>
      </span>
    </label>
  );
}

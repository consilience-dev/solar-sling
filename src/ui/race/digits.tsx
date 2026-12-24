import type { ReadonlySignal } from '@preact/signals';

/** Orbitron has no digits of one width, so each character gets a cell and nothing shakes. */
export const Digits = ({ text }: { text: ReadonlySignal<string> }) => (
  <span class="ui-bignum">
    {[...text.value].map((c, i) => (
      <i key={i} class={/\d/.test(c) ? '' : 'race-point'}>
        {c}
      </i>
    ))}
  </span>
);

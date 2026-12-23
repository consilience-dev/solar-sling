import type { ButtonHTMLAttributes, ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { useUi } from '../context';
import { BACK_EVENT } from '../nav';

export interface ScreenProps {
  /** Accessible name, announced when the screen opens. */
  label: string;
  /** What Escape and gamepad B do. Without it they open the pause screen. */
  onBack?: (() => void) | undefined;
  /** Darkens the game behind the screen. */
  dim?: boolean;
  /** Set for screens that sit on top of another one. */
  modal?: boolean;
  /** Up and down visit every control in reading order. For long forms in columns. */
  list?: boolean;
  class?: string;
  children: ComponentChildren;
}

/** A full-size screen that takes keyboard and gamepad input. Mark its first control `data-autofocus`. */
export function Screen({
  label,
  onBack,
  dim = false,
  modal = false,
  list = false,
  class: extra = '',
  children,
}: ScreenProps) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef(onBack);
  back.current = onBack;
  const { syncFocus } = useUi();
  useLayoutEffect(syncFocus, [syncFocus]);
  useLayoutEffect(() => {
    const el = ref.current;
    const handle = (e: Event) => {
      if (!back.current) return;
      e.preventDefault();
      back.current();
    };
    el?.addEventListener(BACK_EVENT, handle);
    return () => el?.removeEventListener(BACK_EVENT, handle);
  }, []);
  return (
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: aria-modal is only set with role=dialog
    <div
      ref={ref}
      role={modal ? 'dialog' : 'region'}
      aria-modal={modal || undefined}
      aria-label={label}
      data-nav-scope={list ? 'list' : ''}
      class={`ui-screen ${dim ? 'ui-screen--dim' : ''} ${extra}`}
    >
      {children}
    </div>
  );
}

export function Panel({
  class: extra = '',
  children,
}: {
  class?: string;
  children: ComponentChildren;
}) {
  return <div class={`ui-panel ${extra}`}>{children}</div>;
}

export interface ButtonProps extends ButtonHTMLAttributes {
  variant?: 'plain' | 'primary' | 'danger';
  autofocus?: boolean;
}
export function Button({
  variant = 'plain',
  autofocus,
  class: extra,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      data-autofocus={autofocus ? '' : undefined}
      class={`ui-btn ui-btn--${variant} ${extra ?? ''}`}
    >
      {children}
    </button>
  );
}

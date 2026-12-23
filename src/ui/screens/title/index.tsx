import './title.css';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { RUN_LENGTHS, SCHOOL, UI } from '@/content';
import type { RunState } from '@/contracts';
import { Button, Panel, Screen } from '../../components/controls';
import { type Choice, ChoiceField } from '../../components/fields';
import { Logo } from '../../components/logo';
import { useOverlay, useStore } from '../../context';
import { GoalCard } from '../../journey';
import type { StoreActions, TripLength } from '../../store';
import { parseSeed } from './seed';

type Config = RunState['config'];

const DIFFICULTIES: ReadonlyArray<Choice<Config['difficulty']>> = [
  { value: 'appetizer', label: 'Appetizer', note: 'A tougher hull' },
  { value: 'main', label: 'Main Course', note: 'As the chef intended' },
  { value: 'spicy', label: 'Extra Spicy', note: 'A thinner hull' },
];
const LENGTHS: ReadonlyArray<Choice<TripLength>> = [
  { value: 'short', label: RUN_LENGTHS.short.name, note: 'Three star systems' },
  { value: 'snack', label: 'Snack Run', note: 'Seven star systems' },
  { value: 'full', label: 'Full Course', note: 'The whole journey' },
];

/** A game inside a page hears no keys until it is clicked once. */
function FocusHint() {
  const isDeaf = useSignal(!document.hasFocus());
  useEffect(() => {
    const check = () => {
      isDeaf.value = !document.hasFocus();
    };
    check();
    window.addEventListener('focus', check);
    window.addEventListener('blur', check);
    return () => {
      window.removeEventListener('focus', check);
      window.removeEventListener('blur', check);
    };
  }, [isDeaf]);
  return isDeaf.value ? <p class="title-focus">Click the game once to use the keyboard.</p> : null;
}

export function TitleScreen() {
  const { actions, saved, suggestedTrip, tutorial } = useStore();
  const overlay = useOverlay();
  const difficulty = useSignal<Config['difficulty']>('main');
  const chosen = useSignal<TripLength | null>(null);
  const length = chosen.value ?? suggestedTrip?.value ?? 'full';
  const seed = useSignal('');
  /** The run that waits behind the goal card. */
  const waiting = useSignal<Parameters<StoreActions['startRun']>[0] | null>(null);
  const isOpen = saved?.run.value != null;

  const start = (daily: boolean) => {
    waiting.value = {
      seed: daily ? null : parseSeed(seed.value),
      difficulty: difficulty.value,
      length,
      daily,
    };
  };
  const config = waiting.value;
  if (config) {
    const back = () => {
      waiting.value = null;
    };
    return <GoalCard onGo={() => actions.startRun(config)} onBack={back} />;
  }

  return (
    // Nothing lies behind the title, so backing out does nothing.
    <Screen label="Solar Sling" class="title" onBack={() => {}}>
      <header class="title-head">
        <h1>
          <Logo />
        </h1>
        <p class="title-tagline">
          The best burger in the galaxy is 26,700 light-years away. You are hungry now.
        </p>
      </header>
      <Panel class="title-panel">
        <form
          class="title-form"
          onSubmit={(e) => {
            e.preventDefault();
            start(false);
          }}
        >
          <div class="title-options">
            <ChoiceField
              label="Difficulty"
              choices={DIFFICULTIES}
              value={difficulty.value}
              onChange={(v) => {
                difficulty.value = v;
              }}
            />
            <ChoiceField
              label="Run length"
              choices={LENGTHS}
              value={length}
              onChange={(v) => {
                chosen.value = v;
              }}
            />
            <label class="title-seed">
              <span>Seed (optional)</span>
              <input
                type="text"
                value={seed.value}
                maxLength={24}
                autocomplete="off"
                spellcheck={false}
                placeholder="Random galaxy"
                onInput={(e) => {
                  seed.value = e.currentTarget.value;
                }}
                // Not left to the form: sandboxed frames block form submission.
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.repeat) return;
                  e.preventDefault();
                  start(false);
                }}
              />
            </label>
          </div>
          <div class="title-actions">
            {isOpen && (
              <Button
                variant="primary"
                autofocus
                class="title-start"
                onClick={() => saved?.resume()}
              >
                {UI.common.continue}
              </Button>
            )}
            {/* Not a submit button: a sandboxed page without form rights never gets the submit event. */}
            <Button
              variant={isOpen ? undefined : 'primary'}
              autofocus={!isOpen}
              class="title-start"
              onClick={() => start(false)}
            >
              New Run
            </Button>
            <Button onClick={() => start(true)}>Daily Run</Button>
            {tutorial && (
              <Button
                onClick={() => {
                  overlay.value = 'school';
                }}
              >
                {SCHOOL.title}
              </Button>
            )}
            <Button
              onClick={() => {
                overlay.value = 'codex';
              }}
            >
              Codex
            </Button>
            <Button
              onClick={() => {
                overlay.value = 'settings';
              }}
            >
              Settings
            </Button>
          </div>
        </form>
      </Panel>
      <FocusHint />
    </Screen>
  );
}

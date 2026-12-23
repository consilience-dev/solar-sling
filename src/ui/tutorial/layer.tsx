import './tutorial.css';
import { useCallback } from 'preact/hooks';
import { HINT_LINES, type HintId, LESSON_LINES, LESSON_NOTES, type TutorialLine } from '@/content';
import { CrewFace } from '../components/crew';
import { useStore } from '../context';
import { CONTROL_KEYS, type Device, SKIP_KEY, useDevice } from './device';
import type { Prompt, TutorialStore } from './model';
import { HintPicture, speakerName } from './pictures';

function Words({ line }: { line: TutorialLine }) {
  return (
    <p class="tut-text">
      <b>{speakerName(line.speaker)}</b> {line.text}
    </p>
  );
}

function Keys({ prompt, device }: { prompt: Prompt; device: Device }) {
  const keys = prompt.control ? CONTROL_KEYS[prompt.control][device] : [];
  if (keys.length === 0) return null;
  return (
    <span class="tut-keys">
      {keys.map((key, i) => (
        <>
          {i > 0 && ' or '}
          <kbd>{key}</kbd>
        </>
      ))}
    </span>
  );
}

function PromptCard({ prompt, tutorial }: { prompt: Prompt; tutorial: TutorialStore }) {
  const { paused } = useStore();
  const skip = useCallback(() => {
    if (!paused.peek()) tutorial.actions.skip();
  }, [tutorial, paused]);
  const device = useDevice(skip);
  const line = LESSON_LINES[prompt.line];
  return (
    <section class={`tut-card tut-card--${prompt.tone} ${prompt.now ? 'is-now' : ''}`}>
      <CrewFace who={line.speaker} class="tut-portrait" />
      <div class="tut-body">
        {prompt.note && <p class="tut-note">{LESSON_NOTES[prompt.note]}</p>}
        <Words line={line} />
        <div class="tut-foot">
          <Keys prompt={prompt} device={device} />
          {prompt.steps > 1 && (
            <span
              class="tut-steps"
              role="img"
              aria-label={`Step ${prompt.step + 1} of ${prompt.steps}`}
            >
              {Array.from({ length: prompt.steps }, (_, i) => (
                <i key={i} class={i <= prompt.step ? 'is-on' : ''} />
              ))}
            </span>
          )}
          {/* Out of the tab order: while flying, a focused button would swallow the anchor key. */}
          <button type="button" class="tut-skip" tabIndex={-1} onClick={skip}>
            Skip tutorial
            {SKIP_KEY.label[device] && <kbd>{SKIP_KEY.label[device]}</kbd>}
          </button>
        </div>
      </div>
    </section>
  );
}

function HintCard({ id }: { id: HintId }) {
  return (
    <section class="tut-card tut-card--hint">
      <HintPicture id={id} />
      <div class="tut-body">
        <Words line={HINT_LINES[id]} />
      </div>
    </section>
  );
}

/** What the crew is teaching at the moment: one card at most, and never one that takes the controls. */
export function TutorialLayer() {
  const { tutorial, mode } = useStore();
  if (!tutorial) return null;
  const hint = tutorial.hint.value;
  const prompt = tutorial.prompt.value;
  if (!hint && !prompt) return null;
  return (
    <div class="tut-layer" data-mode={mode.value} role="status" aria-live="polite">
      {hint ? (
        <HintCard key={hint} id={hint} />
      ) : (
        prompt && <PromptCard prompt={prompt} tutorial={tutorial} />
      )}
    </div>
  );
}

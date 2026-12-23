import './codex.css';
import { useSignal } from '@preact/signals';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import {
  archetypeCodexKey,
  CONCEPT_KEYS,
  type CodexEntry,
  codexEntry,
  fill,
  regionCodexKey,
  UI,
} from '@/content';
import { ARCHETYPE_IDS, REGION_IDS } from '@/contracts';
import { Button, Screen } from '../../components/controls';
import { paintPlate } from './plates';
import { codexPage, codexUnlocked } from './state';
import { TEXT } from './text';

export { announceCodex, codexUnlocked, openCodex } from './state';

const TUNING = {
  /** Pixels across a page picture and a thumbnail. */
  plateWidth: 960,
  thumbWidth: 128,
  aspect: 16 / 9,
};

const CHAPTERS: ReadonlyArray<{ title: string; keys: readonly string[] }> = [
  { title: UI.codex.systems, keys: ARCHETYPE_IDS.map(archetypeCodexKey) },
  { title: UI.codex.regions, keys: REGION_IDS.map(regionCodexKey) },
  { title: UI.codex.concepts, keys: CONCEPT_KEYS },
];
/** Every page in the order of the list. */
const ORDER: readonly string[] = CHAPTERS.flatMap((chapter) => chapter.keys);

function Plate({ id, isLocked, width }: { id: string; isLocked: boolean; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (ref.current) paintPlate(ref.current, id, isLocked);
  }, [id, isLocked]);
  // A new canvas for each picture, so nothing of the last one stays behind.
  return (
    <span class="codex-picture" aria-hidden="true">
      <canvas
        key={`${id}-${isLocked}`}
        ref={ref}
        width={width}
        height={Math.round(width / TUNING.aspect)}
      />
    </span>
  );
}

function Page({ entry, isLocked }: { entry: CodexEntry; isLocked: boolean }) {
  return (
    <>
      <header class="codex-plate">
        <Plate id={entry.key} isLocked={isLocked} width={TUNING.plateWidth} />
        <div class="codex-caption">
          <h3>{isLocked ? TEXT.lockedTitle : entry.title}</h3>
          <p>{isLocked ? TEXT.lockedTagline : entry.tagline}</p>
        </div>
      </header>
      {isLocked ? (
        <p class="codex-locked">{UI.codex.locked}</p>
      ) : (
        <div class="codex-text">
          <p class="codex-body">{entry.body}</p>
          <div class="codex-side">
            <section class="codex-plays">
              <h4>{UI.codex.howItPlays}</h4>
              <p>{entry.howItPlays}</p>
            </section>
            {entry.licence && (
              <section class="codex-licence">
                <h4>{UI.codex.licence}</h4>
                <p>{entry.licence}</p>
              </section>
            )}
          </div>
          {entry.realExamples.length > 0 && (
            <section class="codex-real">
              <h4>{UI.codex.realExamples}</h4>
              <dl>
                {entry.realExamples.map(({ name, note }) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{note}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      )}
    </>
  );
}

/** The book of everything the crew has flown past, with the real science behind it. */
export function CodexScreen({ onClose }: { onClose: () => void }) {
  const unlocked = useMemo(() => new Set(codexUnlocked.value), [codexUnlocked.value]);
  const requested = codexPage.peek();
  const first = requested && codexEntry(requested) ? requested : ORDER[0]!;
  const current = useSignal(first);
  /** On a narrow screen the page covers the list. */
  const isReading = useSignal(requested !== null);
  const page = useRef<HTMLElement>(null);
  const list = useRef<HTMLElement>(null);
  const key = current.value;
  const entry = codexEntry(key)!;

  const show = (next: string) => {
    current.value = next;
    codexPage.value = next;
  };
  const turn = (step: number) =>
    show(ORDER[(ORDER.indexOf(key) + step + ORDER.length) % ORDER.length]!);

  // A new page starts at the top, with its line in the list in view.
  useLayoutEffect(() => {
    page.current?.scrollTo?.({ top: 0 });
    list.current?.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest' });
  }, [key]);

  const isNarrow = () => list.current !== null && page.current?.offsetParent === null;
  return (
    <Screen
      label="Codex"
      onBack={() => {
        // From a page on a narrow screen, back goes to the list first.
        if (isReading.value && list.current?.offsetParent === null) isReading.value = false;
        else onClose();
      }}
      dim
      modal
      class="codex"
    >
      <div class="ui-panel codex-book" data-reading={isReading.value ? '' : undefined}>
        <nav class="codex-list" ref={list} data-interactive aria-label={TEXT.contents}>
          <header>
            <h2 class="ui-heading">{UI.codex.title}</h2>
            <p class="ui-num">
              {fill(TEXT.progress, { n: countOf(unlocked), total: ORDER.length })}
            </p>
          </header>
          {CHAPTERS.map((chapter) => (
            <section key={chapter.title}>
              <h3>{chapter.title}</h3>
              {chapter.keys.map((id) => {
                const isLocked = !unlocked.has(id);
                return (
                  <button
                    key={id}
                    type="button"
                    class="codex-item"
                    data-locked={isLocked ? '' : undefined}
                    data-autofocus={id === first ? '' : undefined}
                    aria-current={id === key ? 'page' : undefined}
                    // Moving along the list with keys or a gamepad turns the pages too.
                    onFocus={() => {
                      if (!isNarrow()) show(id);
                    }}
                    onClick={() => {
                      show(id);
                      isReading.value = true;
                    }}
                  >
                    <Plate id={id} isLocked={isLocked} width={TUNING.thumbWidth} />
                    <span>{isLocked ? TEXT.lockedTitle : codexEntry(id)?.title}</span>
                  </button>
                );
              })}
            </section>
          ))}
        </nav>
        <article class="codex-page" ref={page} data-interactive aria-live="polite">
          <Page entry={entry} isLocked={!unlocked.has(key)} />
          <footer>
            <Button class="codex-contents" onClick={() => (isReading.value = false)}>
              {TEXT.contents}
            </Button>
            <Button onClick={() => turn(-1)}>{TEXT.previous}</Button>
            <Button onClick={() => turn(1)}>{TEXT.next}</Button>
          </footer>
        </article>
        <button type="button" class="codex-close" aria-label={UI.common.close} onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </Screen>
  );
}

const countOf = (unlocked: ReadonlySet<string>): number =>
  ORDER.filter((key) => unlocked.has(key)).length;

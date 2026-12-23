import './tutorial.css';
import { HINT_IDS, HINT_LINES, SCHOOL } from '@/content';
import { Button, Panel, Screen } from '../components/controls';
import { SwitchField } from '../components/fields';
import type { SchoolLesson, TutorialStore } from './model';
import { HintPicture, speakerName } from './pictures';

const LESSONS: readonly SchoolLesson[] = ['swing', 'flight'];
const ASSISTS = ['toggleTether', 'longPreview', 'slowFirstSling'] as const;

/** Lessons to fly again, help for the hands, and everything the crew has explained so far. */
export function SchoolScreen({
  tutorial,
  onClose,
}: {
  tutorial: TutorialStore;
  onClose: () => void;
}) {
  const seen = tutorial.seenHints.value;
  const assists = tutorial.assists.value;
  return (
    <Screen label={SCHOOL.title} onBack={onClose} dim modal list>
      <Panel class="school">
        <header class="school-head">
          <h2 class="ui-heading">{SCHOOL.title}</h2>
          <Button onClick={onClose}>Done</Button>
        </header>
        <div class="school-body" data-interactive="" data-nav-scroll="">
          <p class="school-intro">{SCHOOL.intro}</p>
          <div class="school-lessons">
            {LESSONS.map((lesson, i) => (
              <button
                key={lesson}
                type="button"
                class={`school-lesson school-lesson--${lesson}`}
                data-autofocus={i === 0 ? '' : undefined}
                onClick={() => tutorial.actions.startSchool(lesson)}
              >
                <b>{SCHOOL[lesson].title}</b>
                <span>{SCHOOL[lesson].text}</span>
              </button>
            ))}
          </div>
          <section>
            <h3>{SCHOOL.assists}</h3>
            {ASSISTS.map((id) => (
              <SwitchField
                key={id}
                label={SCHOOL[id].title}
                note={SCHOOL[id].text}
                checked={assists[id]}
                onChange={(on) => tutorial.actions.setAssists({ [id]: on })}
              />
            ))}
          </section>
          <section class="school-notes">
            <h3>
              {SCHOOL.tips}{' '}
              <small class="ui-num">
                {seen.size} of {HINT_IDS.length}
              </small>
            </h3>
            <ul>
              {HINT_IDS.map((id) => {
                const { speaker, text } = HINT_LINES[id];
                return seen.has(id) ? (
                  <li key={id}>
                    <HintPicture id={id} />
                    <p>
                      <b>{speakerName(speaker)}</b> {text}
                    </p>
                  </li>
                ) : (
                  <li key={id} class="is-locked">
                    <span class="tut-picture">?</span>
                    <p>{SCHOOL.tipLocked}</p>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </Panel>
    </Screen>
  );
}

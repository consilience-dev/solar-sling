import './goal-card.css';
import { useRef } from 'preact/hooks';
import { Button, Screen } from '../components/controls';
import { BurgerIcon } from '../components/icons';
import { SaucerMark } from '../screens/map/glyphs';

const TUNING = {
  /** Presses this soon after the card appears were meant for the title. */
  armMs: 300,
};

export const GOAL = {
  title: 'Get to the Diner',
  text: 'It is at the centre of the galaxy. The faster you arrive, the better the table.',
  go: 'Go',
} as const;

/** The whole game in two sentences, once at the start of every run. */
export function GoalCard({ onGo, onBack }: { onGo: () => void; onBack: () => void }) {
  const shownAt = useRef(performance.now());
  return (
    <Screen label="The goal" onBack={onBack} dim modal>
      <section class="goal">
        <div class="goal-way" aria-hidden="true">
          <SaucerMark />
          <i />
          <BurgerIcon />
        </div>
        <h2>{GOAL.title}</h2>
        <p>{GOAL.text}</p>
        <Button
          variant="primary"
          autofocus
          class="goal-go"
          onClick={() => {
            if (performance.now() - shownAt.current >= TUNING.armMs) onGo();
          }}
        >
          {GOAL.go}
        </Button>
      </section>
    </Screen>
  );
}

import '@/ui/fonts';
import './ships.css';
import { DOORS, type Door, doorOf } from './doors';

/** The test copy of the game with every new look in it: pick a place, and its page opens here. */

const PAGES: Readonly<Record<Door['page'], () => Promise<unknown>>> = {
  flight: () => import('../proto/main'),
  race: () => import('../run/main'),
  bodies: () => import('../bodies/main'),
};

const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), props);

const hall = make('main', { className: 'hall' });
let isOpening = false;

async function open(door: Door): Promise<void> {
  if (isOpening) return;
  isOpening = true;
  hall.replaceChildren(make('p', { className: 'line', role: 'status', textContent: 'Loading' }));
  // The page of a place reads what the address ends in.
  window.location.hash = door.ending;
  for (const id of door.parts) document.body.append(make('div', { id }));
  try {
    await PAGES[door.page]();
    hall.remove();
  } catch (error) {
    console.error(error);
    hall.replaceChildren(
      make('p', {
        className: 'line',
        textContent: 'This did not load. Reload the page to try again.',
      }),
    );
  }
}

function showDoors(): void {
  const list = make('div', { className: 'doors' });
  DOORS.forEach((door, at) => {
    const button = make('button', { type: 'button' });
    button.append(
      make('kbd', { textContent: String(at + 1) }),
      make('strong', { textContent: door.name }),
      make('span', { textContent: door.line }),
    );
    button.addEventListener('click', () => void open(door));
    list.append(button);
  });
  hall.append(
    make('h1', { textContent: 'Solar Sling' }),
    make('p', { className: 'line', textContent: 'Where do you want to begin?' }),
    list,
    make('p', { className: 'line', textContent: 'Reload the page to come back here.' }),
  );
  window.addEventListener('keydown', (e) => {
    const door = DOORS[Number(/^Digit([1-9])$/.exec(e.code)?.[1]) - 1];
    if (door) void open(door);
  });
  document.body.append(hall);
  hall.querySelector('button')?.focus();
}

const asked = doorOf(window.location.hash);
if (asked) {
  document.body.append(hall);
  void open(asked);
} else showDoors();

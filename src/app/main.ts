import { isClassic } from './front-door';

const { search, hash } = window.location;
const params = new URLSearchParams(search);

/** Each page brings its own elements, so nothing of one lies over the other. */
function place<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  id: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.id = id;
  document.body.append(element);
  return element;
}

const shot = params.get('shot');
if (shot !== null) {
  const scale = Math.min(1, Math.max(0.25, Number(params.get('scale')) || 1));
  const { runShot } = await import('@/render/shots/harness');
  await runShot(shot, scale, place('canvas', 'game'), place('div', 'ui'));
} else if (isClassic(search, hash)) {
  const { bootGame } = await import('./boot');
  const { reportError, watchErrors } = await import('./debug/error-overlay');
  watchErrors();
  const layers = Number(params.get('layers'));
  bootGame(place('canvas', 'game'), place('div', 'ui'), {
    debug: params.get('debug') === '1',
    layers: layers >= 4 ? layers : undefined,
  }).catch(reportError);
} else {
  place('div', 'view');
  place('div', 'hud');
  await import('./proto/main');
}

/** Codex states for previews. */
import type { Overlay } from '../../context';
import { codexPage, codexUnlocked } from './state';

const page = (key: string) => (): Overlay => {
  codexPage.value = key;
  return 'codex';
};

export const CODEX_PREVIEWS: Record<string, () => Overlay> = {
  codex: page('xrayBinary'),
  'codex-concept': page('relativity-doppler'),
  'codex-locked': () => {
    codexUnlocked.value = [
      'sunlike',
      'redDwarf',
      'binary',
      'outpost',
      'region-localArm',
      'slingshot',
    ];
    codexPage.value = 'pulsar';
    return 'codex';
  },
  'codex-list': () => {
    codexPage.value = null;
    return 'codex';
  },
};

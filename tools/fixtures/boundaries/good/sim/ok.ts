// Math.random() and window are fine in comments
/* new Date() */
import type { A } from '@/contracts/a';
import { sin } from '../core/dmath';
export const text = 'the document window, Math.random';
export const root = (a: A) => Math.sqrt(sin(a.window) + Math.abs(a.x));

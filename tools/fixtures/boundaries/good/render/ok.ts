import { Scene } from 'three';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { pos } from '../sim';
import { pos2 } from '@/sim/index';
import frag from './a.glsl?raw';
export const all = [Scene, Pass, pos, pos2, frag, Math.random()];

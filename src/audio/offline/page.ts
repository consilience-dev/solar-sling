/** Bundled by `tools/audio-render.mjs` and run inside headless Chrome. Never part of the game. */
import { AudioEngine } from '../engine';
import { ONE_SHOT_VOICES } from '../synth';
import { type AudioMetrics, measure } from './metrics';
import { SCENARIOS } from './scenarios';

const RATE = 48000;
/** Scheduler step: a whole number of 128-sample render quanta, close to the live timer. */
const STEP = (128 * 15) / RATE;

export interface Rendered {
  metrics: AudioMetrics;
  peakVoices: number;
  droppedVoices: number;
  voiceCap: number;
  /** Interleaved 16-bit stereo, base64. */
  pcm: string;
}

function toPcm(channels: Float32Array[]): string {
  const n = channels[0]!.length;
  const pcm = new Int16Array(n * channels.length);
  for (let i = 0; i < n; i++)
    channels.forEach((ch, c) => {
      pcm[i * channels.length + c] = Math.round(Math.max(-1, Math.min(1, ch[i]!)) * 32767);
    });
  const bytes = new Uint8Array(pcm.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

async function render(name: string): Promise<Rendered> {
  const scenario = SCENARIOS.find((s) => s.name === name);
  if (!scenario) throw new Error(`unknown scenario ${name}`);
  const ctx = new OfflineAudioContext(2, Math.round(scenario.seconds * RATE), RATE);
  const engine = new AudioEngine(ctx);
  const step = (t: number) => {
    scenario.drive(engine, t, STEP);
    engine.tick();
  };
  step(0);
  for (let i = 1; i * STEP < scenario.seconds; i++)
    void ctx.suspend(i * STEP).then(() => {
      step(i * STEP);
      return ctx.resume();
    });
  const buffer = await ctx.startRendering();
  const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
  return {
    metrics: measure(channels, RATE),
    peakVoices: engine.synth.pool.peak,
    droppedVoices: engine.synth.pool.dropped,
    voiceCap: ONE_SHOT_VOICES,
    pcm: toPcm(channels),
  };
}

Object.assign(globalThis, {
  audioRender: {
    render,
    list: SCENARIOS.map(({ name, kind, seconds }) => ({ name, kind, seconds })),
  },
});

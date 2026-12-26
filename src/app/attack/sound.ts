import { derive, makeRng } from '@/core/prng';
import { WHEN } from '@/render/story/attack/script';

/**
 * The sound of the attack, made from nothing but tones and noise. Space carries no sound, so all but the warp is heard
 * as it would be inside the Titan: low and dull, through the hull. The whole scene is worked out once, so that it can
 * start from any moment.
 */
const TUNING = {
  rate: 44100,
  /** How loud all of it is, and each kind of sound. */
  gain: 0.86,
  /** How hard it is driven: low tones then have overtones, which small speakers can play. */
  drive: 2.2,
  warp: 0.85,
  beam: 0.19,
  hit: 0.6,
  blast: 1.25,
  hum: 0.035,
  /** What the hull lets through, in hertz. */
  hull: 950,
  /** How long the ship's halls ring, in seconds. */
  ring: 3.2,
};

type Ramp = readonly (readonly [number, number])[];

/** Works out the sound of the whole scene. */
export function render(seconds: number = WHEN.end): Promise<AudioBuffer> {
  const { rate } = TUNING;
  const c = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const rng = makeRng(derive(0, 'attack-sound'));
  const noise = c.createBuffer(1, rate * 4, rate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = rng.float() * 2 - 1;

  const out = c.createDynamicsCompressor();
  out.threshold.value = -9;
  out.ratio.value = 8;
  out.attack.value = 0.002;
  const warm = c.createWaveShaper();
  const steps = 2049;
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const x = (i / (steps - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * TUNING.drive) / Math.tanh(TUNING.drive);
  }
  warm.curve = curve;
  warm.oversample = '4x';
  const master = c.createGain();
  master.gain.value = TUNING.gain;
  out.connect(warm).connect(master).connect(c.destination);

  // The hall: noise that dies away.
  const hall = c.createConvolver();
  const tail = c.createBuffer(2, rate * TUNING.ring, rate);
  for (const side of [0, 1]) {
    const t = tail.getChannelData(side);
    let low = 0;
    for (let i = 0; i < t.length; i++) {
      low += (rng.float() * 2 - 1 - low) * 0.18;
      t[i] = low * Math.exp((-5.5 * i) / t.length);
    }
  }
  hall.buffer = tail;
  const wet = c.createGain();
  wet.gain.value = 0.55;
  hall.connect(wet).connect(out);
  const hull = c.createBiquadFilter();
  hull.type = 'lowpass';
  hull.frequency.value = TUNING.hull;
  hull.connect(out);
  hull.connect(hall);

  const follow = (p: AudioParam, at: number, ramp: Ramp, isTone = false) => {
    ramp.forEach(([t, v], i) => {
      const [when, value] = [Math.max(0, at + t), isTone ? Math.max(1, v) : Math.max(1e-4, v)];
      if (i === 0) p.setValueAtTime(value, when);
      else p.exponentialRampToValueAtTime(value, when);
    });
  };
  const span = (ramp: Ramp) => ramp[ramp.length - 1]![0];
  const tone = (to: AudioNode, at: number, type: OscillatorType, pitch: Ramp, loud: Ramp) => {
    const o = c.createOscillator();
    const g = c.createGain();
    g.gain.value = 0;
    o.type = type;
    follow(o.frequency, at, pitch, true);
    follow(g.gain, at, loud);
    o.connect(g).connect(to);
    o.start(Math.max(0, at + loud[0]![0]));
    o.stop(at + span(loud));
  };
  const hiss = (
    to: AudioNode,
    at: number,
    type: BiquadFilterType,
    colour: Ramp,
    loud: Ramp,
    q = 0.8,
  ) => {
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    g.gain.value = 0;
    s.buffer = noise;
    s.loop = true;
    f.type = type;
    f.Q.value = q;
    follow(f.frequency, at, colour, true);
    follow(g.gain, at, loud);
    s.connect(f).connect(g).connect(to);
    s.start(Math.max(0, at + loud[0]![0]), rng.float() * 3);
    s.stop(at + span(loud));
  };
  const scaled = (ramp: Ramp, k: number): Ramp => ramp.map(([t, v]) => [t, v * k]);

  // The Titan's own hum, until its engines stop.
  for (const f of [46, 69.4, 92.7])
    tone(
      out,
      0,
      'sine',
      [
        [0, f],
        [WHEN.pierce, f],
        [WHEN.pierce + 2.4, f * 0.4],
      ],
      scaled(
        [
          [0, 0.01],
          [1.5, 1],
          [WHEN.pierce, 1],
          [WHEN.pierce + 2.4, 0.001],
        ],
        TUNING.hum,
      ),
    );

  // Out of warp: the sky is drawn in, everything holds its breath, then it is there.
  const w = TUNING.warp;
  const open = c.createGain();
  open.connect(out);
  open.connect(hall);
  hiss(
    open,
    WHEN.warp,
    'bandpass',
    [
      [-1.6, 180],
      [-0.08, 2600],
    ],
    scaled(
      [
        [-1.6, 0.001],
        [-0.1, 0.42],
        [-0.02, 0.001],
      ],
      w,
    ),
    2.2,
  );
  tone(
    open,
    WHEN.warp,
    'sawtooth',
    [
      [-1.6, 38],
      [-0.06, 190],
    ],
    scaled(
      [
        [-1.6, 0.001],
        [-0.1, 0.09],
        [-0.02, 0.001],
      ],
      w,
    ),
  );
  tone(
    open,
    WHEN.warp,
    'sine',
    [
      [0, 170],
      [0.18, 52],
      [2.6, 27],
    ],
    scaled(
      [
        [0, 0.6],
        [0.3, 0.45],
        [2.6, 0.001],
      ],
      w,
    ),
  );
  tone(
    open,
    WHEN.warp,
    'triangle',
    [
      [0, 900],
      [0.35, 90],
    ],
    scaled(
      [
        [0, 0.4],
        [0.4, 0.001],
      ],
      w,
    ),
  );
  hiss(
    open,
    WHEN.warp,
    'lowpass',
    [
      [0, 7000],
      [0.5, 900],
      [3.4, 120],
    ],
    scaled(
      [
        [0, 1.5],
        [0.12, 0.8],
        [3.4, 0.001],
      ],
      w,
    ),
  );
  hiss(
    open,
    WHEN.warp,
    'bandpass',
    [
      [0.05, 3200],
      [1.7, 420],
    ],
    scaled(
      [
        [0.05, 0.6],
        [1.8, 0.001],
      ],
      w,
    ),
    3,
  );

  // The heart gathers fire, then the beam, felt more than heard.
  const shots = [
    [WHEN.warnCharge, WHEN.warn, WHEN.warnEnd],
    [WHEN.charge, WHEN.beam, WHEN.beamEnd],
  ] as const;
  for (const [from, at, end] of shots) {
    const [rise, long, b] = [at - from, end - at, TUNING.beam];
    tone(
      hull,
      from,
      'sawtooth',
      [
        [0, 34],
        [rise, 128],
      ],
      scaled(
        [
          [0, 0.001],
          [rise - 0.05, 0.5],
          [rise, 0.001],
        ],
        b,
      ),
    );
    tone(
      hull,
      from,
      'sine',
      [
        [0, 68],
        [rise, 512],
      ],
      scaled(
        [
          [0, 0.001],
          [rise - 0.05, 0.3],
          [rise, 0.001],
        ],
        b,
      ),
    );
    for (const f of [55, 55.7, 110.6, 165.4])
      tone(
        hull,
        at,
        'sawtooth',
        [
          [0, f * 1.5],
          [0.12, f],
          [long, f * 0.94],
        ],
        scaled(
          [
            [0, 0.8],
            [long - 0.15, 0.6],
            [long, 0.001],
          ],
          b,
        ),
      );
    hiss(
      hull,
      at,
      'bandpass',
      [
        [0, 900],
        [long, 500],
      ],
      scaled(
        [
          [0, 1.4],
          [0.2, 0.7],
          [long, 0.001],
        ],
        b,
      ),
    );
    // The shield rings as it is struck.
    for (const [f, k] of [
      [311, 1],
      [466, 0.6],
      [741, 0.35],
    ] as const)
      tone(
        open,
        at,
        'sine',
        [
          [0, f],
          [2.4, f * 0.97],
        ],
        [
          [0, 0.07 * k],
          [2.4, 0.0005],
        ],
      );
  }
  // It breaks like glass, far off.
  for (let i = 0; i < 26; i++) {
    const f = rng.range(900, 3600);
    const at = WHEN.shieldFails + rng.float() ** 1.4 * (WHEN.shieldGone - WHEN.shieldFails);
    tone(
      open,
      at,
      'sine',
      [
        [0, f],
        [0.3, f * 0.96],
      ],
      [
        [0, rng.range(0.006, 0.022)],
        [rng.range(0.1, 0.5), 0.0004],
      ],
    );
  }

  const thud = (at: number, k: number, deep = 1) => {
    const h = TUNING.hit * k;
    tone(
      hull,
      at,
      'sine',
      [
        [0, 120 * deep],
        [0.12, 48 * deep],
        [1.1, 28 * deep],
      ],
      scaled(
        [
          [0, 1],
          [0.12, 0.8],
          [1.2, 0.001],
        ],
        h,
      ),
    );
    hiss(
      hull,
      at,
      'lowpass',
      [
        [0, 1600],
        [0.9, 90],
      ],
      scaled(
        [
          [0, 2.2],
          [1.1, 0.001],
        ],
        h,
      ),
    );
  };
  const groan = (at: number, k: number) => {
    const f = rng.range(52, 88);
    const loud = scaled(
      [
        [0, 0.001],
        [0.5, 0.5],
        [2.2, 0.001],
      ],
      TUNING.hit * k,
    );
    tone(
      hull,
      at,
      'sawtooth',
      [
        [0, f],
        [0.8, f * 1.18],
        [2.2, f * 0.7],
      ],
      loud,
    );
  };
  thud(WHEN.warn, 0.7);
  thud(WHEN.beam, 0.6);
  thud(WHEN.pierce, 1.2);
  // Room after room, and the air that rushes out.
  for (let t = WHEN.sweep; t < WHEN.sweepEnd; t += rng.range(0.22, 0.5))
    thud(t, rng.range(0.3, 0.65));
  const rush = WHEN.breakAft - WHEN.pierce;
  hiss(
    hull,
    WHEN.pierce,
    'bandpass',
    [
      [0, 700],
      [rush, 220],
    ],
    scaled(
      [
        [0, 0.01],
        [0.5, 0.5],
        [6, 0.5],
        [rush, 0.001],
      ],
      1,
    ),
    0.6,
  );
  for (let t = WHEN.sweepEnd + 1; t < WHEN.breakAft; t += rng.range(1.1, 2.4)) {
    if (rng.float() < 0.5) thud(t, rng.range(0.15, 0.4));
    else groan(t, rng.range(0.25, 0.5));
  }
  thud(WHEN.inner, 1.5, 0.85);
  for (const at of [WHEN.breakAft, WHEN.breakFore]) {
    thud(at, 1.1, 0.8);
    groan(at + 0.2, 0.9);
    groan(at + 1.1, 0.7);
  }
  hiss(
    hull,
    WHEN.plume,
    'bandpass',
    [
      [0, 500],
      [1.4, 1500],
    ],
    [
      [0, 0.01],
      [1.3, 0.5],
      [1.48, 0.001],
    ],
  );

  // The last blast, and then nothing: there is no ship left to hear it through.
  const b = TUNING.blast;
  tone(
    open,
    WHEN.blast,
    'sine',
    [
      [0, 110],
      [0.25, 40],
      [4.5, 21],
    ],
    scaled(
      [
        [0, 1],
        [0.5, 0.9],
        [4.8, 0.001],
      ],
      b,
    ),
  );
  hiss(
    open,
    WHEN.blast,
    'lowpass',
    [
      [0, 9000],
      [0.7, 1300],
      [5, 60],
    ],
    scaled(
      [
        [0, 0.9],
        [0.4, 1.0],
        [5.2, 0.001],
      ],
      b,
    ),
  );
  return c.startRendering();
}

/** Plays the scene's sound from any moment. Silent until it is switched on, as browsers want a press first. */
export class Sound {
  isOn = false;
  private context: AudioContext | null = null;
  private track: Promise<AudioBuffer> | null = null;
  private voice: AudioBufferSourceNode | null = null;
  private startedAt = 0;

  async turn(on: boolean): Promise<void> {
    this.isOn = on;
    if (!on) return this.stop();
    this.context ??= new AudioContext();
    this.track ??= render();
    await Promise.all([this.context.resume(), this.track]);
  }
  stop(): void {
    this.voice?.stop();
    this.voice = null;
  }
  /** Keeps with the picture: call it with each frame. */
  async follow(time: number, isRunning: boolean): Promise<void> {
    const { context, track } = this;
    if (!this.isOn || !isRunning || !context || !track) {
      if (this.voice) this.stop();
      return;
    }
    const buffer = await track;
    if (!this.isOn) return;
    const heard = context.currentTime - this.startedAt;
    if (this.voice && Math.abs(heard - time) < Sound.drift) return;
    this.stop();
    const voice = context.createBufferSource();
    voice.buffer = buffer;
    voice.connect(context.destination);
    voice.start(0, Math.min(time, buffer.duration));
    this.voice = voice;
    this.startedAt = context.currentTime - time;
  }
  /** How far sound and picture may part before the sound is set right, in seconds. */
  private static readonly drift = 0.15;
}

/** A pretend Web Audio context for Node tests: records nodes, lets a test move the clock. */

export interface FakeSource {
  startAt: number;
  stopAt: number;
}

export class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  nodes = 0;
  sources: FakeSource[] = [];
  destination = {};

  private param() {
    const p = {
      value: 0,
      calls: 0,
      setValueAtTime: () => p,
      linearRampToValueAtTime: () => p,
      exponentialRampToValueAtTime: (v: number) => {
        if (!(v > 0)) throw new Error('exponential ramp needs a positive target');
        return p;
      },
      setTargetAtTime: (_v: number, _t: number, tau: number) => {
        if (!(tau >= 0)) throw new Error('bad time constant');
        p.calls++;
        return p;
      },
      cancelScheduledValues: () => p,
    };
    return p;
  }
  private node(params: string[]) {
    this.nodes++;
    const n: Record<string, unknown> = { connect: (to: unknown) => to, disconnect: () => {} };
    for (const name of params) n[name] = this.param();
    return n;
  }
  private source(params: string[]) {
    const n = this.node(params);
    const record: FakeSource = { startAt: Number.NaN, stopAt: Number.POSITIVE_INFINITY };
    n.start = (at = 0) => {
      record.startAt = at as number;
      this.sources.push(record);
    };
    n.stop = (at = 0) => {
      record.stopAt = at as number;
    };
    return n;
  }
  createGain = () => this.node(['gain']);
  createDelay = () => this.node(['delayTime']);
  createBiquadFilter = () => this.node(['frequency', 'Q', 'gain', 'detune']);
  createStereoPanner = () => this.node(['pan']);
  createChannelMerger = () => this.node([]);
  createWaveShaper = () => this.node([]);
  createDynamicsCompressor = () => this.node(['threshold', 'ratio', 'knee', 'attack', 'release']);
  createOscillator = () => this.source(['frequency', 'detune']);
  createConstantSource = () => this.source(['offset']);
  createBufferSource = () => this.source(['playbackRate', 'detune']);
  createBuffer = (_channels: number, length: number) => {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  };
  suspend = async () => {
    this.state = 'suspended';
  };
  resume = async () => {
    this.state = 'running';
  };
}

export const asContext = (fake: FakeContext): BaseAudioContext =>
  fake as unknown as BaseAudioContext;

import { AdditiveBlending, HalfFloatType, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { describe, expect, it } from 'vitest';
import { forgetSamples } from '../core/forget';
import { FullscreenPass } from './fullscreen';

const MAC = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)';
const PC = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)';

/** As much of a renderer as a pass needs, which writes down what it is asked. */
function pretend(gpu: string) {
  const asked: string[] = [];
  const gl = {
    ...{ RENDERER: 1, FRAMEBUFFER: 2, COLOR_ATTACHMENT0: 3, DEPTH_ATTACHMENT: 4 },
    DEPTH_STENCIL_ATTACHMENT: 5,
    getExtension: () => null,
    getParameter: () => gpu,
    invalidateFramebuffer: (_: number, what: number[]) => asked.push(`forget ${what.join()}`),
  };
  const renderer = {
    autoClear: true,
    getContext: () => gl,
    setRenderTarget: () => asked.push('target'),
    clear: (...what: boolean[]) => asked.push(`clear ${what.join()}`),
    render: () => asked.push('draw'),
    properties: { get: () => ({ __webglMultisampledFramebuffer: {} }) },
    state: { bindFramebuffer: () => asked.push('bind') },
  } as unknown as WebGLRenderer;
  return { renderer, asked };
}
const target = (samples = 0) => new WebGLRenderTarget(8, 4, { type: HalfFloatType, samples });
const whole = () => new FullscreenPass('void main() {}', {});

describe('what a chip with tiles is told', () => {
  it('need not fetch a picture that is drawn over', () => {
    const { renderer, asked } = pretend(MAC);
    whole().render(renderer, target());
    expect(asked).toEqual(['target', 'clear true,false,false', 'draw']);
  });

  it('keeps what a pass adds to, or draws only a part of', () => {
    const { renderer, asked } = pretend(MAC);
    new FullscreenPass('', {}, { blending: AdditiveBlending }).render(renderer, target());
    const strip = target();
    strip.scissorTest = true;
    whole().render(renderer, strip);
    const corner = target();
    corner.viewport.set(0, 0, 4, 4);
    whole().render(renderer, corner);
    expect(asked.filter((what) => what.startsWith('clear'))).toEqual([]);
  });

  it('need not keep samples once they were used', () => {
    const { renderer, asked } = pretend(MAC);
    forgetSamples(renderer, target(4));
    expect(asked).toEqual(['bind', 'forget 3,4']);
    asked.length = 0;
    forgetSamples(renderer, target());
    expect(asked).toEqual([]);
  });

  it('is not said to other chips', () => {
    const { renderer, asked } = pretend(PC);
    whole().render(renderer, target());
    forgetSamples(renderer, target(4));
    expect(asked).toEqual(['target', 'draw']);
  });
});

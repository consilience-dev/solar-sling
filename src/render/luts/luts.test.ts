import { describe, expect, it } from 'vitest';
import { BLACKBODY_LUT, blackbodyLinearRGB, makeBlackbodyLUT, visibleRadiance } from './blackbody';
import { cieXYZ } from './cmf';
import { makeSpectrumLUT, SPECTRUM_LUT, wavelengthLinearRGB } from './spectrum';
import { sampleLUT } from './texture';

const toLinear = (byte: number) => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const blackbodyT = (tempK: number) =>
  Math.log(tempK / BLACKBODY_LUT.minK) / Math.log(BLACKBODY_LUT.maxK / BLACKBODY_LUT.minK);
const spectrumT = (nm: number) =>
  (nm - SPECTRUM_LUT.minNm) / (SPECTRUM_LUT.maxNm - SPECTRUM_LUT.minNm);

describe('CIE fit', () => {
  // Tabulated CIE 1931 2 degree values. The published fit is good to a few hundredths.
  it.each([
    [450, 0.3362, 0.038, 1.7721],
    [500, 0.0049, 0.323, 0.272],
    [555, 0.5121, 1.0, 0.0057],
    [600, 1.0622, 0.631, 0.0008],
    [650, 0.2835, 0.107, 0.0],
  ])('%i nm', (nm, x, y, z) => {
    cieXYZ(nm).forEach((v, i) => {
      expect(Math.abs(v - [x, y, z][i]!)).toBeLessThan(0.05);
    });
  });
});

describe('blackbody', () => {
  // Published sRGB blackbody colours (CIE 1931 2 degree observer).
  it.each([
    [3000, 0xff, 0xb1, 0x6e],
    [5800, 0xff, 0xf0, 0xe9],
    [10000, 0xcc, 0xdb, 0xff],
  ])('%i K matches the published colour', (tempK, ...bytes) => {
    blackbodyLinearRGB(tempK).forEach((v, i) => {
      expect(Math.abs(v - toLinear(bytes[i]!))).toBeLessThan(0.05); // the CMF fit is this good
    });
  });
  it('is deep orange-red at 1,000 K', () => {
    const [r, g, b] = blackbodyLinearRGB(1000);
    expect(r).toBe(1);
    expect(g).toBeGreaterThan(0.01);
    expect(g).toBeLessThan(0.1);
    expect(b).toBeLessThan(0.01);
  });
  it('is brighter the hotter it is, with 5,800 K as 1', () => {
    expect(visibleRadiance(5800)).toBe(1);
    let last = 0;
    for (let k = 500; k < 5e5; k *= 1.03) {
      const v = visibleRadiance(k);
      expect(v).toBeGreaterThan(last);
      last = v;
    }
  });
  it('approaches the Rayleigh-Jeans limit, radiance proportional to T', () => {
    // The next term of the expansion is h c / (2 lambda k T), about 3% at 560 nm for these temperatures.
    const ratio = visibleRadiance(5e5) / visibleRadiance(2.5e5);
    expect(ratio).toBeGreaterThan(2);
    expect(ratio).toBeLessThan(2.1);
  });
  it('survives storage: interpolated lookups match the exact values', () => {
    const lut = makeBlackbodyLUT();
    expect([lut.image.width, lut.image.height]).toEqual([256, 1]);
    for (let k = 1000; k < 4.5e5; k *= 1.07) {
      const [r, g, b, logV] = sampleLUT(lut, blackbodyT(k));
      const exact = blackbodyLinearRGB(k);
      [r, g, b].forEach((v, i) => {
        expect(Math.abs(v - exact[i]!)).toBeLessThan(0.004);
      });
      expect(Math.abs(logV - Math.log10(visibleRadiance(k)))).toBeLessThan(0.01);
    }
  });
});

describe('spectrum', () => {
  it('gives the well-known line colours', () => {
    const [hr, hg, hb] = wavelengthLinearRGB(656.3);
    expect(hr).toBeGreaterThan(10 * Math.max(hg, hb));
    const [or, og, ob] = wavelengthLinearRGB(500.7);
    expect(or).toBe(0);
    expect(og).toBeGreaterThan(ob);
    expect(ob).toBeGreaterThan(0.3 * og);
    const [br, bg, bb] = wavelengthLinearRGB(486.1);
    expect(br).toBe(0);
    expect(bb).toBeGreaterThan(bg);
    expect(bg).toBeGreaterThan(0.2 * bb);
  });
  it('is never negative and keeps the luminance of each line', () => {
    for (let nm = 380; nm <= 780; nm += 1) {
      const [r, g, b] = wavelengthLinearRGB(nm);
      expect(Math.min(r, g, b)).toBeGreaterThanOrEqual(0);
      expect(0.2126729 * r + 0.7151522 * g + 0.072175 * b).toBeCloseTo(cieXYZ(nm)[1], 3);
    }
  });
  it('is black outside the visible band, in the texture too', () => {
    expect(wavelengthLinearRGB(379)).toEqual([0, 0, 0]);
    expect(wavelengthLinearRGB(781)).toEqual([0, 0, 0]);
    const lut = makeSpectrumLUT();
    expect(sampleLUT(lut, spectrumT(350)).slice(0, 3)).toEqual([0, 0, 0]);
    expect(sampleLUT(lut, 2).slice(0, 3)).toEqual([0, 0, 0]);
    expect(sampleLUT(lut, spectrumT(550))[1]).toBeCloseTo(wavelengthLinearRGB(550)[1], 2);
  });
});

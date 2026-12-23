import { describe, expect, it } from 'vitest';
import {
  formatBeta,
  formatDw,
  formatGamma,
  formatInt,
  formatLy,
  formatPieces,
  formatRations,
  formatStock,
  fraction,
} from './format';

describe('format', () => {
  it.each([
    [0.995, '0.9950'],
    [0.99505, '0.9950'],
    [0.99999, '0.9999'],
    [1, '0.9999'],
    [0.05, '0.0500'],
    [0, '0.0000'],
  ])('speed %d reads %s', (beta, text) => expect(formatBeta(beta)).toBe(text));

  it('stock never shows more than can be spent', () => {
    // 24.6 scrap used to read 25 while a card for 25 was refused.
    expect([24.6, 25, 2.9999999, 0.75].map(formatStock)).toEqual(['24', '25', '3', '0']);
  });
  it('gamma', () => {
    expect(formatGamma(10)).toBe('×10.0');
    expect(formatGamma(1.005)).toBe('×1.0');
    expect(formatGamma(1234.4)).toBe('×1,234');
  });
  it('thousands separators', () => {
    expect([0, 999, 1000, 26700, 1234567, -4200].map(formatInt)).toEqual([
      '0',
      '999',
      '1,000',
      '26,700',
      '1,234,567',
      '\u22124,200',
    ]);
  });
  it('light-years gain a decimal only close in', () => {
    expect([26700, 9.99, 9.94, 0.3, 0].map(formatLy)).toEqual(['26,700', '10', '9.9', '0.3', '0']);
  });
  it('rapidity change always carries its sign, except at zero', () => {
    expect([0.082, -0.14, 0.0004, -0.0004].map(formatDw)).toEqual([
      '+0.082',
      '\u22120.140',
      '0.000',
      '0.000',
    ]);
  });
  it('rations never go negative', () => expect(formatRations(-0.2)).toBe('0.0'));
  it('never shows more than there is to spend', () => {
    expect([0.97, 1.999, 0.1 + 0.2, 0.7, 8].map(formatRations)).toEqual([
      '0.9',
      '1.9',
      '0.3',
      '0.7',
      '8.0',
    ]);
    expect([0.75, 99.9, 1200, 3 - 1e-12].map(formatPieces)).toEqual(['0', '99', '1,200', '3']);
  });
  it('fractions are safe with no capacity', () => {
    expect([fraction(5, 0), fraction(9, 8), fraction(-1, 8), fraction(2, 8)]).toEqual([
      0, 1, 0, 0.25,
    ]);
  });
});

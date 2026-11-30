import { fromCents, toCents, today } from './amount';

describe('amounts', () => {
  it('converts typed amounts to exact cents', () => {
    expect(toCents('42.50')).toBe(4250);
    expect(toCents('42.5')).toBe(4250);
    expect(toCents('0.29')).toBe(29); // 0.29 * 100 would be 28.999999999999996
    expect(toCents('1,250.00')).toBe(125000);
    expect(toCents(' 7 ')).toBe(700);
  });

  it('rejects what is not a positive amount with at most two decimals', () => {
    for (const bad of ['', 'abc', '-5', '0', '0.00', '12.345', '1e3', '12.', '.5']) {
      expect(toCents(bad), bad).toBeNull();
    }
  });

  it('formats cents for editing', () => {
    expect(fromCents(4250)).toBe('42.50');
    expect(fromCents(5)).toBe('0.05');
  });

  it('gives today in the local time zone', () => {
    expect(today(new Date('2026-11-30T12:00:00'))).toBe('2026-11-30');
  });
});

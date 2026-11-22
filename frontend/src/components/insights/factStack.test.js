import { describe, it, expect } from 'vitest';
import { depthOf, step, verdict, restingTransform, restingShade, THRESHOLD } from './factStack';

describe('fact stack', () => {
  it('puts the top card at depth 0 and the one before it at the bottom', () => {
    expect(depthOf(3, 3, 11)).toBe(0);
    expect(depthOf(4, 3, 11)).toBe(1);
    expect(depthOf(2, 3, 11)).toBe(10);
    expect(depthOf(0, 10, 11)).toBe(1);
  });

  it('goes round at both ends', () => {
    expect(step(10, 1, 11)).toBe(0);
    expect(step(0, -1, 11)).toBe(10);
    expect(step(0, 1, 0)).toBe(0);
  });

  it('sends a card away after a long drag or a quick flick, either way', () => {
    expect(verdict(THRESHOLD + 1, 0)).toBe(1);
    expect(verdict(-(THRESHOLD + 1), 0)).toBe(-1);
    expect(verdict(30, 0.9)).toBe(1);
    expect(verdict(-30, -0.9)).toBe(-1);
  });

  it('lets a card settle back after a short drag, a tap or a flick back the other way', () => {
    expect(verdict(40, 0.1)).toBe(0);
    expect(verdict(5, 2)).toBe(0);
    expect(verdict(60, -0.9)).toBe(0);
  });

  it('stacks the visible cards and hides the rest behind the last of them', () => {
    expect(restingTransform(0)).toBe('translateY(0px) scale(1)');
    expect(restingTransform(2)).toBe(restingTransform(7));
  });

  it('darkens each card further down, and the hidden ones like the last visible one', () => {
    expect(restingShade(0)).toBe(1);
    expect(restingShade(1)).toBeLessThan(1);
    expect(restingShade(2)).toBeLessThan(restingShade(1));
    expect(restingShade(9)).toBe(restingShade(2));
  });
});

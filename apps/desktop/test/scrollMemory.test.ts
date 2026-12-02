import { describe, expect, it } from 'vitest';
import { remember } from '../src/renderer/scrollMemory';

describe('scroll memory (item 187)', () => {
  it('moves the key to the end and rounds the position', () => {
    expect(Object.entries(remember({ a: 10, b: 20 }, 'a', 33.6))).toEqual([['b', 20], ['a', 34]]);
  });
  it('forgets a pane scrolled back to the top', () => {
    expect(remember({ a: 10, b: 20 }, 'a', 0)).toEqual({ b: 20 });
  });
  it('keeps only the 80 most recent', () => {
    let store: Record<string, number> = {};
    for (let i = 0; i < 100; i++) store = remember(store, `k${i}`, i + 1);
    const keys = Object.keys(store);
    expect(keys).toHaveLength(80);
    expect(keys[0]).toBe('k20');
    expect(keys.at(-1)).toBe('k99');
  });
});

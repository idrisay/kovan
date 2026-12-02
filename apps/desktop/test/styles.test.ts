/**
 * Checks on `renderer/styles.css` that a reader can't see by eye in one theme:
 * that every accent stays the accent everywhere (a literal clay hover once
 * turned Teal buttons orange under the pointer), and that every accent keeps
 * its text readable in every theme. See DESIGN.md › Tokens.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACCENTS, THEMES } from '@kovan/core';

const CSS = readFileSync(join(__dirname, '../src/renderer/styles.css'), 'utf8')
  // Comments blanked, not removed, so line numbers in failures stay right.
  .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

type Rule = { selector: string; body: string; line: number };

/** Every `selector { body }`, @media blocks flattened. Enough for this file. */
function rules(css: string): Rule[] {
  const out: Rule[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    // Drop `@import …;` statements and an opening `@media … {` from the selector text.
    const selector = m[1]!.replace(/@[^;{]*;/g, '').replace(/@media[^{]*\{/g, '').trim();
    out.push({ selector, body: m[2]!, line: css.slice(0, m.index + m[1]!.length - m[1]!.trimStart().length).split('\n').length });
  }
  return out;
}
const RULES = rules(CSS);

/** The custom properties a rule with exactly this selector declares. */
function tokens(selector: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const r of RULES.filter((x) => x.selector === selector)) {
    for (const d of r.body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) found[d[1]!] = d[2]!.trim();
  }
  return found;
}

function rgb(color: string): [number, number, number] | undefined {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const h = hex[1]!.length === 3 ? [...hex[1]!].map((c) => c + c).join('') : hex[1]!;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const fn = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(color.trim());
  return fn ? [Number(fn[1]), Number(fn[2]), Number(fn[3])] : undefined;
}

function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = rgb(c)!.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** Hue in degrees and saturation 0–1, from HSL. */
function hueSat(color: string): { hue: number; sat: number; light: number } {
  const [r, g, b] = rgb(color)!.map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), light = (max + min) / 2;
  if (max === min) return { hue: 0, sat: 0, light };
  const d = max - min;
  const sat = light > 0.5 ? d / (2 - max - min) : d / (max + min);
  const hue = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  return { hue, sat, light };
}

/** Literal colours in a rule's ordinary declarations (custom properties are the tokens themselves). */
function literals(body: string): string[] {
  return body.split(';')
    .filter((d) => !/^\s*--/.test(d))
    .flatMap((d) => [...d.matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b|rgba?\([^)]*\)/gi)].map((m) => m[0]));
}

const DARK = tokens(':root');
const LIGHT = tokens(":root[data-theme='light']");
const CURATED = ACCENTS.filter((a) => a.id !== 'macos' && a.id !== 'clay');

/** What `--clay`, `--clay-bright`, `--on-clay` and the surfaces resolve to under one theme and accent. */
function resolve(themeId: string, accent: string) {
  const theme = THEMES.find((t) => t.id === themeId)!;
  const light = theme.tone === 'light';
  const base = light ? LIGHT : DARK;
  const palette = themeId === 'dark' || themeId === 'light' ? {} : tokens(`:root[data-palette='${themeId}']`);
  const picked = accent === 'clay' ? {} : light ? tokens(`:root[data-theme='light'][data-accent='${accent}']`) : tokens(`:root[data-accent='${accent}']`);
  const pick = (name: string) => picked[name] ?? palette[name] ?? base[name] ?? DARK[name]!;
  return {
    clay: pick('--clay'), bright: pick('--clay-bright'), on: pick('--on-clay'),
    editor: pick('--editor'), card: pick('--card'), light
  };
}

describe('styles.css accent', () => {
  it('defines both shades of every curated accent for dark and light', () => {
    for (const a of CURATED) {
      const dark = tokens(`:root[data-accent='${a.id}']`);
      const light = tokens(`:root[data-theme='light'][data-accent='${a.id}']`);
      expect([a.id, dark['--clay'], dark['--clay-bright']].every(Boolean), `dark ${a.id}`).toBe(true);
      expect([a.id, light['--clay'], light['--clay-bright']].every(Boolean), `light ${a.id}`).toBe(true);
    }
    expect(DARK['--on-clay'] && LIGHT['--on-clay']).toBeTruthy();
  });

  it('writes no accent-coloured literal outside the tokens, so a chosen accent reaches every hover', () => {
    // Clay's hue is about 15–20°; every hand-written shade of it fell in 10–30°.
    const strays = RULES.flatMap((r) => literals(r.body)
      .filter((c) => rgb(c))
      .filter((c) => { const { hue, sat, light } = hueSat(c); return hue >= 10 && hue <= 30 && sat >= 0.35 && light > 0.2 && light < 0.85; })
      .map((c) => `line ${r.line}: ${r.selector} → ${c}`));
    expect(strays).toEqual([]);
  });

  it('keeps hover, focus and active states to tokens or neutral tints', () => {
    const tinted = RULES.filter((r) => /:(hover|focus|focus-visible|active)\b/.test(r.selector))
      .flatMap((r) => literals(r.body)
        .filter((c) => { if (!rgb(c)) return false; const { sat, light } = hueSat(c); return sat > 0.2 && light > 0.12 && light < 0.9; })
        .map((c) => `line ${r.line}: ${r.selector} → ${c}`));
    expect(tinted).toEqual([]);
  });
});

describe('styles.css contrast (WCAG AA, 4.5:1 for text)', () => {
  const cases = THEMES.flatMap((t) => ['clay', ...CURATED.map((a) => a.id)].map((a) => [t.id, a] as const));

  it.each(cases)('%s theme, %s accent: button text, hover and links stay readable', (theme, accent) => {
    const c = resolve(theme, accent);
    const report = {
      'button text on accent': contrast(c.on, c.clay),
      'button text on hover': contrast(c.on, c.bright),
      'link on editor': contrast(c.clay, c.editor),
      'link on card': contrast(c.clay, c.card),
      'link hover on editor': contrast(c.bright, c.editor)
    };
    const failing = Object.entries(report).filter(([, ratio]) => ratio < 4.5).map(([what, ratio]) => `${what} ${ratio.toFixed(2)}`);
    expect(failing).toEqual([]);
  });
});

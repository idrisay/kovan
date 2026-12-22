import { describe, expect, it } from 'vitest';
import { fieldsToSave, saveOutcome } from '../src/renderer/connectionSave';

const FIELDS = [{ key: 'sentry.organization' }, { key: 'sentry', secret: true }, { key: 'sentry.project' }];
const written = (values: Record<string, string>, shown: Record<string, unknown>) =>
  fieldsToSave(FIELDS, values, shown).map(({ field, value }) => [field.key, value]);

describe('what a save writes', () => {
  it('a cleared field, but never a blank secret', () => {
    expect(written({ 'sentry.organization': 'acme', sentry: '', 'sentry.project': '' }, { 'sentry.organization': 'acme', 'sentry.project': 'web' }))
      .toEqual([['sentry.project', '']]);
  });
  it('nothing for a field that was never filled in', () => {
    expect(written({}, {})).toEqual([]);
  });
  it('a new value and a new secret', () => {
    expect(written({ 'sentry.organization': 'acme', sentry: 'token' }, {})).toEqual([['sentry.organization', 'acme'], ['sentry', 'token']]);
  });
});

describe('what a save says', () => {
  const at = 1_000;
  const outcome = (over: object, missing: string[] = []) =>
    saveOutcome('sentry', missing, { errors: [], refreshedAt: {}, refreshing: false, ...over }, at);

  it('connected, only once the service answered after it', () => {
    expect(outcome({ refreshedAt: { sentry: at + 1 } })).toEqual({ ok: true, text: 'Saved — connected.' });
    expect(outcome({ refreshedAt: { sentry: at - 1 } })).toEqual({ ok: true, text: 'Saved.' });
    expect(outcome({})).toEqual({ ok: true, text: 'Saved.' });
  });
  it('what went wrong, in the words Problems uses', () => {
    const errors = [{ provider: 'sentry', message: 'Request timed out after 15000ms' }];
    expect(outcome({ errors, refreshedAt: { sentry: at - 1 } })).toEqual({ ok: false, text: 'Saved, but Sentry didn\'t answer (within 15 s).' });
    // From before the save, when another refresh took over.
    expect(outcome({ errors, refreshing: true })).toEqual({ ok: true, text: 'Saved.' });
    expect(outcome({ errors: [{ provider: 'jira', message: 'x' }] }).ok).toBe(true);
  });
  it('what is still missing, first', () => {
    expect(outcome({}, ['Sentry auth token'])).toEqual({ ok: false, text: 'Saved, but still missing: Sentry auth token.' });
  });
});

/**
 * Saving a connection in Settings: which fields to write, and what to say
 * afterwards. Apart from the form, so both can be tested without a window.
 */

import { describeProblem, type ProviderId } from '@kovan/core';
import type { Snapshot } from './types';

/**
 * The fields a save has to write. A blank secret means "keep the saved one",
 * because the form never gets to show it. A blank anything else is a value
 * like any other: skipping it left a cleared Sentry project filtering the
 * list from behind an empty field.
 *
 * @param shown what the form started from, not what is saved now: a field
 *              left alone must not undo a change made in another window.
 */
export function fieldsToSave<F extends { key: string; secret?: boolean }>(
  fields: readonly F[], values: Record<string, string>, shown: Record<string, unknown>
): { field: F; value: string }[] {
  return fields
    .map((field) => ({ field, value: values[field.key] ?? '' }))
    .filter(({ field, value }) => (field.secret ? value !== '' : value !== (shown[field.key] ?? '')));
}

/**
 * What the form says after a save. "Connected" only when the service answered
 * since: filled-in fields say nothing about whether the token works.
 */
export function saveOutcome(
  provider: ProviderId, missing: readonly string[], snapshot: Pick<Snapshot, 'errors' | 'refreshedAt' | 'refreshing'>, savedAt: number
): { ok: boolean; text: string } {
  if (missing.length > 0) return { ok: false, text: `Saved, but still missing: ${missing.join(', ')}.` };
  // A newer refresh took over from this save's: its result isn't in yet, and
  // any error here is from before the save.
  if (snapshot.refreshing) return { ok: true, text: 'Saved.' };
  const error = snapshot.errors.find((e) => e.provider === provider);
  if (error) {
    const { title, detail } = describeProblem(provider, error.message);
    return { ok: false, text: `Saved, but ${title} (${detail}).` };
  }
  const answeredAt = (snapshot.refreshedAt as Partial<Record<ProviderId, number>>)[provider];
  // Not every service is polled (Mixpanel is asked when its view opens), so
  // no answer and no error is just "Saved."
  return { ok: true, text: answeredAt && answeredAt >= savedAt ? 'Saved — connected.' : 'Saved.' };
}

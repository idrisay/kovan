import { GitHubClient } from '@kovan/providers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DesktopHost } from '../src/main/host';
import { Poller, type PolledProvider, type Snapshot } from '../src/main/poller';

const ALL: PolledProvider[] = ['github', 'jira', 'sentry'];
const ANSWERS = {
  github: { viewer: 'me', mine: [], reviewRequested: [{ number: 1 }], merged: [], mergedTotal: 0 },
  jira: [{ key: 'DEMO-1' }],
  sentry: [{ id: '1' }]
};
type Load = (connected: unknown, signal: AbortSignal, errors: Snapshot['errors']) => Promise<unknown>;

/** A poller whose services answer, fail or wait as the test says. */
function setup() {
  const settings: Record<string, unknown> = { 'jira.baseUrl': 'https://one.example' };
  const tokens: Record<string, string> = { github: 'g', jira: 'j', sentry: 's' };
  const state = { connected: [...ALL] as string[], failing: new Set<PolledProvider>(), answers: { ...ANSWERS } as Record<PolledProvider, unknown> };
  const waiting = new Map<PolledProvider, Promise<void>>();
  const host = {
    config: { get: (key: string, fallback: unknown) => settings[key] ?? fallback },
    secrets: { get: async (key: string) => tokens[key] },
    log: { info() {}, warn() {}, error() {} }
  } as unknown as DesktopHost;
  const poller = new Poller(host);
  const inside = poller as unknown as Record<string, unknown> & { credentials: { connected: () => Promise<string[]> } };
  inside.credentials.connected = async () => state.connected;
  for (const [name, id] of [['loadGitHub', 'github'], ['loadJira', 'jira'], ['loadSentry', 'sentry']] as const) {
    inside[name] = (async (_connected, _signal, errors) => {
      const fails = state.failing.has(id);
      const answer = state.answers[id];
      await waiting.get(id);
      if (!state.connected.includes(id)) return undefined;
      if (!fails) return answer;
      errors.push({ provider: id, message: 'Request timed out after 15000ms' });
      return undefined;
    }) satisfies Load;
  }
  const counts = (s: Snapshot) => [s.reviewRequested.length, s.tickets.length, s.sentryIssues.length];
  const later = () => new Promise((r) => setTimeout(r, 5));
  return { poller, settings, tokens, state, waiting, counts, later };
}

describe('a service that fails keeps what it last answered', () => {
  it('through a full refresh, with the time of that answer', async () => {
    const { poller, state, counts, later } = setup();
    const before = await poller.refresh(true);
    expect(counts(before)).toEqual([1, 1, 1]);
    await later();
    state.failing = new Set(ALL);
    const after = await poller.refresh(true);
    expect(counts(after)).toEqual([1, 1, 1]);
    expect(after.viewer).toBe('me');
    expect(after.errors).toHaveLength(3);
    expect(after.refreshedAt).toEqual(before.refreshedAt);
    expect(after.at).toBeGreaterThan(before.at);
    // And through the next failure as well.
    expect(counts(await poller.refresh(true))).toEqual([1, 1, 1]);
  });

  it('while the ones that answered move on', async () => {
    const { poller, state, counts, later } = setup();
    const before = await poller.refresh(true);
    await later();
    state.failing = new Set(['jira']);
    state.answers.sentry = [];
    const after = await poller.refresh(true);
    expect(counts(after)).toEqual([1, 1, 0]);
    expect(after.refreshedAt.jira).toBe(before.refreshedAt.jira);
    expect(after.refreshedAt.sentry).toBeGreaterThan(before.refreshedAt.sentry!);
  });

  it('when refreshed on its own', async () => {
    const { poller, state, counts, later } = setup();
    const before = await poller.refresh(true);
    await later();
    state.failing = new Set(['jira']);
    const after = await poller.refreshProvider('jira');
    expect(counts(after)).toEqual([1, 1, 1]);
    expect(after.refreshedAt).toEqual(before.refreshedAt);
  });

  it('but not when it is disconnected, or asked as another account', async () => {
    const { poller, state, settings, tokens, counts } = setup();
    await poller.refresh(true);
    state.failing = new Set(ALL);
    state.connected = ['github', 'jira'];
    settings['jira.baseUrl'] = 'https://two.example';
    const after = await poller.refresh(true);
    expect(counts(after)).toEqual([1, 0, 0]);
    expect(Object.keys(after.refreshedAt)).toEqual(['github']);
    tokens['github'] = 'someone else';
    const alone = await poller.refreshProvider('github');
    expect(counts(alone)).toEqual([0, 0, 0]);
    expect(alone.viewer).toBe('');
  });
});

describe('Show more on the merged list', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('clears its own error, not a refresh\'s', async () => {
    const { poller, state } = setup();
    await poller.refresh(true);
    const merged = vi.spyOn(GitHubClient.prototype, 'mergedPulls');
    merged.mockRejectedValueOnce(new Error('HTTP 502'));
    expect((await poller.loadMoreMerged(20)).errors).toHaveLength(1);
    merged.mockResolvedValue({ pulls: [], total: 0 });
    expect((await poller.loadMoreMerged(20)).errors).toEqual([]);
    state.failing = new Set(['github']);
    await poller.refresh(true);
    expect((await poller.loadMoreMerged(20)).errors.map((e) => e.provider)).toEqual(['github']);
  });
});

describe('refreshes that overlap', () => {
  it('keep each other\'s errors', async () => {
    const { poller, state, waiting } = setup();
    await poller.refresh(true);
    let letJira = () => {};
    waiting.set('jira', new Promise((r) => { letJira = r; }));
    const jira = poller.refreshProvider('jira');
    state.failing = new Set(['github']);
    await poller.refreshProvider('github');
    letJira();
    expect((await jira).errors.map((e) => e.provider)).toEqual(['github']);
  });

  it('never put an old account\'s answer over the new one\'s', async () => {
    const { poller, state, tokens, waiting } = setup();
    await poller.refresh(true);
    let letOld = () => {};
    waiting.set('jira', new Promise((r) => { letOld = r; }));
    state.answers.jira = [{ key: 'OLD-1' }];
    const old = poller.refreshProvider('jira');
    await new Promise((r) => setTimeout(r, 5));
    waiting.delete('jira');
    tokens['jira'] = 'new';
    state.answers.jira = [{ key: 'NEW-1' }];
    await poller.refresh(true);
    letOld();
    const after = await old;
    expect(after.tickets.map((t) => t.key)).toEqual(['NEW-1']);
    expect(after.refreshingProviders).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import {
  isConversationId,
  manifestText,
  parseManifest,
  reopenAs,
  reopenNotice,
  savedSession,
  sessionsToReopen,
  type SavedSession
} from '../src/sessionManifest';

const ID = '3f2b1c9e-8d7a-4c6b-9e5f-0a1b2c3d4e5f';

const claudeRun = {
  id: 'a1', title: 'implement · ACME-1', cwd: '/repo/web', runnerName: 'Claude Code', startedAt: 10,
  kind: 'implement', subject: 'ACME-1', pull: 'acme/web#4', runDirectory: '/data/runs/ACME-1/x', statusSource: 'claude',
  // Fields the list has that the manifest must not keep.
  running: true, attention: true, status: 'working', task: 'Fixing', hosted: true, exitCode: 0
};

describe('savedSession', () => {
  it('keeps what starts the session again and nothing else', () => {
    const saved = savedSession(claudeRun, { conversation: ID, recipe: { runnerId: 'claude', model: 'sonnet', env: { KOVAN_REPORT: '/r.md' } } });
    expect(saved).toEqual({
      id: 'a1', title: 'implement · ACME-1', cwd: '/repo/web', runnerName: 'Claude Code', startedAt: 10,
      kind: 'implement', subject: 'ACME-1', pull: 'acme/web#4', runDirectory: '/data/runs/ACME-1/x', statusSource: 'claude',
      recipe: { runnerId: 'claude', model: 'sonnet', env: { KOVAN_REPORT: '/r.md' } },
      conversation: ID
    });
  });

  it('keeps a hand-given name, the shell and a quick command', () => {
    const saved = savedSession({ id: 'b', title: 'dev server', cwd: '/r', runnerName: 'Shell', startedAt: 1, renamed: true, shell: '/bin/bash', commandId: 'q1' });
    expect(saved).toMatchObject({ renamed: true, shell: '/bin/bash', commandId: 'q1' });
  });

  it('drops a conversation id that is not one', () => {
    expect(savedSession(claudeRun, { conversation: 'nope' }).conversation).toBeUndefined();
  });
});

describe('the manifest on disk', () => {
  it('round-trips', () => {
    const list: SavedSession[] = [
      savedSession(claudeRun, { conversation: ID, recipe: { runnerId: 'claude', extraDirs: ['/repo/api'], test: { environmentId: 'staging' }, env: { KOVAN_GOAL: 'x' } } }),
      savedSession({ id: 'b', title: 'zsh', cwd: '/r', runnerName: 'Shell', startedAt: 2, renamed: true })
    ];
    expect(parseManifest(manifestText(list))).toEqual(list);
  });

  it('is empty when the file is not the manifest', () => {
    expect(parseManifest('')).toEqual([]);
    expect(parseManifest('{nope')).toEqual([]);
    expect(parseManifest('null')).toEqual([]);
    expect(parseManifest('{"sessions": 4}')).toEqual([]);
  });

  it('drops a session it cannot start again, and keeps the rest', () => {
    const text = JSON.stringify({ sessions: [
      { id: 'ok', title: 't', cwd: '/r', runnerName: 'Shell' },
      { id: 'rel', title: 't', cwd: 'relative', runnerName: 'Shell' },
      { id: '../x', title: 't', cwd: '/r', runnerName: 'Shell' },
      { title: 't', cwd: '/r', runnerName: 'Shell' },
      { id: 'ok', title: 'twice', cwd: '/r', runnerName: 'Shell' },
      'junk'
    ] });
    expect(parseManifest(text).map((s) => s.id)).toEqual(['ok']);
  });

  it('reads a hand-edited recipe as data', () => {
    const text = JSON.stringify({ sessions: [{
      id: 'a', title: 't', cwd: '/r', runnerName: 'Claude Code', conversation: '$(id)',
      recipe: { runnerId: 'claude', extraDirs: ['/ok', 'rel', 3], env: { GOOD: 'x', 'bad name': 'y', NUM: 4 } }
    }] });
    const [saved] = parseManifest(text);
    expect(saved?.conversation).toBeUndefined();
    expect(saved?.recipe).toEqual({ runnerId: 'claude', extraDirs: ['/ok'], env: { GOOD: 'x' } });
  });
});

describe('sessionsToReopen', () => {
  const saved = parseManifest(manifestText([
    savedSession({ id: 'live', title: 'a', cwd: '/here', runnerName: 'Shell', startedAt: 1 }),
    savedSession({ id: 'gone', title: 'b', cwd: '/here', runnerName: 'Shell', startedAt: 2 }),
    savedSession({ id: 'deleted', title: 'c', cwd: '/removed', runnerName: 'Shell', startedAt: 3 })
  ]));

  it('is what no host still has, in a folder that is still there', () => {
    const reopen = sessionsToReopen(saved, new Set(['live']), (dir) => dir === '/here');
    expect(reopen.map((s) => s.id)).toEqual(['gone']);
  });

  it('is nothing after a quit, when the host gave every session back', () => {
    expect(sessionsToReopen(saved, new Set(['live', 'gone', 'deleted']), () => true)).toEqual([]);
  });
});

describe('reopenAs', () => {
  const base = savedSession(claudeRun);
  it('resumes a Claude Code run that has a conversation', () => {
    expect(reopenAs({ ...base, conversation: ID })).toBe('conversation');
  });
  it('is a shell for everything else', () => {
    expect(reopenAs(base)).toBe('shell');
    expect(reopenAs({ ...base, conversation: ID, statusSource: 'codex' })).toBe('shell');
    expect(reopenAs({ ...base, conversation: ID, kind: undefined })).toBe('shell');
    expect(reopenAs({ id: 'q', title: 'test', cwd: '/r', runnerName: 'Shell', startedAt: 1, commandId: 'q1' })).toBe('shell');
  });
  it('says so in one dim line', () => {
    expect(reopenNotice('conversation')).toMatch(/^\x1b\[2m.*continues the conversation.*\x1b\[0m\r\n$/);
    expect(reopenNotice('shell')).toContain('Nothing that ran here was started again');
  });
});

describe('isConversationId', () => {
  it('is a UUID and nothing else', () => {
    expect(isConversationId(ID)).toBe(true);
    expect(isConversationId(ID.toUpperCase())).toBe(true);
    for (const bad of ['', 'x', `${ID} `, `${ID};id`, 42, undefined]) expect(isConversationId(bad)).toBe(false);
  });
});

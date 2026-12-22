import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Runner } from '@kovan/agent';

// The terminal itself is not under test: node-pty is built for Electron.
vi.mock('node-pty', () => ({ spawn: () => { throw new Error('no local pty in tests'); } }));
vi.mock('@kovan/agent', async (original) => {
  const real = await original<typeof import('@kovan/agent')>();
  real.shellEnvironment.environment = async () => ({ PATH: '/usr/bin:/bin' });
  return real;
});

const { AgentStatus } = await import('../src/main/agentStatus');
const { Sessions } = await import('../src/main/sessions');
type SpawnOptions = import('../src/main/ptyClient').SpawnOptions;

const run = promisify(execFile);
const ONE = '11111111-2222-4333-8444-555555555555';
const TWO = '99999999-8888-4777-8666-555555555555';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'kovan-188-')); });
// Retried: a session list still being saved can land mid-removal.
afterEach(async () => { await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 }); });

describe('the Claude hook keeps the conversation id (item 188)', () => {
  const hookRun = async (state: string, payload: string, env: Record<string, string>) => {
    const status = new AgentStatus(dir);
    await status.forRunner({ id: 'claude', name: 'Claude Code', command: 'claude', leadingArgs: [], acceptsPrompt: true, promptFile: false, invocation: 'executable' } as Runner);
    const hook = path.join(dir, 'bin', 'kovan-agent-status.sh');
    const child = execFile('/bin/sh', [hook, state, 'claude'], { env: { PATH: '/usr/bin:/bin', ...env } });
    child.stdin!.end(payload);
    await new Promise((r) => child.on('exit', r));
    return status;
  };
  const files = async () => (await readdir(path.join(dir, 'status'))).sort();
  const read = (name: string) => readFile(path.join(dir, 'status', name), 'utf8');

  it('writes it beside the state, and the latest one wins (/clear)', async () => {
    const env = () => ({ KOVAN_STATUS_DIR: path.join(dir, 'status'), KOVAN_SESSION_ID: 'sess-1' });
    await hookRun('working', `{"session_id":"${ONE}","transcript_path":"/x/${ONE}.jsonl","hook_event_name":"UserPromptSubmit"}`, env());
    expect(await read('sess-1.claude')).toBe(ONE);
    expect(await read('sess-1')).toBe('working');
    // SessionStart after /clear: only the id, the state stays as it was.
    await hookRun('none', `{ "session_id" : "${TWO}", "source": "clear" }`, env());
    expect(await read('sess-1.claude')).toBe(TWO);
    expect(await read('sess-1')).toBe('working');
    expect(await files()).toEqual(['sess-1', 'sess-1.claude']);
  });

  it('ignores an id that is not one, and does nothing outside Kovan', async () => {
    const env = { KOVAN_STATUS_DIR: path.join(dir, 'status'), KOVAN_SESSION_ID: 'sess-2' };
    await hookRun('done', '{"session_id":"$(touch /tmp/kovan-pwned)"}', env);
    await hookRun('done', '{"session_id":null,"transcript_path":"/x"}', env);
    expect(await files()).toEqual(['sess-2']);
    await hookRun('done', `{"session_id":"${ONE}"}`, {});
    expect(await files()).toEqual(['sess-2']);
  });

  it('is read as a conversation, never as a state', async () => {
    const status = new AgentStatus(dir);
    await mkdir(status.dir, { recursive: true });
    await writeFile(path.join(status.dir, 'a'), 'done');
    await writeFile(path.join(status.dir, 'a.claude'), ONE);
    await writeFile(path.join(status.dir, 'b.claude'), 'not-an-id');
    const states: string[] = [];
    const conversations: string[] = [];
    await status.watch((id, state) => states.push(`${id}=${state}`), (id, c) => conversations.push(`${id}=${c}`));
    status.dispose();
    expect(states).toEqual(['a=done']);
    expect(conversations).toEqual([`a=${ONE}`]);
    status.forget('a');
    await new Promise((r) => setTimeout(r, 50));
    expect((await readdir(status.dir)).sort()).toEqual(['b.claude']);
  });

  it('is plain POSIX sh', async () => {
    const status = new AgentStatus(dir);
    await status.forRunner({ id: 'claude', name: 'Claude Code', command: 'claude', leadingArgs: [], acceptsPrompt: true, promptFile: false, invocation: 'executable' } as Runner);
    // dash where there is one (Linux); `sh -n` parses without running.
    await expect(run('/bin/sh', ['-n', path.join(dir, 'bin', 'kovan-agent-status.sh')])).resolves.toBeDefined();
  });
});

/** A terminal host that keeps sessions in memory, as `PtyHosts` does across a quit. */
function fakeHost() {
  const spawned: (SpawnOptions & { typed: string[]; killed: boolean })[] = [];
  const host = {
    spawned,
    restore: async () => [],
    detach: () => undefined,
    spawn: async (options: SpawnOptions) => {
      const record = { ...options, typed: [] as string[], killed: false };
      spawned.push(record);
      const data: ((d: string) => void)[] = [];
      // The shell's prompt, so a typed line goes in.
      setTimeout(() => data.forEach((l) => l('$ ')), 5);
      return {
        pid: 1, hosted: true,
        onData: (l: (d: string) => void) => { data.push(l); },
        onExit: () => undefined,
        write: (d: string) => { record.typed.push(d); },
        resize: () => undefined,
        kill: () => { record.killed = true; },
        foreground: async () => '',
        describe: () => undefined
      };
    }
  };
  return host;
}

describe('the session manifest (item 188)', () => {
  const make = (host = fakeHost()) => ({
    host,
    sessions: new Sessions(undefined, {
      hosts: host as never,
      statusDir: path.join(dir, 'status'),
      manifest: path.join(dir, 'sessions.json')
    })
  });
  const manifest = async () => JSON.parse(await readFile(path.join(dir, 'sessions.json'), 'utf8')) as { sessions: Record<string, unknown>[] };

  it('follows opening, renaming, closing and the conversation, and outlives Kovan ending them', async () => {
    const { sessions } = make();
    await sessions.reopen(async () => undefined);
    const repo = path.join(dir, 'repo');
    await mkdir(repo);
    const shell = await sessions.open({ cwd: repo, title: 'repo', runnerName: 'Shell', shell: '/bin/bash' });
    const agent = await sessions.open({
      cwd: repo, title: 'implement · ACME-1', runnerName: 'Claude Code', kind: 'implement', subject: 'ACME-1',
      runDirectory: path.join(dir, 'run'), statusSource: 'claude',
      recipe: { runnerId: 'claude', model: 'sonnet', env: { KOVAN_REPORT: '/r.md' } }
    });
    const quick = await sessions.open({ cwd: repo, title: 'tests', runnerName: 'Shell', commandId: 'q1', line: 'npm test' });
    sessions.rename(shell.id, 'my shell');
    sessions.setConversation(agent.id, ONE);
    sessions.close(quick.id);
    await new Promise((r) => setTimeout(r, 20));
    await sessions.saved();
    const saved = (await manifest()).sessions;
    expect(saved.map((s) => s['id'])).toEqual([shell.id, agent.id]);
    expect(saved[0]).toMatchObject({ title: 'my shell', renamed: true, shell: '/bin/bash', cwd: repo });
    expect(saved[1]).toMatchObject({ conversation: ONE, kind: 'implement', statusSource: 'claude', recipe: { runnerId: 'claude', model: 'sonnet' } });
    // A smoke run's (or a quit's) ending is not you closing them.
    sessions.disposeAll();
    await sessions.saved();
    expect((await manifest()).sessions).toHaveLength(2);
  });

  it('starts again what no host gave back: Claude on its conversation, the rest as a shell', async () => {
    const repo = path.join(dir, 'repo');
    await mkdir(repo);
    const write = (sessions: unknown[]) => writeFile(path.join(dir, 'sessions.json'), JSON.stringify({ version: 1, sessions }));
    await write([
      { id: 'agent-1', title: 'implement · ACME-1', cwd: repo, runnerName: 'Claude Code', startedAt: 5, kind: 'implement', statusSource: 'claude', conversation: ONE, recipe: { runnerId: 'claude' } },
      { id: 'quick-1', title: 'tests', cwd: repo, runnerName: 'Shell', startedAt: 6, commandId: 'q1', renamed: true },
      { id: 'codex-1', title: 'review · a#1', cwd: repo, runnerName: 'Codex', startedAt: 7, kind: 'review', statusSource: 'codex' },
      { id: 'gone-1', title: 'old', cwd: path.join(dir, 'deleted'), runnerName: 'Shell', startedAt: 8 }
    ]);
    // /clear after Kovan last wrote the list: the hook's file wins.
    await mkdir(path.join(dir, 'status'));
    await writeFile(path.join(dir, 'status', 'agent-1.claude'), TWO);
    await writeFile(path.join(dir, 'status', 'agent-1'), 'working');

    const { sessions, host } = make();
    const asked: string[] = [];
    const reopened = await sessions.reopen(async (saved) => {
      asked.push(`${saved.id}:${saved.conversation}`);
      return { line: `claude --resume ${saved.conversation}`, env: { KOVAN_REPORT: '/r.md' }, statusSource: 'claude' };
    });
    expect(reopened).toBe(3);
    // Only the Claude run is asked how to resume; nothing else runs its command again.
    expect(asked).toEqual([`agent-1:${TWO}`]);
    expect(host.spawned.map((s) => [s.id, s.cwd])).toEqual([['agent-1', repo], ['quick-1', repo], ['codex-1', repo]]);
    await new Promise((r) => setTimeout(r, 400));
    expect(host.spawned[0]!.typed).toEqual([`claude --resume ${TWO}\r`]);
    expect(host.spawned[0]!.env['KOVAN_REPORT']).toBe('/r.md');
    expect(host.spawned[0]!.env['KOVAN_SESSION_ID']).toBe('agent-1');
    expect(host.spawned[1]!.typed).toEqual([]);
    expect(host.spawned[2]!.typed).toEqual([]);

    const list = sessions.list();
    const agent = list.find((s) => s.id === 'agent-1')!;
    expect(agent).toMatchObject({ title: 'implement · ACME-1', kind: 'implement', statusSource: 'claude', startedAt: 5 });
    // The old state is gone: it is waiting for you, not working.
    expect(agent.status).toBeUndefined();
    expect(agent.reopenedAt).toBeGreaterThan(0);
    expect(list.find((s) => s.id === 'quick-1')).toMatchObject({ renamed: true, commandId: 'q1', title: 'tests' });
    expect(sessions.buffer('agent-1').data).toContain('continues the conversation');
    expect(sessions.buffer('quick-1').data).toContain('Nothing that ran here was started again');

    await sessions.saved();
    expect((await manifest()).sessions.map((s) => s['id'])).toEqual(['agent-1', 'quick-1', 'codex-1']);
    expect((await manifest()).sessions[0]).toMatchObject({ conversation: TWO, recipe: { runnerId: 'claude' } });
    sessions.disposeAll();
  });

  it('leaves alone what a host gave back, and reopens nothing twice', async () => {
    const repo = path.join(dir, 'repo');
    await mkdir(repo);
    await writeFile(path.join(dir, 'sessions.json'), JSON.stringify({ sessions: [
      { id: 'live', title: 't', cwd: repo, runnerName: 'Shell', startedAt: 1 }
    ] }));
    const host = fakeHost();
    host.restore = async () => [{
      pty: await host.spawn({ id: 'live', file: '/bin/sh', args: [], cwd: repo, env: {}, cols: 80, rows: 24, meta: {} }),
      meta: { id: 'live', title: 't', cwd: repo, runnerName: 'Shell', startedAt: 1, attention: false, running: true },
      running: true, buffer: 'kept'
    }] as never;
    const { sessions } = make(host);
    await sessions.restore();
    expect(await sessions.reopen(async () => undefined)).toBe(0);
    expect(host.spawned).toHaveLength(1);
    sessions.disposeAll();
  });

  it('falls back to a shell when the agent cannot be resumed', async () => {
    const repo = path.join(dir, 'repo');
    await mkdir(repo);
    await writeFile(path.join(dir, 'sessions.json'), JSON.stringify({ sessions: [
      { id: 'agent-2', title: 'implement · X', cwd: repo, runnerName: 'Claude Code', startedAt: 1, kind: 'implement', statusSource: 'claude', conversation: ONE }
    ] }));
    const { sessions, host } = make();
    expect(await sessions.reopen(async () => undefined)).toBe(1);
    await new Promise((r) => setTimeout(r, 400));
    expect(host.spawned[0]!.typed).toEqual([]);
    expect(sessions.buffer('agent-2').data).toContain('Nothing that ran here was started again');
    sessions.disposeAll();
  });
});

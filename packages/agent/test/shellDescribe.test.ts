import { beforeEach, describe, expect, it, vi } from 'vitest';

// The shell is faked: each call to `execFile` takes the next scripted answer.
type Answer = { stdout: string } | { error: Error & { stdout?: string } };
const answers: Answer[] = [];

vi.mock('node:child_process', () => ({
  execFile: (_file: string, _args: string[], _opts: unknown, callback: (e: unknown, out?: { stdout: string; stderr: string }) => void) => {
    const next = answers.shift() ?? { stdout: '' };
    if ('error' in next) callback(next.error);
    else callback(null, { stdout: next.stdout, stderr: '' });
  }
}));

const { ShellEnvironment } = await import('../src/shell');

function failed(stdout = ''): Answer {
  return { error: Object.assign(new Error('timed out'), { stdout }) };
}

describe('ShellEnvironment.describe', () => {
  let shell: InstanceType<typeof ShellEnvironment>;
  beforeEach(() => {
    answers.length = 0;
    shell = new ShellEnvironment();
    // The environment probe: a PATH with nothing on it, so the PATH check finds nothing.
    answers.push({ stdout: '__kovan_env_marker__\nPATH=/nonexistent-kovan-test\n' });
  });

  it('asks again after a shell that did not answer, instead of remembering every function as absent', async () => {
    answers.push(failed());
    const first = await shell.describe(['claude-admin', 'claude-personal']);
    expect(first.get('claude-admin')).toBe('none');

    answers.push({ stdout: 'claude-admin: function\nclaude-personal: alias\n' });
    const second = await shell.describe(['claude-admin', 'claude-personal']);
    expect(second.get('claude-admin')).toBe('function');
    expect(second.get('claude-personal')).toBe('alias');
  });

  it('keeps what a shell said before it failed', async () => {
    answers.push(failed('claude-admin: function\n'));
    const first = await shell.describe(['claude-admin', 'nv-review']);
    expect(first.get('claude-admin')).toBe('function');
    expect(first.get('nv-review')).toBe('none');

    // Only the unanswered name is asked about again.
    answers.push({ stdout: 'nv-review: function\n' });
    const second = await shell.describe(['claude-admin', 'nv-review']);
    expect(second.get('claude-admin')).toBe('function');
    expect(second.get('nv-review')).toBe('function');
  });

  it('remembers an answer the shell did give, absent included', async () => {
    answers.push({ stdout: 'not-an-agent: none\n' });
    expect((await shell.describe(['not-an-agent'])).get('not-an-agent')).toBe('none');
    // No scripted answer left for a second shell call: a remembered name needs none.
    answers.push(failed('not-an-agent: function\n'));
    expect((await shell.describe(['not-an-agent'])).get('not-an-agent')).toBe('none');
  });
});

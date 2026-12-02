import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { resumingRunner, shellLine, type Runner } from '../src/runner';

const run = promisify(execFile);
const ID = '3f2b1c9e-8d7a-4c6b-9e5f-0a1b2c3d4e5f';

/** A Claude wrapper as a run starts it: model, settings file, the mod's plugin folder. */
const started: Runner = {
  id: 'claude-work',
  name: 'claude-work',
  command: 'claude-work',
  leadingArgs: ['--add-dir=/repo/other', '--settings', '/tmp/kovan-prompts/settings-1.json', '--plugin-dir', '/Applications/Kovan.app/mod'],
  acceptsPrompt: true,
  promptFile: false,
  model: 'opus',
  modelFlag: '--model',
  invocation: 'shellFunction'
};

describe('resumingRunner (item 188)', () => {
  it('keeps everything the run was started with and adds --resume last', async () => {
    const runner = resumingRunner(started, ID)!;
    expect(await shellLine(runner, 'the original prompt')).toBe(
      `claude-work '--model' 'opus' '--add-dir=/repo/other' '--settings' '/tmp/kovan-prompts/settings-1.json' ` +
      `'--plugin-dir' '/Applications/Kovan.app/mod' '--resume' '${ID}'`
    );
  });

  it('never sends the original prompt again', async () => {
    const line = await shellLine(resumingRunner(started, ID)!, 'Fix the parser');
    expect(line).not.toContain('kovan-prompts/prompt-');
    expect(line).not.toContain('$(<');
  });

  // bash: a POSIX sh refuses a function named with a hyphen, which zsh and bash allow.
  it('hands the agent exactly those arguments through a real shell', async () => {
    const line = await shellLine(resumingRunner(started, ID)!);
    const { stdout } = await run('bash', ['-c', `claude-work() { printf '%s\\n' "$@"; }; ${line}`]);
    expect(stdout.trim().split('\n')).toEqual([
      '--model', 'opus', '--add-dir=/repo/other', '--settings', '/tmp/kovan-prompts/settings-1.json',
      '--plugin-dir', '/Applications/Kovan.app/mod', '--resume', ID
    ]);
  });

  it('refuses an id that is not a UUID', () => {
    for (const bad of ['', 'abc', `${ID}; rm -rf /`, `$(id)`, `${ID}\n`, `'${ID}'`]) {
      expect(resumingRunner(started, bad)).toBeUndefined();
    }
  });

  it('has nothing to resume in a plain shell', () => {
    expect(resumingRunner({ ...started, invocation: 'loginShell' }, ID)).toBeUndefined();
  });

  it('does not change the runner it was given', () => {
    resumingRunner(started, ID);
    expect(started.leadingArgs).not.toContain('--resume');
    expect(started.acceptsPrompt).toBe(true);
  });
});

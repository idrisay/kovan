import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { typeWhenReady } from '../src/main/shellReady';

// As zsh 5.9 prints them.
const PASTE_ON = '\u001b[?2004h';
const PROMPT = `\u001b[1m\u001b[7m%\u001b[27m\u001b[1m\u001b[0m${' '.repeat(119)}\r \r\r\u001b[0m\u001b[27m\u001b[24m\u001b[Jme@mac ~ % \u001b[K${PASTE_ON}`;
const SETUP = 'This is the Z Shell configuration function for new users,\r\nzsh-newuser-install.\r\n';
const ASK = '--- Type one of the keys in parentheses --- ';

let data: (chunk: string) => void;
let exit: () => void;
let typed: string[];
beforeEach(() => {
  vi.useFakeTimers();
  typed = [];
  typeWhenReady({
    onData: (listener) => { data = listener; },
    onExit: (listener) => { exit = () => listener({ exitCode: 0 }); },
    write: (text) => { typed.push(text); }
  }, 'echo hi');
});
afterEach(() => { vi.useRealTimers(); });

it('types once the shell goes quiet', () => {
  data('Welcome\r\n');
  vi.advanceTimersByTime(200);
  data(PROMPT);
  vi.advanceTimersByTime(249);
  expect(typed).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(typed).toEqual(['echo hi\r']);
  vi.advanceTimersByTime(10_000);
  expect(typed).toHaveLength(1);
});

it('types into a silent shell, and into one that never goes quiet', () => {
  vi.advanceTimersByTime(600);
  expect(typed).toHaveLength(1);
  typeWhenReady({ onData: (l) => { data = l; }, onExit: () => {}, write: (t) => { typed.push(t); } }, 'two');
  for (let i = 0; i < 40; i++) { data('.'); vi.advanceTimersByTime(100); }
  expect(typed).toEqual(['echo hi\r', 'two\r']);
});

it('leaves zsh\'s first-run setup to the user, and types after it', () => {
  // Split mid-sentence, as a pty may.
  data(SETUP.slice(0, 20));
  data(SETUP.slice(20) + ASK);
  vi.advanceTimersByTime(60_000);
  // A field of the setup's own turns paste mode on too.
  data(`1\r\n\r\u001b[0m\u001b[27m\u001b[24m\u001b[JHISTSIZE> 1000\u001b[K${PASTE_ON}`);
  vi.advanceTimersByTime(60_000);
  data(`\u001b[?2004l\r\r\n${ASK}`);
  vi.advanceTimersByTime(60_000);
  expect(typed).toEqual([]);
  data(`0\r\n${PROMPT.slice(0, 60)}`);
  data(PROMPT.slice(60));
  vi.advanceTimersByTime(250);
  expect(typed).toEqual(['echo hi\r']);
});

it('knows a prompt of several lines', () => {
  data(SETUP + ASK);
  data(`q\r\n${PROMPT.replace('me@mac', 'me@mac\r\n~/work\r\n')}`);
  vi.advanceTimersByTime(250);
  expect(typed).toEqual(['echo hi\r']);
});

it('types nothing into a shell that has ended', () => {
  exit();
  vi.advanceTimersByTime(10_000);
  expect(typed).toEqual([]);
});

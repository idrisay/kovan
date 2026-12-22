/**
 * Types a session's command once its shell is ready for one.
 *
 * Waits for the shell's own startup output to go quiet, rather than a fixed
 * beat. A fixed delay was typed into the shell mid-rc on anything slower to
 * start than the guess — nvm, asdf, oh-my-zsh, a themed prompt computing git
 * status asynchronously — and depending on the framework that line was echoed
 * into a half-initialised prompt, swallowed entirely, or left sitting typed
 * but never submitted: the exact "it does not run the process" this replaces.
 *
 * Quiet is not always ready, though. With no startup files, zsh opens with a
 * setup menu that waits for a key: it took the `e` of `echo` as the answer
 * and left the shell to run `cho`. So while that menu is up nothing is typed,
 * however long it takes, and the command follows once the user is through it.
 */

import type { Pty } from './ptyClient';

/** Quiet this long after some output is a prompt. */
const SETTLE_MS = 250;
/** Nothing printed yet by a shell that shows its prompt without a word of
 *  startup chatter: that case's own settle, not a guess at profile load time. */
const SILENT_MS = 600;
/** Whatever the profile does, it does not get forever. */
const CEILING_MS = 4_000;

const ZSH_SETUP = 'This is the Z Shell configuration function for new users';
/**
 * zsh back at its own prompt: the padding it prints before one (PROMPT_SP),
 * then bracketed paste turned on. Paste mode alone isn't enough, because the
 * setup's own fields (`HISTSIZE> `) turn it on as well. Anything may come
 * between the two: a system-wide zshrc can set a prompt of several lines.
 */
const ZSH_PROMPT = / {8,}\r \r[^]*\u001b\[\?2004h/;
/** Enough to find either across chunks: the padding is as wide as the window. */
const TAIL = 4_096;

export function typeWhenReady(pty: Pick<Pty, 'onData' | 'onExit' | 'write'>, line: string): void {
  let done = false;
  let inSetup = false;
  let tail = '';
  let idle: NodeJS.Timeout | undefined;
  let ceiling: NodeJS.Timeout | undefined;

  const stop = () => {
    clearTimeout(idle);
    clearTimeout(ceiling);
  };
  const send = () => {
    if (done) return;
    done = true;
    stop();
    pty.write(`${line}\r`);
  };

  idle = setTimeout(send, SILENT_MS);
  ceiling = setTimeout(send, CEILING_MS);
  pty.onExit(() => { done = true; stop(); });
  pty.onData((data) => {
    if (done) return;
    tail = (tail + data).slice(-TAIL);
    if (!inSetup) {
      const at = tail.indexOf(ZSH_SETUP);
      if (at >= 0) {
        inSetup = true;
        tail = tail.slice(at + ZSH_SETUP.length);
      }
    }
    if (inSetup) {
      stop();
      if (!ZSH_PROMPT.test(tail)) return;
      inSetup = false;
      tail = '';
    }
    clearTimeout(idle);
    idle = setTimeout(send, SETTLE_MS);
  });
}

import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const os = vi.hoisted(() => ({ dir: '', canEncrypt: true, key: 'k1' }));
vi.mock('electron', () => ({
  app: { getPath: () => os.dir },
  safeStorage: {
    isEncryptionAvailable: () => os.canEncrypt,
    encryptString: (text: string) => Buffer.from(`v10${os.key}${Buffer.from(text).toString('base64')}`),
    decryptString: (raw: Buffer) => {
      if (!os.canEncrypt || !raw.toString().startsWith(`v10${os.key}`)) throw new Error('cannot decrypt');
      return Buffer.from(raw.toString().slice(5), 'base64').toString();
    }
  }
}));

const { createHost } = await import('../src/main/host');
const file = () => path.join(os.dir, 'secrets.json');
const onDisk = () => readFile(file(), 'utf8');
/** What a fresh launch reads. */
const relaunched = () => createHost().secrets;

beforeEach(async () => { os.dir = await mkdtemp(path.join(tmpdir(), 'kovan-secrets-')); os.canEncrypt = true; os.key = 'k1'; });
afterEach(async () => { await rm(os.dir, { recursive: true, force: true }); });

it('without encryption, nothing is written and the saved tokens survive', async () => {
  await relaunched().set('github', 'saved');
  const before = await onDisk();
  os.canEncrypt = false;
  const secrets = relaunched();
  expect(secrets.persists()).toBe(false);
  await secrets.set('jira', 'typed');
  await secrets.delete('github');
  expect(await secrets.get('jira')).toBe('typed');
  expect(await secrets.has('github')).toBe(false);
  expect(await onDisk()).toBe(before);
  os.canEncrypt = true;
  expect(await relaunched().get('github')).toBe('saved');
  expect(await relaunched().get('jira')).toBeUndefined();
});

it('without encryption or a file, no file appears', async () => {
  os.canEncrypt = false;
  await relaunched().set('jira', 'typed');
  expect(await readdir(os.dir)).toEqual([]);
});

it('once encryption is back, the next save joins both', async () => {
  const first = relaunched();
  await first.set('github', 'saved');
  await first.set('sentry', 'saved');
  os.canEncrypt = false;
  const secrets = relaunched();
  await secrets.set('jira', 'typed');
  await secrets.delete('sentry');
  os.canEncrypt = true;
  await secrets.set('figma', 'later');
  const next = relaunched();
  expect(await Promise.all(['github', 'jira', 'sentry', 'figma'].map((k) => next.get(k)))).toEqual(['saved', 'typed', undefined, 'later']);
});

it('a readable file from an older version is encrypted when it can be', async () => {
  await writeFile(file(), JSON.stringify({ github: 'old', jira: 'old' }));
  os.canEncrypt = false;
  const secrets = relaunched();
  expect(await secrets.get('github')).toBe('old');
  // A replaced token goes from the file; the new one never reaches it.
  await secrets.set('jira', 'new');
  expect(JSON.parse(await onDisk())).toEqual({ github: 'old' });
  os.canEncrypt = true;
  expect(await relaunched().get('github')).toBe('old');
  expect(await onDisk()).toMatch(/^v10/);
});

it('a file the key does not open is set aside, each one', async () => {
  await relaunched().set('github', 'saved');
  const before = await onDisk();
  os.key = 'k2';
  const secrets = relaunched();
  expect(await secrets.get('github')).toBeUndefined();
  await secrets.set('jira', 'new');
  expect(await relaunched().get('jira')).toBe('new');
  await new Promise((r) => setTimeout(r, 5));
  os.key = 'k1';
  await relaunched().set('jira', 'again');
  const aside = (await readdir(os.dir)).filter((name) => name.includes('.unreadable-')).sort();
  expect(aside).toHaveLength(2);
  expect(await readFile(path.join(os.dir, aside[0]!), 'utf8')).toBe(before);
});

it('saves made at the same time all land', async () => {
  const secrets = relaunched();
  await Promise.all(['a', 'b', 'c'].map((k) => secrets.set(k, k)));
  const next = relaunched();
  expect(await Promise.all(['a', 'b', 'c'].map((k) => next.get(k)))).toEqual(['a', 'b', 'c']);
});

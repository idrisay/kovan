/**
 * The sessions that were open, kept on disk so they come back after the Mac
 * restarts (item 188). The terminal host (item 114) keeps sessions across a
 * quit of Kovan, but a restart ends the host and everything in it; this list
 * is what is left to start them again from.
 *
 * Only what is needed to start a session again in the same place: never its
 * output, and never a secret. A test environment's passwords are looked up
 * again from the Keychain when the session is resumed, from `recipe.test`.
 */

/** How an agent session was started, so it can be resumed the same way. */
export interface SessionRecipe {
  /** The runner it was started with (`Runner.id`). */
  runnerId: string;
  /** The model it ran, as resolved when it started. */
  model?: string;
  /** Folders opened to it besides the working directory (`--add-dir`). */
  extraDirs?: string[];
  /** The test environment it was given; its passwords are fetched again. */
  test?: { environmentId?: string; accountIds?: string[]; site?: string };
  /** The rest of its environment: the run's files and the mod's goal. Nothing secret. */
  env?: Record<string, string>;
}

export interface SavedSession {
  id: string;
  title: string;
  cwd: string;
  runnerName: string;
  startedAt: number;
  renamed?: boolean;
  shell?: string;
  kind?: string;
  subject?: string;
  pull?: string;
  runDirectory?: string;
  commandId?: string;
  statusSource?: string;
  recipe?: SessionRecipe;
  /** Claude Code's own conversation id, the latest one its hooks reported. */
  conversation?: string;
}

export const SESSION_MANIFEST_VERSION = 1;

/**
 * A Claude Code conversation id: a UUID. It ends up as an argument on a typed
 * launch line, so anything else is refused rather than quoted and hoped for.
 */
export function isConversationId(text: unknown): text is string {
  return typeof text === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text);
}

const STRING_FIELDS = ['renamed', 'shell', 'kind', 'subject', 'pull', 'runDirectory', 'commandId', 'statusSource'] as const;

/** One open session as the manifest keeps it: the fields named, nothing else. */
export function savedSession(info: {
  id: string; title: string; cwd: string; runnerName: string; startedAt: number;
  renamed?: boolean; shell?: string; kind?: string; subject?: string; pull?: string;
  runDirectory?: string; commandId?: string; statusSource?: string;
}, extra: { recipe?: SessionRecipe; conversation?: string } = {}): SavedSession {
  const saved: SavedSession = {
    id: info.id, title: info.title, cwd: info.cwd, runnerName: info.runnerName, startedAt: info.startedAt
  };
  for (const key of STRING_FIELDS) {
    const value = info[key];
    if (value !== undefined && value !== '' && value !== false) (saved as unknown as Record<string, unknown>)[key] = value;
  }
  if (extra.recipe) saved.recipe = extra.recipe;
  if (isConversationId(extra.conversation)) saved.conversation = extra.conversation;
  return saved;
}

export function manifestText(sessions: readonly SavedSession[]): string {
  return `${JSON.stringify({ version: SESSION_MANIFEST_VERSION, sessions }, null, 1)}\n`;
}

/**
 * The manifest read back. It is a file on disk, so it is read as data: a
 * session missing what it needs to start is dropped, never repaired, and a
 * file that isn't the manifest at all is an empty list.
 */
export function parseManifest(text: string): SavedSession[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return []; }
  const list = (data as { sessions?: unknown } | null)?.sessions;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: SavedSession[] = [];
  for (const raw of list as unknown[]) {
    const r = raw as Record<string, unknown> | null;
    if (!r || typeof r !== 'object') continue;
    const { id, title, cwd, runnerName } = r;
    if (typeof id !== 'string' || !/^[\w-]+$/.test(id) || seen.has(id)) continue;
    if (typeof cwd !== 'string' || !cwd.startsWith('/')) continue;
    if (typeof title !== 'string' || typeof runnerName !== 'string') continue;
    seen.add(id);
    const saved: SavedSession = {
      id, title, cwd, runnerName,
      startedAt: typeof r['startedAt'] === 'number' ? r['startedAt'] : 0
    };
    if (r['renamed'] === true) saved.renamed = true;
    for (const key of STRING_FIELDS) {
      if (key !== 'renamed' && typeof r[key] === 'string' && r[key]) (saved as unknown as Record<string, unknown>)[key] = r[key];
    }
    const recipe = parseRecipe(r['recipe']);
    if (recipe) saved.recipe = recipe;
    if (isConversationId(r['conversation'])) saved.conversation = r['conversation'];
    out.push(saved);
  }
  return out;
}

function parseRecipe(raw: unknown): SessionRecipe | undefined {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || typeof r['runnerId'] !== 'string' || !r['runnerId']) return undefined;
  const recipe: SessionRecipe = { runnerId: r['runnerId'] };
  if (typeof r['model'] === 'string' && r['model']) recipe.model = r['model'];
  const dirs = r['extraDirs'];
  if (Array.isArray(dirs)) {
    const kept = dirs.filter((d): d is string => typeof d === 'string' && d.startsWith('/'));
    if (kept.length) recipe.extraDirs = kept;
  }
  const test = r['test'] as Record<string, unknown> | null | undefined;
  if (test && typeof test === 'object') {
    const t: NonNullable<SessionRecipe['test']> = {};
    if (typeof test['environmentId'] === 'string') t.environmentId = test['environmentId'];
    if (typeof test['site'] === 'string') t.site = test['site'];
    if (Array.isArray(test['accountIds'])) t.accountIds = test['accountIds'].filter((a): a is string => typeof a === 'string');
    recipe.test = t;
  }
  const env = r['env'] as Record<string, unknown> | null | undefined;
  if (env && typeof env === 'object') {
    const e: Record<string, string> = {};
    for (const [k, v] of Object.entries(env)) if (/^[A-Z_][A-Z0-9_]*$/.test(k) && typeof v === 'string') e[k] = v;
    recipe.env = e;
  }
  return recipe;
}

/**
 * The saved sessions to start again: the ones no terminal host still has (a
 * restart, or the host crashed) and whose folder is still there. A session
 * the host gave back is already open; one in a deleted folder has nowhere to
 * go back to.
 */
export function sessionsToReopen(
  saved: readonly SavedSession[],
  open: ReadonlySet<string>,
  folderExists: (dir: string) => boolean
): SavedSession[] {
  return saved.filter((s) => !open.has(s.id) && folderExists(s.cwd));
}

/** How a saved session comes back. */
export type ReopenAs = 'conversation' | 'shell';

/**
 * Whether a saved session can be resumed as its agent: only a Claude Code
 * run with a conversation to go back to. Everything else (a plain terminal,
 * a quick command, any other agent) comes back as a shell in its folder,
 * since rerunning what ran there could cost money or change things.
 */
export function reopenAs(saved: SavedSession): ReopenAs {
  return saved.kind && saved.statusSource === 'claude' && isConversationId(saved.conversation) ? 'conversation' : 'shell';
}

/** The one dim line a reopened session opens with. */
export function reopenNotice(as: ReopenAs): string {
  const text = as === 'conversation'
    ? 'Reopened after a restart. Claude Code continues the conversation.'
    : 'Reopened after a restart. Nothing that ran here was started again.';
  return `\x1b[2m${text}\x1b[0m\r\n`;
}

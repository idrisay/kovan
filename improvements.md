# Improvements

What changed recently, and what is worth doing next. Newest first. When an
idea below is built, move it to **Done** with its item number and commit.

## Done

### Item 191: What Codex's review found (2026-12-22)

Codex reviewed 0.3.0 and then this change. The fixes:

- **A failed refresh keeps the lists.** One timeout emptied every queue and
  called it just updated, under a notice saying the last good data was still
  there. Each service now keeps its last answer and that answer's time until
  it answers again, is disconnected, or is asked as another account. The
  title bar's age is the last answer's. Two services refreshed at once no
  longer drop each other's errors, and a request still out for one account no
  longer answers the next account's.
- **Secrets are never written readable.** Without the Keychain or a keyring,
  a save wrote plain JSON over the encrypted file, losing the other tokens.
  They now stay in memory until quit, and Settings says so. An older readable
  file is encrypted when it can be; one that can't be decrypted is set aside
  as `secrets.json.unreadable-<time>`.
- **"Connected" means it answered**, and a service that failed is marked "not
  working" in Settings › Connections.
- **A cleared field is saved**, such as Sentry's "Only show one project".
- **zsh's first-run setup** no longer gets the first letter of a command.
- **The agent picker fix is in**: functions and aliases come back after one
  slow shell (it had only been on its own branch).

- **Checks:** `poller`, `secrets`, `connectionSave` and `shellReady` tests in
  `apps/desktop/test`; smoke `KOVAN_SMOKE_ITEM191` with `--use-mock-keychain`.
- **Not done:** the Jira account id used for mentions outlives a switch to
  another Jira account until Kovan restarts, and the plain `npm run smoke`
  still fails on an empty profile, where there is no pane to measure.

### Item 190: The unblock prompt asks the reviewers to look again (2026-12-08)

An unblock run fixed the code, pushed and replied to every thread, and the
pull request still sat at "Changes requested": nobody had asked the
reviewer to look again. The built-in unblock prompt now ends its GitHub work
by listing each reviewer's latest review and re-requesting everyone (not the
author, not bots) whose latest review is `CHANGES_REQUESTED`, `COMMENTED` or
`DISMISSED`, with `gh pr edit --add-reviewer`. An approver is left alone. The
agent confirms them in `requested_reviewers` and names them in its report.

- **Checks:** `packages/core/test/prompts.test.ts` ("the unblock prompt");
  the jq filter tried against a real pull request.
- **A prompt edited in Settings › Prompts** keeps its own text and does not
  get this; reset it to the built-in to pick it up.

### Item 188: Sessions come back after a restart (2026-12-02)

The terminal host keeps sessions through a quit (item 114), but a reboot
ended them for good. Kovan now keeps `sessions.json` in its data folder and,
at launch, reopens whatever the host didn't give back: same id, folder and
name. A Claude Code session reopens with `--resume <conversation>` (the id
its hooks report, so `/clear` is followed) through the same runner, model,
`--settings` and plugin, without its prompt; terminals, quick commands and
other agents reopen as a shell in their folder, and nothing is run again.
Closed sessions and missing folders stay gone. A dim first line says which.
If the saved agent list predates the agent, it looks again before falling
back to a shell.

- **Checks:** `packages/core/test/sessionManifest.test.ts`,
  `packages/agent/test/resume.test.ts`, `apps/desktop/test/sessionResume.test.ts`;
  smoke `KOVAN_SMOKE_ITEM188` in two phases with only that profile's host
  killed between them: passed 3 runs in a row on main.
- **Sessions started by 0.3.0:** they have no recipe, so after a reboot a
  Claude run is found by its runner's name with that kind's default model,
  and gets a conversation id only once its hook fires again (next prompt or
  tool use).
- **Not tried with the real `claude`:** only the command line is tested.

### Item 189: The empty detail pane is a hive (2026-12-02)

The pane with nothing open said one grey line. It now shows a bee on three
honeycomb cells (`HiveArt.tsx`, drawn like the icons: 1.6 stroke,
`currentColor`), "Nothing is blocked on you" with "Kovan checks again every
minute." and **Show recently merged** when GitHub answered and nothing is
blocked, otherwise "Pick a row to see it". The bee lands once; reduced
motion keeps it still. Smoke `KOVAN_SMOKE_ITEM187` checks both headings, the
link and that the list stays beside it.

### Item 187: Reopening Kovan comes back where you left off (2026-12-02)

- **Cause of the lost place:** item 163 only looked for the saved pull
  request or ticket in the loaded lists, so one opened from Activity, search,
  a linked ticket or a teammate's list was dropped at launch. It is fetched
  by its id now, as a clicked Activity event is.
- **Kept now:** the Filter box's text, the person picked for each list, a
  hidden list, and the scroll of each list and each subject's detail
  (`scrollMemory.ts`). A restore holds the position while the detail
  renders, gives way to any scroll, click or key, and a scroll is saved even
  when the window closes right after it.
- **Checks:** `apps/desktop/test/scrollMemory.test.ts`; smoke
  `KOVAN_SMOKE_ITEM187` opens a ticket, scrolls it, types a filter, reloads
  the window and finds all three back (passed 7 runs in a row on fresh
  profiles, after fixing two smoke-only timing issues: a window behind
  others gets no scroll events or prompt timers).

### Item 186: The chosen accent reaches every hover, and stays readable (2026-12-02)

Commit [`9ea6a72`](https://github.com/idrisay/kovan/commit/9ea6a72) on `main`. With Teal chosen, the solid
buttons still turned orange under the pointer.

- **Cause:** three hover rules wrote clay as a literal (`.primary:hover`
  `#e0855f`, `.link:hover` and `.more:hover` `#f0a183`), so no accent reached
  them. They use `--clay-bright` now.
- **Light-mode contrast.** Button text and links fell under 4.5:1 for Clay
  (3.98), Teal (3.95), Ochre (3.31), Slate, Ocean and Rose. Their light shades
  are a step darker (Teal `#267e71`, Clay `#af5737`, Ochre `#8a6c24`…); Violet
  already passed. Dark mode passed for all.
- **`--on-clay`.** Text on a clay fill was four different literals (button,
  filter count, unsaved Save, checkbox tick), and the count and tick stayed
  dark on light-mode clay. One token now: dark on dark, near-white on light.
- **Checks:** `apps/desktop/test/styles.test.ts` (52 tests: contrast for every
  theme × accent, no clay-hued literal outside tokens, no tinted literal in a
  hover/focus/active rule); it fails on the old hover and the old light Teal.
  Smoke `KOVAN_SMOKE_ACCENTS` hovers the real run button in Dark and Light ×
  7 accents and compares its paint with the tokens; passed twice on fresh
  profiles, 14 shots looked at.
- **Not covered:** the macOS accent, which is whatever System Settings gives.
- **Design advice has an order.** The `frontend-design` skill, installed for
  Claude Code, lists clay near `#d97757`, mono data labels, uppercase
  section labels and `A · B` meta lines as generic tells, and all four are
  Kovan rules. DESIGN.md › "When general design advice disagrees" says this
  file wins, why each choice stays, and what to take from the skill;
  CLAUDE.md points there.

### Item 185: Choose pull request reviewers per run, kept per repository (2026-12-02)

Commit [`ad759df`](https://github.com/idrisay/kovan/commit/ad759df) on `main`. The run sheet's environment row left most of
its width empty, and the pull request reviewers in Shared values were all
asked on every pull request, whichever repository it was in.

- **Request review from** sits beside "Test in a browser on" when a run opens
  a pull request (implementing a ticket, fixing a Sentry error). Each
  reviewer from Settings › Prompts › Shared values is a toggle, with All or
  None. The note says how many are picked, which repositories the pick is
  kept for, and links to Edit list.
- **The prompt follows the pick.** Toggling rewrites `${prReviewers}`, unless
  you've edited the prompt; then it offers Rebuild prompt, as an environment
  change does. With nobody ticked, the clause leaves the prompt.
- **Kept per set of repositories.** backend + frontend can request four
  people and infra one. A set never picked starts from its start repository's
  own pick, else everyone (the old behaviour). Names removed from Shared
  values drop out of the pick.
- With no reviewers set up, the row says so and links to add them.
- Core `rememberReviewers` / `recallReviewers` with unit tests. Smoke item 185
  covers the first pick, untick, reopen, All/None and two repository sets.
  Item 181 still passes.
- **Not checked:** a real run requesting reviewers on GitHub.

### Item 182: Tell me when an agent needs me or finishes (2026-11-24)

Commit [`de58ec3`](https://github.com/idrisay/kovan/commit/de58ec3) on `linux`. Taken from a
comparison with Herdr (herdr.dev), whose toasts and "blocked beats working"
rollup Kovan didn't have. Kovan already had the parts underneath: agents
report Working / Input / Done themselves (item 112), and sessions outlive
Kovan (item 114).

- **macOS notification** when an agent Kovan started stops for you
  (→ Input) or finishes a turn (Working → Done), only while Kovan isn't in
  front. Clicking it brings Kovan forward on that session. One or two at once
  get a notification each; three or more get one summary ("3 agents: 1
  waiting for you, 2 finished").
- **Quiet when it isn't news:** a change waits 1.5 s and is checked again,
  so a prompt that answers itself never rings. The first state heard from a
  session, including everything read at launch, never alerts. Input → Done
  (you just answered) and Input → Working (you answered) don't either.
- **Menu bar:** the menu lists "N agents waiting for you" with each session
  under it (click opens it), and the tooltip says it too. The title still
  counts blocked pull requests only.
- **Sessions rail pip** turns waiting blue while any agent is on Input,
  instead of running green, with the count in its tooltip.
- **Settings › Notifications:** "When an agent Kovan started is waiting for
  you or has finished" (`notify.agents`, on by default, under the macOS
  notifications switch).
- **Files:** core `agentAlerts.ts` (7 tests), main `agentAlerts.ts`,
  `Sessions.onStatusChange` and `get`, `tray.ts`, `index.ts`, the IPC
  channels `kovan:session-open` and `kovan:session-open-pending`, renderer
  `App.tsx` and `Settings.tsx`, styles, and `DESIGN.md`.
- **Checked:** typecheck clean; all 449 tests pass. Smoke item 112 (run
  with `KOVAN_SMOKE_ITEM112`) now also checks the status events with the
  state they came from, the waiting rail pip, and opening a session from
  main while on Pull requests.
- **Not checked:** a real macOS notification and the menu bar menu. A smoke
  run never shows notifications, and nothing was installed.

### Item 181: Edit the agent prompts in Settings › Prompts (2026-11-24)

Commit [`1b97ed7`](https://github.com/idrisay/kovan/commit/1b97ed7) on `linux`.

- Each agent prompt can be changed for every future run: Implement a ticket,
  Fix a Sentry error, Review a pull request, Review pull requests together,
  Unblock a pull request, Check it shipped. Until you save your own, a prompt
  stays Kovan's built-in text, and Reset brings that back.
- The run sheet's **Change it for every run** link opens the prompt it was
  built from. After a save, the open run sheet rebuilds its prompt.
- **Shared values** (base branch, pull request reviewers, checks, files not
  to edit) are now editable too. Before, they could only be changed in the
  settings file.
- Placeholder chips insert `${name}` and say what each becomes. A misspelled
  name is called out, and so is a prompt missing `${report}`. Preview shows
  the prompt as an agent would get it.
- When Kovan's built-in version changes after you customised a prompt, the
  editor says so, so you don't miss the change.
- "Review pull requests together" can now be overridden too. Before, main
  never read an override for it.
- Smoke item 181 runs the whole path.

### Item 180: Discuss can be made wider or narrower (2026-11-24)

Commit [`1b97ed7`](https://github.com/idrisay/kovan/commit/1b97ed7) on `linux`.

- Drag the Discuss panel's left edge in the Mixpanel tab. It stays at least
  260px wide, and the report always keeps at least 320px beside it.
- ←/→ on the focused edge move it 8px (⇧ for 32px). Double-click goes back
  to the default width. The width is remembered across launches.
- `Resizer` is now the one drag handle for any panel's width: the sidebar
  uses its defaults, and Discuss uses `edge="before"`. The sidebar behaves as
  before.
- Smoke item 180 drags both handles with real mouse input.

### Item 179: Discuss on Claude Code or any provider; no refetch on the tab (2026-11-24)

Commit [`55f9aad`](https://github.com/idrisay/kovan/commit/55f9aad) on `linux`.

- The model under the Discuss question box is a picker. It offers every
  opencode provider, plus "Claude Code, Codex, your commands": every Claude
  Code and Codex Kovan already found, your `claude-*` wrappers included,
  usable with no setup.
- Going back to the Mixpanel tab shows what was there at once and asks
  Mixpanel for nothing. The report list is kept until Reload. A report's
  numbers are asked for when you pick it, not when you come back.
- Smoke item 179 fakes Mixpanel and checks both.

## Ideas

- **Screenshot baselines and an accessibility scan.** The accent smoke takes
  shots but nobody compares them. Playwright's Electron launcher with
  `toHaveScreenshot()` would diff key screens per theme against committed
  baselines, and `@axe-core/playwright` would scan them for contrast and
  labels. Needs a fixed font rendering (a CI image) to keep diffs quiet.

### Discuss

- **Render answers as Markdown.** Answers are plain text with `pre-wrap`.
  Claude replies with numbered lists and paragraphs, which `Prose` (already
  used by the Summarize card) would lay out properly.
- **Make a failed answer actionable.** "Unexpected server error. Check server
  logs" (seen on the free opencode models) says nothing you can act on. Add
  **Ask again**, which re-sends the same question, and **Try another model**,
  which opens the picker.
- **Give Discuss its own timeout.** It uses the quick model's 90 seconds, so
  `nvidia/moonshotai/kimi-k3.1-pro` timed out on a plain question. Claude
  Code and Codex already get 10 minutes.
- **Cancel a running answer.** While a model answers, the only way out is to
  wait for the timeout.
- **Say which account answers.** With several `claude-*` wrappers listed, a
  short hint for each (the account or provider it signs into) would help
  you choose.

### Models and reviewers

- **The Review button could offer found agents too**, the way Discuss does,
  instead of requiring a reviewer to be added first. A review runs in a
  worktree of your clone, so the clone check would move to the moment of
  running.
- **"+ Add one of your own commands…" should open the Add form**, not just
  Settings › Agents, so you don't have to scroll to Reviewers and press
  "+ Add reviewer" yourself.

### Mixpanel tab

- **Show the list's age.** The report list is now kept until Reload. A quiet
  "list from 3d ago" next to the Reload button would make that visible.

### Prompts

- **Clean up the built-in prompts' double spaces.** They were ported from
  Swift with its line wrapping, so sentences carry double spaces
  ("first,  implement"). The agent doesn't mind, but they show in the editor
  and the preview.
- **Show what changed in the built-in prompt**, not just that it changed.
  Keeping the built-in text itself next to an override, not only its
  fingerprint, would allow a side-by-side comparison.
- **Per-repository shared values.** The base branch is still global, but
  `develop` fits one repository, not every one. It could be keyed by
  repository, with the global value as the default. Which reviewers are asked
  is already chosen per repository set in the run sheet (item 185), but the
  list to choose from is still one list for everyone.
- **Reviewers in the run sheet for other kinds.** Item 185 shows the picker
  only when a run opens a pull request. A custom Unblock prompt that uses
  `${prReviewers}` still gets the whole list.
- **Add a reviewer from the run sheet.** Today the run sheet's Edit list opens
  Settings. A "+ login" field there could add a one-off reviewer, or save one
  to the list.

### Agent alerts (item 182)

- **A toast when Kovan is in front but on another view.** Today the rail
  pip and the row badge say it; a toast like Activity's would say which
  session, and when it's on screen it could stay quiet.
- **Sounds per kind**, as Herdr has (one for Input, one for Done).

### Install and tooling

- **A fresh `npm install` can't start terminals.** node-pty's prebuilt
  `spawn-helper` lands without its executable bit, so every session fails
  with `posix_spawnp failed`. A `postinstall` that runs `chmod +x` on it, or
  rebuilding node-pty for Electron, would fix it.

- **The install script can swap the app under a running Kovan.** Run from a
  sandboxed shell, its `pgrep` didn't see the running app, so it replaced the
  bundle anyway and the old process kept running deleted code. It could
  check Kovan's single-instance lock (`SingletonLock` in the profile) and
  stop with a message when it can't tell.
- **The smoke `capturePage` sometimes returns the previous frame.** Item
  179's "answered" screenshot showed the picker still open, though the text
  checks passed. A shared `shot()` helper that waits for the next animation
  frame would fix every item at once.
- **Item 179 timed out once** (300s, no failure printed), then passed twice.
  Worth finding the step that hung.

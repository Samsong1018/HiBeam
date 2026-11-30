# Do the file-save and task hooks fire in the headless CLI?

Tested on Nov 29 with kiro-cli 3.7.1, `kiro-cli chat --v3 --no-interactive --trust-workspace --trust-tools=fs_read,fs_write,execute_bash`, run from inside a scratch copy of HEAD, so the copy's `.kiro/hooks/` was the one loaded. I never changed the real repo's hooks. In the scratch copy only, I added two probe hooks with no matcher (a PostFileSave one and a PostTaskExec one) that log the event JSON Kiro sends on stdin. For the two command hooks I also ran a version that copies the command's output to a log file, because the agent never sees that output (see below).

Short answer: yes, they fire. Kiro's docs list File Save and Post Task Execution as supported in "IDE" and "CLI V3" (kiro.dev/docs/hooks/types). There are three limits. The hooks only fire for saves made with the agent's file tools. Path-anchored matchers miss saves made with an absolute path. And in these runs the agent never saw a command hook's result, even when the command failed.

| Hook | Trigger | Planted problem | Fired in CLI | Caught it | Note |
|---|---|---|---|---|---|
| spec-consistency | PostFileSave, agent | Criterion 99.1 added to push-source/requirements.md, no task covers it | yes (edit tool) / no (shell append) | yes | It named 99.1 as the only uncovered criterion and found the design line it contradicts ("No new table. Retention is bounded..."). The first attempt appended with `cat >>` in the shell, and no hook fired. |
| api-contract-sync | PostFileSave, agent | `definition` renamed to `layout` in ToDashboardView | yes | yes | It reported editor/main.js:56 and view/main.js:324 and :331, which read `raw?.definition`. I checked those lines and they are correct. |
| syntax-check-on-save | PostFileSave, command | `const broken = (;` appended to editor/dom.js | yes | yes, but nobody sees it | The logged copy shows `npm run check` failing with exit 1 on dom.js:82. With the real hook, the agent, asked to quote any hook output, said "No hook output, hook error or system message arrived after the save." |
| skeleton-boundary-on-save | PostFileSave, command | `require('../../../APP1/agent/agent.mjs')` added to Web/backend/lib/envelope.js | relative path: yes. Absolute path: no | relative: yes, but nobody sees it. Absolute: no | With a relative path the test failed 2 of 5 and named envelope.js. With an absolute path the probe saw the save, but `^(Web\|APP1\|APP2)/` did not match it, so the test never ran. |
| property-test-nudge | PostFileSave, agent | MAX_DECIMALS changed from 6 to 3 in table-format.js | yes | yes | The prompt reached the agent. The agent ran the table-format tests and reported P4 (`table-format-p4-digits`) and a unit test failing. When I told it to run nothing, it still mentioned the hook but ran nothing. |
| verify-after-task | PostTaskExec, agent | none (a task marked complete) | yes, with spec task tools only | n/a | It fired in `--mode spec` after `task_update` set 5.1 to completed. The agent then ran `npm run check` and `npm test` and reported the failure. In an earlier spec-mode run the agent never called the task tools, and no PostTaskExec event arrived. |

## What the runs showed

- The event JSON contains `file_path` exactly as the tool call gave it. Sometimes it was `Web/frontend/scripts/editor/table-format.js` and sometimes it was `/tmp/.../Web/backend/lib/envelope.js`. The agent picks which form to use. Unanchored matchers (`\.m?js$`, `Web/backend/lib/routes/[^/]+\.js$`, `\.kiro/specs/[^/]+/requirements\.md$`) match both forms. The `^`-anchored ones in skeleton-boundary-on-save and property-test-nudge only match the relative form. In one unprompted run, the agent chose the absolute path for envelope.js, and the skeleton hook stayed silent.
- A file changed by a shell command (`cat >>`, `sed -i`) does not count as a save. No PostFileSave event arrived.
- Agent hooks put their prompt into the conversation, and the agent acted on it in the same turn. That makes them useful headless.
- Command hooks on PostFileSave ran, but the agent got neither their stdout nor their stderr, even on exit 1. The docs say stderr from a non-zero exit goes to the agent (kiro.dev/docs/hooks/actions). I did not see that happen in 3.7.1 headless. The `kiro-cli` output had no hook lines either. So syntax-check-on-save and skeleton-boundary-on-save run in the CLI, but nothing reports a failure. The guard hook (PreToolUse, see guard-hook-headless.txt) is different, because it blocks the tool call.
- PostTaskExec needs the spec task tools (`task_update`), which are available in `--mode spec`. Its event includes `spec_name`, `task_name` and `task_success`.

## What this means

- Agent-type hooks (spec-consistency, api-contract-sync, property-test-nudge, verify-after-task) work in the headless CLI, and each one caught its planted problem.
- The two command-type save hooks give no protection in the headless CLI today, because their failures reach no one. `npm run check && npm test` before finishing is still what catches these. One possible fix is to make them agent hooks that run the command and report. I did not test that.
- The two `^`-anchored matchers should also accept an absolute path, for example `(^|/)(Web|APP1|APP2)/...`. I did not make this change. It is a suggestion only.

## A mistake during the test

In the `--mode spec` run, the agent ran `pwd` and got the scratch path. It then passed the real repo's path, `/home/dev/Desktop/Dev/KiroweenHackathon/.kiro/specs/table-number-formats/tasks.md`, to the task tools. The tools accepted it, so the run wrote to the real repo. The spec-task-execution sub-agent rewrote `tests/table-format-p1-identity.test.mjs`. `task_update` rewrote `tasks.md` with the same content and created `.kiro/specs/table-number-formats/tasks.meta.json`. The session log shows these were the only writes it made there. It also ran `npm run check` and `npm test` there. As far as I know these do not write to the repo. That test file and tasks.md were not in the uncommitted list when my session started. I restored the test file from HEAD, and I deleted tasks.meta.json, which held only that session's records. `git status` now shows neither path as changed. One lesson from this: the spec task tools accept a path outside the workspace.

Some of the earlier probe runs were contaminated, because I started one script twice by mistake. The table above only uses the clean runs that are saved in the hook-*.txt files.

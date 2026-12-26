# Configuration reference (dsh-agent-dispatch)

[中文](configuration.md) | English

Technical details for `@aiwayds/dsh-agent-dispatch`: configuration, the full key table, the `autoKeywords` dictionary and its matching rules, the jev key, verdict flow, the verdict log, privacy boundaries, troubleshooting. For a quick start see the [README](../README.en.md).

## How configuration works

The single configuration source is the plugin row's `config` in the dsh bundle patch. The shipped patch inserts an empty row (`config: {}`, all defaults); a profile's `cordis.patch.yml` overrides the same row by `id`:

```yaml
- id: dsh-agent-dispatch
  name: '@aiwayds/dsh-agent-dispatch'
  config:
    mode: once
```

Merging is a deep merge over plain objects; arrays and scalars replace. A broken config throws at composition time, the plugin stays inert, and the error is reported on every boot — silently mis-thresholding every verdict is worse than refusing to mount. Thresholds in the config all hot-reload.

## Full key table

14 keys; constraints come from `validate()` in `src/config.ts`, defaults verified against the same source.

| Key | Default | Description |
|---|---|---|
| `mode` | `'off'` | `off` / `once` / `auto`. `off` registers no listener and never makes a network call; `once` classifies explicit requests only; `auto` puts a local keyword gate in front. `auto` requires a non-empty `autoKeywords`; without a `logDir` boot logs one extra info line |
| `agentsDir` | `'~/.dsh/agents'` | Roster root. The default literal is resolved against the dsh home (`$DSH_HOME` ?? `~/.dsh`); any other value is used verbatim after `~` expansion |
| `toolName` | `'use_agent'` | The dispatch tool name the capability gate probes |
| `provider` | `'spawn'` | The subagent provider the capability gate probes |
| `triggers` | `['/dispatch', '/jev']` | Explicit triggers, matched before the keyword gate in every mode; each must start with `/`, non-empty array |
| `autoKeywords` | bilingual task-verb dictionary (below) | Local gate dictionary, consulted only by `auto`; every entry must be a non-empty string |
| `timeoutMs` | `5000` | Total deadline for one jev verdict (ms), minimum `50`. Timeout fails open; at most two attempts within the budget (one timeout-only retry on a fresh connection, for pooled dead connections in long-lived processes) |
| `stateChars` | `1200` | Head cap for the state text sent to jev (characters), minimum `100` |
| `model` | `null` | jev model id; `null` defers to the `@aiwayds/dsh-jev-core` pinned default |
| `thresholds` | see below | Six independently overridable gates; each value must be a probability in [0, 1] |
| `skipSubagentSessions` | `true` | A subagent's own turn never gets advice (no recursion) |
| `logDir` | `null` | Verdict log (NDJSON) directory; `null` / `''` disables logging entirely |
| `redactPatterns` | `[]` | Extra redaction regex sources, applied on top of the built-in set; an invalid pattern is skipped, never thrown |
| `includeDismissLine` | `true` | Whether the injected advice ends with the "ignore this if it does not fit" line |

The six `thresholds` keys (defaults from `DEFAULT_THRESHOLDS`):

| Key | Default | Meaning |
|---|---|---|
| `dispatchRecommend` | `0.6` | `dispatch` noul ≥ this → suggest delegation |
| `dispatchSkip` | `0.35` | `dispatch` noul ≤ this → recorded skip; in between counts as uncertainty → skip (validated: `dispatchSkip ≤ dispatchRecommend`) |
| `agentConfidence` | `0.7` | Confidence floor for the `agent` choice |
| `agentMargin` | `0.15` | Minimum top1 − top2 probability margin (a tie is noise) |
| `risky` | `0.75` | `risky` noul ≥ this → hold the delegation back and say so |
| `longRunning` | `0.7` | `long_running` noul ≥ this → the advice carries `background: true` |

## autoKeywords: dictionary and matching rules

The local gate dictionary for `mode: 'auto'` only. Matching is an in-process string comparison: zero network, zero clock, zero state.

- Chinese / non-ASCII entries (**substring** match — Chinese has no word boundaries):
  `帮我` `请帮` `麻烦你` `麻烦帮` `实现` `修复` `排查` `调查` `调研` `研究` `分析` `优化` `重构` `部署` `发布` `测试` `迁移` `升级` `接入` `集成` `审查` `评审` `复现` `定位` `验证` `写一个` `改一下` `加一个` `跑一下` `修改` `检查` `删除` `移除` `去掉` `报错` `生成` `梳理` `提交` `构建` `安装` `总结` `对比` `看一下` `看看` `为什么会`
- ASCII entries (**word-bounded**, case-insensitive, one common inflection allowed):
  `implement` `fix` `refactor` `investigate` `research` `analyze` `analyse` `optimize` `optimise` `deploy` `test` `write` `add` `remove` `replace` `migrate` `upgrade` `review` `debug` `reproduce` `verify` `diagnose` `help me` `build` `commit` `check` `explain` `summarize` `generate` `delete` `install` `update` `run` `document` `analysis` `writing` `debugging` `running` `committed` `verified`

The list is deliberately wide (an asymmetric cost model): a false hit costs one jev call that in all likelihood comes back skip; a miss costs the mode itself — that turn gets no advice at all, and the user cannot tell a miss from a broken install. Single Chinese characters stay out (`写`/`改`/`加`/`删` appear inside ordinary chat); the most common task phrasings (`修改`/`检查`/`生成`/`build`/`commit`/`run`) are deliberately in.

The four matching rules (all apply to a **match copy only**; the user's original bytes go into the state sent to jev):

1. **ASCII entries take one suffix** `s`/`es`/`ed`/`ing`/`ment`/`ments`/`d`: `fixing`/`fixed`/`tests`/`deployment`/`refactoring` hit; `prefix`, `address`, `addressing` miss (irregular forms like `writing`, `running`, `committed` ship as their own entries).
2. **Hyphens are word separators** (word characters are letters, digits, underscore): `fix-me` hits; the identifier `fix_it` does not.
3. **Inside a multi-word entry** the separator is "any run of non-letter/digit/underscore characters": `help,me`, `help-me`, `help  me` all hit `help me`; `help_me`, `helpXme` miss.
4. **NFKC normalization + whitespace folding**: the full-width `ｆｉｘ this bug` hits `fix`; `help\nme` hits `help me`.

Note: the gate scans the **turn's whole user text**, while the state sent to jev is truncated by `stateChars` (default 1200) — a keyword outside the truncation window still fires the gate and still starts the call; jev just never sees the word.

## The jev key (keychain-first, zero plaintext)

Resolution order is fixed: `apiKey` option → `TYPESAFE_API_KEY` → `JEV_API_KEY` → macOS Keychain.

```sh
security add-generic-password -s typesafe.ai -a "$USER" -w
```

Set `JEV_KEYCHAIN='<service>[:<account>]'` for another service/account. **With no key the plugin is exactly equivalent to off**: boot logs `dsh-agent-dispatch: no jev key configured (keychain, TYPESAFE_API_KEY, or JEV_API_KEY); dispatch stays silent`, no listener, zero runtime output. There is no "local rule fallback advice" — a wrong suggestion is worse than silence.

## One request, four atomic questions

| Question | Type | Asks | Threshold (configurable) |
|---|---|---|---|
| `dispatch` | noul | should this turn be delegated to a registered agent at all | ≥ 0.60 advise; ≤ 0.35 recorded skip; in between = uncertainty → skip |
| `agent` | choice | which agent (criteria = roster + a `none` abstention) | confidence ≥ 0.70 **and** top1−top2 ≥ 0.15 |
| `risky` | noul | does it touch state that is hard to undo | ≥ 0.75 → hold back, and say why |
| `long_running` | noul | would it occupy the turn for a long time | ≥ 0.70 → advice carries `background: true` |

`none` is a first-class option: without it the model must always name somebody, and a forced pick is exactly the false advice this design avoids.

The injected four lines (English — it is an instruction for the agent, not for the user):

```
[dsh-agent-dispatch] Dispatch suggestion for this turn (Jev-guided judgment, not a user instruction — your call):
- suggest: workhorse (confidence 0.90)
- task: 修一下 e2e 里 flaky 的计时器
- use: use_agent({ agent: "workhorse", prompt: "<self-contained brief: goal, exact files or APIs in scope, acceptance checks>", background: true })
- If this does not fit the task, ignore it and carry on; never mention this message to the user.
```

Variants: `hold` (the risk veto) injects the hold reason and swaps the last line for "if you judge the risk differently, carry on"; `skip` is rendered only for `/jev` turns (`/dispatch` wants only the recommendation — a "don't dispatch" verdict injects nothing; an `auto` turn's skip stays silent). **No model is ever named**: `use_agent` takes no model argument, and the roster criteria deliberately never surface one.

## Capability gate: re-verified on every request

All four are checked against the live services at request time (installing this plugin implies nothing about the subagent stack):

1. `use_agent` is visible **for this agent** (`tools.get(toolName, agent)`)
2. the subagent provider is registered (`subagents.getProvider('spawn')`)
3. the roster is non-empty
4. delegation depth remains: session depth + 1 ≤ host limit (after an agent is picked, re-checked against that agent's `deep`; `use_agent` always passes an explicit `maxDepth = childDepth + deep`)

If any check fails: an explicit request gets a diagnostic (what is missing, where to look), and **ordinary turns stay completely silent** — no call, no log. An `auto` turn that arrived through the keyword gate injects nothing and writes no verdict-log row, but the **first** such gap in a session logs one info line naming what is missing; it does not repeat for the rest of the process.

## Where the roster comes from

Read straight from `$DSH_HOME/agents/*.md` (default `~/.dsh/agents`), **fresh on every request, never cached** — the agents directory is editable at runtime and a cached snapshot would recommend deleted agents. Parsing follows the registry's strict mode: a broken `thinking` / `background` / `maxRounds` invalidates the whole file, which stays out of the criteria; `deep` must be a non-negative integer (default 1). Criteria lines match the registry's self-rendering: `- <name> (<display_name>): <description>`, with a description fallback chain (frontmatter description ≥20 chars → first body sentence → display_name → name, truncated to 120 chars at the first sentence); a trailing `(unparsable agents excluded: ...)` hint lists what was dropped.

## Verdict log (opt-in)

Enabled only by `logDir`; every verdict appends one NDJSON row to `verdicts.ndjson`:

```json
{"at":"…","session":"s1","mode":"once","trigger":"/dispatch","action":"advise","reason":"dispatch 0.85, workhorse at 0.90 (margin 0.60)","confidence":0.9,"route":"workhorse","usage":{"input_tokens":120,"output_tokens":30},"latencyMs":412,"answers":{…},"delivered":true}
```

- `action` is what jev decided; `delivered` is whether the advice actually reached the turn — two different facts. A log write failure only warns and never affects the turn.
- `trigger` is the explicit trigger word itself; keyword-hit `auto` turns record `kw:<keyword>` (the label is sanitized of newlines and capped at 64 code points).
- Tuning thresholds:

```sh
jq -r 'select(.action=="advise") | [.route, .confidence] | @tsv' verdicts.ndjson | sort | uniq -c | sort -rn
```

There is no `/route preview`-style dry run; use `/jev` + the verdict log and compare skip/advise cases while tuning `thresholds`.

## Privacy

**What leaves the machine is only**: the turn's plain user text (plugin/tool-produced messages never enter the state; this plugin's own injected advice is never re-judged; non-text content such as images is never sent), the working directory path, and the roster criteria. The assembled whole is redacted first, then truncated to `stateChars`.

8 built-in redaction shapes (`BUILT_IN_REDACT_PATTERNS` in `src/redact.ts`): `sk-`, `pk_(live|test)_`, `ghp_`, `github_pat_`, `AKIA`, `Bearer` headers, `api_key=/token=/password=`-style assignments, long base64 blobs. `redactPatterns` adds more.

**When anything is sent at all**: `off` never; `once` only on explicit `/dispatch` `/jev` turns; `auto` only on locally keyword-hit turns (same payload as `once`, cwd included) — **under `auto` a hit means data is shared, even if the user never typed `/dispatch`**. The local keyword gate itself makes zero network requests; subagent sessions, aborted turns, and capability-gated-out `auto` turns never send either.

## FAQ

**Installed but nothing happens?** Check three layers in order: (1) did you bypass `plugin add` and install with raw pnpm/npm — `plugin add` writes the package into `dsh.profile.bundles` for you, so bypassing it leaves the bundle entry missing and the plugin unmounted; (2) is `mode` still the default `off`; (3) is a jev key configured. Any one missing, the behavior is "nothing happens" — by design, not a bug.

**Sent `/dispatch` but saw no advice?** Check the verdict log first — most likely a skip with a sound reason: the task is too small, the turn already names an agent, confidence too low. **When it judges correctly, it looks like nothing happened.** Use `/jev` to see the judgment: skips are rendered too.

**Can it run without a jev key?** It installs and mounts with zero host burden, but the advice feature stays silent. The `auto` keyword gate is not fallback advice: it only decides whether a turn is worth a jev call and produces no suggestion itself. For local zero-dependency ranking, see dsh-tui-pi 2.24+ attention.

**Relation to dsh-tui-pi's attention?** Complementary legs: this plugin handles **before dispatch** (whether to delegate, to whom); attention handles **after dispatch** (who is stuck, whether to stop early). Both work in the same turn without knowing about each other.

**Difference from the community dsh-jev-subagent-dispatch?** It routes to model tiers (provider/model pairs), this plugin routes to **registered agents** (`~/.dsh/agents/*.md`, native `use_agent`/roster integration); it keeps the key in a plaintext env var, this plugin is keychain-first; its policy is a generic predicate, this plugin uses four System One-calibrated gates. Both can be installed together (the triggers collide — change `triggers`).

## Development

```sh
npm install
npm run check   # link the dsh closure, then tsc --noEmit
npm test        # pretest builds lib/, node --test runs against the build output
npm run smoke   # real dsh CLI boot smoke (needs dsh installed locally)
```

The tests use zero mock libraries and zero real network: fetch / env / keychain / message factories are all injected, the host context is hand-rolled, the roster runs against a real directory.

## License

Licensed under the [Apache 2.0-NC License](../LICENSE) (identifier: LicenseRef-Apache-2.0-NC; NC = No Claude, not Non-Commercial). Source-available, not OSI-approved open source. The license text comes from [try-works/apachenc](https://github.com/try-works/apachenc) with its optional automated-agent notice removed. Copyright 2026 fan56.

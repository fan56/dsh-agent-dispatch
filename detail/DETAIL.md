### Found it useful? [Give it a Star on GitHub](https://github.com/fan56/dsh-agent-dispatch/stargazers) · Follow the author on [Xiaohongshu](https://xhslink.cn/o/Qf1iWPJZiM)

![Example feature preview](preview.svg)

Before each turn reaches the model, this plugin asks [TypeSafe Jev](https://typesafe.ai) once — should this be delegated, and to which registered agent — and appends a four-line, ignore-if-unsuited recommendation only when the verdict clears calibrated thresholds. It owns no delegation machinery (`use_agent` does the spawning) and no key means total silence.

## Highlights

- **Advice only, never authority.** The advice ends with "if this does not fit, ignore it and carry on"; `use_agent` ([dsh-subagent-registry](https://github.com/fan56/dsh-subagent-registry)) does the actual spawning.
- **Jev-optional, hard constraint.** No key, switched off, call failed — all behave the same: no injection, no error, no warning spam.
- **Zero burden by default.** `mode: off` registers nothing: no listener, no calls, no data shared.
- **Three modes.** `once` handles explicit `/dispatch` and `/jev` requests only; `auto` runs a local keyword gate first (plain string matching, zero network) — a miss is completely silent.
- **Routes to agents, never names a model.** Reads `~/.dsh/agents/*.md` fresh on every request; `use_agent` takes no model argument.
- **Four calibrated gates.** Dispatch band, confidence + margin, a risk veto, a background flag; `none` is a first-class abstention.
- **Keychain-first.** `apiKey` option → `TYPESAFE_API_KEY` → `JEV_API_KEY` → macOS Keychain; zero plaintext.
- **A written privacy boundary.** Only the turn's plain user text, the cwd, and the roster criteria ever leave — redacted as a whole, then truncated.
- **A verdict log you can calibrate from.** Opt-in NDJSON via `logDir`, all four raw answers per row.

## Install

Needs `@deepseek-ai/dsh >= 0.3.0-rc.1 < 0.4.0`; `@aiwayds/dsh-jev-core` installs automatically. Node `^24.22.3 || >=26.13.1`.

```bash
dsh plugin add @aiwayds/dsh-agent-dispatch
```

Restart dsh — that is the whole install: `plugin add` writes the bundle entry into `dsh.profile.bundles` and mounts the patch automatically.

## Turn it on

| Want | Do |
|---|---|
| Keep it off (default) | Nothing — `mode: off` shares nothing |
| Advice on request | Set `mode: once`, then `/dispatch <task>` or `/jev <question>` |
| Cover ordinary turns | Set `mode: auto` (non-empty `autoKeywords` required; the default dictionary is non-empty) plus a `logDir` for calibration |
| Configure the key | `security add-generic-password -s typesafe.ai -a "$USER" -w` |

The full key table (14 keys + 6 thresholds), the keyword dictionary, redaction list, verdict-log fields and troubleshooting live in the repo's configuration doc: [docs/configuration.en.md](https://github.com/fan56/dsh-agent-dispatch/blob/main/docs/configuration.en.md).

<div align="center">
  <img src="icon.svg" width="72" height="72" alt="dsh-agent-dispatch icon">

  # dsh-agent-dispatch

  **Before each turn reaches the model, ask [TypeSafe Jev](https://typesafe.ai) once — should this be delegated, and to which registered agent — and append a four-line, ignore-if-unsuited recommendation only when the verdict clears the thresholds. No key means total silence.**

  [![npm version](https://img.shields.io/npm/v/@aiwayds/dsh-agent-dispatch.svg?label=npm)](https://www.npmjs.com/package/@aiwayds/dsh-agent-dispatch)
  [![dsh peer](https://img.shields.io/badge/dsh-%3E%3D0.3.0--rc.1-2A7BFF.svg)](https://github.com/fan56/dsh-agent-dispatch)

  [中文](./README.md) | English
</div>

<div align="center">
  <h3>Found it useful? <a href="https://github.com/fan56/dsh-agent-dispatch/stargazers">Give it a Star on GitHub</a><br>Follow the author on <a href="https://xhslink.cn/o/Qf1iWPJZiM">Xiaohongshu</a></h3>
</div>

## Highlights

- **Advice only, never authority.** The plugin owns no delegation machinery: the actual spawning is `use_agent`'s job ([dsh-subagent-registry](https://github.com/fan56/dsh-subagent-registry)), and the injected advice ends with "if this does not fit, ignore it and carry on".
- **Jev-optional is a hard constraint.** No key, switched off, or call failed — all three behave the same: no injection, no error, no warning spam. A wrong suggestion is worse than silence, so degradation is always silence.
- **Zero burden by default.** `mode: off` registers nothing: no listener, no calls, no data shared — one boot info line, that is all.
- **Three modes, pay as you go.** `once` handles explicit requests only (`/dispatch`, `/jev`); `auto` runs a LOCAL keyword gate first (plain string matching, zero network) and only a turn that hits a keyword is worth a jev call — a miss is completely silent.
- **Routes to agents, never names a model.** Reads `~/.dsh/agents/*.md` fresh on every request, no cache; `use_agent` takes no model argument and the roster criteria deliberately never surface one.
- **Four System One-calibrated gates.** Dispatch band, confidence + margin, a risk veto, a background flag; `none` is a first-class abstention, so the model is never forced to name somebody.
- **Keychain-first, zero plaintext.** Fixed key resolution order: `apiKey` option → `TYPESAFE_API_KEY` → `JEV_API_KEY` → macOS Keychain (`JEV_KEYCHAIN` picks another service/account).
- **A written privacy boundary.** What leaves the machine is only: the turn's plain user text, the working directory path, and the roster criteria — redacted as a whole, then truncated (built-in coverage for `sk-`/`ghp_`/`AKIA` and 5 more shapes).
- **A verdict log you can calibrate from.** Opt-in via `logDir`, one NDJSON row per verdict with all four raw answers; one `jq` command compares advise/skip cases while you tune thresholds.

## Install

Needs peer dependency `@deepseek-ai/dsh >= 0.3.0-rc.1 < 0.4.0`; `@aiwayds/dsh-jev-core` is installed automatically. ESM, Node `^24.22.3 || >=26.13.1`.

```sh
dsh plugin add @aiwayds/dsh-agent-dispatch
```

`plugin add` installs the package into the profile and **writes its name into `dsh.profile.bundles` automatically** (the host appends the bundle entry and saves the manifest after the install) — **restart dsh** and it is live. Only if you bypass `plugin add` and install with raw pnpm/npm into the profile do you need to add the name to the bundle list in `<profile>/package.json` by hand:

```json
{
  "dsh": { "profile": { "bundles": [ "...", "@aiwayds/dsh-agent-dispatch" ] } }
}
```

## Turn it on

| Want | Do |
|---|---|
| Just installed, keep it off (default) | Nothing: `mode: off` registers no listener, makes no call, shares nothing |
| Advice on explicit request | Set `mode: once` on the `dsh-agent-dispatch` row in `cordis.patch.yml`, then `/dispatch <task>` or `/jev <question>` |
| Cover ordinary turns too | Set `mode: auto` — a local keyword hit is what earns a jev call; requires a non-empty `autoKeywords` (the default dictionary is non-empty), and really wants a `logDir` for calibration |
| Configure the jev key | `security add-generic-password -s typesafe.ai -a "$USER" -w` (keychain-first; `TYPESAFE_API_KEY` / `JEV_API_KEY` env vars also work) |

With no key configured the plugin is exactly equivalent to off: one boot info line, no listener, zero runtime output.

## More details

The full configuration table (14 keys + 6 thresholds), the `autoKeywords` dictionary and its matching rules, the redaction list, verdict-log fields, the capability gate, troubleshooting — all live in the configuration doc:

- **Configuration**: [中文](docs/configuration.md) · [English](docs/configuration.en.md)
- **Ecosystem fit**: the ex-post leg (who needs intervention while a subagent runs) lives in dsh-tui-pi's attention and shares `@aiwayds/dsh-jev-core` with this plugin; the item-by-item comparison with the community `dsh-jev-subagent-dispatch` is in the configuration doc too.

<div align="center">
  <h3>Found it useful? <a href="https://github.com/fan56/dsh-agent-dispatch/stargazers">Give it a Star on GitHub</a><br>Follow the author on <a href="https://xhslink.cn/o/Qf1iWPJZiM">Xiaohongshu</a></h3>
</div>

---

Licensed under the [Apache 2.0-NC License](./LICENSE) (identifier: LicenseRef-Apache-2.0-NC; NC = No Claude, not Non-Commercial). Source-available, not OSI-approved open source. The license text comes from [try-works/apachenc](https://github.com/try-works/apachenc) with its optional automated-agent notice removed. Copyright 2026 fan56.

<div align="center">
  <img src="icon.svg" width="72" height="72" alt="dsh-agent-dispatch icon">

  # dsh-agent-dispatch

  **每个回合进入模型之前，问一次 [TypeSafe Jev](https://typesafe.ai)——该不该派活、派给哪个已注册 agent——阈值过关才注入一条明说可无视的四行建议。没配 key 就完全静默。**

  [![npm version](https://img.shields.io/npm/v/@aiwayds/dsh-agent-dispatch.svg?label=npm)](https://www.npmjs.com/package/@aiwayds/dsh-agent-dispatch)
  [![dsh peer](https://img.shields.io/badge/dsh-%3E%3D0.3.0--rc.1-2A7BFF.svg)](https://github.com/fan56/dsh-agent-dispatch)

  [English](./README.en.md) | 中文
</div>

<div align="center">
  <h3>觉得有用？<a href="https://github.com/fan56/dsh-agent-dispatch/stargazers">去 GitHub 点个 Star</a><br>关注作者的<a href="https://xhslink.cn/o/Qf1iWPJZiM">小红书</a></h3>
</div>

## 亮点

- **只给建议，不抢权。** 本插件不拥有任何委派机制：真正的 spawning 由 `use_agent`（[dsh-subagent-registry](https://github.com/fan56/dsh-subagent-registry)）完成，注入的建议末尾明说「不合适就无视，别向用户提起」。
- **Jev-optional 是硬约束。** 没配 key、主动关闭、调用失败，三种态行为一致——不注入、不报错、不刷警告。错误建议比沉默更糟，降级路径永远是沉默。
- **默认零负担。** `mode: off` 什么都不注册：零监听器、零调用、零数据外发；一条 boot info 而已。
- **三档开关，按需付钱。** `once` 只处理显式请求（`/dispatch`、`/jev`）；`auto` 在本地先过一次关键词闸门（纯字符串匹配，零网络），命中才问 Jev，未命中完全静默。
- **路由到 agent，不点名模型。** 直读 `~/.dsh/agents/*.md`，每次请求现读、不缓存；`use_agent` 不收 model 参数，roster criteria 刻意不透出 model。
- **四道 System One 校准闸。** 派发带、置信度 + margin、风险否决、后台建议；`none` 是正式弃权项，拒绝被迫点名。
- **keychain 优先，零明文。** key 解析顺序固定：`apiKey` 选项 → `TYPESAFE_API_KEY` → `JEV_API_KEY` → macOS Keychain（`JEV_KEYCHAIN` 可换 service/account）。
- **隐私边界写死。** 外发内容只有：本回合的纯用户文本、工作目录路径、roster criteria；组装完成后统一脱敏再截断（内建覆盖 `sk-`/`ghp_`/`AKIA` 等 8 类形态）。
- **verdict log 可校准。** 配 `logDir` 才开，每次判定追加一行 NDJSON，四题原始答案全保留，`jq` 一行命令对照 advise/skip 调阈值。

## 安装

需要 peer 依赖 `@deepseek-ai/dsh >= 0.3.0-rc.1 < 0.4.0`；`@aiwayds/dsh-jev-core` 会自动装上。ESM，Node `^24.22.3 || >=26.13.1`。

```sh
dsh plugin add @aiwayds/dsh-agent-dispatch
```

`plugin add` 会把包装进 profile，并**自动把包名写进 `dsh.profile.bundles`**（宿主在装完后自动补 bundle 条目并保存 manifest），**装完重启 dsh** 即生效。只有绕过 `plugin add`、直接用 pnpm/npm 往 profile 里装包时，才需要手动把包名补进 `<profile>/package.json` 的 bundle 列表：

```json
{
  "dsh": { "profile": { "bundles": [ "...", "@aiwayds/dsh-agent-dispatch" ] } }
}
```

## 开启

| 想要 | 做什么 |
|---|---|
| 先装着不启用（默认） | 什么都不用做：`mode: off` 不注册监听器、零调用、零数据外发 |
| 显式请求建议 | 在 `cordis.patch.yml` 的 `dsh-agent-dispatch` 行里设 `mode: once`，然后 `/dispatch <任务>` 或 `/jev <问题>` |
| 普通回合也覆盖 | 设 `mode: auto`——本地关键词命中才问 Jev；要求非空 `autoKeywords`（默认词典已非空），建议同时配 `logDir` 用于校准 |
| 配 jev key | `security add-generic-password -s typesafe.ai -a "$USER" -w`（keychain 优先；也可用 `TYPESAFE_API_KEY` / `JEV_API_KEY` 环境变量） |

没配 key 时插件等价于关闭：一条 boot info、零监听器、运行期零输出。

## 更多细节

配置全表（14 个键 + 6 个阈值）、`autoKeywords` 词典与匹配规则、脱敏清单、verdict log 字段、capability gate、troubleshooting——都拆到了配置文档：

- **配置文档**：[中文](docs/configuration.md) · [English](docs/configuration.en.md)
- **生态定位**：事后那条腿（子代理跑着时谁需要干预）在 dsh-tui-pi 的 attention 里，与本插件共用 `@aiwayds/dsh-jev-core`；与社区实现 `dsh-jev-subagent-dispatch` 的逐项对比也写在配置文档里。

<div align="center">
  <h3>觉得有用？<a href="https://github.com/fan56/dsh-agent-dispatch/stargazers">去 GitHub 点个 Star</a><br>关注作者的<a href="https://xhslink.cn/o/Qf1iWPJZiM">小红书</a></h3>
</div>

---

本项目基于 [Apache 2.0-NC 许可证](./LICENSE) 发布（标识：LicenseRef-Apache-2.0-NC；NC 指 No Claude，不是 Non-Commercial）。该许可证为 source-available 许可，不是 OSI 认可的开源许可证。许可证文本取自 [try-works/apachenc](https://github.com/try-works/apachenc)，仅删去了其中可选的自动化代理提示段。Copyright 2026 fan56。

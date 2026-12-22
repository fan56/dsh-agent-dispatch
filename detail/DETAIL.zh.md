### 觉得有用？[去 GitHub 点个 Star](https://github.com/fan56/dsh-agent-dispatch/stargazers) · 关注作者的[小红书](https://xhslink.cn/o/Qf1iWPJZiM)

![功能预览](preview.zh.svg)

每个回合进入模型之前，本插件问一次 [TypeSafe Jev](https://typesafe.ai)——该不该派活、派给哪个已注册 agent——阈值过关才注入一条明说可无视的四行建议。它不拥有任何委派机制（真正的 spawning 由 `use_agent` 完成），没配 key 就完全静默。

## 亮点

- **只给建议，不抢权。** 建议末尾明说「不合适就无视，别向用户提起」；`use_agent`（[dsh-subagent-registry](https://github.com/fan56/dsh-subagent-registry)）负责真正 spawning。
- **Jev-optional 是硬约束。** 没配 key、主动关闭、调用失败，三种态行为一致——不注入、不报错、不刷警告。
- **默认零负担。** `mode: off` 什么都不注册：零监听器、零调用、零数据外发。
- **三档开关。** `once` 只处理显式 `/dispatch` 与 `/jev`；`auto` 先过本地关键词闸门（纯字符串匹配，零网络），未命中完全静默。
- **路由到 agent，不点名模型。** 直读 `~/.dsh/agents/*.md`，每次请求现读；`use_agent` 不收 model 参数。
- **四道校准闸。** 派发带、置信度 + margin、风险否决、后台建议；`none` 是正式弃权项。
- **keychain 优先。** `apiKey` 选项 → `TYPESAFE_API_KEY` → `JEV_API_KEY` → macOS Keychain；零明文。
- **隐私边界写死。** 外发内容只有本回合纯用户文本、工作目录路径、roster criteria；统一脱敏后截断。
- **verdict log 可校准。** 配 `logDir` 才开，NDJSON 每行保留四题原始答案。

## 安装

需要 peer 依赖 `@deepseek-ai/dsh >= 0.3.0-rc.1 < 0.4.0`；`@aiwayds/dsh-jev-core` 自动安装。Node `^24.22.3 || >=26.13.1`。

```bash
dsh plugin add @aiwayds/dsh-agent-dispatch
```

装完重启 dsh 即完成安装：`plugin add` 会自动把 bundle 条目写进 `dsh.profile.bundles` 并挂载 patch。

## 开启

| 想要 | 做什么 |
|---|---|
| 先装着不启用（默认） | 什么都不用做——`mode: off` 零外发 |
| 显式请求建议 | 设 `mode: once`，然后 `/dispatch <任务>` 或 `/jev <问题>` |
| 普通回合也覆盖 | 设 `mode: auto`（要求非空 `autoKeywords`，默认词典已非空），并配 `logDir` 用于校准 |
| 配 jev key | `security add-generic-password -s typesafe.ai -a "$USER" -w` |

配置全表（14 个键 + 6 个阈值）、关键词词典、脱敏清单、verdict log 字段与 troubleshooting 在仓库配置文档里：[docs/configuration.md](https://github.com/fan56/dsh-agent-dispatch/blob/main/docs/configuration.md)。

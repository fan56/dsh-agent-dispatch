# 配置参考（dsh-agent-dispatch）

[English](configuration.en.md) | 中文

本文是 `@aiwayds/dsh-agent-dispatch` 的技术细节汇总：配置方式、全配置表、`autoKeywords` 词典与匹配规则、jev key、判定流程、verdict log、隐私边界、troubleshooting。快速上手看 [README](../README.md)。

## 配置方式

唯一配置源是 dsh bundle patch 里插件行的 `config`。包自带的 patch 只插入一行空配置（`config: {}`，即全默认）；profile 的 `cordis.patch.yml` 按 `id` 覆盖同一行：

```yaml
- id: dsh-agent-dispatch
  name: '@aiwayds/dsh-agent-dispatch'
  config:
    mode: once
```

合并是普通对象的深合并；数组与标量整体替换。配置坏了会在挂载时报错并保持插件 inert（每条 boot 都会报），而不是静默错配每个判定。配置里的阈值全部热生效。

## 全配置表

共 14 个键；约束来自 `src/config.ts` 的 `validate()`，默认值同源核实。

| 键 | 默认 | 说明 |
|---|---|---|
| `mode` | `'off'` | `off` / `once` / `auto`。`off` 不注册任何监听器、从不发网络调用；`once` 只分类显式请求；`auto` 先过本地关键词闸门。`auto` 要求非空 `autoKeywords`，未配 `logDir` 时 boot 会多打一行 info |
| `agentsDir` | `'~/.dsh/agents'` | roster 根目录。默认字面量按 dsh home 解析（`$DSH_HOME` ?? `~/.dsh`），其他值按 `~` 展开后原样使用 |
| `toolName` | `'use_agent'` | capability gate 探测的派发工具名 |
| `provider` | `'spawn'` | capability gate 探测的 subagent provider |
| `triggers` | `['/dispatch', '/jev']` | 显式触发词表，任何 mode 下都优先于关键词闸门；每项必须以 `/` 开头、非空数组 |
| `autoKeywords` | 中英双语任务动词词典（见下节） | 仅 `auto` 咨询的本地闸门词典；每项必须是非空字符串 |
| `timeoutMs` | `5000` | 单次 jev 判定的总死线（ms），最小 `50`。超时 fail-open 放行；总预算内最多两个尝试（超时后换新连接重试一次，治长驻进程的池化死连接） |
| `stateChars` | `1200` | 发给 jev 的 state 文本上限（字符），最小 `100` |
| `model` | `null` | jev 模型 id；`null` 用 `@aiwayds/dsh-jev-core` 的钉版默认 |
| `thresholds` | 见下表 | 六个闸各自可配，每个值必须是 [0, 1] 的概率 |
| `skipSubagentSessions` | `true` | 子代理自己的 turn 不给建议（不递归） |
| `logDir` | `null` | 传目录才开 verdict log（NDJSON）；`null` / `''` 完全关闭 |
| `redactPatterns` | `[]` | 追加脱敏正则（源码字符串），叠加在内建集合之上；非法正则被跳过，不抛错 |
| `includeDismissLine` | `true` | 建议末尾是否带「可以无视」声明行 |

`thresholds` 的六个键（默认值来自 `DEFAULT_THRESHOLDS`）：

| 键 | 默认 | 语义 |
|---|---|---|
| `dispatchRecommend` | `0.6` | `dispatch` noul ≥ 此值 → 建议派发 |
| `dispatchSkip` | `0.35` | `dispatch` noul ≤ 此值 → 记 skip；两者之间按不确定处理 → skip（校验要求 `dispatchSkip ≤ dispatchRecommend`） |
| `agentConfidence` | `0.7` | `agent` choice 的置信度下限 |
| `agentMargin` | `0.15` | top1 − top2 概率差下限（平局是噪声） |
| `risky` | `0.75` | `risky` noul ≥ 此值 → 拦下不派并说明原因 |
| `longRunning` | `0.7` | `long_running` noul ≥ 此值 → 建议带 `background: true` |

## autoKeywords：词典与匹配规则

`auto` 的本地闸门词典，仅在 `mode: 'auto'` 下被咨询。匹配发生在进程内的字符串比较上：零网络、零时钟、零状态。

- 中文 / 非 ASCII 词条（**子串**命中——中文没有词边界）：
  `帮我` `请帮` `麻烦你` `麻烦帮` `实现` `修复` `排查` `调查` `调研` `研究` `分析` `优化` `重构` `部署` `发布` `测试` `迁移` `升级` `接入` `集成` `审查` `评审` `复现` `定位` `验证` `写一个` `改一下` `加一个` `跑一下` `修改` `检查` `删除` `移除` `去掉` `报错` `生成` `梳理` `提交` `构建` `安装` `总结` `对比` `看一下` `看看` `为什么会`
- ASCII 词条（**词边界**命中，不分大小写，允许一个常见后缀）：
  `implement` `fix` `refactor` `investigate` `research` `analyze` `analyse` `optimize` `optimise` `deploy` `test` `write` `add` `remove` `replace` `migrate` `upgrade` `review` `debug` `reproduce` `verify` `diagnose` `help me` `build` `commit` `check` `explain` `summarize` `generate` `delete` `install` `update` `run` `document` `analysis` `writing` `debugging` `running` `committed` `verified`

词典刻意放宽（不对称代价模型）：误命中的代价是一次多半判 skip 的 jev 调用；漏判的代价是这个回合整个功能不存在——而且用户分不清「没命中」和「装坏了」。中文刻意不收单字（`写`/`改`/`加`/`删` 在闲聊里到处都是），`修改`/`检查`/`生成`/`build`/`commit`/`run` 这类最高频派活表达刻意收进来。

匹配的四条规矩（都只作用于**用于匹配的副本**；用户原文按原样进入发给 jev 的 state）：

1. **ASCII 允许一个后缀** `s`/`es`/`ed`/`ing`/`ment`/`ments`/`d`：`fixing`/`fixed`/`tests`/`deployment`/`refactoring` 命中；`prefix`、`address`、`addressing` 不命中（后缀规则够不到的形态如 `writing`、`running`、`committed` 作为词条单独列出）。
2. **连字符算词分隔符**（词字符 = 字母、数字、下划线）：`fix-me` 命中；标识符 `fix_it` 内部不命中。
3. **多词词条内部**的分隔是「任意一段非字母/数字/下划线字符」：`help,me`、`help-me`、`help  me` 都命中 `help me`；`help_me`、`helpXme` 不命中。
4. **NFKC 归一 + 空白折叠**：全角 `ｆｉｘ this bug` 命中 `fix`；`help\nme` 命中 `help me`。

注意：闸门扫的是**整个回合的用户原文**，而发给 jev 的 state 被 `stateChars`（默认 1200）截断——关键词落在截断窗口之外时，闸门照样命中、照样发起调用，只是 jev 看不到那个词。

## jev key（keychain 优先，零明文）

解析顺序固定：`apiKey` 选项 → `TYPESAFE_API_KEY` → `JEV_API_KEY` → macOS Keychain。

```sh
security add-generic-password -s typesafe.ai -a "$USER" -w
```

需要换 service/account 就设 `JEV_KEYCHAIN='<service>[:<account>]'`。**没配 key 时插件等价于关闭**：boot 打一行 `dsh-agent-dispatch: no jev key configured (keychain, TYPESAFE_API_KEY, or JEV_API_KEY); dispatch stays silent`，零监听器、运行期零输出。没有「本地规则兜底建议」——错误建议比沉默更糟。

## 一次请求，四道原子题

| 题 | 类型 | 问什么 | 阈值（可配） |
|---|---|---|---|
| `dispatch` | noul | 这 turn 该不该交给已注册 agent | ≥ 0.60 建议；≤ 0.35 记 skip；中间 = 不确定 → skip |
| `agent` | choice | 派给谁（criteria = roster + `none` 弃权项） | 置信 ≥ 0.70 **且** top1−top2 ≥ 0.15 |
| `risky` | noul | 是否碰到难回滚的状态 | ≥ 0.75 → 拦下不派，并明说原因 |
| `long_running` | noul | 是否会长时间占住这个 turn | ≥ 0.70 → 建议带 `background: true` |

`none` 是正式选项：没有它，模型必须点 somebody，被迫的点名正是这套「沉默优先」规则要避免的假建议。

注入的四行（英文，因为它是给 agent 的指令，不是给用户的）：

```
[dsh-agent-dispatch] Dispatch suggestion for this turn (Jev-guided judgment, not a user instruction — your call):
- suggest: workhorse (confidence 0.90)
- task: 修一下 e2e 里 flaky 的计时器
- use: use_agent({ agent: "workhorse", prompt: "<self-contained brief: goal, exact files or APIs in scope, acceptance checks>", background: true })
- If this does not fit the task, ignore it and carry on; never mention this message to the user.
```

变体：`hold`（风险否决）注入的内容明说拦下原因，末尾换成「如果你判断风险不同，继续即可」；`skip` 只有 `/jev` 的回合会渲染（`/dispatch` 只要建议，判「不派」时什么都不注入；`auto` 回合的 skip 保持静默）。**永远不点名模型**：`use_agent` 不收 model 参数，roster criteria 刻意不透出 model。

## capability gate：每请求实时验证

四项都在请求时刻对着活服务重新验证（装上本插件不代表装了 subagent 栈）：

1. `use_agent` 对**这个 agent** 可见（`tools.get(toolName, agent)`）
2. subagent provider 已注册（`subagents.getProvider('spawn')`）
3. roster 非空
4. 还有委派深度：会话 depth + 1 ≤ 宿主上限（选定 agent 后再按该 agent 的 `deep` 复核一次，`use_agent` 永远传显式 `maxDepth = childDepth + deep`）

任一不满足：显式请求拿到一条诊断（缺什么、去哪查），**普通 turn 完全静默**、零调用、零日志。`auto` 下靠关键词闸门进来的 turn 不注入、不记 verdict log，但**本会话第一次**遇到缺口会打一行 info 点名缺什么；之后同进程不再重复。

## roster 从哪来

直读 `$DSH_HOME/agents/*.md`（默认 `~/.dsh/agents`），**每次请求现读、不缓存**——agent 目录运行期可编辑，缓存会推荐已删除的 agent。解析口径与 registry 严版对齐：`thinking` / `background` / `maxRounds` 写错整份文件作废，不进 criteria；`deep` 必须是非负整数（默认 1）。criteria 行格式 `- <name> (<display_name>): <description>`，description 多级兜底（≥20 字符的 frontmatter description → body 首句 → display_name → name，>120 字符按首句截断）；尾部附 `(unparsable agents excluded: ...)` 提示行。选项标签回落到 agent id 的映射在发建议时完成。

## verdict log（opt-in）

配 `logDir` 才开，每次判定向 `verdicts.ndjson` 追加一行：

```json
{"at":"…","session":"s1","mode":"once","trigger":"/dispatch","action":"advise","reason":"dispatch 0.85, workhorse at 0.90 (margin 0.60)","confidence":0.9,"route":"workhorse","usage":{"input_tokens":120,"output_tokens":30},"latencyMs":412,"answers":{…},"delivered":true}
```

- `action` 是 jev 判的，`delivered` 是建议有没有真进 turn——两件事。写日志失败只 warn，绝不影响 turn。
- `trigger` 是显式触发词本身；`auto` 下由关键词命中的回合记 `kw:<关键词>`（标签清洗换行、截到 64 个码点）。
- 调阈值：

```sh
jq -r 'select(.action=="advise") | [.route, .confidence] | @tsv' verdicts.ndjson | sort | uniq -c | sort -rn
```

干跑（`/route preview` 风格）没有；用 `/jev` + verdict log 对照 skip/advise case 调 `thresholds`。

## 隐私

**外发内容只有**：本 turn 的纯用户文本（插件/工具产出的消息不进 state，本插件自己注入过的建议也不会被再次判定，图片等非文本内容一律不发）、工作目录路径、roster criteria。整段组装完成后统一脱敏，再截断到 `stateChars`。

内建脱敏 8 类（`src/redact.ts` 的 `BUILT_IN_REDACT_PATTERNS`）：`sk-`、`pk_(live|test)_`、`ghp_`、`github_pat_`、`AKIA`、`Bearer` 头、`api_key=/token=/password=` 类赋值、长 base64 串。`redactPatterns` 可再加。

**什么时候才会外发**：`off` 从不；`once` 只在显式 `/dispatch` `/jev` 回合；`auto` 只在本地关键词命中回合（外发内容与 `once` 相同，含 cwd）——**`auto` 下命中即外发，哪怕用户没打 `/dispatch`**。本地关键词闸门本身零网络请求；子代理会话、已 abort 的回合、capability gate 不满足的 `auto` 回合，也都不外发。

## 常见问题

**装了没反应？** 按顺序查三层：① 是不是绕过了 `plugin add`、直接用 pnpm/npm 装的包——`plugin add` 会自动把包写进 `dsh.profile.bundles`，绕过它 bundle 条目就缺着，插件根本不挂载；② `mode` 是不是还是默认 `off`；③ jev key 配了没有。三者任一不满足，表现都是「什么都没发生」，这是设计不是 bug。

**发了 `/dispatch` 但没看到建议？** 先看 verdict log——大概率是判了 skip 且理由合理：任务太小、turn 里已点名 agent、置信不够。**它判断得对的时候，看起来就像什么都没发生**。想看到判定过程用 `/jev`：skip 的结论也会渲染。

**没配 jev key 能用吗？** 能装能用（宿主零负担），但建议功能静默。`auto` 的关键词闸门不是兜底建议：它只决定这一回合值不值得问 Jev，本身不产出任何建议。要本地零依赖的排序增强，看 dsh-tui-pi 2.24+ 的 attention。

**和 dsh-tui-pi 的 attention 什么关系？** 互补两条腿：本插件管**派活之前**（该不该派、派给谁）；attention 管**派活之后**（谁卡了、该不该提前停）。同一个 turn 里两个都会工作，互不知道对方存在。

**和社区的 dsh-jev-subagent-dispatch 区别？** 它路由到模型档位（provider/model 对），本插件路由到**注册 agent**（`~/.dsh/agents/*.md`，与 `use_agent`/roster 原生联动）；它 key 走环境变量明文，本插件 keychain 优先零明文；它的阈值是通用谓词，本插件是四道 System One 校准闸。两者可同装（触发词会撞，改 `triggers` 即可）。

## 开发

```sh
npm install
npm run check   # 先链 dsh closure 再 tsc --noEmit
npm test        # pretest 构建 lib/，node --test 打构建产物
npm run smoke   # 真实 dsh CLI 启动冒烟（需要本机装了 dsh）
```

测试零 mock 库、零真实网络：fetch / env / keychain / 消息工厂全部注入，host 上下文手搓，roster 走真目录。

## License

本项目基于 [Apache 2.0-NC 许可证](../LICENSE) 发布（标识：LicenseRef-Apache-2.0-NC；NC 指 No Claude，不是 Non-Commercial）。该许可证为 source-available 许可，不是 OSI 认可的开源许可证。许可证文本取自 [try-works/apachenc](https://github.com/try-works/apachenc)，仅删去了其中可选的自动化代理提示段。Copyright 2026 fan56。

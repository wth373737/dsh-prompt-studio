# dsh-prompt-studio

DSH（DeepSeek Harness）设置面板里的**提示词工坊**：看清每个 Agent 模式真正发给模型的系统提示词，并编辑其中的 persona 主提示词。

DSH 自带的「Agent 预设」页**只能看、不能改**（官方 README："The page edits nothing"），提示词又被 `{{model}}` 这类变量插值、被 `complete: true` 的 persona 整体覆盖，所以「某个模式到底给模型发了什么」在界面上是看不见的。这个插件补上这个缺口。

## 能力

| Tab | 作用 |
|---|---|
| 提示词 | 渲染后的系统提示词全文（可复制、显示字符数）+ 可折叠的分节列表，标出哪一节是 persona |
| 工具 | 该模式可见的工具清单（名称 + 一行描述；完整 schema 由模型单独接收，不在这里展开） |
| 对比 | 任意两个模式并排对比：逐节标出「仅 A 有 / 仅 B 有 / 文本变化 / 相同」，并单列工具差异 |
| 编辑 | 改写该模式的 persona 前缀并保存；可一键还原为当前生效值 |

## 安装

在 DSH 的会话里让 agent 执行：

```
plugin_manager install_bundle target=<本目录绝对路径>
```

或手动：把本目录放到任意位置，用 DSH 的「插件」页安装该 bundle 目录。

**要求**：DSH ≥ 0.2.2-rc.5，Web profile。

## 使用

设置 → 提示词工坊。顶部选模式，右上角刷新。

## 编辑是怎么落地的

- 读写的是 `preset-<id>` 那一行的 `dsh-persona.config.prefix`，通过官方 `configEditor.edit()` 持久化，由 Loader 正常路径 + HMR 生效。
- **不会**改写你的 `cordis.patch.yml`（DSH 明确禁止插件手写该文件），也不使用被契约禁止的 `system-prompt/assemble` 瀑布拦截。
- 点「还原为当前生效值」会由 configEditor 剪掉多余的 override 行 —— 与继承层相同的配置不会留在文件里。

## 已知限制

1. **保存只对之后新建的会话生效**；进行中的会话保留它启动时的 preset revision（KV cache 稳定性的设计，不是 bug）。
2. **只能编辑 persona 前缀**，其余分节只读。
3. `complete: true` 的模式（如 `minimal`、`chat-zh`）用 persona 作为**唯一**系统提示词，其余分节会被丢弃 —— 编辑它们等于改全部。
4. 以目录形式挂载的模式（本机的 `梁神模式` 走 `.agent-presets/`）不是 `preset-*` 行，页面会标为不可编辑。
5. 工具 Tab 只显示名称与首行描述，不展开参数 schema。
6. `{{model}}` / `{{provider}}` 由 Agent 循环在每一步提供；脱离会话组装时不存在，插件用默认模型路由填充并在提示条里标注来源。
7. 页面文案内置中英两份（Client bundle 无法在运行时读取自己包内的 locale JSON）。

## 接口

`POST /prompt-studio/api`，body `{ "method": ... }`，返回 `{ok, data}` 或 `{ok:false, error:{code,message}}`：

- `presets` — 模式列表（名称、默认标记、broken、当前 persona、是否可编辑）
- `prompt` `{presetId}` — 组装结果：rendered / sections / contexts / tools / counts / notes
- `diff` `{a, b}` — 两模式的分节与工具差异
- `savePersona` `{presetId, prefix}` — 写入 persona 前缀

仅接受 loopback + POST。

## 许可

MIT

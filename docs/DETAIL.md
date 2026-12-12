# 提示词工坊 Prompt Studio

一个开发者调试视角的 Agent 模式查看器：**每个模式到底往模型那里送了什么**，分节、工具、模式之间的差异，以及 persona 前缀的可控编辑。

入口：设置面板 → 提示词工坊（`settings.section`，id `prompt-studio`，order 50）。

---

## 能力

**模式选择器（页面顶部）**
下拉列出宿主报告的全部模式，带「默认」与「已损坏」标记；选中即加载该模式。侧边显示模式的 `description`，宿主报 `broken` 时额外显示一行原因。无 `description` 时退回一句说明文字。

**① 提示词**
- 上半：`rendered` 全文（等宽、可滚动、`pre-wrap`），显示字符数，右侧「复制」按钮走 `navigator.clipboard`；
- 头部给出 `counts`：分节 / 上下文 / 工具数量；
- 下半：分节列表，每行是 `name`（等宽）+ 首行摘要 + `persona` 标记 + `空` 标记，点击展开该节全文；支持展开全部 / 折叠全部；
- 宿主返回的 `notes`（如「未解析的变量 {{foo}}」）非空时，顶部显示黄色提示条。

**② 工具**
- 顶部一句说明：工具 schema 全文由模型单独接收，这里只显示名称与首行描述；
- 工具数量、延迟加载（`deferred`）数量与标记、每个工具的名称与首行描述。

**③ 对比**
- 两个下拉选 A / B：A 默认是默认模式，B 默认跟随当前选中；
- 顶部汇总条：文本变化 / 仅 A 有 / 仅 B 有 / 相同 / 工具仅 A / 工具仅 B；
- 结果按 `changed` → `only-a` → `only-b` → `same` 分组，每组可折叠，`same` 默认折叠；
- 每行点开看 A/B 两栏文本（只在一侧存在时只显示那一栏）；
- 单列「工具差异」：只列 `status !== 'both'` 的工具，点开看两侧描述，`both` 只计数；
- A 与 B 选成同一个模式时不发请求，直接说明「选两个不同的模式才能看出差异」。

**④ 编辑**
- `editorAvailable === false`：显示「本 profile 没有 configEditor，编辑不可用」并整页禁用（不渲染 textarea）；
- `persona === null` 或 `editable === false`：显示「该模式的提示词由组件自身提供，无法在此编辑」，并说明覆盖层里没有 `dsh-persona` 行；
- 否则：`textarea` 初始值 = `persona.prefix`（等宽、可纵向缩放），底部「保存」「还原为当前生效值」「刷新」；
- 保存调用 `savePersona`，成功弹「已保存，对新会话生效」并整体刷新；失败把 `error.message` 就地显示为红色文本（`no-editor` / `no-entry` / `no-persona` 等）；
- 「有改动」标记与保存按钮的可用性都绑定在 `draft !== persona.prefix` 上，避免误写；
- `persona.suffix` 非空时以只读块显示（本页只写 prefix）。

**警示（只在数据确实如此时出现）**
- 恒显示：「修改只影响**之后新建**的会话，已进行中的会话保持它启动时的版本」；
- 仅当 `persona.complete === true`：「`complete: true` 的模式（minimal / chat-zh）用它作为**唯一**系统提示词，其余分节会被丢弃」。

---

## 数据来源

同源 `POST /prompt-studio/api`，四种方法：`presets`、`prompt`、`diff`、`savePersona`。响应一律 `{ok:true,data}` 或 `{ok:false,error:{code,message}}`。

客户端对每条响应都做形状校验：数组缺失按空数组处理、字段缺失按空字符串处理、非 JSON 响应按 HTTP 状态报错。所有请求都在 `try/catch` 里，失败落到错误面板 + 「重试」，不会让整个 slot 空白。

- 每个 `(刷新代次, 模式)` 组合缓存一份 `prompt` 结果，切换模式不重复请求；
- 「刷新」把代次 +1，缓存整体失效；
- 渲染前校验 `promptData.presetId === 选中模式`，避免切换瞬间显示上一个模式的文本。

---

## 实现约束

- 纯 JS + `React.createElement`，**没有 JSX、没有构建步骤**；入口是 `window.__ModuleLoader__.load({ id, factory })`，`id` 必须等于包名 `@local/dsh-prompt-studio`；
- 唯一运行时依赖是 `require('react')`，不 import 任何 Harness Client 包；
- 只注册 `settings.section` 一个槽位；组件接收 `{ close, tr }`（`tr` 是本插件通过注册项 `inject` 传入的翻译函数，`close` 是槽位自带的能力，本页不使用——关闭由设置面板外壳负责）；
- 不碰 `document.body`、不替换 app root、不读别的插件的 DOM；
- 注册项带 `locale: 'prompt-studio'`，字典通过 `ctx.locale.register(ns, {zh, en})` 注册，`label` 与页面文案都从这份字典取词；`ctx.locale` 不可用时自动退回内置字符串表（`document.documentElement.lang` → `navigator.language` → `zh`）。

### 用到的主题 token（全部来自 `@deepseek-ai/dsh-client-ui-theme` 的 design-platform 变量表）

| token | 用途 |
| --- | --- |
| `--dsw-alias-label-primary` | 正文、标题、代码名 |
| `--dsw-alias-label-secondary` | 次要说明、摘要、字段名 |
| `--dsw-alias-label-tertiary` | 折叠箭头、列头、极次要提示 |
| `--dsw-alias-label-on-color` | 主按钮文字 |
| `--dsw-alias-bg-layer-1` | 卡片/输入框/按钮底色 |
| `--dsw-alias-bg-layer-2` | 说明条、编辑区、汇总条底色 |
| `--dsw-alias-bg-mask-1` | Toast 阴影 |
| `--dsw-alias-border-l1` | 卡片、列表行边框 |
| `--dsw-alias-border-l2` | 按钮、下拉、编辑区边框/徽标 |
| `--dsw-alias-brand-primary` | 默认模式徽标、persona 徽标 |
| `--dsw-alias-button-primary-fill` | 主按钮底色 |
| `--dsw-alias-markdown-code-block` | `pre` 文本块底色 |
| `--dsw-alias-markdown-inline-code` | 行内代码（section/tool 名）底色 |
| `--dsw-alias-state-warn-primary` / `-warn-label` / `-warn-tertiary` | 提示条、警示条、延迟加载徽标 |
| `--dsw-alias-state-error-primary` | 错误文本、损坏徽标 |
| `--dsw-alias-state-success-primary` | 成功徽标、复制成功 |
| `--dsw-alias-code-diff-added` / `-deleted` | 对比里「仅 B 有 / 仅 A 有」徽标 |

字体只用通用等宽栈（`ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`），主题包里没有等宽 token。

---

## 限制（按重要性排列）

1. **只有 persona 前缀可写**，而且是替换整个 `prefix` 字符串：清空 textarea 再保存就等于把前缀写成空串。后缀、`name`/`description`、`complete` 都只读。
2. **只认 profile 覆盖层里的 `dsh-persona` 行**。宿主用 `configEditor.configuration()` 里 `preset-<id>` 行的 `override.plugins` 查找；如果某个模式的 persona 来自 bundle 层（`inherited`）而不是覆盖层，`persona` 会是 `null`，本页显示「由组件自身提供」——这句话在语义上未必精确，但你能看到的事实是「覆盖层里没有可编辑的 persona 行」。
3. **写入不影响已进行的会话**。`editor.edit()` 走的是正常 Loader 路径，新会话读新配置，已启动的会话保留它启动时的版本。保存后请新建会话验证。
4. **`complete: true` 的模式**（minimal / chat-zh 之类）会把 persona 当唯一系统提示词，其余分节被丢弃；给这类模式加长 persona 会直接改变它的全部行为。
5. **提示词是「一次装配的快照」**，不是运行时真实请求体。它来自 `systemPrompt.assemble({scope})`，不含每轮对话、工具结果与附件。
6. **工具只给首行描述**，宿主已截到 300 字符；完整 schema 不在本页展示（也因此本页不会泄露 schema 细节）。
7. **`{{变量}}` 插值是宿主做的**，未解析的变量会进 `notes`，本页只负责显示，不会替换。
8. **`broken` 模式仍可查看**，但如果 `systemPrompt.assemble` 对它抛错，页面显示该错误而不是提示词。
9. **对比只比「装配后的文本」**：顺序、缩进、一个空格都会算 `changed`；不提供语义 diff 或行级 diff。
10. **本页是只读为主的管理面**：没有批量编辑、没有导入导出、没有 diff 导出、没有 Hero 动画——刻意保持调试工具的密度。
11. 文案双份维护：`client.js` 里的 `ZH`/`EN` 与 `locale/*.json` 的 `page` 段逐键逐值一致（77 键），改文案要两处同时改；之所以不能只留 JSON，是因为动态 Client bundle 拿不到自己包的 locale JSON。

/**
 * prompt-studio 的客户端半边（Client half）。
 *
 * 挂载点：`settings.section` —— 设置面板里的一个页面。数据全部来自宿主侧
 * 同源接口 `POST /prompt-studio/api`（presets / prompt / diff / savePersona），
 * 本文件不碰文件系统、不改会话状态、不读别的插件的 DOM。
 *
 * 约束（DSH 0.2.2-rc.5）：
 *  - 只用 `require('react')`，不 import 任何 Harness Client 包；
 *  - 纯 createElement，没有 JSX、没有构建步骤；
 *  - 着色只用主题 token（`--dsw-alias-*`，见 docs/DETAIL.md 的清单）；
 *  - 所有可见文案来自 Client locale 字典（ctx.locale.register）与下面两份
 *    内置字符串表；文案与 locale/*.json 逐条一致。
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-prompt-studio',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const h = React.createElement

    const API = '/prompt-studio/api'
    const NS = 'prompt-studio'
    const MONO =
      'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", "Sarasa Mono SC", "Noto Sans Mono CJK SC", "Microsoft YaHei Mono", monospace'
    const TAB_KEYS = ['prompt', 'tools', 'diff', 'edit']

    /** 中文文案。键集与 EN 完全一致，也与 locale/zh.json 的 page 段一致。 */
    const ZH = {
      title: '提示词工坊',
      intro: '查看每个预设真正发给模型的系统提示词、分节与工具清单。',
      presetLabel: '预设（模式）',
      refresh: '刷新',
      retry: '重试',
      loading: '读取中…',
      failed: '读取失败',
      errNetwork: '无法连接宿主：请求没有到达 /prompt-studio/api。',
      loadFailedRoute:
        '这个 profile 没有提供 /prompt-studio/api：宿主侧缺 agentPresets、systemPrompt 或 webServer 服务。',
      presetEmpty: '没有可用预设。',
      badgeDefault: '默认',
      badgeBroken: '已损坏',
      badgePersona: 'persona',
      badgeDeferred: '延迟加载',
      badgeComplete: 'complete',
      badgeDirty: '有改动',
      tabPrompt: '提示词',
      tabTools: '工具',
      tabDiff: '对比',
      tabEdit: '编辑',
      chars: '字符',
      sectionsTitle: '分节',
      contextsLabel: '上下文',
      toolsLabel: '工具',
      expandAll: '展开全部',
      collapseAll: '折叠全部',
      emptySection: '空',
      sectionNoText: '（这一段没有文本）',
      renderedTitle: '最终系统提示词',
      copy: '复制',
      copied: '已复制',
      copyFailed: '复制失败，请手动选择文本',
      notesTitle: '提示',
      toolsNote: '工具 schema 全文由模型单独接收，这里只显示名称与首行描述。',
      toolsTitle: '工具',
      toolsEmpty: '该预设没有可见工具。',
      toolsFilter: '过滤工具名或描述',
      toolsMatch: '匹配',
      toolsNoMatch: '没有匹配的工具。',
      toolDescEmpty: '（没有描述）',
      deferredCount: '其中延迟加载',
      diffA: 'A',
      diffB: 'B',
      diffRun: '对比',
      diffRunning: '对比中…',
      diffSamePreset: 'A 与 B 是同一个预设；选两个不同的预设才能看出差异。',
      diffSummary: '汇总',
      sChanged: '文本变化',
      sOnlyA: '仅 A 有',
      sOnlyB: '仅 B 有',
      sSame: '相同',
      sToolsA: '工具仅 A',
      sToolsB: '工具仅 B',
      gChanged: '有变化',
      gOnlyA: '仅 A 有',
      gOnlyB: '仅 B 有',
      gSame: '相同',
      toolsDiffTitle: '工具差异',
      colA: 'A',
      colB: 'B',
      noSide: '（这一侧没有）',
      diffIdentical: '两个预设的分节完全一致。',
      diffToolsIdentical: '两个预设的工具集合一致。',
      bothTools: '两边都有',
      editNoEditor: '本 profile 没有 configEditor，编辑不可用',
      editNoEditorHint: '可以在 profile 的 bundle 层用 patch 覆盖 preset 行来改 persona。',
      editNotHosted: '该预设的提示词由组件自身提供，无法在此编辑',
      editNotHostedHint: '该预设在 profile 覆盖层里没有 dsh-persona 行。',
      personaPrefix: 'persona 前缀',
      personaSuffixReadonly: 'persona 后缀（只读）',
      save: '保存',
      saving: '保存中…',
      savedToast: '已保存，对新会话生效',
      resetToLive: '还原为当前生效值',
      editUnchanged: '与当前生效值一致',
      warnScope: '修改只影响之后新建的会话，已进行中的会话保持它启动时的版本。',
      warnComplete:
        'complete 预设（minimal / chat-zh）把它作为唯一系统提示词，其余分节会被丢弃。',
      editPrefixEmpty: '（当前前缀为空）',
      brokenDetail: '该预设在宿主侧标记为 broken',
      apiMismatch: '宿主返回的数据形状与预期不符。',
    }

    /** English copy. Same key set as ZH, and identical to locale/en.json page. */
    const EN = {
      title: 'Prompt Studio',
      intro: 'Inspect the system prompt, sections and tool list each preset really sends to the model.',
      presetLabel: 'Preset',
      refresh: 'Refresh',
      retry: 'Retry',
      loading: 'Loading…',
      failed: 'Load failed',
      errNetwork: 'Cannot reach the host: the request never arrived at /prompt-studio/api.',
      loadFailedRoute:
        'This profile does not serve /prompt-studio/api: the host lacks agentPresets, systemPrompt or webServer.',
      presetEmpty: 'No presets available.',
      badgeDefault: 'default',
      badgeBroken: 'broken',
      badgePersona: 'persona',
      badgeDeferred: 'deferred',
      badgeComplete: 'complete',
      badgeDirty: 'edited',
      tabPrompt: 'Prompt',
      tabTools: 'Tools',
      tabDiff: 'Diff',
      tabEdit: 'Edit',
      chars: 'chars',
      sectionsTitle: 'Sections',
      contextsLabel: 'contexts',
      toolsLabel: 'tools',
      expandAll: 'Expand all',
      collapseAll: 'Collapse all',
      emptySection: 'empty',
      sectionNoText: '(no text in this section)',
      renderedTitle: 'Rendered system prompt',
      copy: 'Copy',
      copied: 'Copied',
      copyFailed: 'Copy failed; select the text manually',
      notesTitle: 'Notes',
      toolsNote:
        'The model receives full tool schemas separately; only names and first-line descriptions are shown here.',
      toolsTitle: 'Tools',
      toolsEmpty: 'This preset exposes no tools.',
      toolsFilter: 'Filter by tool name or description',
      toolsMatch: 'match',
      toolsNoMatch: 'No tools match the filter.',
      toolDescEmpty: '(no description)',
      deferredCount: 'deferred',
      diffA: 'A',
      diffB: 'B',
      diffRun: 'Compare',
      diffRunning: 'Comparing…',
      diffSamePreset: 'A and B are the same preset; pick two different presets to see a difference.',
      diffSummary: 'Summary',
      sChanged: 'changed',
      sOnlyA: 'only A',
      sOnlyB: 'only B',
      sSame: 'same',
      sToolsA: 'tools only A',
      sToolsB: 'tools only B',
      gChanged: 'Changed',
      gOnlyA: 'Only in A',
      gOnlyB: 'Only in B',
      gSame: 'Unchanged',
      toolsDiffTitle: 'Tool differences',
      colA: 'A',
      colB: 'B',
      noSide: '(absent on this side)',
      diffIdentical: 'Both presets have identical sections.',
      diffToolsIdentical: 'Both presets expose the same tools.',
      bothTools: 'both sides',
      editNoEditor: 'This profile has no configEditor, so editing is unavailable',
      editNoEditorHint: 'Override the preset row through a profile bundle patch instead.',
      editNotHosted: 'This preset builds its prompt itself, so it cannot be edited here',
      editNotHostedHint: 'The profile override layer has no dsh-persona row for this preset.',
      personaPrefix: 'persona prefix',
      personaSuffixReadonly: 'persona suffix (read-only)',
      save: 'Save',
      saving: 'Saving…',
      savedToast: 'Saved; applies to new sessions',
      resetToLive: 'Revert to live value',
      editUnchanged: 'matches the live value',
      warnScope: 'Changes apply only to sessions created afterwards; a running session keeps the version it started with.',
      warnComplete:
        'A complete preset (minimal / chat-zh) uses this as its only system prompt; every other section is dropped.',
      editPrefixEmpty: '(the current prefix is empty)',
      brokenDetail: 'The host reports this preset as broken',
      apiMismatch: 'The host returned an unexpected payload shape.',
    }

    function detectLang() {
      try {
        const doc = typeof document !== 'undefined' ? document : null
        const lang = doc && doc.documentElement ? String(doc.documentElement.lang || '') : ''
        if (/^zh/i.test(lang)) return 'zh'
        if (/^en/i.test(lang)) return 'en'
      } catch (error) {
        /* a missing document must not break the page */
      }
      try {
        const nav = typeof navigator !== 'undefined' ? String(navigator.language || '') : ''
        return /^zh/i.test(nav) ? 'zh' : 'en'
      } catch (error) {
        return 'zh'
      }
    }

    /** Fallback translation used when the locale service is unavailable. */
    function fallbackT(key) {
      const dict = detectLang() === 'zh' ? ZH : EN
      if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key]
      if (Object.prototype.hasOwnProperty.call(EN, key)) return EN[key]
      return String(key)
    }

    function asString(value, or) {
      if (typeof value === 'string') return value
      if (value === null || value === undefined) return or === undefined ? '' : or
      return String(value)
    }

    function firstLineOf(text) {
      const value = asString(text)
      const lines = value.split('\n')
      for (let index = 0; index < lines.length; index += 1) {
        const trimmed = lines[index].trim()
        if (trimmed !== '') return trimmed.length > 140 ? `${trimmed.slice(0, 140)}…` : trimmed
      }
      return ''
    }

    function clip(value, max) {
      const text = asString(value)
      return text.length > max ? `${text.slice(0, max)}…` : text
    }

    /**
     * 字符数按 Unicode 码点计：直接取 `.length` 是 UTF-16 码元数，中文之外
     * 的 emoji / 增补平面字符会被算成 2，中英混排的计数会虚高。
     */
    function charCount(value) {
      const text = asString(value)
      let total = 0
      for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index)
        if (unit >= 0xd800 && unit <= 0xdbff && index + 1 < text.length) {
          const next = text.charCodeAt(index + 1)
          if (next >= 0xdc00 && next <= 0xdfff) index += 1
        }
        total += 1
      }
      return total
    }

    /**
     * 汇总计数：宿主下发的 counts 优先，缺失时从已下发的 sections / tools
     * 自算。`same` 曾经只靠宿主给，客户端兜底成 0，导致「相同」恒为 0。
     */
    function countByStatus(counts, key, status, list) {
      const declared = counts && typeof counts === 'object' ? counts[key] : undefined
      if (typeof declared === 'number' && !Number.isNaN(declared)) return declared
      const rows = Array.isArray(list) ? list : []
      let total = 0
      for (let index = 0; index < rows.length; index += 1) {
        if (asString(rows[index] && rows[index].status) === status) total += 1
      }
      return total
    }

    /** 计数徽标用的总数：counts 缺字段时退回列表长度。 */
    function countTotal(counts, key, list) {
      const declared = counts && typeof counts === 'object' ? counts[key] : undefined
      if (typeof declared === 'number' && !Number.isNaN(declared)) return declared
      return Array.isArray(list) ? list.length : 0
    }

    function findPreset(presets, id) {
      const list = Array.isArray(presets) ? presets : []
      const wanted = asString(id)
      for (let index = 0; index < list.length; index += 1) {
        const preset = list[index]
        if (preset && asString(preset.id) === wanted) return preset
      }
      return null
    }

    /** One POST to the host API; resolves `data` or throws an Error carrying `code`. */
    async function call(method, extra) {
      const payload = Object.assign({ method }, extra || {})
      let response
      try {
        response = await fetch(API, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          credentials: 'same-origin',
        })
      } catch (error) {
        throw Object.assign(new Error('network'), { code: 'network' })
      }
      let text = ''
      try {
        text = await response.text()
      } catch (error) {
        text = ''
      }
      let body = null
      if (text !== '') {
        try {
          body = JSON.parse(text)
        } catch (error) {
          body = null
        }
      }
      if (body && body.ok === true) return body.data === undefined ? {} : body.data
      if (body && body.ok === false && body.error) {
        const error = body.error
        throw Object.assign(new Error(asString(error.message, asString(error.code))), {
          code: asString(error.code, 'error'),
        })
      }
      throw Object.assign(new Error(`HTTP ${response.status}`), { code: `http-${response.status}` })
    }

    function errorText(t, error) {
      const code = error && error.code ? asString(error.code) : ''
      const message = error && error.message ? asString(error.message) : ''
      if (code === 'network') return t('errNetwork')
      if (code === 'http-403' || code === 'http-404' || code === 'http-405') return t('loadFailedRoute')
      if (code.indexOf('http-') === 0) return `${t('failed')} · HTTP ${code.slice(5)}`
      if (message !== '' && message !== code) return message
      if (code !== '') return `${t('failed')} (${code})`
      return t('failed')
    }

    const css = {
      root: {
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '2px 0 28px',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: 13,
        lineHeight: 1.5,
      },
      header: { display: 'flex', flexDirection: 'column', gap: 6 },
      headerTop: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        flexWrap: 'wrap',
      },
      titleRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      title: { fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      toolbar: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      fieldLabel: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 },
      muted: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 },
      dim: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 11 },
      select: {
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: 6,
        padding: '3px 6px',
        fontSize: 12,
        maxWidth: 260,
        // 不再写 outline:'none'：焦点环交回浏览器，键盘可见性优先。
      },
      button: {
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: 6,
        padding: '3px 10px',
        fontSize: 12,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      },
      buttonDisabled: { opacity: 0.45, cursor: 'not-allowed' },
      primary: {
        border: '1px solid var(--dsw-alias-button-primary-fill)',
        background: 'var(--dsw-alias-button-primary-fill)',
        // 落在主色块上必须用反色文字：label-on-color 在深色下是 1.05:1。
        color: 'var(--dsw-alias-label-primary-inverted)',
        borderRadius: 6,
        padding: '3px 12px',
        fontSize: 12,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      },
      tabs: {
        display: 'flex',
        gap: 4,
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
        paddingBottom: 0,
        flexWrap: 'wrap',
      },
      tab: {
        border: '1px solid transparent',
        borderBottomColor: 'transparent',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        borderRadius: '6px 6px 0 0',
        padding: '5px 12px',
        fontSize: 12,
        cursor: 'pointer',
      },
      tabActive: {
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-layer-1)',
        borderColor: 'var(--dsw-alias-border-l1)',
        borderBottomColor: 'var(--dsw-alias-bg-layer-1)',
        fontWeight: 600,
      },
      body: { display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 },
      stack: { display: 'flex', flexDirection: 'column', gap: 10 },
      block: {
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '8px 10px',
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-layer-1)',
        border: '1px solid var(--dsw-alias-border-l1)',
      },
      blockHead: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      blockTitle: { fontSize: 12, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      list: { display: 'flex', flexDirection: 'column', gap: 2 },
      row: {
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        borderRadius: 6,
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
        padding: '4px 6px',
      },
      rowHead: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 8,
        width: '100%',
        textAlign: 'left',
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        padding: '2px 0',
        cursor: 'pointer',
        font: 'inherit',
      },
      caret: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 10, width: 10, flex: '0 0 10px' },
      code: {
        fontFamily: MONO,
        fontVariantLigatures: 'none',
        fontSize: 12,
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-markdown-inline-code)',
        // markdown-inline-code 在浅色下是 rgb(250,250,250)，和白卡片几乎无差；
        // 加一圈 border-l2 才能看出是胶囊（比换底色更清楚的方案）。
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 4,
        padding: '0 4px',
        whiteSpace: 'nowrap',
        flex: '0 0 auto',
      },
      summary: {
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 12,
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        flex: '1 1 auto',
      },
      pre: {
        margin: 0,
        padding: 8,
        borderRadius: 6,
        background: 'var(--dsw-alias-markdown-code-block)',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: MONO,
        fontVariantLigatures: 'none',
        fontSize: 12,
        lineHeight: 1.55,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        // markdown-code-block 浅色是 rgb(249,250,251)，和白卡片几乎无差：
        // 底色保留，另加一圈 border-l2 划出代码块边界。
        border: '1px solid var(--dsw-alias-border-l2)',
        // 只保留页面这一层滚动：嵌套 maxHeight/overflow 会做出三层滚动条。
      },
      desc: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, paddingLeft: 18 },
      note: {
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 12,
        padding: '6px 10px',
        borderRadius: 6,
        // bg-layer-1 与 -2 在浅色下同值（都是 #fff），说明条没有层次；
        // bg-module-platform 浅 rgb(245,246,247) / 深 rgb(53,54,56)。
        background: 'var(--dsw-alias-bg-module-platform)',
        border: '1px solid var(--dsw-alias-border-l1)',
      },
      warnBar: {
        // 正文用主文字色：state-warn-label 落在 amber 底上只有 2.58:1。
        // 琥珀只保留边框，不再参与背景。
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-state-warn-primary)',
        borderRadius: 6,
        padding: '6px 10px',
        fontSize: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      },
      warnBarTitle: { fontWeight: 600 },
      error: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 12 },
      /** 文案会切换的按钮：固定最小宽度，只换文字，不换 padding。 */
      buttonWide: { minWidth: 88, textAlign: 'center' },
      buttonNarrow: { minWidth: 80, textAlign: 'center' },
      badge: {
        display: 'inline-block',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 999,
        padding: '0 7px',
        fontSize: 11,
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
        flex: '0 0 auto',
      },
      badgeBrand: {
        color: 'var(--dsw-alias-brand-primary)',
        borderColor: 'var(--dsw-alias-brand-primary)',
      },
      badgeWarn: {
        color: 'var(--dsw-alias-label-primary)',
        borderColor: 'var(--dsw-alias-state-warn-primary)',
      },
      badgeError: {
        color: 'var(--dsw-alias-state-error-primary)',
        borderColor: 'var(--dsw-alias-state-error-primary)',
      },
      badgeOk: {
        color: 'var(--dsw-alias-state-success-primary)',
        borderColor: 'var(--dsw-alias-state-success-primary)',
      },
      badgeAdded: {
        // code-diff-* 是 8%/12% 透明色，当文字色只有 1.07/1.14:1；
        // 它们只保留在 backgroundColor / borderColor 上。
        color: 'var(--dsw-alias-label-primary)',
        borderColor: 'var(--dsw-alias-code-diff-added)',
        background: 'var(--dsw-alias-code-diff-added)',
      },
      badgeDeleted: {
        color: 'var(--dsw-alias-label-primary)',
        borderColor: 'var(--dsw-alias-code-diff-deleted)',
        background: 'var(--dsw-alias-code-diff-deleted)',
      },
      /** 值为 0 的汇总项：中性灰、不着色。 */
      badgeZero: {
        color: 'var(--dsw-alias-label-tertiary)',
        borderColor: 'var(--dsw-alias-border-l1)',
      },
      summaryBar: {
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap',
        alignItems: 'center',
        padding: '6px 10px',
        borderRadius: 6,
        // 说明条/汇总条用 bg-module-platform：layer-1/-2 在浅色下同值，撑不出层次。
        background: 'var(--dsw-alias-bg-module-platform)',
        border: '1px solid var(--dsw-alias-border-l1)',
        position: 'sticky',
        top: 0,
        zIndex: 1,
      },
      columns: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, minWidth: 0 },
      column: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 },
      columnHead: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 11 },
      /** 块头里的折叠开关：宽度自适应，不和右侧按钮抢位置。 */
      headToggle: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 8,
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        padding: 0,
        cursor: 'pointer',
        font: 'inherit',
        textAlign: 'left',
        minWidth: 0,
      },
      /** 对比里的逐行文本容器：外层已无 maxHeight，滚动只归页面。 */
      diffBlock: {
        whiteSpace: 'normal',
      },
      diffLine: {
        fontFamily: MONO,
        fontVariantLigatures: 'none',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        padding: '0 2px',
        borderRadius: 2,
      },
      diffLineA: { background: 'var(--dsw-alias-code-diff-deleted)' },
      diffLineB: { background: 'var(--dsw-alias-code-diff-added)' },
      toolHead: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
      textarea: {
        width: '100%',
        boxSizing: 'border-box',
        minHeight: 220,
        resize: 'vertical',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: 6,
        padding: 8,
        fontFamily: MONO,
        fontVariantLigatures: 'none',
        fontSize: 12,
        lineHeight: 1.55,
        // 焦点环交回浏览器（原 outline:'none' 把键盘焦点完全抹掉了）。
      },
      toast: {
        position: 'absolute',
        top: 0,
        right: 0,
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: 6,
        padding: '4px 10px',
        fontSize: 12,
        boxShadow: '0 2px 8px var(--dsw-alias-bg-mask-1)',
        zIndex: 2,
      },
    }

    function Badge(props) {
      const tone = asString(props && props.tone)
      let extra = null
      if (tone === 'brand') extra = css.badgeBrand
      else if (tone === 'warn') extra = css.badgeWarn
      else if (tone === 'error') extra = css.badgeError
      else if (tone === 'ok') extra = css.badgeOk
      else if (tone === 'added') extra = css.badgeAdded
      else if (tone === 'deleted') extra = css.badgeDeleted
      const style = extra ? Object.assign({}, css.badge, extra) : css.badge
      return h('span', { style, title: props && props.title ? asString(props.title) : undefined }, props && props.children)
    }

    function PromptStudio(props) {
      const injected = props && typeof props.tr === 'function' ? props.tr : null
      const t = useMemo(() => (injected ? injected : fallbackT), [injected])

      const [roster, setRoster] = useState(null)
      const [rosterError, setRosterError] = useState('')
      const [rosterBusy, setRosterBusy] = useState(false)
      const [selectedId, setSelectedId] = useState('')
      const [tab, setTab] = useState('prompt')
      const [reloadTick, setReloadTick] = useState(0)

      const [promptData, setPromptData] = useState(null)
      const [promptError, setPromptError] = useState('')
      const [promptBusy, setPromptBusy] = useState(false)

      const [diffA, setDiffA] = useState('')
      const [diffB, setDiffB] = useState('')
      const [diffData, setDiffData] = useState(null)
      const [diffError, setDiffError] = useState('')
      const [diffBusy, setDiffBusy] = useState(false)

      const [draft, setDraft] = useState('')
      const [editError, setEditError] = useState('')
      const [saveBusy, setSaveBusy] = useState(false)

      const [toast, setToast] = useState('')
      const [renderedOpen, setRenderedOpen] = useState(false)
      const [contextsOpen, setContextsOpen] = useState(false)
      const [toolQuery, setToolQuery] = useState('')
      const [copied, setCopied] = useState(false)
      const [openSections, setOpenSections] = useState({})
      const [openContextRows, setOpenContextRows] = useState({})
      const [openGroups, setOpenGroups] = useState({
        changed: true,
        'only-a': true,
        'only-b': true,
        same: false,
      })
      const [openRows, setOpenRows] = useState({})
      const [openTools, setOpenTools] = useState({})

      const cacheRef = useRef({})
      const toastTimer = useRef(0)
      const copyTimer = useRef(0)
      const tabRefs = useRef({})

      const showToast = useCallback((text) => {
        setToast(text)
        if (toastTimer.current) {
          try {
            window.clearTimeout(toastTimer.current)
          } catch (error) {
            /* a missing timer must not break saving */
          }
        }
        toastTimer.current = window.setTimeout(() => {
          toastTimer.current = 0
          setToast('')
        }, 4000)
      }, [])

      useEffect(
        () => () => {
          if (toastTimer.current) {
            try {
              window.clearTimeout(toastTimer.current)
            } catch (error) {
              /* nothing to clean up */
            }
            toastTimer.current = 0
          }
          if (copyTimer.current) {
            try {
              window.clearTimeout(copyTimer.current)
            } catch (error) {
              /* nothing to clean up */
            }
            copyTimer.current = 0
          }
        },
        [],
      )

      const loadRoster = useCallback(async () => {
        setRosterBusy(true)
        setRosterError('')
        try {
          const data = await call('presets')
          const presets = data && Array.isArray(data.presets) ? data.presets : []
          setRoster({
            presets,
            editorAvailable: !(data && data.editorAvailable === false),
            personaSection: asString(data && data.personaSection),
            suffixSection: asString(data && data.suffixSection),
          })
          let fallbackId = ''
          for (let index = 0; index < presets.length; index += 1) {
            const preset = presets[index]
            if (preset && preset.isDefault === true) {
              fallbackId = asString(preset.id)
              break
            }
          }
          if (fallbackId === '' && presets.length > 0) fallbackId = asString(presets[0] && presets[0].id)
          const has = (id) => (id === '' ? false : findPreset(presets, id) !== null)
          setSelectedId((current) => (has(current) ? current : fallbackId))
          setDiffA((current) => (has(current) ? current : fallbackId))
          setDiffB((current) => (has(current) ? current : fallbackId))
        } catch (error) {
          setRosterError(errorText(t, error))
        } finally {
          setRosterBusy(false)
        }
      }, [t])

      useEffect(() => {
        void loadRoster()
      }, [loadRoster, reloadTick])

      // 每个 (刷新代次, 模式) 一份缓存；刷新代次一换，全部失效。
      useEffect(() => {
        if (selectedId === '') {
          setPromptData(null)
          setPromptError('')
          setPromptBusy(false)
          return undefined
        }
        const cacheKey = `${reloadTick}|${selectedId}`
        const cached = cacheRef.current[cacheKey]
        if (cached !== undefined) {
          setPromptData(cached)
          setPromptError('')
          setPromptBusy(false)
          return undefined
        }
        let cancelled = false
        setPromptBusy(true)
        setPromptError('')
        void (async () => {
          try {
            const data = await call('prompt', { presetId: selectedId })
            if (cancelled) return
            cacheRef.current[cacheKey] = data
            setPromptData(data)
          } catch (error) {
            if (!cancelled) setPromptError(errorText(t, error))
          } finally {
            if (!cancelled) setPromptBusy(false)
          }
        })()
        return () => {
          cancelled = true
        }
      }, [selectedId, reloadTick, t])

      useEffect(() => {
        if (tab !== 'diff') return undefined
        if (diffA === '' || diffB === '') return undefined
        if (diffA === diffB) {
          setDiffError('')
          setDiffBusy(false)
          return undefined
        }
        let cancelled = false
        setDiffBusy(true)
        setDiffError('')
        void (async () => {
          try {
            const data = await call('diff', { a: diffA, b: diffB })
            if (!cancelled) setDiffData(data)
          } catch (error) {
            if (!cancelled) setDiffError(errorText(t, error))
          } finally {
            if (!cancelled) setDiffBusy(false)
          }
        })()
        return () => {
          cancelled = true
        }
      }, [tab, diffA, diffB, t])

      const presets = roster && Array.isArray(roster.presets) ? roster.presets : []
      const selectedPreset = findPreset(presets, selectedId)
      const persona = selectedPreset && selectedPreset.persona ? selectedPreset.persona : null
      const livePrefix = persona ? asString(persona.prefix) : ''

      useEffect(() => {
        setDraft(livePrefix)
        setEditError('')
        setToolQuery('')
      }, [livePrefix, selectedId])

      const toggle = useCallback((setter, key) => {
        setter((previous) => Object.assign({}, previous, { [key]: !previous[key] }))
      }, [])

      const copyRendered = useCallback(
        async (text) => {
          try {
            if (!navigator || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
              throw new Error('clipboard unavailable')
            }
            await navigator.clipboard.writeText(asString(text))
            // 就地反馈：按钮自己显示「已复制」2 秒，不只靠右上角 toast。
            setCopied(true)
            if (copyTimer.current) {
              try {
                window.clearTimeout(copyTimer.current)
              } catch (error) {
                /* a missing timer must not break copying */
              }
            }
            copyTimer.current = window.setTimeout(() => {
              copyTimer.current = 0
              setCopied(false)
            }, 2000)
          } catch (error) {
            setCopied(false)
            showToast(t('copyFailed'))
          }
        },
        [showToast, t],
      )

      const save = useCallback(async () => {
        if (selectedId === '' || saveBusy) return
        setSaveBusy(true)
        setEditError('')
        try {
          await call('savePersona', { presetId: selectedId, prefix: draft })
          showToast(t('savedToast'))
          cacheRef.current = {}
          setReloadTick((value) => value + 1)
        } catch (error) {
          setEditError(errorText(t, error))
        } finally {
          setSaveBusy(false)
        }
      }, [draft, saveBusy, selectedId, showToast, t])

      function presetSelect(value, onChange, keyPrefix, ariaLabel) {
        return h(
          'select',
          {
            key: keyPrefix,
            style: css.select,
            value: asString(value),
            'aria-label': ariaLabel || t('presetLabel'),
            onChange: (event) => onChange(event.target.value),
          },
          presets.map((preset) => {
            const id = asString(preset && preset.id)
            const isDefault = preset && preset.isDefault === true
            const broken = preset && preset.broken
            // 标题旁已有「默认」徽标，这里只用括号小字 + title，
            // 不再叠一个同样显眼的「· 默认」后缀。
            const suffix = `${isDefault ? ` (${t('badgeDefault')})` : ''}${broken ? ` · ${t('badgeBroken')}` : ''}`
            const title = [isDefault ? t('badgeDefault') : '', broken ? t('badgeBroken') : ''].filter((part) => part !== '').join(' · ')
            return h(
              'option',
              { key: id, value: id, title: title === '' ? undefined : title },
              `${asString(preset && preset.name, id)}${suffix}`,
            )
          }),
        )
      }

      function errorPanel(message) {
        return h(
          'div',
          { style: css.block },
          h('div', { style: css.error }, message),
          h(
            'div',
            { style: css.toolbar },
            h(
              'button',
              {
                style: Object.assign({}, css.button, css.buttonWide),
                onClick: () => setReloadTick((value) => value + 1),
                disabled: rosterBusy,
              },
              rosterBusy ? t('loading') : t('retry'),
            ),
          ),
        )
      }

      function renderWarnBar(lines, key) {
        return h(
          'div',
          { key, style: css.warnBar },
          h('span', { style: css.warnBarTitle }, t('notesTitle')),
          lines.map((line, index) => h('span', { key: `n-${index}` }, safeStringify(line))),
        )
      }

      function renderPromptTab() {
        if (promptError !== '') return errorPanel(promptError)
        if (!promptData || asString(promptData.presetId) !== asString(selectedId)) {
          return h('div', { style: css.muted }, promptBusy ? t('loading') : t('presetEmpty'))
        }
        const data = promptData
        const rendered = asString(data.rendered)
        // 每次渲染只算一次码点数，不重复遍历。
        const renderedChars = charCount(rendered)
        const sections = Array.isArray(data.sections) ? data.sections : []
        const contexts = Array.isArray(data.contexts) ? data.contexts : []
        const notes = Array.isArray(data.notes) ? data.notes : []
        const children = []
        if (notes.length > 0) children.push(renderWarnBar(notes, 'notes'))
        if (!Array.isArray(data.sections)) {
          children.push(h('div', { key: 'mismatch', style: css.warnBar }, t('apiMismatch')))
        }

        // 分节在前、全文在后：8758 字符的全文会把分节压到首屏折线以下。
        children.push(
          h(
            'div',
            { key: 'sections', style: css.block },
            h(
              'div',
              { style: css.blockHead },
              h('span', { style: css.blockTitle }, `${t('sectionsTitle')} ${sections.length}`),
              h(
                'button',
                {
                  style: css.button,
                  onClick: () => {
                    const next = {}
                    for (let index = 0; index < sections.length; index += 1) next[index] = true
                    setOpenSections(next)
                  },
                },
                t('expandAll'),
              ),
              h('button', { style: css.button, onClick: () => setOpenSections({}) }, t('collapseAll')),
            ),
            sections.length === 0
              ? h('div', { style: css.muted }, t('presetEmpty'))
              : h(
                  'div',
                  { style: css.list },
                  sections.map((section, index) => {
                    const name = asString(section && section.name, `#${index}`)
                    const text = asString(section && section.text)
                    const open = openSections[index] === true
                    const head = h(
                      'button',
                      {
                        key: 'head',
                        type: 'button',
                        style: css.rowHead,
                        'aria-expanded': open,
                        onClick: () => toggle(setOpenSections, index),
                      },
                      h('span', { style: css.caret }, open ? '▾' : '▸'),
                      h('code', { style: css.code }, name),
                      section && section.persona ? h(Badge, { key: 'persona', tone: 'brand' }, t('badgePersona')) : null,
                      section && section.empty ? h(Badge, { key: 'empty' }, t('emptySection')) : null,
                      h('span', { style: css.summary }, firstLineOf(text) || t('sectionNoText')),
                    )
                    const row = [head]
                    if (open) row.push(h('pre', { key: 'body', style: css.pre }, text !== '' ? text : t('sectionNoText')))
                    return h('div', { key: `section-${index}`, style: css.row }, row)
                  }),
                ),
          ),
        )

        if (contexts.length > 0) {
          // contexts[] 以前只体现为标题行里的一个数字，这里补上可折叠的分组。
          children.push(
            h(
              'div',
              { key: 'contexts', style: css.block },
              h(
                'div',
                { style: css.blockHead },
                h(
                  'button',
                  {
                    key: 'toggle',
                    type: 'button',
                    style: css.headToggle,
                    'aria-expanded': contextsOpen,
                    onClick: () => setContextsOpen((value) => !value),
                  },
                  h('span', { style: css.caret }, contextsOpen ? '▾' : '▸'),
                  h('span', { style: css.blockTitle }, `${t('contextsLabel')} ${contexts.length}`),
                ),
              ),
              contextsOpen
                ? h(
                    'div',
                    { style: css.list },
                    contexts.map((context, index) => {
                      const name = asString(context && context.name, `#${index}`)
                      const text = asString(context && context.text)
                      const rowKey = `context-${index}`
                      const rowOpen = openContextRows[rowKey] === true
                      const head = h(
                        'button',
                        {
                          key: 'head',
                          type: 'button',
                          style: css.rowHead,
                          'aria-expanded': rowOpen,
                          onClick: () => toggle(setOpenContextRows, rowKey),
                        },
                        h('span', { style: css.caret }, rowOpen ? '▾' : '▸'),
                        h('code', { style: css.code }, name),
                        h('span', { style: css.summary }, firstLineOf(text) || t('sectionNoText')),
                      )
                      const row = [head]
                      if (rowOpen) row.push(h('pre', { key: 'body', style: css.pre }, text !== '' ? text : t('sectionNoText')))
                      return h('div', { key: rowKey, style: css.row }, row)
                    }),
                  )
                : null,
            ),
          )
        }

        children.push(
          h(
            'div',
            { key: 'rendered', style: css.block },
            h(
              'div',
              { style: css.blockHead },
              h(
                'button',
                {
                  key: 'toggle',
                  type: 'button',
                  style: css.headToggle,
                  'aria-expanded': renderedOpen,
                  title: renderedOpen ? t('collapseAll') : t('expandAll'),
                  onClick: () => setRenderedOpen((value) => !value),
                },
                h('span', { style: css.caret }, renderedOpen ? '▾' : '▸'),
                h('span', { style: css.blockTitle }, t('renderedTitle')),
                h('span', { style: css.muted }, `${renderedChars} ${t('chars')}`),
              ),
              h(
                'button',
                {
                  style: Object.assign({}, css.button, css.buttonNarrow),
                  onClick: () => void copyRendered(rendered),
                },
                copied ? t('copied') : t('copy'),
              ),
            ),
            renderedOpen ? h('pre', { key: 'body', style: css.pre }, rendered !== '' ? rendered : t('sectionNoText')) : null,
          ),
        )
        return h('div', { style: css.stack }, children)
      }

      function renderToolsTab() {
        if (promptError !== '') return errorPanel(promptError)
        if (!promptData || asString(promptData.presetId) !== asString(selectedId)) {
          return h('div', { style: css.muted }, promptBusy ? t('loading') : t('presetEmpty'))
        }
        const tools = Array.isArray(promptData.tools) ? promptData.tools : []
        // 272 条工具下没有过滤等于没法用：名字 + 首行描述的不区分大小写子串匹配。
        const query = toolQuery.trim().toLowerCase()
        const shown =
          query === ''
            ? tools
            : tools.filter((tool) => {
                const haystack = `${asString(tool && tool.name)} ${asString(tool && tool.description)}`.toLowerCase()
                return haystack.indexOf(query) !== -1
              })
        let deferred = 0
        for (let index = 0; index < tools.length; index += 1) {
          if (tools[index] && tools[index].deferred === true) deferred += 1
        }
        const head = h(
          'div',
          { key: 'head', style: css.blockHead },
          h('span', { style: css.blockTitle }, `${t('toolsTitle')} ${tools.length}`),
          deferred > 0 ? h('span', { style: css.muted }, `${t('deferredCount')} ${deferred}`) : null,
          h('input', {
            key: 'filter',
            type: 'search',
            style: css.select,
            value: toolQuery,
            placeholder: t('toolsFilter'),
            'aria-label': t('toolsFilter'),
            onChange: (event) => setToolQuery(event.target.value),
          }),
          query !== ''
            ? h('span', { key: 'match', style: css.muted }, `${t('toolsMatch')} ${shown.length} / ${tools.length}`)
            : null,
        )
        const list =
          shown.length === 0
            ? h('div', { key: 'empty', style: css.muted }, query === '' ? t('toolsEmpty') : t('toolsNoMatch'))
            : h(
                'div',
                { key: 'list', style: css.list },
                shown.map((tool, index) => {
                  const name = asString(tool && tool.name, `#${index}`)
                  return h(
                    'div',
                    { key: `tool-${index}`, style: css.row },
                    h(
                      'div',
                      { style: css.toolHead },
                      h('code', { style: css.code }, name),
                      tool && tool.deferred === true ? h(Badge, { key: 'd', tone: 'warn' }, t('badgeDeferred')) : null,
                    ),
                    h('div', { style: css.desc }, asString(tool && tool.description) || t('toolDescEmpty')),
                  )
                }),
              )
        // toolsNote 只作说明，不再占一个色块。
        return h('div', { style: css.stack }, [h('div', { key: 'note', style: css.muted }, t('toolsNote')), head, list])
      }

      /**
       * 逐行标记：A 侧 `-` 前缀 + code-diff-deleted 底色，B 侧 `+` 前缀 +
       * code-diff-added 底色。这两个 token 只当背景用，当文字色不可读。
       */
      function renderDiffText(text, side, emptyText, key) {
        const value = asString(text)
        const lines = value === '' ? [asString(emptyText)] : value.split('\n')
        const lineStyle =
          side === 'a' ? Object.assign({}, css.diffLine, css.diffLineA) : Object.assign({}, css.diffLine, css.diffLineB)
        const marker = side === 'a' ? '-' : '+'
        return h(
          'div',
          { key, style: Object.assign({}, css.pre, css.diffBlock) },
          lines.map((line, index) =>
            h('div', { key: `line-${index}`, style: lineStyle }, `${marker} ${line === '' ? ' ' : line}`),
          ),
        )
      }

      function renderDiffSides(row, keyPrefix) {
        if (row.status === 'only-a') {
          return h(
            'div',
            { key: `${keyPrefix}-a`, style: css.column },
            h('div', { style: css.columnHead }, t('colA')),
            renderDiffText(row.a, 'a', t('noSide'), 'body'),
          )
        }
        if (row.status === 'only-b') {
          return h(
            'div',
            { key: `${keyPrefix}-b`, style: css.column },
            h('div', { style: css.columnHead }, t('colB')),
            renderDiffText(row.b, 'b', t('noSide'), 'body'),
          )
        }
        return h(
          'div',
          { key: `${keyPrefix}-ab`, style: css.columns },
          h(
            'div',
            { style: css.column },
            h('div', { style: css.columnHead }, t('colA')),
            renderDiffText(row.a, 'a', t('noSide'), 'body-a'),
          ),
          h(
            'div',
            { style: css.column },
            h('div', { style: css.columnHead }, t('colB')),
            renderDiffText(row.b, 'b', t('noSide'), 'body-b'),
          ),
        )
      }

      function renderDiffTab() {
        const children = []
        children.push(
          h(
            'div',
            { key: 'toolbar', style: css.toolbar },
            h('span', { style: css.fieldLabel }, t('diffA')),
            presetSelect(diffA, setDiffA, 'diff-a', t('diffA')),
            h('span', { style: css.fieldLabel }, t('diffB')),
            presetSelect(diffB, setDiffB, 'diff-b', t('diffB')),
          ),
        )

        if (diffA === '' || diffB === '') {
          children.push(h('div', { key: 'nopreset', style: css.muted }, t('presetEmpty')))
          return h('div', { style: css.stack }, children)
        }
        if (diffA === diffB) {
          children.push(h('div', { key: 'same', style: css.note }, t('diffSamePreset')))
          return h('div', { style: css.stack }, children)
        }
        if (diffError !== '') {
          children.push(h('div', { key: 'diff-error' }, errorPanel(diffError)))
          return h('div', { style: css.stack }, children)
        }

        const matches = diffData && asString(diffData.a) === asString(diffA) && asString(diffData.b) === asString(diffB)
        if (!matches) {
          // A/B 一变就自动请求，所以这里是唯一需要表达 busy 的地方。
          children.push(h('div', { key: 'loading', style: css.muted }, diffBusy ? t('diffRunning') : t('loading')))
          return h('div', { style: css.stack }, children)
        }

        const data = diffData
        const sections = Array.isArray(data.sections) ? data.sections : []
        const tools = Array.isArray(data.tools) ? data.tools : []
        const counts = data.counts && typeof data.counts === 'object' ? data.counts : {}
        // 计数优先用宿主下发的 counts；缺字段（历史上的 same）从列表自算。
        const countChanged = countByStatus(counts, 'changed', 'changed', sections)
        const countOnlyA = countByStatus(counts, 'onlyA', 'only-a', sections)
        const countOnlyB = countByStatus(counts, 'onlyB', 'only-b', sections)
        const countSame = countByStatus(counts, 'same', 'same', sections)
        const countToolsOnlyA = countByStatus(counts, 'toolsOnlyA', 'only-a', tools)
        const countToolsOnlyB = countByStatus(counts, 'toolsOnlyB', 'only-b', tools)
        /** 值为 0 的汇总项降为中性灰，非 0 才带语义色。 */
        const summaryBadge = (key, tone, label, value) => {
          const text = `${label} ${value}`
          if (value === 0) return h('span', { key, style: Object.assign({}, css.badge, css.badgeZero) }, text)
          return h(Badge, { key, tone }, text)
        }
        children.push(
          h(
            'div',
            { key: 'summary', style: css.summaryBar },
            h('span', { style: css.blockTitle }, t('diffSummary')),
            summaryBadge('c', 'warn', t('sChanged'), countChanged),
            summaryBadge('a', 'deleted', t('sOnlyA'), countOnlyA),
            summaryBadge('b', 'added', t('sOnlyB'), countOnlyB),
            summaryBadge('s', 'ok', t('sSame'), countSame),
            summaryBadge('ta', 'deleted', t('sToolsA'), countToolsOnlyA),
            summaryBadge('tb', 'added', t('sToolsB'), countToolsOnlyB),
          ),
        )

        const groups = [
          { key: 'changed', label: t('gChanged'), tone: 'warn' },
          { key: 'only-a', label: t('gOnlyA'), tone: 'deleted' },
          { key: 'only-b', label: t('gOnlyB'), tone: 'added' },
          { key: 'same', label: t('gSame'), tone: 'ok' },
        ]
        groups.forEach((group) => {
          const rows = sections.filter((row) => asString(row && row.status) === group.key)
          if (rows.length === 0) return
          const open = openGroups[group.key] === true
          const head = h(
            'button',
            {
              key: 'head',
              type: 'button',
              style: css.rowHead,
              'aria-expanded': open,
              onClick: () => toggle(setOpenGroups, group.key),
            },
            h('span', { style: css.caret }, open ? '▾' : '▸'),
            h(Badge, { tone: group.tone }, group.label),
            h('span', { style: css.summary }, `${rows.length}`),
          )
          const body = [head]
          if (open) {
            body.push(
              h(
                'div',
                { key: 'rows', style: css.list },
                rows.map((row, index) => {
                  const rowKey = `${group.key}-${index}`
                  const expanded = openRows[rowKey] === true
                  const rowHead = h(
                    'button',
                    {
                      key: 'head',
                      type: 'button',
                      style: css.rowHead,
                      'aria-expanded': expanded,
                      onClick: () => toggle(setOpenRows, rowKey),
                    },
                    h('span', { style: css.caret }, expanded ? '▾' : '▸'),
                    h('code', { style: css.code }, asString(row && row.name, rowKey)),
                  )
                  const rowBody = [rowHead]
                  if (expanded) {
                    const sides = renderDiffSides(row, rowKey)
                    if (sides) rowBody.push(sides)
                  }
                  return h('div', { key: rowKey, style: css.row }, rowBody)
                }),
              ),
            )
          }
          children.push(h('div', { key: `group-${group.key}`, style: css.row }, body))
        })

        const differing = tools.filter((tool) => asString(tool && tool.status) !== 'both')
        const both = tools.length - differing.length
        const toolsChildren = [
          h(
            'div',
            { key: 'head', style: css.blockHead },
            h('span', { style: css.blockTitle }, t('toolsDiffTitle')),
            h(Badge, { key: 'c', tone: 'warn' }, `${differing.length}`),
            both > 0 ? h('span', { key: 'both', style: css.muted }, `${t('bothTools')} ${both}`) : null,
          ),
        ]
        if (differing.length === 0) {
          toolsChildren.push(h('div', { key: 'empty', style: css.muted }, t('diffToolsIdentical')))
        } else {
          toolsChildren.push(
            h(
              'div',
              { key: 'list', style: css.list },
              differing.map((tool, index) => {
                const rowKey = `tool-${index}`
                const expanded = openTools[rowKey] === true
                const tone = asString(tool.status) === 'only-a' ? 'deleted' : 'added'
                const label = asString(tool.status) === 'only-a' ? t('sOnlyA') : t('sOnlyB')
                const rowHead = h(
                  'button',
                  {
                    key: 'head',
                    type: 'button',
                    style: css.rowHead,
                    'aria-expanded': expanded,
                    onClick: () => toggle(setOpenTools, rowKey),
                  },
                  h('span', { style: css.caret }, expanded ? '▾' : '▸'),
                  h(Badge, { tone }, label),
                  h('code', { style: css.code }, asString(tool && tool.name, rowKey)),
                  h('span', { style: css.summary }, clip(firstLineOf(asString(tool.a) || asString(tool.b)), 120)),
                )
                const rowBody = [rowHead]
                if (expanded) {
                  rowBody.push(
                    h(
                      'div',
                      { key: 'sides', style: css.columns },
                      h(
                        'div',
                        { style: css.column },
                        h('div', { style: css.columnHead }, t('colA')),
                        h('div', { style: css.desc }, asString(tool.a) || t('noSide')),
                      ),
                      h(
                        'div',
                        { style: css.column },
                        h('div', { style: css.columnHead }, t('colB')),
                        h('div', { style: css.desc }, asString(tool.b) || t('noSide')),
                      ),
                    ),
                  )
                }
                return h('div', { key: rowKey, style: css.row }, rowBody)
              }),
            ),
          )
        }
        children.push(h('div', { key: 'tools', style: css.block }, toolsChildren))

        if (sections.length === 0) {
          children.push(h('div', { key: 'identical', style: css.muted }, t('diffIdentical')))
        }
        return h('div', { style: css.stack }, children)
      }

      function renderEditTab() {
        const editorAvailable = !(roster && roster.editorAvailable === false)
        if (!editorAvailable) {
          return h(
            'div',
            { style: css.block },
            h('div', { style: css.blockTitle }, t('editNoEditor')),
            h('div', { style: css.muted }, t('editNoEditorHint')),
          )
        }
        if (roster === null) {
          return h('div', { style: css.muted }, rosterBusy ? t('loading') : t('presetEmpty'))
        }
        if (selectedPreset === null) return h('div', { style: css.muted }, t('presetEmpty'))
        if (persona === null || (selectedPreset && selectedPreset.editable === false)) {
          return h(
            'div',
            { style: css.block },
            h('div', { style: css.blockTitle }, t('editNotHosted')),
            h('div', { style: css.muted }, t('editNotHostedHint')),
          )
        }

        const dirty = draft !== livePrefix

        const children = []
        // warnScope 只是范围说明：改成 muted 小字，不再占一个常显色块。
        children.push(h('div', { key: 'scope', style: css.muted }, t('warnScope')))
        if (persona && persona.complete === true) {
          children.push(
            h(
              'div',
              { key: 'complete', style: css.warnBar },
              h('span', { style: css.warnBarTitle }, t('notesTitle')),
              h('span', null, t('warnComplete')),
            ),
          )
        }
        children.push(
          h(
            'div',
            { key: 'head', style: css.blockHead },
            h('span', { style: css.blockTitle }, t('personaPrefix')),
            persona && persona.complete === true ? h(Badge, { key: 'c', tone: 'warn' }, t('badgeComplete')) : null,
            h('span', { key: 'chars', style: css.muted }, `${charCount(draft)} ${t('chars')}`),
            dirty ? h(Badge, { key: 'dirty', tone: 'warn' }, t('badgeDirty')) : h('span', { key: 'same', style: css.muted }, t('editUnchanged')),
          ),
        )
        children.push(
          h('textarea', {
            key: 'editor',
            style: css.textarea,
            value: draft,
            spellCheck: false,
            placeholder: t('editPrefixEmpty'),
            onChange: (event) => setDraft(event.target.value),
          }),
        )
        children.push(
          h(
            'div',
            { key: 'actions', style: css.toolbar },
            h(
              'button',
              {
                style: Object.assign({}, css.primary, css.buttonWide, dirty && !saveBusy ? null : css.buttonDisabled),
                disabled: !dirty || saveBusy,
                onClick: () => void save(),
              },
              saveBusy ? t('saving') : t('save'),
            ),
            h(
              'button',
              {
                style: Object.assign({}, css.button, dirty ? null : css.buttonDisabled),
                disabled: !dirty,
                onClick: () => setDraft(livePrefix),
              },
              t('resetToLive'),
            ),
            h(
              'button',
              { style: Object.assign({}, css.button, css.buttonWide), onClick: () => setReloadTick((value) => value + 1) },
              t('refresh'),
            ),
            h('span', { style: css.dim }, asString(persona && persona.prefixSection)),
          ),
        )
        if (editError !== '') children.push(h('div', { key: 'error', style: css.error }, editError))
        if (persona && asString(persona.suffix) !== '') {
          children.push(
            h(
              'div',
              { key: 'suffix', style: css.block },
              h('div', { style: css.blockHead }, h('span', { style: css.blockTitle }, t('personaSuffixReadonly'))),
              h('pre', { style: css.pre }, asString(persona.suffix)),
            ),
          )
        }
        return h('div', { style: css.stack }, children)
      }

      const brokenText = selectedPreset && selectedPreset.broken ? clip(safeStringify(selectedPreset.broken), 200) : ''

      // 「分节 N / 上下文 M / 工具 K」上移到标题行，不再塞在全文块头里。
      const headerPrompt =
        tab === 'prompt' && promptData && asString(promptData.presetId) === asString(selectedId) ? promptData : null
      const headerCounts =
        headerPrompt && headerPrompt.counts && typeof headerPrompt.counts === 'object' ? headerPrompt.counts : {}
      const headerSections = headerPrompt && Array.isArray(headerPrompt.sections) ? headerPrompt.sections : []
      const headerContexts = headerPrompt && Array.isArray(headerPrompt.contexts) ? headerPrompt.contexts : []
      const headerTools = headerPrompt && Array.isArray(headerPrompt.tools) ? headerPrompt.tools : []
      const countsText =
        headerPrompt === null
          ? ''
          : `${t('sectionsTitle')} ${countTotal(headerCounts, 'sections', headerSections)} · ${t('contextsLabel')} ${countTotal(
              headerCounts,
              'contexts',
              headerContexts,
            )} · ${t('toolsLabel')} ${countTotal(headerCounts, 'tools', headerTools)}`

      const header = h(
        'div',
        { style: css.header },
        h(
          'div',
          { style: css.headerTop },
          h(
            'div',
            { style: css.titleRow },
            h('span', { style: css.title }, t('title')),
            selectedPreset && selectedPreset.isDefault === true ? h(Badge, { tone: 'brand' }, t('badgeDefault')) : null,
            selectedPreset && selectedPreset.broken ? h(Badge, { tone: 'error' }, t('badgeBroken')) : null,
            countsText !== '' ? h('span', { key: 'counts', style: css.dim }, countsText) : null,
          ),
          h(
            'div',
            { style: css.toolbar },
            h('span', { style: css.fieldLabel }, t('presetLabel')),
            presetSelect(selectedId, setSelectedId, 'preset'),
            h(
              'button',
              {
                style: Object.assign({}, css.button, css.buttonWide),
                disabled: rosterBusy,
                onClick: () => setReloadTick((value) => value + 1),
              },
              rosterBusy ? t('loading') : t('refresh'),
            ),
          ),
        ),
        h(
          'div',
          { style: css.muted },
          selectedPreset && asString(selectedPreset.description) !== ''
            ? asString(selectedPreset.description)
            : t('intro'),
        ),
        brokenText !== ''
          ? h(
              'div',
              { style: css.warnBar },
              h('span', { style: css.warnBarTitle }, t('brokenDetail')),
              h('span', null, brokenText),
            )
          : null,
      )

      /**
       * ←/→ 在四个 tab 之间移动：同时切换选中（aria-selected 由 tab 状态
       * 反映）并把焦点移到新 tab 上，键盘用户不用再按一次 Tab。
       */
      function moveTabFocus(event, key) {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
        if (step === 0) return
        event.preventDefault()
        const index = TAB_KEYS.indexOf(key)
        const nextKey = TAB_KEYS[(index + step + TAB_KEYS.length) % TAB_KEYS.length]
        setTab(nextKey)
        const node = tabRefs.current[nextKey]
        if (node && typeof node.focus === 'function') node.focus()
      }

      const tabs = h(
        'div',
        { style: css.tabs, role: 'tablist', 'aria-label': t('title') },
        TAB_KEYS.map((key) => {
          const label =
            key === 'prompt'
              ? t('tabPrompt')
              : key === 'tools'
                ? t('tabTools')
                : key === 'diff'
                  ? t('tabDiff')
                  : t('tabEdit')
          const active = tab === key
          return h(
            'button',
            {
              key,
              type: 'button',
              id: `prompt-studio-tab-${key}`,
              role: 'tab',
              'aria-selected': active,
              'aria-controls': `prompt-studio-panel-${key}`,
              // roving tabindex：Tab 键只停在当前选中的那一项上。
              tabIndex: active ? 0 : -1,
              ref: (node) => {
                tabRefs.current[key] = node
              },
              style: active ? Object.assign({}, css.tab, css.tabActive) : css.tab,
              onClick: () => setTab(key),
              onKeyDown: (event) => moveTabFocus(event, key),
            },
            label,
          )
        }),
      )

      let body = null
      if (rosterError !== '' && roster === null) body = errorPanel(rosterError)
      else if (tab === 'prompt') body = renderPromptTab()
      else if (tab === 'tools') body = renderToolsTab()
      else if (tab === 'diff') body = renderDiffTab()
      else body = renderEditTab()

      return h(
        'div',
        { style: css.root },
        header,
        tabs,
        h(
          'div',
          {
            style: css.body,
            id: `prompt-studio-panel-${tab}`,
            role: 'tabpanel',
            'aria-labelledby': `prompt-studio-tab-${tab}`,
            tabIndex: 0,
          },
          body,
        ),
        rosterError !== '' && roster !== null ? h('div', { style: css.error }, rosterError) : null,
        toast !== '' ? h('div', { style: css.toast, role: 'status', 'aria-live': 'polite' }, toast) : null,
      )
    }

    function safeStringify(value) {
      try {
        return typeof value === 'string' ? value : JSON.stringify(value)
      } catch (error) {
        return String(value)
      }
    }

    /**
     * 注册进 `settings.section`。字典优先走 Client locale 服务：拿到
     * `ctx.locale` 时用 `register` + `bind`，把绑定好的 `tr` 通过注册项的
     * `inject` 传给页面；服务不可用时退回内置字符串表。
     */
    function apply(ctx) {
      const locale = ctx && ctx.locale ? ctx.locale : null
      let translate = fallbackT
      if (locale && typeof locale.register === 'function' && typeof locale.bind === 'function') {
        try {
          ctx.effect(() => locale.register(NS, { zh: ZH, en: EN }), 'dsh-prompt-studio: dictionaries')
          const bound = locale.bind(NS)
          translate = (key) => {
            try {
              const value = bound(key)
              return typeof value === 'string' && value !== '' && value !== key ? value : fallbackT(key)
            } catch (error) {
              return fallbackT(key)
            }
          }
        } catch (error) {
          translate = fallbackT
        }
      }

      const base = () => ({
        name: 'settings.section',
        id: 'prompt-studio',
        order: 50,
        // `label` is registrant-localized display TEXT, not a callback: the
        // settings shell renders it directly and expects a fresh string when
        // the registrant re-registers after a locale change.
        label: translate('title'),
      })

      const register = () => {
        try {
          return ctx.slots.register(
            Object.assign({}, base(), { locale: NS, inject: () => ({ tr: translate }) }),
            PromptStudio,
          )
        } catch (error) {
          return ctx.slots.register(base(), PromptStudio)
        }
      }

      if (typeof ctx.effect === 'function') {
        ctx.effect(() => ctx.slots.inject('settings.section', register), 'dsh-prompt-studio: settings section')
      } else {
        ctx.slots.inject('settings.section', register)
      }
    }

    return { inject: ['slots', 'locale'], apply }
  },
})

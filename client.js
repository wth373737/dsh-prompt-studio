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
    const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace'
    const TAB_KEYS = ['prompt', 'tools', 'diff', 'edit']

    /** 中文文案。键集与 EN 完全一致，也与 locale/zh.json 的 page 段一致。 */
    const ZH = {
      title: '提示词工坊',
      intro: '查看每个模式真正发给模型的系统提示词、分节与工具清单。',
      presetLabel: '模式',
      refresh: '刷新',
      retry: '重试',
      loading: '读取中…',
      failed: '读取失败',
      errNetwork: '无法连接宿主：请求没有到达 /prompt-studio/api。',
      loadFailedRoute:
        '这个 profile 没有提供 /prompt-studio/api：宿主侧缺 agentPresets、systemPrompt 或 webServer 服务。',
      presetEmpty: '没有可用模式。',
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
      toolsEmpty: '该模式没有可见工具。',
      toolDescEmpty: '（没有描述）',
      deferredCount: '其中延迟加载',
      diffA: 'A',
      diffB: 'B',
      diffRun: '对比',
      diffRunning: '对比中…',
      diffSamePreset: 'A 与 B 是同一个模式；选两个不同的模式才能看出差异。',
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
      diffIdentical: '两个模式的分节完全一致。',
      diffToolsIdentical: '两个模式的工具集合一致。',
      bothTools: '两边都有',
      editNoEditor: '本 profile 没有 configEditor，编辑不可用',
      editNoEditorHint: '可以在 profile 的 bundle 层用 patch 覆盖 preset 行来改 persona。',
      editNotHosted: '该模式的提示词由组件自身提供，无法在此编辑',
      editNotHostedHint: '该模式在 profile 覆盖层里没有 dsh-persona 行。',
      personaPrefix: 'persona 前缀',
      personaSuffixReadonly: 'persona 后缀（只读）',
      save: '保存',
      saving: '保存中…',
      savedToast: '已保存，对新会话生效',
      resetToLive: '还原为当前生效值',
      editUnchanged: '与当前生效值一致',
      warnScope: '修改只影响之后新建的会话，已进行中的会话保持它启动时的版本。',
      warnComplete:
        'complete 模式（minimal / chat-zh）把它作为唯一系统提示词，其余分节会被丢弃。',
      editPrefixEmpty: '（当前前缀为空）',
      brokenDetail: '该模式在宿主侧标记为 broken',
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
        outline: 'none',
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
        color: 'var(--dsw-alias-label-on-color)',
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
        fontSize: 12,
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-markdown-inline-code)',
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
        fontSize: 12,
        lineHeight: 1.55,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        maxHeight: 340,
        overflow: 'auto',
      },
      desc: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, paddingLeft: 18 },
      note: {
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 12,
        padding: '6px 10px',
        borderRadius: 6,
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l1)',
      },
      warnBar: {
        color: 'var(--dsw-alias-state-warn-label)',
        background: 'var(--dsw-alias-state-warn-tertiary)',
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
      ok: { color: 'var(--dsw-alias-state-success-primary)', fontSize: 12 },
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
        color: 'var(--dsw-alias-state-warn-label)',
        borderColor: 'var(--dsw-alias-state-warn-primary)',
        background: 'var(--dsw-alias-state-warn-tertiary)',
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
        color: 'var(--dsw-alias-code-diff-added)',
        borderColor: 'var(--dsw-alias-code-diff-added)',
      },
      badgeDeleted: {
        color: 'var(--dsw-alias-code-diff-deleted)',
        borderColor: 'var(--dsw-alias-code-diff-deleted)',
      },
      summaryBar: {
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap',
        alignItems: 'center',
        padding: '6px 10px',
        borderRadius: 6,
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l1)',
      },
      columns: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, minWidth: 0 },
      column: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 },
      columnHead: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 11 },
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
        fontSize: 12,
        lineHeight: 1.55,
        outline: 'none',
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
      const [diffTick, setDiffTick] = useState(0)

      const [draft, setDraft] = useState('')
      const [editError, setEditError] = useState('')
      const [saveBusy, setSaveBusy] = useState(false)

      const [toast, setToast] = useState('')
      const [openSections, setOpenSections] = useState({})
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
      }, [tab, diffA, diffB, diffTick, t])

      const presets = roster && Array.isArray(roster.presets) ? roster.presets : []
      const selectedPreset = findPreset(presets, selectedId)
      const persona = selectedPreset && selectedPreset.persona ? selectedPreset.persona : null
      const livePrefix = persona ? asString(persona.prefix) : ''

      useEffect(() => {
        setDraft(livePrefix)
        setEditError('')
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
            showToast(t('copied'))
          } catch (error) {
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
            const marks = []
            if (preset && preset.isDefault === true) marks.push(t('badgeDefault'))
            if (preset && preset.broken) marks.push(t('badgeBroken'))
            const suffix = marks.length > 0 ? ` · ${marks.join(' · ')}` : ''
            return h('option', { key: id, value: id }, `${asString(preset && preset.name, id)}${suffix}`)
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
              { style: css.button, onClick: () => setReloadTick((value) => value + 1), disabled: rosterBusy },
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
        const sections = Array.isArray(data.sections) ? data.sections : []
        const counts = data.counts && typeof data.counts === 'object' ? data.counts : {}
        const notes = Array.isArray(data.notes) ? data.notes : []
        const children = []
        if (notes.length > 0) children.push(renderWarnBar(notes, 'notes'))
        if (!Array.isArray(data.sections)) {
          children.push(h('div', { key: 'mismatch', style: css.warnBar }, t('apiMismatch')))
        }
        children.push(
          h(
            'div',
            { key: 'rendered', style: css.block },
            h(
              'div',
              { style: css.blockHead },
              h('span', { style: css.blockTitle }, t('renderedTitle')),
              h('span', { style: css.muted }, `${rendered.length} ${t('chars')}`),
              h('span', { style: css.dim }, `${t('sectionsTitle')} ${asString(counts.sections, sections.length)}`),
              h('span', { style: css.dim }, `${t('contextsLabel')} ${asString(counts.contexts, 0)}`),
              h('span', { style: css.dim }, `${t('toolsLabel')} ${asString(counts.tools, 0)}`),
              h(
                'button',
                { style: css.button, onClick: () => void copyRendered(rendered) },
                t('copy'),
              ),
            ),
            h('pre', { style: css.pre }, rendered !== '' ? rendered : t('sectionNoText')),
          ),
        )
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
        return h('div', { style: css.stack }, children)
      }

      function renderToolsTab() {
        if (promptError !== '') return errorPanel(promptError)
        if (!promptData || asString(promptData.presetId) !== asString(selectedId)) {
          return h('div', { style: css.muted }, promptBusy ? t('loading') : t('presetEmpty'))
        }
        const tools = Array.isArray(promptData.tools) ? promptData.tools : []
        let deferred = 0
        for (let index = 0; index < tools.length; index += 1) {
          if (tools[index] && tools[index].deferred === true) deferred += 1
        }
        const head = h(
          'div',
          { key: 'head', style: css.blockHead },
          h('span', { style: css.blockTitle }, `${t('toolsTitle')} ${tools.length}`),
          deferred > 0 ? h('span', { style: css.muted }, `${t('deferredCount')} ${deferred}`) : null,
        )
        const list =
          tools.length === 0
            ? h('div', { key: 'empty', style: css.muted }, t('toolsEmpty'))
            : h(
                'div',
                { key: 'list', style: css.list },
                tools.map((tool, index) => {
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
        return h('div', { style: css.stack }, [h('div', { key: 'note', style: css.note }, t('toolsNote')), head, list])
      }

      function renderDiffSides(row, keyPrefix) {
        if (row.status === 'only-a') {
          return h(
            'div',
            { key: `${keyPrefix}-a`, style: css.column },
            h('div', { style: css.columnHead }, t('colA')),
            h('pre', { style: css.pre }, asString(row.a) || t('noSide')),
          )
        }
        if (row.status === 'only-b') {
          return h(
            'div',
            { key: `${keyPrefix}-b`, style: css.column },
            h('div', { style: css.columnHead }, t('colB')),
            h('pre', { style: css.pre }, asString(row.b) || t('noSide')),
          )
        }
        return h(
          'div',
          { key: `${keyPrefix}-ab`, style: css.columns },
          h(
            'div',
            { style: css.column },
            h('div', { style: css.columnHead }, t('colA')),
            h('pre', { style: css.pre }, asString(row.a) || t('noSide')),
          ),
          h(
            'div',
            { style: css.column },
            h('div', { style: css.columnHead }, t('colB')),
            h('pre', { style: css.pre }, asString(row.b) || t('noSide')),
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
            h(
              'button',
              {
                style: css.button,
                disabled: diffBusy || diffA === '' || diffB === '',
                onClick: () => setDiffTick((value) => value + 1),
              },
              diffBusy ? t('diffRunning') : t('diffRun'),
            ),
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
          children.push(h('div', { key: 'loading', style: css.muted }, diffBusy ? t('loading') : t('diffRun')))
          return h('div', { style: css.stack }, children)
        }

        const data = diffData
        const sections = Array.isArray(data.sections) ? data.sections : []
        const tools = Array.isArray(data.tools) ? data.tools : []
        const counts = data.counts && typeof data.counts === 'object' ? data.counts : {}
        children.push(
          h(
            'div',
            { key: 'summary', style: css.summaryBar },
            h('span', { style: css.blockTitle }, t('diffSummary')),
            h(Badge, { key: 'c', tone: 'warn' }, `${t('sChanged')} ${asString(counts.changed, 0)}`),
            h(Badge, { key: 'a', tone: 'deleted' }, `${t('sOnlyA')} ${asString(counts.onlyA, 0)}`),
            h(Badge, { key: 'b', tone: 'added' }, `${t('sOnlyB')} ${asString(counts.onlyB, 0)}`),
            h(Badge, { key: 's', tone: 'ok' }, `${t('sSame')} ${asString(counts.same, 0)}`),
            h(Badge, { key: 'ta', tone: 'deleted' }, `${t('sToolsA')} ${asString(counts.toolsOnlyA, 0)}`),
            h(Badge, { key: 'tb', tone: 'added' }, `${t('sToolsB')} ${asString(counts.toolsOnlyB, 0)}`),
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
        const warnings = []
        warnings.push(h('span', { key: 'scope' }, t('warnScope')))
        if (persona && persona.complete === true) warnings.push(h('span', { key: 'complete' }, t('warnComplete')))

        const children = []
        children.push(
          h(
            'div',
            { key: 'warn', style: css.warnBar },
            h('span', { style: css.warnBarTitle }, t('notesTitle')),
            warnings,
          ),
        )
        children.push(
          h(
            'div',
            { key: 'head', style: css.blockHead },
            h('span', { style: css.blockTitle }, t('personaPrefix')),
            persona && persona.complete === true ? h(Badge, { key: 'c', tone: 'warn' }, t('badgeComplete')) : null,
            h('span', { key: 'chars', style: css.muted }, `${draft.length} ${t('chars')}`),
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
                style: Object.assign({}, css.primary, dirty && !saveBusy ? null : css.buttonDisabled),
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
              { style: css.button, onClick: () => setReloadTick((value) => value + 1) },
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
          ),
          h(
            'div',
            { style: css.toolbar },
            h('span', { style: css.fieldLabel }, t('presetLabel')),
            presetSelect(selectedId, setSelectedId, 'preset'),
            h(
              'button',
              { style: css.button, disabled: rosterBusy, onClick: () => setReloadTick((value) => value + 1) },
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

      const tabs = h(
        'div',
        { style: css.tabs, role: 'tablist' },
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
              role: 'tab',
              'aria-selected': active,
              style: active ? Object.assign({}, css.tab, css.tabActive) : css.tab,
              onClick: () => setTab(key),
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
        h('div', { style: css.body }, body),
        rosterError !== '' && roster !== null ? h('div', { style: css.error }, rosterError) : null,
        toast !== '' ? h('div', { style: css.toast }, toast) : null,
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

/**
 * dsh-prompt-studio host half: a read-mostly view of what each Agent preset
 * actually sends to the model, plus a guarded writer for the persona text.
 *
 * Data sources, all official:
 *  - `agentPresets.list()` / `agentPresets.acquireScope(id)` — the roster and a
 *    revision lease whose `key` is the ScopeKey for `systemPrompt.assemble`.
 *  - `systemPrompt.assemble({ scope })` — the authoritative per-step assembly:
 *    ordered sections, runtime contexts, resolved variables, tool schemas.
 *  - `configEditor.configuration()` / `.edit()` — the raw profile-layer configs
 *    of each `preset-<id>` row, and the sanctioned way to persist a change
 *    through the normal Loader path.
 *
 * Deliberately NOT used: the `system-prompt/assemble` waterfall (its contract
 * forbids adding or replacing prompt text), and any hand-written profile patch.
 *
 * @module @local/dsh-prompt-studio
 */

const PREFIX_SECTION = 'deployment:persona-prefix'
const SUFFIX_SECTION = 'deployment:persona-suffix'
const PERSONA_MODULE = '@deepseek-ai/dsh-persona'

/** One line per reply: JSON on the wire, no HTML. */
function writeJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

function writeError(res, error) {
  const message = error instanceof Error ? error.message : String(error)
  const code = typeof error?.code === 'string' ? error.code : 'internal'
  writeJson(res, 200, { ok: false, error: { code, message } })
}

async function readJson(req) {
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 1_000_000) throw Object.assign(new Error('request body too large'), { code: 'too-large' })
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('request body is not JSON'), { code: 'bad-json' })
  }
}

/** Loopback-only fence; the web runtime already checks Host/Origin/sec-fetch-site. */
function isLoopback(req) {
  const address = req.socket?.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/** `{{name}}` interpolation, the same rule renderPrompt applies, but lenient. */
function interpolate(text, variables, notes) {
  return String(text).replace(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g, (whole, name) => {
    const value = variables?.[name]
    if (typeof value === 'string') return value
    notes.push(`未解析的变量 ${whole.trim()}（该变量在本 scope 未注册或值为空）`)
    return whole
  })
}

/**
 * Render one assembly into prompt text. `assemble()` returns resolved but
 * un-interpolated section text; this joins the non-empty ones with blank lines
 * exactly like the shipped renderer.
 */
function renderSections(sections, variables, notes) {
  const parts = []
  for (const section of sections) {
    if (typeof section.text !== 'string' || section.text.length === 0) continue
    parts.push(section.interpolate === false ? section.text : interpolate(section.text, variables, notes))
  }
  return parts.join('\n\n')
}

/**
 * The raw config of one addressable row. `configuration()` wraps a row's layer
 * values under `root` (confirmed on this build: `Object.keys(inherited)` is
 * `['root']` for rows that carry config), while `edit()` hands back the bare
 * config object. Accept both shapes so the caller never has to care.
 */
function unwrapConfig(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
  if (value.root !== undefined && typeof value.root === 'object') return value.root
  return value
}

/** Read the raw `preset-<id>` row config through configEditor, when it exists. */
function findPresetEntry(editor, presetId) {
  for (const row of editor.configuration()) {
    // The override layer wins over the bundle layer, and either may be absent.
    const config = { ...unwrapConfig(row.inherited), ...unwrapConfig(row.override) }
    if (config?.id === presetId) return { ...row, config }
  }
  return undefined
}

/** Locate the dsh-persona child row inside one preset's raw plugin list. */
function findPersonaRow(plugins) {
  if (!Array.isArray(plugins)) return undefined
  return plugins.find((row) => row?.name === PERSONA_MODULE)
}

/** JSON clone that keeps `!!js` marker objects but never shares structure. */
function cloneConfig(value) {
  return JSON.parse(JSON.stringify(value ?? {}))
}

function describe(assembly, notes) {
  const sections = (assembly.sections ?? []).map((section, index) => ({
    index,
    name: section.name,
    text: section.interpolate === false ? section.text : interpolate(section.text, assembly.variables, notes),
    interpolated: section.interpolate !== false,
    empty: !section.text,
    persona: section.name === PREFIX_SECTION || section.name === SUFFIX_SECTION,
  }))
  const contexts = (assembly.contexts ?? []).map((context, index) => ({
    index,
    name: context.name,
    text: context.interpolate === false ? context.text : interpolate(context.text, assembly.variables, notes),
  }))
  const tools = (assembly.tools ?? []).map((tool) => ({
    name: tool.name,
    description: String(tool.description ?? '').split('\n')[0].slice(0, 300),
    deferred: tool.deferLoading === true,
  }))
  return {
    rendered: renderSections(assembly.sections ?? [], assembly.variables ?? {}, notes),
    sections,
    contexts,
    tools,
    variables: assembly.variables ?? {},
    counts: { sections: sections.length, contexts: contexts.length, tools: tools.length },
  }
}

/**
 * The deployment's default model route (`agent-default-model` row). A preset
 * assembly runs outside the Agent loop, so the `model`/`provider` prompt
 * variables the loop normally supplies are absent; substituting the default
 * route keeps `{{model}}` readable instead of leaving raw braces in the text.
 */
function defaultModelOf(editor) {
  if (editor === undefined) return null
  for (const row of editor.configuration()) {
    const config = { ...unwrapConfig(row.inherited), ...unwrapConfig(row.override) }
    if (typeof config?.provider === 'string' && typeof config?.model === 'string') {
      return { provider: config.provider, model: config.model }
    }
  }
  return null
}

/** Assemble one preset revision, then release its lease. */
async function assemblePreset(scope, presetId, editor) {
  const notes = []
  const lease = await scope.agentPresets.acquireScope(presetId)
  try {
    const assembly = await scope.systemPrompt.assemble({ scope: lease.key })
    const variables = { ...(assembly.variables ?? {}) }
    if (variables.model === undefined) {
      const fallback = defaultModelOf(editor)
      if (fallback !== null) {
        variables.model = fallback.model
        variables.provider = variables.provider ?? fallback.provider
        notes.push(`model / provider 取自默认模型路由（${fallback.provider} / ${fallback.model}）；真实会话由每一步的路由覆盖`)
      }
    }
    return { ...describe({ ...assembly, variables }, notes), notes }
  } finally {
    try {
      await lease[Symbol.asyncDispose]?.()
    } catch {
      /* a lease that cannot be released must not mask the read */
    }
  }
}

export function apply(ctx) {
  ctx.inject(['agentPresets', 'systemPrompt', 'webServer'], (scope) => {
    ctx.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: '/prompt-studio/api',
      handler: async (req, res) => {
        if (!isLoopback(req)) {
          writeJson(res, 403, { ok: false, error: { code: 'forbidden', message: 'loopback only' } })
          return
        }
        if (req.method !== 'POST') {
          writeJson(res, 405, { ok: false, error: { code: 'method-not-allowed', message: 'POST only' } })
          return
        }
        let body
        try {
          body = await readJson(req)
        } catch (error) {
          writeError(res, error)
          return
        }
        const method = typeof body?.method === 'string' ? body.method : ''
        const editor = ctx.get('configEditor')
        try {
          switch (method) {
            case 'presets': {
              const rows = await scope.agentPresets.list()
              let defaultId = null
              try {
                const roster = await scope.agentPresets.remoteExportList?.()
                defaultId = roster?.presets?.find((preset) => preset.isDefault === true)?.id ?? null
              } catch {
                defaultId = null
              }
              const presets = []
              for (const row of rows) {
                let persona = null
                let editable = false
                if (editor !== undefined) {
                  const entry = findPresetEntry(editor, row.id)
                  const personaRow = findPersonaRow(entry?.config?.plugins)
                  if (personaRow !== undefined) {
                    editable = true
                    persona = {
                      prefix: typeof personaRow.config?.prefix === 'string' ? personaRow.config.prefix : '',
                      suffix: typeof personaRow.config?.suffix === 'string' ? personaRow.config.suffix : '',
                      complete: personaRow.config?.complete === true,
                      prefixSection: PREFIX_SECTION,
                    }
                  }
                }
                presets.push({
                  id: row.id,
                  name: row.name ?? row.id,
                  description: row.description ?? '',
                  isDefault: row.id === defaultId,
                  broken: row.broken ?? null,
                  persona,
                  editable,
                })
              }
              writeJson(res, 200, {
                ok: true,
                data: {
                  presets,
                  editorAvailable: editor !== undefined,
                  personaSection: PREFIX_SECTION,
                  suffixSection: SUFFIX_SECTION,
                },
              })
              return
            }

            case 'prompt': {
              const presetId = String(body?.presetId ?? '')
              if (presetId === '') throw Object.assign(new Error('presetId is required'), { code: 'bad-request' })
              const payload = await assemblePreset(scope, presetId, editor)
              writeJson(res, 200, { ok: true, data: { presetId, ...payload } })
              return
            }

            case 'diff': {
              const a = String(body?.a ?? '')
              const b = String(body?.b ?? '')
              if (a === '' || b === '') throw Object.assign(new Error('a and b are required'), { code: 'bad-request' })
              const left = await assemblePreset(scope, a, editor)
              const right = await assemblePreset(scope, b, editor)
              const byName = new Map()
              for (const section of left.sections) byName.set(section.name, { name: section.name, a: section.text })
              for (const section of right.sections) {
                const hit = byName.get(section.name)
                if (hit === undefined) byName.set(section.name, { name: section.name, b: section.text })
                else hit.b = section.text
              }
              const sections = [...byName.values()].map((row) => {
                if (row.a === undefined) return { ...row, status: 'only-b' }
                if (row.b === undefined) return { ...row, status: 'only-a' }
                if (row.a === row.b) return { ...row, status: 'same' }
                return { ...row, status: 'changed' }
              })
              const namesA = new Map(left.tools.map((tool) => [tool.name, tool.description]))
              const namesB = new Map(right.tools.map((tool) => [tool.name, tool.description]))
              const toolNames = new Set([...namesA.keys(), ...namesB.keys()])
              const tools = [...toolNames].sort().map((name) => {
                const inA = namesA.has(name)
                const inB = namesB.has(name)
                const status = inA && inB ? 'both' : inA ? 'only-a' : 'only-b'
                return { name, status, a: namesA.get(name) ?? '', b: namesB.get(name) ?? '' }
              })
              writeJson(res, 200, {
                ok: true,
                data: {
                  a, b,
                  sections,
                  tools,
                  counts: {
                    changed: sections.filter((row) => row.status === 'changed').length,
                    onlyA: sections.filter((row) => row.status === 'only-a').length,
                    onlyB: sections.filter((row) => row.status === 'only-b').length,
                    // `same` 必须一起下发：客户端不能只从「没有变化」的差集里推出来。
                    same: sections.filter((row) => row.status === 'same').length,
                    toolsOnlyA: tools.filter((tool) => tool.status === 'only-a').length,
                    toolsOnlyB: tools.filter((tool) => tool.status === 'only-b').length,
                  },
                },
              })
              return
            }

            case 'savePersona': {
              if (editor === undefined) {
                throw Object.assign(new Error('本 profile 没有 configEditor，无法写入；请改用 bundle 覆盖 preset 行'), { code: 'no-editor' })
              }
              const presetId = String(body?.presetId ?? '')
              const prefix = body?.prefix
              if (presetId === '' || typeof prefix !== 'string') {
                throw Object.assign(new Error('presetId 和 prefix 都必须提供'), { code: 'bad-request' })
              }
              const row = findPresetEntry(editor, presetId)
              if (row === undefined) throw Object.assign(new Error(`找不到 preset-${presetId} 这一行`), { code: 'no-entry' })
              if (findPersonaRow(row.config?.plugins) === undefined) {
                throw Object.assign(new Error('该预设没有 dsh-persona 行，提示词由组件自身提供，无法在这里编辑'), { code: 'no-persona' })
              }
              await editor.edit(row.entry, (current) => {
                // `edit()` receives the bare config object on this build; keep
                // the `{ root }` wrapper if a layer ever hands it back wrapped.
                const wrapped = current !== null && typeof current === 'object'
                  && current.root !== undefined && current.plugins === undefined
                const config = cloneConfig(wrapped ? current.root : current)
                const personaRow = findPersonaRow(config.plugins)
                if (personaRow === undefined) throw new Error('当前配置里没有 dsh-persona 行')
                personaRow.config = { ...(personaRow.config ?? {}), prefix }
                return wrapped ? { ...current, root: config } : config
              })
              writeJson(res, 200, { ok: true, data: { presetId, applied: true } })
              return
            }

            default:
              writeJson(res, 400, { ok: false, error: { code: 'unknown-method', message: `unknown method ${method}` } })
              return
          }
        } catch (error) {
          writeError(res, error)
        }
      },
    }), 'dsh-prompt-studio: api routes')
  })
}

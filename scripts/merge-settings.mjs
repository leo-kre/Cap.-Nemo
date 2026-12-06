#!/usr/bin/env node
// JSON-safe merge of ~/.claude/settings.json for scripts/install.sh (DRAFT.md 15.1/15.2).
// Keeps key order and every unrelated key; writes atomically (temp file + rename);
// refuses a file it cannot parse (exit 3) and leaves it untouched.
//
//   node merge-settings.mjs install   <settings.json> <install.json> [--force-defaults] [--disable a,b] [--scan yes|no] [--dry-run]
//   node merge-settings.mjs uninstall <settings.json> <install.json> [--dry-run]
//   node merge-settings.mjs check     <settings.json>
import { existsSync, readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export const ID = 'cap-nemo@cap-nemo'
export const DEFAULTS = { model: 'opusplan', defaultMode: 'plan' }
export const CONFLICTS = /^(ponytail|filetree|ctx-handoff|savvy-progress|blast-radius|reflect-mod|claude-reflect)@/

const [mode, settingsPath, recordPath, ...rest] = process.argv.slice(2)
const flag = name => rest.includes(name)
const value = name => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined)

function read(path) {
  if (!existsSync(path)) return {}
  const text = readFileSync(path, 'utf8').replace(/^﻿/, '')
  if (text.trim() === '') return {}
  try {
    const v = JSON.parse(text)
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object')
    return v
  } catch (error) {
    console.error(`refused: ${path} is not valid JSON (${error.message}); nothing changed`)
    process.exit(3)
  }
}

function write(path, data) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.cap-nemo.tmp`
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n')
  renameSync(tmp, path)
}

const lines = []
const say = (what, before, after) => lines.push(`${what}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
const keep = (what, current, note) => lines.push(`${what}: kept ${JSON.stringify(current)} (${note})`)

function install(s, record) {
  const out = structuredClone(s)
  out.enabledPlugins ??= {}
  if (out.enabledPlugins[ID] !== true) {
    say(`enabledPlugins["${ID}"]`, out.enabledPlugins[ID], true)
    out.enabledPlugins[ID] = true
  }
  const prepend = Array.isArray(out.prependPlugins) ? out.prependPlugins : []
  if (!prepend.includes(ID)) {
    say('prependPlugins', out.prependPlugins, [...prepend, ID])
    out.prependPlugins = [...prepend, ID]
  }
  record.previous ??= { model: s.model ?? null, defaultMode: s.permissions?.defaultMode ?? null }
  if (s.model === undefined || (flag('--force-defaults') && s.model !== DEFAULTS.model)) {
    say('model', s.model, DEFAULTS.model)
    out.model = DEFAULTS.model
  } else if (s.model !== DEFAULTS.model) keep('model', s.model, 'yours; --force-defaults sets opusplan')
  out.permissions ??= {}
  const dm = s.permissions?.defaultMode
  if (dm === undefined || (flag('--force-defaults') && dm !== DEFAULTS.defaultMode)) {
    say('permissions.defaultMode', dm, DEFAULTS.defaultMode)
    out.permissions.defaultMode = DEFAULTS.defaultMode
  } else if (dm !== DEFAULTS.defaultMode) keep('permissions.defaultMode', dm, 'yours; --force-defaults sets plan')
  if (Object.keys(out.permissions).length === 0) delete out.permissions
  for (const name of (value('--disable') ?? '').split(',').filter(Boolean)) {
    if (out.enabledPlugins[name] === true) {
      say(`enabledPlugins["${name}"]`, true, false)
      out.enabledPlugins[name] = false
      record.disabled = [...new Set([...(record.disabled ?? []), name])]
    }
  }
  const scan = value('--scan')
  if (scan === 'yes' || scan === 'no') {
    out.pluginConfigs ??= {}
    out.pluginConfigs[ID] ??= {}
    out.pluginConfigs[ID].options ??= {}
    if (out.pluginConfigs[ID].options.rules_scanOnFirstRun !== scan) {
      say(`pluginConfigs["${ID}"].options.rules_scanOnFirstRun`, out.pluginConfigs[ID].options.rules_scanOnFirstRun, scan)
      out.pluginConfigs[ID].options.rules_scanOnFirstRun = scan
    }
    record.scanAnswered = scan
  }
  record.set = { model: out.model, defaultMode: out.permissions?.defaultMode }
  return out
}

function uninstall(s, record) {
  const out = structuredClone(s)
  if (out.enabledPlugins && ID in out.enabledPlugins) {
    say(`enabledPlugins["${ID}"]`, out.enabledPlugins[ID], undefined)
    delete out.enabledPlugins[ID]
  }
  if (Array.isArray(out.prependPlugins) && out.prependPlugins.includes(ID)) {
    const next = out.prependPlugins.filter(x => x !== ID)
    say('prependPlugins', out.prependPlugins, next)
    if (next.length) out.prependPlugins = next
    else delete out.prependPlugins
  }
  const prev = record.previous ?? {}
  if (record.set?.model !== undefined && out.model === record.set.model && out.model !== (prev.model ?? undefined)) {
    say('model', out.model, prev.model ?? undefined)
    if (prev.model == null) delete out.model
    else out.model = prev.model
  }
  if (record.set?.defaultMode !== undefined && out.permissions?.defaultMode === record.set.defaultMode && record.set.defaultMode !== (prev.defaultMode ?? undefined)) {
    say('permissions.defaultMode', out.permissions.defaultMode, prev.defaultMode ?? undefined)
    if (prev.defaultMode == null) delete out.permissions.defaultMode
    else out.permissions.defaultMode = prev.defaultMode
    if (Object.keys(out.permissions).length === 0) delete out.permissions
  }
  if (out.pluginConfigs?.[ID]) {
    say(`pluginConfigs["${ID}"]`, '…', undefined)
    delete out.pluginConfigs[ID]
    if (Object.keys(out.pluginConfigs).length === 0) delete out.pluginConfigs
  }
  for (const name of record.disabled ?? []) {
    if (out.enabledPlugins?.[name] === false) {
      say(`enabledPlugins["${name}"]`, false, true)
      out.enabledPlugins[name] = true
    }
  }
  if (out.enabledPlugins && Object.keys(out.enabledPlugins).length === 0) delete out.enabledPlugins
  return out
}

const settings = read(settingsPath)
if (mode === 'check') {
  const problems = []
  if (settings.enabledPlugins?.[ID] !== true) problems.push(`enabledPlugins["${ID}"] is not true`)
  if (!(settings.prependPlugins ?? []).includes(ID)) problems.push('prependPlugins does not list cap-nemo@cap-nemo')
  const conflicts = Object.entries(settings.enabledPlugins ?? {}).filter(([k, v]) => v === true && CONFLICTS.test(k)).map(([k]) => k)
  if (conflicts.length) problems.push(`still enabled (doubles hooks): ${conflicts.join(', ')}`)
  console.log(`model: ${settings.model ?? '(unset)'}; permissions.defaultMode: ${settings.permissions?.defaultMode ?? '(unset)'}`)
  for (const p of problems) console.log(`problem: ${p}`)
  process.exit(problems.length ? 5 : 0)
}
if (mode === 'conflicts') {
  console.log(Object.entries(settings.enabledPlugins ?? {}).filter(([k, v]) => v === true && CONFLICTS.test(k)).map(([k]) => k).join(','))
  process.exit(0)
}
const record = existsSync(recordPath) ? JSON.parse(readFileSync(recordPath, 'utf8')) : {}
const next = mode === 'install' ? install(settings, record) : mode === 'uninstall' ? uninstall(settings, record) : null
if (next === null) {
  console.error('usage: merge-settings.mjs install|uninstall|check|conflicts <settings.json> [install.json] [flags]')
  process.exit(2)
}
if (lines.every(l => l.includes(': kept '))) console.log('no changes')
for (const l of lines) console.log(l)
if (!flag('--dry-run')) {
  if (lines.some(l => !l.includes(': kept '))) write(settingsPath, next)
  if (mode === 'install') write(recordPath, { ...record, installedAt: record.installedAt ?? new Date().toISOString() })
}

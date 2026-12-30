import type { Condition, Rule } from './conditions'
import { literal, parseCondition, renderCondition, scalar } from './conditions'

const disabledMarker = '# '
const commentPrefix = /^#+[ \t]*(?:daed:off[ \t]+)?/
export const actions = ['direct', 'block'] as const

// must_rules is a control action, not a group called "rules".
export function destination(target: string, fallback = false) {
  const special = !fallback && target === 'must_rules'
  const must = !special && target.startsWith('must_') && target.length > 5
  return { name: must ? target.slice(5) : target, must, special }
}

export function isAction(name: string): name is (typeof actions)[number] {
  return (actions as readonly string[]).includes(name)
}

export interface Row {
  raw: string
  eol: string
  line: number
  rule?: Rule
  disabled?: boolean
  prefix?: string
  // Source spans allow changing just the destination or just the expression.
  body?: string
  originalTarget?: string
  tail?: string
  block?: number
  note?: string
  fallback?: boolean
  unfinished?: boolean
}

const indentPattern = /^\s*/
const fallbackPattern = /^fallback\s*:\s*/
const dangling = /(?:&&|->|!|:)$/
const continued = /^(?:&&|->|\()/
const lineBreak = /\r?\n/g

function readRule(row: Row, code: string) {
  const fallback = fallbackPattern.exec(code)
  const arrow = code.indexOf('->')
  if (!fallback && arrow < 0) return
  const body = fallback?.[0] ?? code.slice(0, arrow + 2).trimEnd()
  const right = code.slice(body.length)
  const target = scalar(right.trim())
  if (!target) return
  const conditions: Condition[] = []
  if (!fallback) {
    for (const part of code.slice(0, arrow).split('&&')) {
      const condition = parseCondition(part)
      if (!condition) return
      conditions.push(condition)
    }
  }
  row.rule = { conditions, target }
  row.originalTarget = right.trim()
  row.body = body + right.match(indentPattern)![0]
  row.tail = code.slice(code.trimEnd().length)
}

// A newline isn't a statement boundary inside a literal, call, block or
// continued expression. Never expose individual fragments as editable rules.
export function parseDocument(text: string) {
  const rows: Row[] = []
  let start = 0
  for (const match of text.matchAll(lineBreak)) {
    rows.push({ raw: text.slice(start, match.index), eol: match[0], line: rows.length + 1 })
    start = match.index + match[0].length
  }
  if (start < text.length) rows.push({ raw: text.slice(start), eol: '', line: rows.length + 1 })
  let depth = 0
  let quote = ''
  let pending = false
  let previous: Row | undefined
  for (const row of rows) {
    const trimmed = row.raw.trimStart()
    const inside = !!quote || depth > 0
    const prefix = !inside && !pending ? commentPrefix.exec(trimmed)?.[0] : undefined
    const source = prefix ? trimmed.slice(prefix.length) : trimmed
    if (!inside && (!source || (!prefix && source.startsWith('#')))) {
      row.note = trimmed
      continue
    }
    row.disabled = !!prefix
    let i = 0
    for (; i < source.length; i++) {
      const c = source[i]
      if (quote) {
        if (quote === '"' && c === '\\') i++
        else if (c === quote) quote = ''
      } else if (c === '#') break
      else if (c === '"' || c === "'") quote = c
      else if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) depth = Math.max(0, depth - 1)
    }
    const code = source.slice(0, i)
    const continuation = continued.test(code)
    if (!row.disabled && continuation && previous) previous.rule = undefined
    row.fallback = !inside && !row.disabled && !pending && fallbackPattern.test(code)
    if (!inside && !quote && !depth && !pending && !continuation) {
      readRule(row, code)
      if (row.rule) row.tail += source.slice(i)
    }
    if (row.disabled) {
      // Even a malformed disabled line is just a comment in the DSL.
      depth = 0
      quote = ''
      if (!row.rule || !row.rule.conditions.length) {
        row.rule = undefined
        row.disabled = false
        row.note = trimmed
      } else {
        row.prefix = prefix
      }
    } else {
      pending = dangling.test(code.trimEnd())
      previous = row
    }
  }
  // Appending inside an unterminated literal or condition changes its meaning.
  const last = rows.at(-1)
  if (last && (quote || depth || pending)) last.unfinished = true
  let block = 0
  for (const row of rows) {
    if (row.rule?.conditions.length) row.block = block
    else if (row.note === undefined) block++
  }
  return rows
}

export function writeRule(rule: Rule, row?: Row) {
  const indent = row?.raw.match(indentPattern)?.[0] ?? ''
  const old = row?.rule
  const same =
    old &&
    old.conditions.length === rule.conditions.length &&
    old.conditions.every((c, i) => renderCondition(c) === renderCondition(rule.conditions[i]))
  const expression = rule.conditions.length ? `${rule.conditions.map(renderCondition).join(' && ')} -> ` : 'fallback: '
  const body = same ? row.body : expression
  const target = old?.target === rule.target ? row?.originalTarget : literal(rule.target)
  return indent + (row?.disabled ? (row.prefix ?? disabledMarker) : '') + body + target + (row?.tail ?? '')
}

export type Change =
  | { type: 'add'; rule: Rule }
  | { type: 'edit'; row: Row; rule: Rule }
  | { type: 'toggle' | 'copy' | 'remove'; row: Row }
  | { type: 'move'; row: Row; to: Row }

export function changeDocument(rows: Row[], change: Change) {
  const next = rows.map((r) => ({ ...r }))
  const eol = rows.find((r) => r.eol)?.eol || '\n'
  function insert(index: number, raw: string) {
    if (index === next.length && index > 0 && !next[index - 1].eol) next[index - 1].eol = eol
    next.splice(index, 0, { raw, line: 0, eol: index === next.length && !rows.at(-1)?.eol ? '' : eol })
  }
  if (change.type === 'add') {
    const fallback = rows.findIndex((r) => r.fallback)
    if (fallback < 0 && rows.at(-1)?.unfinished) throw new Error('Unfinished routing expression')
    if (!change.rule.conditions.length && fallback >= 0) throw new Error('Duplicate fallback')
    insert(fallback < 0 ? rows.length : fallback, writeRule(change.rule))
  } else {
    const { row } = change
    const index = rows.indexOf(row)
    if (index < 0 || !row.rule) throw new Error('Unknown routing row')
    const current = next[index]
    if (change.type === 'edit') current.raw = writeRule(change.rule, row)
    else if (row.block !== undefined) {
      const indent = row.raw.match(indentPattern)![0]
      switch (change.type) {
        case 'copy':
          insert(index + 1, row.raw)
          break
        case 'remove': {
          const note = row.tail?.trimStart()
          if (note) current.raw = indent + note
          else next.splice(index, 1)
          break
        }
        case 'toggle':
          current.raw =
            indent +
            (row.disabled ? row.raw.trimStart().slice(row.prefix?.length) : disabledMarker + row.raw.trimStart())
          break
        case 'move': {
          if (change.to.block !== row.block || !rows.includes(change.to)) break
          const slots = rows.filter((r) => r.block === row.block)
          const values = slots.map((r) => r.raw)
          values.splice(slots.indexOf(change.to), 0, ...values.splice(slots.indexOf(row), 1))
          slots.forEach((r, i) => {
            next[r.line - 1].raw = values[i]
          })
          break
        }
      }
    }
  }
  return next.map((r) => r.raw + r.eol).join('')
}

export function conflicts(rows: Row[]) {
  const matches = new Map<string, number>()
  const duplicates = new Map<number, number>()
  for (const row of rows) {
    if (row.disabled || (!row.rule && !row.fallback)) continue
    const key = row.rule?.conditions.map(renderCondition).join(' && ') ?? ''
    const earlier = matches.get(key)
    if (earlier) duplicates.set(row.line, earlier)
    else matches.set(key, row.line)
  }
  return duplicates
}

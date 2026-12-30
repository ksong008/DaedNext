import type { DomainTTL } from './domainTTL'
import type { DNSConfig, DNSPreservedLines, ResolverGroup, RoutingRule, Upstream } from './types'
import { validDomain, validSeconds } from './domainTTL'
import { ecsBlock, parseECS, parseRoute, requestTarget } from './ecs'
import { parseResolverGroup, resolverExpression } from './resolvers'

const NAMED_ENTRY_RE = /([\w.-]+):\s*(?:'([^']*)'|"([^"]*)"|([^\s'"]+))(?:\s+|$)/gy
const OUTER_COMMENT_RE = /#[^\n]*/g
const WORD_CHARACTER_RE = /[\w.-]/
const WHITESPACE_CHARACTER_RE = /\s/
const MAX_DNS_CACHE_SECONDS = 0xFFFFFFFF
const DIRECTIVE_TOKEN_RE = /#[^\n]*|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[{}:]|[^\s{}:'"#]+/g
const DECIMAL_SECONDS_RE = /^\d+$/
const QUOTED_VALUE_RE = /^(["'])(.*)\1$/
const LEADING_PLUS_RE = /^\+/
const BASE_ZERO_INTEGER_RE = /^(?:0x[0-9a-f]+|0o[0-7]+|0b[01]+|0[0-7]*|[1-9]\d*)$/i
const LEGACY_OCTAL_RE = /^0[0-7]+$/

const generateId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

interface ExtractedBlock {
  inner: string
  full: string
}

interface SplitLine {
  code: string
  comment?: string
}

function findBlockStart(source: string, blockName: string): { blockStart: number; innerStart: number } | undefined {
  let quote: "'" | '"' | null = null
  let escaped = false
  let comment = false
  let depth = 0

  for (let index = 0; index < source.length; index++) {
    const character = source[index]
    if (comment) {
      if (character === '\n') comment = false
      continue
    }
    if (quote) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === quote) {
        quote = null
      }
      continue
    }
    if (character === '#') {
      comment = true
      continue
    }
    if (character === "'" || character === '"') {
      quote = character
      continue
    }
    if (character === '{') depth++
    if (character === '}') depth--
    if (depth !== 0 || !source.startsWith(blockName, index)) continue

    const previousCharacter = index > 0 ? source[index - 1] : ''
    const afterNameIndex = index + blockName.length
    const nextCharacter = source[afterNameIndex] ?? ''
    if ((previousCharacter && WORD_CHARACTER_RE.test(previousCharacter)) || WORD_CHARACTER_RE.test(nextCharacter)) {
      continue
    }

    let braceIndex = afterNameIndex
    while (WHITESPACE_CHARACTER_RE.test(source[braceIndex] ?? '')) braceIndex++
    if (source[braceIndex] === '{') {
      return { blockStart: index, innerStart: braceIndex + 1 }
    }
  }
}

function extractBlock(source: string, blockName: string): ExtractedBlock | undefined {
  const start = findBlockStart(source, blockName)
  if (!start) return

  const startIndex = start.innerStart
  let depth = 1
  let quote: "'" | '"' | null = null
  let escaped = false
  let comment = false
  let index = startIndex

  for (; index < source.length; index++) {
    const character = source[index]

    if (comment) {
      if (character === '\n') comment = false
      continue
    }

    if (quote) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === quote) {
        quote = null
      }
      continue
    }

    if (character === '#') {
      comment = true
    } else if (character === "'" || character === '"') {
      quote = character
    } else if (character === '{') {
      depth++
    } else if (character === '}') {
      depth--
      if (depth === 0) break
    }
  }

  if (depth !== 0) {
    throw new Error(`Unclosed ${blockName} block`)
  }

  return {
    inner: source.slice(startIndex, index).trim(),
    full: source.slice(start.blockStart, index + 1),
  }
}

function splitInlineComment(line: string): SplitLine {
  let quote: "'" | '"' | null = null
  let escaped = false

  for (let index = 0; index < line.length; index++) {
    const character = line[index]
    if (quote) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === quote) {
        quote = null
      }
      continue
    }

    if (character === "'" || character === '"') {
      quote = character
    } else if (character === '#') {
      return {
        code: line.slice(0, index).trim(),
        comment: line.slice(index).trim(),
      }
    }
  }

  return { code: line.trim() }
}

function collectPreservedLines(source: string): string[] {
  return source
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

function parseNamedBlock(
  source: string,
  preserved: string[],
  add: (name: string, value: string, raw: string) => void,
): void {
  for (const line of source.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue

    const { code, comment } = splitInlineComment(trimmed)
    if (!code) {
      if (comment) preserved.push(comment)
      continue
    }

    const entries = [...code.matchAll(NAMED_ENTRY_RE)]
    const last = entries.at(-1)
    if (!last || last.index + last[0].length !== code.length) {
      preserved.push(trimmed)
      continue
    }
    for (const entry of entries) {
      add(entry[1], entry[2] ?? entry[3] ?? entry[4], entry[0].trim())
    }
    if (comment) preserved.push(comment)
  }
}

function parseRoutingBlock(source: string, rules: RoutingRule[], preserved: string[]): void {
  for (const line of source.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue

    const { code, comment } = splitInlineComment(trimmed)
    if (!code) {
      if (comment) preserved.push(comment)
      continue
    }

    const colonIndex = code.indexOf(':')
    const fallbackTarget =
      colonIndex >= 0 && code.slice(0, colonIndex).trim() === 'fallback' ? code.slice(colonIndex + 1).trim() : ''
    if (fallbackTarget) {
      rules.push({ id: generateId(), matcher: 'fallback', target: fallbackTarget })
      if (comment) preserved.push(comment)
      continue
    }

    const arrowIndex = code.indexOf('->')
    const matcher = arrowIndex >= 0 ? code.slice(0, arrowIndex).trim() : ''
    const target = arrowIndex >= 0 ? code.slice(arrowIndex + 2).trim() : ''
    if (matcher && target && !code.slice(arrowIndex + 2).includes('->')) {
      rules.push({ id: generateId(), matcher, target })
      if (comment) preserved.push(comment)
      continue
    }

    preserved.push(trimmed)
  }
}

function appendPreservedLines(lines: readonly string[], indentation: string): string {
  return lines.map((line) => `${indentation}${line.trim()}\n`).join('')
}

export function parseCacheDurationInput(value: string): number | undefined | null {
  if (value === '') return undefined
  if (!DECIMAL_SECONDS_RE.test(value)) return null
  const seconds = Number(value)
  return seconds <= MAX_DNS_CACHE_SECONDS ? seconds : null
}

function parseCacheDurationDirective(setting: string, value: string): number {
  const raw = value.replace(QUOTED_VALUE_RE, '$2').replace(LEADING_PLUS_RE, '')
  if (BASE_ZERO_INTEGER_RE.test(raw)) {
    const seconds = LEGACY_OCTAL_RE.test(raw) ? Number.parseInt(raw, 8) : Number(raw)
    if (seconds <= MAX_DNS_CACHE_SECONDS) return seconds
  }

  throw new Error(`${setting} must be a whole number of seconds between 0 and ${MAX_DNS_CACHE_SECONDS}`)
}

type DNSRemainder = Pick<
  DNSConfig,
  'ipPreference' | 'bootstrap' | 'cacheSize' | 'cacheTtl' | 'staleRetention' | 'others'
>

export function validCacheSize(raw: string) {
  return DECIMAL_SECONDS_RE.test(raw) && (Number(raw) === 0 || (Number(raw) >= 256 && Number(raw) <= 262144))
}

export class InvalidCacheSize extends Error {}

export class InvalidBootstrapDirective extends Error {
  constructor(readonly reason: 'bootstrapInvalid' | 'bootstrapQuoteIPv6') {
    super(
      reason === 'bootstrapQuoteIPv6' ? 'Quote the IPv6 address and port together' : 'Expected one bootstrap address',
    )
  }
}

export function directiveTokens(source: string) {
  return [...source.matchAll(DIRECTIVE_TOKEN_RE)].filter(([token]) => !token.startsWith('#'))
}

function parseDNSRemainder(source: string): DNSRemainder {
  const tokens = directiveTokens(source)
  const parsed: DNSRemainder = { others: '' }
  let depth = 0
  let keptFrom = 0

  for (let index = 0; index < tokens.length; index++) {
    const [token] = tokens[index]
    if (token === '{') depth++
    if (token === '}') depth--
    if (
      depth !== 0 ||
      (token !== 'cache_size' &&
        token !== 'cache_ttl' &&
        token !== 'stale_retention' &&
        token !== 'bootstrap' &&
        token !== 'ipversion_prefer')
    )
      continue

    if (tokens[index + 1]?.[0] !== ':') continue
    const start = tokens[index].index
    index += 2
    const value = tokens[index]
    if (token === 'cache_size') {
      const raw = value?.[0].replace(QUOTED_VALUE_RE, '$2')
      if (parsed.cacheSize !== undefined || !raw || !validCacheSize(raw))
        throw new InvalidCacheSize('Expected a single cache_size of 0 or 256–262144')
      parsed.cacheSize = Number(raw)
    } else if (token === 'ipversion_prefer') {
      const raw = value?.[0].replace(QUOTED_VALUE_RE, '$2')
      if (parsed.ipPreference !== undefined || (raw !== '0' && raw !== '4' && raw !== '6'))
        throw new Error('Invalid ipversion_prefer')
      parsed.ipPreference = raw
    } else if (token === 'bootstrap') {
      if (!value || parsed.bootstrap !== undefined) {
        throw new InvalidBootstrapDirective('bootstrapInvalid')
      }
      // An unquoted address includes the port separator and possibly IPv6 colons.
      while (tokens[index + 1]?.index === tokens[index].index + tokens[index][0].length) index++
      const raw = source.slice(value.index, tokens[index].index + tokens[index][0].length)
      // In the DAE grammar an unquoted '[' starts an annotation.
      if (raw.startsWith('[')) throw new InvalidBootstrapDirective('bootstrapQuoteIPv6')
      parsed.bootstrap = raw.replace(QUOTED_VALUE_RE, '$2')
    } else {
      if (!value) throw new Error(`${token} is missing its duration`)
      const setting = token === 'cache_ttl' ? 'cacheTtl' : 'staleRetention'
      parsed[setting] = parseCacheDurationDirective(token, value[0])
    }
    parsed.others += source.slice(keptFrom, start)
    keptFrom = tokens[index].index + tokens[index][0].length
  }

  parsed.others = (parsed.others + source.slice(keptFrom)).trim()
  return parsed
}

function parseFixedTTL(source: string) {
  const start = findBlockStart(source, 'fixed_domain_ttl')
  const block = extractBlock(source, 'fixed_domain_ttl')
  if (!start || !block) return { source }
  const rest = source.slice(0, start.blockStart) + source.slice(start.blockStart + block.full.length)
  const rows: DomainTTL[] = []
  const comments: string[] = []
  // Never partially consume a block: leave unfamiliar syntax intact in advanced mode.
  if (findBlockStart(rest, 'fixed_domain_ttl')) return { source, rawDomainTTLs: true }
  for (const line of block.inner.split('\n')) {
    const { code, comment } = splitInlineComment(line)
    if (comment) comments.push(comment)
    const tokens = directiveTokens(code)
    for (let i = 0; i < tokens.length; i += 3) {
      const domain = tokens[i][0]
      const seconds = tokens[i + 2]?.[0].replace(QUOTED_VALUE_RE, '$2')
      if (!validDomain(domain) || tokens[i + 1]?.[0] !== ':' || !seconds || !validSeconds(seconds))
        return { source, rawDomainTTLs: true }
      rows.push({ domain, seconds, id: generateId() })
    }
  }
  return { source: rest, domainTTLs: rows, domainTTLComments: comments }
}

export function parseDNSConfig(config: string): DNSConfig {
  const upstreams: Upstream[] = []
  const resolvers: ResolverGroup[] = []
  const requestRules: RoutingRule[] = []
  const responseRules: RoutingRule[] = []
  const preserved: DNSPreservedLines = {
    upstream: [],
    resolver: [],
    routing: [],
    request: [],
    response: [],
  }

  let content = config.trim()
  let wrappedInDNSBlock = false
  let others = content
  const outerDNSBlock = extractBlock(content, 'dns')
  const outside = outerDNSBlock ? content.replace(outerDNSBlock.full, '') : ''
  if (outerDNSBlock && !outside.replace(OUTER_COMMENT_RE, '').trim()) {
    content = outerDNSBlock.inner
    others = outside.trim() ? `${outside.trim()}\n${content}` : content
    wrappedInDNSBlock = true
  }

  const upstreamBlock = extractBlock(content, 'upstream')
  if (upstreamBlock) {
    parseNamedBlock(upstreamBlock.inner, preserved.upstream, (name, link) => {
      upstreams.push({ id: generateId(), name, link })
    })
    others = others.replace(upstreamBlock.full, '')
  }

  const ecs = extractBlock(others, 'ecs')
  let settings: DNSConfig['ecs']
  if (ecs) {
    const start = findBlockStart(others, 'ecs')!.blockStart
    others = others.slice(0, start) + others.slice(start + ecs.full.length)
    if (extractBlock(others, 'ecs')) throw new Error('Duplicate ECS block')
    const entries = new Map<string, string>()
    const comments: string[] = []
    parseNamedBlock(ecs.inner, comments, (key, value) => {
      if (entries.has(key)) throw new Error('Duplicate ECS field')
      entries.set(key, value)
    })
    settings = parseECS(entries, comments, upstreams)
  }

  const resolverBlock = extractBlock(content, 'resolver')
  if (resolverBlock) {
    parseNamedBlock(resolverBlock.inner, preserved.resolver, (name, value, raw) => {
      const group = parseResolverGroup(value)
      if (group) resolvers.push({ id: generateId(), name, ...group })
      else preserved.resolver.push(raw)
    })
    others = others.replace(resolverBlock.full, '')
  }

  const routingBlock = extractBlock(content, 'routing')
  if (routingBlock) {
    let routingRemainder = routingBlock.inner
    const requestBlock = extractBlock(routingBlock.inner, 'request')
    const responseBlock = extractBlock(routingBlock.inner, 'response')

    if (requestBlock) {
      parseRoutingBlock(requestBlock.inner, requestRules, preserved.request)
      for (const rule of requestRules) Object.assign(rule, parseRoute(rule.target))
      routingRemainder = routingRemainder.replace(requestBlock.full, '')
    }
    if (responseBlock) {
      parseRoutingBlock(responseBlock.inner, responseRules, preserved.response)
      routingRemainder = routingRemainder.replace(responseBlock.full, '')
    }

    preserved.routing = collectPreservedLines(routingRemainder)
    others = others.replace(routingBlock.full, '')
  }

  const { source, ...fixed } = parseFixedTTL(others)
  return {
    ...fixed,
    upstreams,
    resolvers,
    requestRules,
    responseRules,
    ...parseDNSRemainder(source),
    ...(settings ? { ecs: settings } : {}),
    wrappedInDNSBlock,
    preserved,
  }
}

export function generateDNSConfig(config: DNSConfig): string {
  let result = ''
  const preserved = config.preserved

  if (config.bootstrap?.trim()) {
    result += `bootstrap: '${config.bootstrap.trim()}'\n`
  }
  if (config.cacheSize !== undefined) result += `cache_size: ${config.cacheSize}\n`
  if (config.cacheTtl !== undefined) {
    result += `cache_ttl: ${config.cacheTtl}\n`
  }
  if (config.staleRetention !== undefined) {
    result += `stale_retention: ${config.staleRetention}\n`
  }
  if (config.ipPreference !== undefined) result += `ipversion_prefer: ${config.ipPreference}\n`
  if (result) result += '\n'

  if (config.others) {
    result += `${config.others.trim()}\n\n`
  }

  if (config.domainTTLs?.length || config.domainTTLComments?.length) {
    result += 'fixed_domain_ttl {\n'
    result += appendPreservedLines(config.domainTTLComments ?? [], '  ')
    for (const row of config.domainTTLs ?? []) result += `  ${row.domain}: ${row.seconds}\n`
    result += '}\n\n'
  }

  if (config.upstreams.length > 0 || preserved.upstream.length > 0) {
    result += 'upstream {\n'
    result += appendPreservedLines(preserved.upstream, '  ')
    for (const upstream of config.upstreams) {
      result += `  ${upstream.name}: '${upstream.link}'\n`
    }
    result += '}\n\n'
  }

  result += ecsBlock(config)
  if (config.resolvers.length || preserved.resolver.length) {
    result += 'resolver {\n'
    result += appendPreservedLines(preserved.resolver, '  ')
    for (const group of config.resolvers) {
      result += `  ${group.name}: '${resolverExpression(group)}'\n`
    }
    result += '}\n\n'
  }

  const hasRequestBlock = config.requestRules.length > 0 || preserved.request.length > 0
  const hasResponseBlock = config.responseRules.length > 0 || preserved.response.length > 0
  if (hasRequestBlock || hasResponseBlock || preserved.routing.length > 0) {
    result += 'routing {\n'
    result += appendPreservedLines(preserved.routing, '  ')

    if (hasRequestBlock) {
      result += '  request {\n'
      result += appendPreservedLines(preserved.request, '    ')
      for (const item of config.requestRules) {
        const rule = { ...item, target: requestTarget(item) }
        result +=
          rule.matcher === 'fallback' ? `    fallback: ${rule.target}\n` : `    ${rule.matcher} -> ${rule.target}\n`
      }
      result += '  }\n'
    }

    if (hasResponseBlock) {
      result += '  response {\n'
      result += appendPreservedLines(preserved.response, '    ')
      for (const rule of config.responseRules) {
        result +=
          rule.matcher === 'fallback' ? `    fallback: ${rule.target}\n` : `    ${rule.matcher} -> ${rule.target}\n`
      }
      result += '  }\n'
    }

    result += '}\n'
  }

  const generated = result.trimEnd()
  return config.wrappedInDNSBlock ? `dns {\n${generated}\n}` : generated
}

import type { DNSConfig, ResolverGroup, RoutingRule, Upstream } from './types'

const GROUP = /^(parallel|staggered|ordered)\(([^()]*)\)$/
const NAME = /^[\w.-]+$/
const RESERVED = new Set(['asis', 'reject', 'parallel', 'staggered', 'ordered'])
const NAMED_LINE = /^([\w.-]+)\s*:/
// Match whole source clauses. An upstream(...) inside a quoted qname pattern is data.
const SOURCE = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\bupstream\s*\(([^()]*)\)/g
const TOKEN = /[\w.-]+/g
const ALIAS = /^([\w.-]+)\s*:\s*['"]?([\w.-]+)['"]?$/

export function parseResolverGroup(value: string): Pick<ResolverGroup, 'strategy' | 'members'> | undefined {
  const match = GROUP.exec(value.trim())
  if (!match) return
  const strategy = match[1]
  if (strategy !== 'parallel' && strategy !== 'staggered' && strategy !== 'ordered') return
  const members = match[2] ? match[2].split(',').map((name) => name.trim()) : []
  return { strategy, members }
}

export function resolverExpression(group: Pick<ResolverGroup, 'strategy' | 'members'>) {
  return `${group.strategy}(${group.members.join(',')})`
}

export function aliasNames(config: DNSConfig) {
  return config.preserved.resolver.flatMap((line) => NAMED_LINE.exec(line)?.[1] ?? [])
}

export function resolverIssue(config: DNSConfig, group: ResolverGroup) {
  const { name, members } = group
  if (!NAME.test(name) || RESERVED.has(name) || (name === 'accept' && group.referenceName)) return 'resolverInvalidName'
  if (
    config.upstreams.some((item) => item.name === name) ||
    config.resolvers.some((item) => item.id !== group.id && item.name === name) ||
    aliasNames(config).includes(name)
  )
    return 'resolverDuplicateName'
  if (members.length < 2) return 'resolverTooFew'
  const endpoints = new Set<string>()
  const aliases = new Map<string, string>()
  for (const line of config.preserved.resolver) {
    const match = ALIAS.exec(line)
    if (match) aliases.set(match[1], match[2])
  }
  // Mirror the core's alias depth and strategy rules without flattening the stored group.
  const path = new Set([name])
  function visit(member: string): 'resolverMissing' | 'resolverInvalidNested' | 'resolverDuplicateMember' | undefined {
    const upstream = config.upstreams.find((item) => item.name === member)
    if (upstream) {
      const endpoint = upstream.link.trim() || member
      if (endpoints.has(endpoint)) return 'resolverDuplicateMember'
      endpoints.add(endpoint)
      return
    }
    if (path.size >= 16 || path.has(member)) return 'resolverInvalidNested'
    const nested = config.resolvers.find((item) => item.name === member)
    const alias = aliases.get(member)
    if (!nested && !alias) return 'resolverMissing'
    if (nested && nested.strategy !== group.strategy) return 'resolverInvalidNested'
    path.add(member)
    const error = nested ? check(nested.members) : visit(alias!)
    path.delete(member)
    return error
  }
  function check(names: string[]): ReturnType<typeof visit> {
    for (const item of names) {
      const error = visit(item)
      if (error) return error
    }
  }
  return check(members)
}

function mapRule(rule: RoutingRule, rename: (name: string) => string, response: boolean) {
  const inline = parseResolverGroup(rule.target)
  const target = inline
    ? rule.target.replace(TOKEN, (token, offset) => (offset === 0 ? token : rename(token)))
    : response && rule.target === 'accept'
      ? rule.target
      : rename(rule.target)
  const matcher = response
    ? rule.matcher.replace(SOURCE, (all, args?: string) =>
        args ? `${all.slice(0, all.indexOf('(') + 1) + args.replace(TOKEN, rename)})` : all,
      )
    : rule.matcher
  return { ...rule, target, matcher }
}

// Never rewrite unknown directives, quoted values or comments. Keep references
// stable while a name is temporarily empty or collides during editing.
export function changeDnsNames(
  config: DNSConfig,
  changes: { upstreams: Upstream[] } | { resolvers: ResolverGroup[] },
): DNSConfig {
  const next = { ...config, ...changes }
  const previous = 'upstreams' in changes ? config.upstreams : config.resolvers
  const items = 'upstreams' in changes ? changes.upstreams : changes.resolvers
  const names = new Map(previous.map((item) => [item.id, item]))
  const renamed = items.find((item) => names.has(item.id) && names.get(item.id)?.name !== item.name)
  if (!renamed) return next
  const old = names.get(renamed.id)
  const from = old?.referenceName ?? old?.name
  const to = renamed.name
  const all = [...next.upstreams, ...next.resolvers]
  if (!from || RESERVED.has(from) || (!old?.referenceName && aliasNames(config).includes(from))) return next
  if (
    !old?.referenceName &&
    [...config.upstreams, ...config.resolvers].some((item) => item.id !== renamed.id && item.name === from)
  )
    return next
  const valid =
    NAME.test(to) &&
    !RESERVED.has(to) &&
    to !== 'accept' &&
    !all.some((item) => item.id !== renamed.id && item.name === to) &&
    !aliasNames(next).includes(to)
  const rename = (name: string) => (valid && name === from ? to : name)
  const track = <T extends Upstream | ResolverGroup>(item: T) =>
    item.id === renamed.id ? { ...item, referenceName: valid ? undefined : from } : item
  return {
    ...next,
    upstreams: next.upstreams.map(track),
    preserved: {
      ...next.preserved,
      resolver: next.preserved.resolver.map((line) => {
        const match = ALIAS.exec(line)
        return valid && match?.[2] === from ? `${match[1]}: '${to}'` : line
      }),
    },
    resolvers: next.resolvers.map((item) => ({ ...track(item), members: item.members.map(rename) })),
    requestRules: next.requestRules.map((rule) => mapRule(rule, rename, false)),
    responseRules: next.responseRules.map((rule) => mapRule(rule, rename, true)),
  }
}

export function resolverInUse(config: DNSConfig, group: ResolverGroup) {
  const name = group.referenceName ?? group.name
  if (!name) return false
  const used = (rule: RoutingRule) =>
    Boolean(parseResolverGroup(rule.target)?.members.includes(name)) ||
    Array.from(rule.matcher.matchAll(SOURCE)).some((match) => match[1]?.match(TOKEN)?.includes(name))
  return (
    config.preserved.resolver.some((line) => ALIAS.exec(line)?.[2] === name) ||
    config.requestRules.some((r) => r.target === name || used(r)) ||
    config.responseRules.some((r) => (name !== 'accept' && r.target === name) || used(r)) ||
    config.resolvers.some((r) => r.id !== group.id && r.members.includes(name))
  )
}

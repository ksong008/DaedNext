import type { DAEBundleGroupSubscription, NameCondition } from '~/apis/types'

// Demo data only. Production previews always use the daemon's Rust regex engine.
interface Node {
  name: string
  protocol: string
}
type Predicate = (node: Node) => boolean

const unsupportedPattern = /\(\?(?:[=!]|<[=!])|\\[1-9]/

function pattern(source: string): Predicate {
  if (typeof source !== 'string' || !source.trim() || new TextEncoder().encode(source).length > 1024)
    throw new Error('Invalid name regex')
  if (unsupportedPattern.test(source)) throw new Error('Unsupported look-around or backreference')
  const regex = new RegExp(source.replaceAll('(?i)', ''), source.includes('(?i)') ? 'iu' : 'u')
  return (node) => regex.test(node.name)
}

export function mockFilter(binding: Pick<DAEBundleGroupSubscription, 'nameFilter' | 'nameFilterRegex'>) {
  const rule = binding.nameFilter
  if (rule && (rule.version !== 1 || binding.nameFilterRegex)) throw new Error('Invalid name filter version or fields')
  const include = rule?.include ?? binding.nameFilterRegex
  const tests: Predicate[] = []
  if (include != null && include !== '') tests.push(pattern(include))
  const exclude = rule?.exclude ? pattern(rule.exclude) : undefined
  const protocols = rule?.protocols?.map((p) => p.toLowerCase())
  if (protocols?.length) tests.push((node) => protocols.includes(node.protocol.toLowerCase()))
  let leaves = Number(!!include) + Number(!!exclude)
  function compile(expr: NameCondition, depth: number): Predicate {
    if (depth > 4 || Object.keys(expr).length !== 1) throw new Error('Invalid condition or depth')
    if ('not' in expr) {
      const test = compile(expr.not, depth + 1)
      return (node) => !test(node)
    }
    if ('any' in expr || 'all' in expr) {
      const items = 'any' in expr ? expr.any : expr.all
      if (!items.length) throw new Error('Empty condition')
      const children = items.map((item) => compile(item, depth + 1))
      return 'any' in expr
        ? (node) => children.some((test) => test(node))
        : (node) => children.every((test) => test(node))
    }
    if (++leaves > 16) throw new Error('Too many conditions')
    if ('protocol' in expr) return (node) => node.protocol.toLowerCase() === expr.protocol.toLowerCase()
    return pattern(expr.nameRegex)
  }
  if (rule?.condition) tests.push(compile(rule.condition, 1))
  return (node: Node) => {
    if (!tests.every((test) => test(node))) return 'miss'
    return exclude?.(node) ? 'excluded' : 'keep'
  }
}

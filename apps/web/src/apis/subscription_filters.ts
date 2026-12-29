import type { DAEBundleGroupSubscription, GroupSubscriptionResource, PoolFilter, SubscriptionNameFilter } from './types'

export const noticePattern = '(?i)(?:过期|到期|剩余|流量|维护|官网|网址|重置|套餐|订阅|通知)'
export const premiumPattern =
  '(?i)(?:^|[^a-z0-9.])(?:[2-9][0-9]*(?:\\.[0-9]+)?|1[0-9]+(?:\\.[0-9]+)?|1\\.0*[1-9][0-9]*)\\s*[x×倍](?:[^a-z0-9]|$)'
export interface FilterDraft {
  include: string
  exclude: string
  protocols: string[]
  condition: string
}
export function filterDraft(rule?: Pick<GroupSubscriptionResource, 'nameFilterRegex' | 'nameFilter'>): FilterDraft {
  return {
    include: rule?.nameFilter?.include ?? rule?.nameFilterRegex ?? '',
    exclude: rule?.nameFilter?.exclude ?? '',
    protocols: rule?.nameFilter?.protocols ?? [],
    condition: rule?.nameFilter?.condition ? JSON.stringify(rule.nameFilter.condition, null, 2) : '',
  }
}

export function draftBindings(ids: string[], drafts: Record<string, FilterDraft>): DAEBundleGroupSubscription[] | null {
  try {
    return ids.map((id) => {
      const draft = drafts[id] ?? filterDraft()
      const include = draft.include.trim()
      const exclude = draft.exclude.trim()
      const raw = draft.condition.trim()
      if (!exclude && !raw && !draft.protocols.length)
        return { subscriptionId: Number(id), nameFilterRegex: include || null }
      const nameFilter: SubscriptionNameFilter = { version: 1 }
      if (include) nameFilter.include = include
      if (exclude) nameFilter.exclude = exclude
      if (draft.protocols.length) nameFilter.protocols = draft.protocols
      if (raw) {
        const condition = JSON.parse(raw)
        if (!condition || typeof condition !== 'object' || Array.isArray(condition)) throw new Error('condition')
        nameFilter.condition = condition
      }
      return { subscriptionId: Number(id), nameFilter }
    })
  } catch {
    return null
  }
}

export function poolDrafts(filter?: PoolFilter | null) {
  return (filter?.rules ?? []).map((r, i) => ({ id: i + 1, value: filterDraft({ nameFilter: { version: 1, ...r } }) }))
}
export function poolDocument(
  rows: ReturnType<typeof poolDrafts>,
  globalExclude: PoolFilter['globalExclude'],
): { filter: PoolFilter | null } | null {
  const rules: PoolFilter['rules'] = []
  for (const row of rows) {
    const binding = draftBindings(['1'], { '1': row.value })?.[0]
    if (!binding?.nameFilter && !binding?.nameFilterRegex) return null
    const rule: PoolFilter['rules'][number] = {}
    const filter = binding.nameFilter
    const include = filter?.include ?? binding.nameFilterRegex
    if (include) rule.include = include
    if (filter?.exclude) rule.exclude = filter.exclude
    if (filter?.protocols) rule.protocols = filter.protocols
    if (filter?.condition) rule.condition = filter.condition
    rules.push(rule)
  }
  if (!rules.length && !globalExclude.regex.trim() && !globalExclude.presets.length) return { filter: null }
  return { filter: { version: 1, rules, globalExclude: { ...globalExclude, regex: globalExclude.regex.trim() } } }
}

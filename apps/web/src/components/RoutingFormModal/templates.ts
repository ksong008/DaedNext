export const modes = ['gfw', 'nonCn', 'cnOnly', 'global', 'macOnly'] as const
export type RoutingSimpleMode = (typeof modes)[number]
export type MacAction = 'proxy' | 'direct'

export interface SimpleRouting {
  mode: RoutingSimpleMode
  macControlEnabled: boolean
  macList: string[]
  macAction: MacAction
}

const emptySimple: SimpleRouting = {
  mode: 'gfw',
  macControlEnabled: false,
  macList: [],
  macAction: 'proxy',
}

export const MAC_REGEX = /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/i
const MAC_RULE_REGEX = /^mac\(([^()]*)\)\s*->\s*(\S+)$/

function unquote(value: string) {
  const quote = value[0]
  return (quote === "'" || quote === '"') && value.endsWith(quote) ? value.slice(1, -1) : value
}

export function detectSimpleMode(text: string, proxyGroupName: string): SimpleRouting | undefined {
  // Keep comments and the original rule order. Anything a template would
  // discard must stay in the advanced editor.
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  // Only the line immediately after the two fixed header rules may contain a MAC list.
  const mac = MAC_RULE_REGEX.exec(lines[2] ?? '')
  let macAction: MacAction = 'proxy'
  let macList: string[] = []
  if (mac) {
    if (mac[2] === 'direct') macAction = 'direct'
    else if (mac[2] !== proxyGroupName) return
    macList = mac[1].split(',').map((value) => unquote(value.trim()))
    if (macList.some((address) => !MAC_REGEX.test(address))) return
    lines.splice(2, 1)
  }

  const rules = lines.join('\n')
  const mode = modes.find((candidate) => buildRoutingTemplate(candidate, proxyGroupName) === rules)
  if (!mode) return
  return { mode, macControlEnabled: !!mac, macList, macAction }
}

export function renderSimpleRouting(simple: SimpleRouting, proxyGroupName: string) {
  const addresses = simple.macControlEnabled ? simple.macList.map((value) => value.trim()).filter(Boolean) : []
  return buildRoutingTemplate(simple.mode, proxyGroupName, addresses, simple.macAction)
}

export function buildRoutingTemplate(
  mode: RoutingSimpleMode,
  proxyGroupName: string,
  macList?: string[],
  macAction: MacAction = 'proxy',
) {
  const header = `pname(NetworkManager, systemd-resolved, dnsmasq) -> must_direct\ndip(geoip:private) -> direct`
  const macRule =
    macList && macList.length > 0
      ? `\nmac(${macList.map((m) => `'${m}'`).join(', ')}) -> ${macAction === 'direct' ? 'direct' : proxyGroupName}`
      : ''

  switch (mode) {
    case 'gfw':
      return `${header}${macRule}
domain(geosite:gfw) -> ${proxyGroupName}
fallback: direct`
    case 'nonCn':
      return `${header}${macRule}
dip(geoip:cn) -> direct
domain(geosite:cn) -> direct
fallback: ${proxyGroupName}`
    case 'cnOnly':
      return `${header}${macRule}
dip(geoip:cn) -> ${proxyGroupName}
domain(geosite:cn) -> ${proxyGroupName}
fallback: direct`
    case 'global':
      return `${header}${macRule}
fallback: ${proxyGroupName}`
    case 'macOnly':
      return `${header}${macRule}
dip(geoip:cn) -> direct
domain(geosite:cn) -> direct
fallback: direct`
  }
}

// A draft can contain unfinished MAC inputs which are absent from the rendered
// text. Never reuse those controls for different rules or a different target.
export function simpleRoutingForText(text: string, proxyGroupName: string, draft?: SimpleRouting) {
  if (draft && renderSimpleRouting(draft, proxyGroupName) === text) return draft
  if (!text.trim()) return emptySimple
  return detectSimpleMode(text, proxyGroupName)
}

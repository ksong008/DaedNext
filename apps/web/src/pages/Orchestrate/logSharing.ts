import type { LogEntry } from '~/apis/types'
import { presentLog, runtimeNode, safeCode, safeLabel } from './logPresentation'

type ShareOptions = { strict: true } | { strict: false; nodeName: (id: string) => string | undefined }

const client = /^(?:peer|client|client_ip|client_addr|source_addr|src|src_ip)$/
const target = /^(?:ip|target_ip|dst_ip|local_addr)$/
const hostOrDomain = /^(?:qname|sniffed|sniffed_domain|target|dst|dial_target|direct_target|original_dst|upstream)$/
const group = /^(?:outbound|proxy_group|initial_outbound|final_outbound)$/
const code =
  /^(?:event|stage|network|protocol|upstream_scheme|qtype|qclass|policy|cache|close_reason|response_drop_reason|health_state|previous)$/
const mac = /^([0-9a-f]{2})(?:[:-][0-9a-f]{2}){5}$/i
const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

const bracketed = /^\[([a-f\d:.]+)\](?::(\d{1,5}))?$/i
const hostPort = /^([^:]+)(?::(\d{1,5}))?$/
const ipv6Characters = /^[a-f\d:.]+$/i
const hostname = /^(?=.*\p{L})[\p{L}\d_.-]+$/u
const numericId = /^\d+$/
const unsafeName =
  /__daed_node_|^(?:node\s*|节点\s*)?#?\d+(?:$| \()|[/%\\=]|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}|:.*:|(?:[a-f\d]{2}-){5}[a-f\d]{2}|\.(?:in-addr|ip6)\.arpa\.?$/i

// Labels may embed addresses or subscription links. Suppress them instead of copying free text.
function shareLabel(value?: string) {
  const name = safeLabel(value)
  return name && !unsafeName.test(name) ? name : undefined
}

// Never copy an unparsed address. Brackets distinguish an IPv6 port from the last hextet.
function maskedEndpoint(value: string, allowDomain: boolean) {
  const parts = bracketed.exec(value) ?? hostPort.exec(value)
  const host = parts?.[1] ?? value
  const port = parts?.[2]
  if (port && Number(port) > 65535) return
  const suffix = port ? `:${port}` : ''
  const address = ipv4.exec(host.endsWith('.') ? host.slice(0, -1) : host)
  if (address && address.slice(1).every((octet) => Number(octet) <= 255)) return `${address[1]}.*.*.*${suffix}`
  if (host.includes(':')) {
    if (!ipv6Characters.test(host) || !URL.canParse?.(`http://[${host}]`)) return
    const masked = `${host.split(':', 1)[0] || '0'}:*:*:*:*:*:*:*`
    return parts ? `[${masked}]${suffix}` : masked
  }
  if (allowDomain && hostname.test(host) && shareLabel(host)) return host + suffix
}

export function shareLog(entry: LogEntry, options: ShareOptions) {
  const row = presentLog(entry, true)
  if (options.strict) return row
  for (const [key, value] of Object.entries(entry.fields ?? {})) {
    if (typeof value !== 'string') continue
    let shared: string | undefined
    if (code.test(key) && safeCode.test(value.toLowerCase())) shared = value
    else if (key === 'mac') {
      const first = mac.exec(value)?.[1]
      if (first) shared = `${first}:**:**:**:**:**`
    } else if (client.test(key) || target.test(key)) {
      shared = maskedEndpoint(value, false)
    } else if (hostOrDomain.test(key)) {
      shared = maskedEndpoint(value, true)
    } else if (key === 'dialer' || key === 'node_tag') {
      const id = runtimeNode.exec(value)?.[1] ?? (numericId.test(value) ? value : undefined)
      shared = shareLabel(id ? options.nodeName(id) : value)
    } else if (group.test(key)) shared = shareLabel(value)
    if (shared) row.fields[key] = shared
  }
  return row
}

export function exportLogs(
  entries: LogEntry[],
  generation: string,
  filter: { level: string; category: string; from?: number; to?: number; searched: boolean },
  gap: boolean,
  options: ShareOptions,
) {
  const rows = entries.map((entry) => shareLog(entry, options))
  return JSON.stringify(
    {
      generation,
      redaction: options.strict ? 'strict' : 'diagnostic',
      filter,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      scope: 'displayed',
      firstId: rows[0]?.id,
      lastId: rows.at(-1)?.id,
      gap,
      truncated: rows.some((r) => r.fields.truncated === 'true'),
      items: rows,
    },
    null,
    2,
  )
}

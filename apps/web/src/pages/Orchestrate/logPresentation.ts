import type { LogEntry, NodeResource, SubscriptionSummaryResource } from '~/apis/types'
export const categories = ['system', 'config', 'subscription', 'health', 'tcp', 'udp', 'dns']
const sensitivePath = /[@?]|:\/\/|token=|password=/i
const numberPattern = /^\d+(?:\.\d+)?$/
const sensitiveText = /[{}@?]|:\/\/|bearer\s|token=|password=/i
const timestampPattern = /^[\d:\-T+.Z]+$/
const numeric =
  /^(?:elapsed_ms|total_ms|cache_ms|routing_ms|upstream_ms|request_len|response_len|sent_bytes|request_bytes|response_bytes|bytes_client_to_direct|bytes_direct_to_client|bytes_client_to_proxy|bytes_proxy_to_client|latency_ms|count|additional|rcode|removed|program_count|map_count|binding_count)$/
const publicNames = new Set([
  'qname',
  'sniffed',
  'sniffed_domain',
  'ip',
  'dial_target',
  'direct_target',
  'original_dst',
  'outbound',
  'proxy_group',
  'network',
  'policy',
  'upstream',
  'upstream_scheme',
  'protocol',
  'rule',
  'handler',
  'trigger',
  'source',
  'response_drop_reason',
  'routing',
  'response_routing',
  'service',
  'op_id',
  'cache',
  'step',
  'local_addr',
  'final_outbound',
  'initial_outbound',
  'health_state',
  'previous',
  'cause',
  'qtype',
  'qclass',
  'applied',
  'coalesced',
  'dry',
  'elapsed',
  'interface',
  'role',
  'direction',
  'object_source',
  'map',
  'session_id',
  'close_reason',
  'packets',
  'queue_dropped',
])
const codes = new Set([
  'queue_full',
  'session_limit',
  'session_unavailable',
  'timeout',
  'cleanup_incomplete',
  'startup_failed',
  'runtime_restore_failed',
  'Alternative',
  'ServiceLost',
  'Incomplete',
  'ClientCancel',
  'PeerReset',
  'startup_result_failed',
  'startup_step_failed',
  'runtime_stopped_failed',
  'shutdown_result_failed',
  'reload_preview_failed',
  'reload_result_failed',
  'bundle_import_failed',
  'config_import_failed',
  'subscription_create_failed',
  'subscription_refresh_failed',
  'subscription_delete_failed',
  'scheduler_cron_invalid_failed',
  'scheduler_tick_failed_failed',
  'health_transition',
  'tcp_listener_nonblocking_failed',
  'tcp_async_listener_adopt_failed',
  'tcp_listener_readiness_failed',
  'tcp_admission_failed',
  'tcp_flow_commit_failed',
  'tcp_accept_failed',
  'tcp_connection_failed',
  'udp_socket_nonblocking_failed',
  'udp_session_manager_async_fd_failed',
  'udp_receive_failed',
  'udp_packet_skipped',
  'udp_packet_dropped',
  'udp_reply_failed',
  'udp_exchange_failed',
  'dns_bind_listener_start_failed',
  'dns_bind_listener_task_failed',
  'dns_bind_accept_failed',
  'dns_bind_receive_failed',
  'dns_bind_overloaded',
  'dns_bind_dispatch_unavailable',
  'dns_bind_response_send_failed',
  'dns_bind_query_failed',
  'resident_health_scheduler_task_failed',
  'retired_resource_tasks_joined',
  'udp_admission_failed',
  'udp_reply_dropped',
  'dns_reply_dropped',
])
type LogNode = Pick<NodeResource, 'id' | 'name' | 'tag' | 'subscriptionID'>
const positivePid = /^[1-9]\d*$/
const runtimeNode = /^__daed_node_(\d+)$/
const unsafeLabel =
  /\p{Cc}|authorization|bearer\s|basic\s|(?:pass(?:word|wd)?|pwd|token|api[_-]?key|secret|auth|signature|credential|cookie)\s*[:=]|%3a%2f/iu

function safeLabel(value?: string | null) {
  const label = value?.trim()
  return label && !sensitiveText.test(label) && !unsafeLabel.test(label) && !runtimeNode.test(label) ? label : undefined
}

// Never fall back to a subscription link or infer the historical node from the group's current choice.
export function buildLogNodeNames(
  nodes: readonly LogNode[],
  subscriptionNodes: readonly LogNode[] = [],
  subscriptions: readonly Pick<SubscriptionSummaryResource, 'id' | 'tag'>[] = [],
  labels = { manual: 'Manual', subscription: 'Subscription' },
): ReadonlyMap<string, string> {
  const sources = new Map(subscriptions.map(({ id, tag }) => [id, safeLabel(tag)]))
  const names = new Map<string, string>()
  const groups = new Map<string, LogNode[]>()
  for (const list of [nodes, subscriptionNodes]) {
    for (const node of list) {
      if (names.has(node.id)) continue
      const name = safeLabel(node.tag) ?? safeLabel(node.name)
      if (!name) continue
      names.set(node.id, name)
      const group = groups.get(name)
      if (group) group.push(node)
      else groups.set(name, [node])
    }
  }
  for (const [name, group] of groups) {
    if (group.length < 2) continue
    const counts = new Map<string, number>()
    for (const { id, subscriptionID } of group) {
      const source = subscriptionID
        ? (sources.get(subscriptionID) ?? `${labels.subscription} #${subscriptionID}`)
        : labels.manual
      const label = `${name} (${source})`
      names.set(id, label)
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    for (const { id } of group) {
      const label = names.get(id)!
      if ((counts.get(label) ?? 0) > 1) names.set(id, `${label} #${id}`)
    }
  }
  return names
}

function logNodeLabel(value: string, names: ReadonlyMap<string, string> | undefined, fallback: string) {
  const id = runtimeNode.exec(value)?.[1]
  return id ? (names?.get(id) ?? `${fallback} #${id}`) : value
}

function pathFields(raw: string) {
  try {
    const items: unknown = JSON.parse(raw)
    if (!Array.isArray(items)) return
    return items
      .slice(0, 32)
      .map((item) =>
        ['upstream', 'target', 'route', 'scheme', 'outcome', 'elapsed_ms']
          .map((k) => item?.[k])
          .filter((v) => (typeof v === 'number' || typeof v === 'string') && !sensitivePath.test(String(v)))
          .join(' · '),
      )
      .join(' → ')
  } catch {}
}
const identity =
  /^(?:peer|client|client_ip|client_addr|source_addr|src|src_ip|src_port|pid|pname|process_name|device|device_id|mac)$/
const safeCode = /^[a-z][a-z0-9_]{0,75}$/
const outcomes = ['ok', 'blocked', 'failed', 'reply_dropped', 'unknown']
const levels = ['error', 'fatal', 'panic', 'warn', 'warning', 'info', 'debug', 'trace']
export function presentLog(entry: LogEntry, strict: boolean, names?: ReadonlyMap<string, string>, fallback = 'Node') {
  const fields: Record<string, string> = {}
  for (const [key, value] of Object.entries(entry.fields ?? {})) {
    if (typeof value !== 'string') continue
    if (numeric.test(key) && numberPattern.test(value)) fields[key] = value
    else if (key === 'category' && categories.includes(value)) fields[key] = value
    else if (key === 'outcome' && outcomes.includes(value)) fields[key] = value
    else if (['truncated', 'reply_forwarded', 'path_available'].includes(key) && ['true', 'false'].includes(value))
      fields[key] = value
    else if (key === 'error_code' && codes.has(value)) fields[key] = value
    else if (!strict) {
      if (key === 'transport_attempts') {
        const text = pathFields(value)
        if (text) fields[key] = text
      } else if (identity.test(key)) {
        if (key === 'pid' && !positivePid.test(value)) continue
        if (value.trim() && !sensitiveText.test(value) && !unsafeLabel.test(value)) fields[key] = value
      } else if ((key === 'dialer' || key === 'node_tag') && !sensitiveText.test(value) && !unsafeLabel.test(value)) {
        fields[key] = logNodeLabel(value, names, fallback)
      } else if ((key === 'event' || key === 'stage') && safeCode.test(value)) fields[key] = value
      else if (publicNames.has(key) && !sensitiveText.test(value)) fields[key] = value
    }
  }
  return {
    id: entry.id,
    ts: Number.isFinite(Date.parse(entry.ts)) && timestampPattern.test(entry.ts) ? entry.ts : '—',
    level: levels.includes(entry.level) ? entry.level : '—',
    fields,
  }
}
export function exportLogs(
  entries: LogEntry[],
  generation: string,
  filter: { level: string; category: string; from?: number; to?: number; searched: boolean },
  gap: boolean,
) {
  const rows = entries.map((entry) => presentLog(entry, true))
  return JSON.stringify(
    {
      generation,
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
const order = ['error', 'warn', 'info', 'debug', 'trace']
export function outsideCapture(capture: string, level: string) {
  const rank = order.indexOf(capture)
  return rank >= 0 && order.indexOf(level === 'warning' ? 'warn' : level) > rank
}
export function levelNotice(capture: string, level: string, category: string) {
  if (!capture) return 'unknown'
  if (capture === 'trace' && ['dns', 'all'].includes(category) && ['debug', 'debug+'].includes(level))
    return 'dnsNotice'
  if (category === 'dns' && ['error', 'warn', 'info'].includes(capture)) return 'dnsCaptureNotice'
  if (outsideCapture(capture, level.replace('+', ''))) return level.endsWith('+') ? 'aboveNotice' : 'oldNotice'
  return 'captureNotice'
}

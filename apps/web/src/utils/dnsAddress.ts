import { z } from 'zod'

const ipv4 = z.ipv4()
const ipv6 = z.ipv6()
const MULTICAST_V6 = /^\[ff[\da-f]{2}:/
const ENDPOINT = /^(?:([\d.]+)|\[([\da-f:.]+)\]):(\d{1,5})$/i

function isUnicastV4(address: string) {
  const first = Number(address.split('.')[0])
  return address !== '0.0.0.0' && address !== '255.255.255.255' && (first < 224 || first > 239)
}

export function dnsEndpointIP(value: string): string | undefined {
  const match = ENDPOINT.exec(value)
  if (!match || Number(match[3]) < 1 || Number(match[3]) > 65535) return
  if (match[1]) return ipv4.safeParse(match[1]).success && isUnicastV4(match[1]) ? match[1] : undefined
  if (!ipv6.safeParse(match[2]).success) return

  const host = new URL(`http://[${match[2]}]/`).hostname
  if (host.startsWith('[::ffff:')) {
    const parts = host
      .slice(8, -1)
      .split(':')
      .map((part) => Number.parseInt(part, 16))
    const address = [parts[0] >> 8, parts[0] & 255, parts[1] >> 8, parts[1] & 255].join('.')
    return isUnicastV4(address) ? address : undefined
  }
  return host !== '[::]' && !MULTICAST_V6.test(host) ? host.slice(1, -1) : undefined
}

export function isDnsAddress(value: string): boolean {
  return dnsEndpointIP(value) !== undefined
}

// Bootstrap remains a literal UDP socket. Only the subscription fields
// accept DNS upstream URLs and names resolved through that socket.
const DNS_TRANSPORTS = new Set([
  'udp',
  'tcp',
  'udp+tcp',
  'tcp+udp',
  'tls',
  'dot',
  'https',
  'doh',
  'quic',
  'doq',
  'h3',
  'http3',
])
const HTTP_TRANSPORTS = new Set(['https', 'doh', 'h3', 'http3'])

const INVALID_CHAR = /[^\x21-\x7E]|['"\\#|`{}]/
const DNS_URL = /^(?:([a-z0-9+]+):\/\/)?(\[[\da-fA-F:.]+\]|[\w.-]+)(?::(\d{1,5}))?(\/.*)?$/
const IP_LIKE = /^[\d.]+$/
const ROOT_DOT = /\.$/
const LABEL = /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i

export function isSubscriptionDns(value: string): boolean {
  if (isDnsAddress(value)) return true
  if (value.length > 2048 || INVALID_CHAR.test(value)) return false
  const parts = DNS_URL.exec(value)
  if (!parts) return false
  const [, scheme, host, port, path] = parts
  if (!scheme && !port) return false
  if (scheme && !DNS_TRANSPORTS.has(scheme)) return false
  if (path && !HTTP_TRANSPORTS.has(scheme)) return false
  if (port && (Number(port) === 0 || Number(port) > 65535)) return false
  if (host.startsWith('[') || IP_LIKE.test(host)) return isDnsAddress(`${host}:${port ?? '53'}`)
  const name = host.replace(ROOT_DOT, '')
  return name.length <= 253 && name.split('.').every((label) => LABEL.test(label))
}

export const optionalDnsAddress = z
  .string()
  .trim()
  .refine((value) => !value || isSubscriptionDns(value))

// Preserve a legacy socket until the user edits this field. The structured
// editor shows just the endpoint, the raw editor retains the protocol.
const emergencyScheme = 'tcp+udp://'

export function fallbackEndpoint(value = '') {
  return value.startsWith(emergencyScheme) ? value.slice(emergencyScheme.length) : value
}

export function editFallback(value: string) {
  const endpoint = fallbackEndpoint(value.trim())
  return endpoint ? emergencyScheme + endpoint : ''
}

export function saveFallback(value: string) {
  const raw = value.trim()
  const address = fallbackEndpoint(raw)
  if (ipv4.safeParse(address).success) return editFallback(`${address}:53`)
  if (ipv6.safeParse(address).success) return editFallback(`[${address}]:53`)
  return raw
}

export function validFallback(value: string) {
  return !value.trim() || isDnsAddress(fallbackEndpoint(saveFallback(value)))
}

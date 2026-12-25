import { z } from 'zod'

const ipv4 = z.ipv4()
const ipv6 = z.ipv6()
const MULTICAST_V6 = /^\[ff[\da-f]{2}:/
const ENDPOINT = /^(?:([\d.]+)|\[([\da-f:.]+)\]):(\d{1,5})$/i

function isUnicastV4(address: string) {
  const first = Number(address.split('.')[0])
  return address !== '0.0.0.0' && address !== '255.255.255.255' && (first < 224 || first > 239)
}

export function isDnsAddress(value: string): boolean {
  const match = ENDPOINT.exec(value)
  if (!match || Number(match[3]) < 1 || Number(match[3]) > 65535) return false
  if (match[1]) return ipv4.safeParse(match[1]).success && isUnicastV4(match[1])
  if (!ipv6.safeParse(match[2]).success) return false

  const host = new URL(`http://[${match[2]}]/`).hostname
  if (host.startsWith('[::ffff:')) {
    const parts = host
      .slice(8, -1)
      .split(':')
      .map((part) => Number.parseInt(part, 16))
    return isUnicastV4([parts[0] >> 8, parts[0] & 255, parts[1] >> 8, parts[1] & 255].join('.'))
  }
  return host !== '[::]' && !MULTICAST_V6.test(host)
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

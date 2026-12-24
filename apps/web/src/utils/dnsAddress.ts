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

export const optionalDnsAddress = z
  .string()
  .trim()
  .refine((value) => !value || isDnsAddress(value))

export interface MieruConfig {
  host: string
  port: number
  username: string
  password: string
  name?: string
  profile?: string
  mtu?: number
}

const encoder = new TextEncoder()
const hostDelimiters = /[\s/@?#\\]/
const portNumber = /^\+?\d+$/
const strayPercent = /%(?![0-9a-f]{2})/gi

function decode(value: string): string {
  return decodeURIComponent(value.replace(strayPercent, '%25'))
}

export function isValidMieruCredential(value: string): boolean {
  const bytes = encoder.encode(value).length
  return bytes >= 1 && bytes <= 64
}

function formatMieruHost(host: string): string {
  if (host.includes(':') && !host.startsWith('[')) return `[${host}]`
  return host
}

export function isValidMieruHost(host: string): boolean {
  if (!host || hostDelimiters.test(host)) return false
  try {
    const url = new URL(`mierus://${formatMieruHost(host)}`)
    return Boolean(url.hostname) && !url.port
  } catch {
    return false
  }
}

export function isValidMieruMtu(mtu: number): boolean {
  return mtu === 0 || (Number.isInteger(mtu) && mtu >= 1280 && mtu <= 1500)
}

export function parseMieruUrl(link: string): MieruConfig | null {
  try {
    const url = new URL(link.trim())
    if (url.protocol !== 'mierus:' || !url.hostname) return null
    const username = decode(url.username)
    const password = decode(url.password)
    if (!isValidMieruCredential(username) || !isValidMieruCredential(password)) return null

    const mtus = url.searchParams.getAll('mtu')
    const mtu = mtus.length ? Number(mtus[0]) : undefined
    if (mtu !== undefined && (mtus.length !== 1 || !/^\d+$/.test(mtus[0]) || !isValidMieruMtu(mtu))) return null
    const ports = url.searchParams.getAll('port')
    const port = Number(ports[0])
    if (ports.length !== 1 || !portNumber.test(ports[0]) || port < 1 || port > 65535) return null
    const protocols = url.searchParams.getAll('protocol')
    if (protocols.length !== 1 || protocols[0] !== 'TCP') return null
    for (const [key, value] of url.searchParams) {
      if (key === 'port' || key === 'protocol' || key === 'profile' || key === 'mtu') continue
      if (key === 'multiplexing' && (value === 'MULTIPLEXING_OFF' || value === 'MULTIPLEXING_DEFAULT')) continue
      if (key === 'handshake-mode' && (value === 'HANDSHAKE_STANDARD' || value === 'HANDSHAKE_DEFAULT')) continue
      return null
    }
    const host = url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname
    return {
      host,
      port,
      ...(mtu === undefined ? {} : { mtu }),
      username,
      password,
      profile: url.searchParams.get('profile') ?? 'default',
      name: decode(url.hash.slice(1)),
    }
  } catch {
    return null
  }
}

export function generateMieruURL({ host, port, username, password, name, profile, mtu }: MieruConfig): string {
  const query = new URLSearchParams({
    profile: profile ?? 'default',
    port: String(port),
    protocol: 'TCP',
    multiplexing: 'MULTIPLEXING_OFF',
  })
  if (mtu !== undefined) {
    if (!isValidMieruMtu(mtu)) throw new RangeError('Invalid Mieru MTU')
    query.set('mtu', String(mtu))
  }
  const fragment = name ? `#${encodeURIComponent(name)}` : ''
  return `mierus://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${formatMieruHost(host)}?${query}${fragment}`
}

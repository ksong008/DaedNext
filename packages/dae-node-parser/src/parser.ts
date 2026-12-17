import type {
  AnytlsConfig,
  HTTPConfig,
  Hysteria2Config,
  JuicityConfig,
  MasqueConfig,
  Socks5Config,
  SSConfig,
  SSRConfig,
  TrojanConfig,
  TuicConfig,
  V2rayConfig,
} from './types'

import { Base64 } from 'js-base64'
import { parseMieruUrl } from './mieru'

const TRAILING_SLASH_PATTERN = /\/$/
const BASE64_CONTENT_PATTERN = /^[-\w+/]+={0,2}$/
const BASE64_PADDING_PATTERN = /=+$/
const VLESS_MUX_CONCURRENCY_PATTERN = /^[+-]?\d+$/
const MASQUE_TARGET_HOST = '{target_host}'
const MASQUE_TARGET_PORT = '{target_port}'
const MASQUE_QUERY_KEYS = new Set(['allowInsecure', 'auth', 'sni', 'template', 'transport'])

function decodeBase64Value(value: string): string | null {
  if (!BASE64_CONTENT_PATTERN.test(value)) return null
  const unpaddedLength = value.replace(BASE64_PADDING_PATTERN, '').length
  if (unpaddedLength % 4 === 1) return null
  try {
    return Base64.decode(value)
  } catch {
    return null
  }
}

function parseBoolParam(value: string | null): boolean {
  return value === '1' || value === 'true' || value === 'yes' || value === 'on'
}

function parseStrictBoolParam(value: string | null): boolean | null {
  if (value === '1' || value === 'true' || value === 'True' || value === 'TRUE') return true
  if (value === '0' || value === 'false' || value === 'False' || value === 'FALSE') return false
  return null
}

const ALLOW_INSECURE_KEYS = ['allowInsecure', 'allow_insecure', 'allowinsecure', 'insecure', 'skipVerify']

function parseInsecureValue(value: unknown): boolean | null {
  if (value == null || value === '') return null
  if (typeof value === 'boolean') return value
  if (value === 0 || value === 1) return value === 1
  if (value === 't' || value === 'T') return true
  if (value === 'f' || value === 'F') return false
  const parsed = typeof value === 'string' ? parseStrictBoolParam(value) : null
  if (parsed === null) throw new Error('Invalid certificate verification boolean')
  return parsed
}

function mergeInsecureValues(values: unknown[]): boolean | null {
  let configured: boolean | null = null
  for (const raw of values) {
    const value = parseInsecureValue(raw)
    if (value === null) continue
    if (configured !== null && configured !== value) throw new Error('Conflicting certificate verification parameters')
    configured = value
  }
  return configured
}

function parseAllowInsecure(params: URLSearchParams, keys = ALLOW_INSECURE_KEYS): boolean | null {
  return mergeInsecureValues(keys.flatMap((key) => params.getAll(key)))
}

function parseGrpcMode(value: unknown): V2rayConfig['grpcMode'] | null {
  if (value === undefined || value === null || value === '') return 'gun'
  return value === 'gun' || value === 'multi' ? value : null
}

function countOccurrences(value: string, needle: string): number {
  return value.split(needle).length - 1
}

function hasMasqueForbiddenTemplateCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0)
    if (code <= 0x20 || code === 0x7F) return true
  }
  return false
}

export function isValidMasqueTargetTemplate(value: string): boolean {
  if (!value || value.includes('#') || hasMasqueForbiddenTemplateCharacter(value)) return false
  if (countOccurrences(value, MASQUE_TARGET_HOST) !== 1 || countOccurrences(value, MASQUE_TARGET_PORT) !== 1) {
    return false
  }

  const remainder = value.replace(MASQUE_TARGET_HOST, '').replace(MASQUE_TARGET_PORT, '')
  if (remainder.includes('{') || remainder.includes('}')) return false

  const syntaxProbe = value.replace(MASQUE_TARGET_HOST, '0').replace(MASQUE_TARGET_PORT, '0')
  try {
    if (syntaxProbe.startsWith('/')) {
      const parsed = new URL(syntaxProbe, 'https://masque-template.invalid')
      return parsed.pathname.length > 0
    }
    const parsed = new URL(syntaxProbe)
    return parsed.protocol === 'https:' && parsed.host.length > 0
  } catch {
    return false
  }
}

function normalizedURLHost(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
}

/**
 * Parse the explicit CONNECT-UDP/MASQUE source shape.
 * Ordinary HTTP(S) proxy links are never inferred as MASQUE.
 */
export function parseMasqueUrl(url: string): Partial<MasqueConfig> | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'masque:' || !parsed.hostname || !parsed.port) return null
    if (parsed.pathname !== '' && parsed.pathname !== '/') return null

    const query = new Map<string, string>()
    for (const [key, value] of parsed.searchParams) {
      if (!MASQUE_QUERY_KEYS.has(key) || query.has(key)) return null
      query.set(key, value)
    }

    const transport = query.get('transport')
    const authentication = query.get('auth')
    const targetTemplate = query.get('template')
    if (transport !== 'h2' && transport !== 'h3') return null
    if (authentication !== 'none' && authentication !== 'basic') return null
    if (!targetTemplate || !isValidMasqueTargetTemplate(targetTemplate)) return null

    const username = decodeURIComponent(parsed.username || '')
    const password = decodeURIComponent(parsed.password || '')
    if (authentication === 'none' && (username || password)) return null
    if (authentication === 'basic' && !username) return null

    const allowInsecureValue = query.get('allowInsecure')
    const allowInsecure = allowInsecureValue === undefined ? false : parseStrictBoolParam(allowInsecureValue)
    if (allowInsecure === null) return null

    const host = normalizedURLHost(parsed.hostname)
    return {
      name: decodeURIComponent(parsed.hash.slice(1) || ''),
      host,
      port: Number.parseInt(parsed.port, 10),
      transport,
      authentication,
      username,
      password,
      targetTemplate,
      sni: query.get('sni') || host,
      allowInsecure,
    }
  } catch {
    return null
  }
}

/**
 * Parse HTTP/HTTPS protocol URL
 * Format: http://[username:password@]host:port#name
 */
export function parseHTTPUrl(url: string): (Partial<HTTPConfig> & { protocol: 'http' | 'https' }) | null {
  try {
    const parsed = new URL(url)

    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return null
    }

    return {
      protocol: parsed.protocol.replace(':', '') as 'http' | 'https',
      host: parsed.hostname,
      port: parsed.port ? Number.parseInt(parsed.port, 10) : parsed.protocol === 'https:' ? 443 : 80,
      username: decodeURIComponent(parsed.username || ''),
      password: decodeURIComponent(parsed.password || ''),
      name: decodeURIComponent(parsed.hash.slice(1) || ''),
      sni: parsed.searchParams.get('sni') || '',
      allowInsecure: parseAllowInsecure(parsed.searchParams),
      transport: parseBoolParam(parsed.searchParams.get('transport')),
      transportHost: parsed.searchParams.get('host') || '',
      transportPath: parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '',
      tlsImplementation: (parsed.searchParams.get('tlsImplementation') || 'tls') as HTTPConfig['tlsImplementation'],
      alpn: parsed.searchParams.get('alpn') || '',
      utlsImitate: parsed.searchParams.get('utlsImitate') || '',
    }
  } catch {
    return null
  }
}

/**
 * Parse SOCKS5 protocol URL
 * Format: socks5://[username:password@]host:port#name
 */
export function parseSocks5Url(url: string): Partial<Socks5Config> | null {
  try {
    const parsed = new URL(url)

    if (parsed.protocol !== 'socks5:') {
      return null
    }

    return {
      host: parsed.hostname,
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 1080,
      username: decodeURIComponent(parsed.username || ''),
      password: decodeURIComponent(parsed.password || ''),
      name: decodeURIComponent(parsed.hash.slice(1) || ''),
    }
  } catch {
    return null
  }
}

/**
 * Parse Shadowsocks (SS) protocol URL
 * Format: ss://BASE64(method:password)@server:port#name
 * Alternative: ss://BASE64(method:password@server:port)#name
 */
export function parseSSUrl(url: string): Partial<SSConfig> | null {
  try {
    if (!url.startsWith('ss://')) {
      return null
    }

    const content = url.slice(5)
    const hashIndex = content.lastIndexOf('#')
    const name = hashIndex !== -1 ? decodeURIComponent(content.slice(hashIndex + 1)) : ''
    const mainPart = hashIndex !== -1 ? content.slice(0, hashIndex) : content

    // Try to find @ in the URL to determine format
    const atIndex = mainPart.lastIndexOf('@')

    let type: SSConfig['type'] = 'ss'
    let method: string
    let password: string
    let server: string
    let port: number
    let plugin = ''
    let pluginOpts: Record<string, string> = {}

    if (atIndex !== -1) {
      // Format:
      // 1. Legacy: BASE64(method:password)@server:port/?plugin=...
      // 2. SS2022: method:password@server:port/?plugin=...
      const userInfoRaw = mainPart.slice(0, atIndex)
      const hostPart = mainPart.slice(atIndex + 1)

      // Parse host:port/?plugin=...
      const queryIndex = hostPart.indexOf('?')
      const hostPortPart = queryIndex !== -1 ? hostPart.slice(0, queryIndex) : hostPart

      if (queryIndex !== -1) {
        const queryString = hostPart.slice(queryIndex + 1)
        const params = new URLSearchParams(queryString)
        const pluginStr = params.get('plugin')

        if (pluginStr) {
          const pluginParts = pluginStr.split(';')
          plugin = pluginParts[0] || ''
          pluginOpts = pluginParts.slice(1).reduce(
            (acc, part) => {
              const [key, value] = part.split('=')

              if (key) {
                acc[key] = value || ''
              }

              return acc
            },
            {} as Record<string, string>,
          )
        }
      }

      // Remove trailing slash if present
      const cleanHostPort = hostPortPart.replace(TRAILING_SLASH_PATTERN, '')
      const colonIndex = cleanHostPort.lastIndexOf(':')

      if (colonIndex === -1) {
        return null
      }

      server = cleanHostPort.slice(0, colonIndex)
      port = Number.parseInt(cleanHostPort.slice(colonIndex + 1), 10)

      const decodedRawUserInfo = decodeURIComponent(userInfoRaw)
      const rawColonIndex = decodedRawUserInfo.indexOf(':')

      if (decodedRawUserInfo.startsWith('2022-blake3-') && rawColonIndex !== -1) {
        type = 'ss2022'
        method = decodedRawUserInfo.slice(0, rawColonIndex)
        password = decodedRawUserInfo.slice(rawColonIndex + 1)
      } else {
        const userInfo = Base64.decode(userInfoRaw)
        const colonUserIndex = userInfo.indexOf(':')

        if (colonUserIndex === -1) {
          return null
        }

        method = userInfo.slice(0, colonUserIndex)
        password = userInfo.slice(colonUserIndex + 1)
      }
    } else {
      // Format: BASE64(method:password@server:port)
      const decoded = Base64.decode(mainPart)
      const atDecodedIndex = decoded.lastIndexOf('@')

      if (atDecodedIndex === -1) {
        return null
      }

      const userInfo = decoded.slice(0, atDecodedIndex)
      const hostPort = decoded.slice(atDecodedIndex + 1)

      const colonUserIndex = userInfo.indexOf(':')

      if (colonUserIndex === -1) {
        return null
      }

      method = userInfo.slice(0, colonUserIndex)
      password = userInfo.slice(colonUserIndex + 1)

      const colonIndex = hostPort.lastIndexOf(':')

      if (colonIndex === -1) {
        return null
      }

      server = hostPort.slice(0, colonIndex)
      port = Number.parseInt(hostPort.slice(colonIndex + 1), 10)
    }

    if (method.startsWith('2022-blake3-')) {
      type = 'ss2022'
    }

    const result: Partial<SSConfig> = {
      type,
      method: method as SSConfig['method'],
      password,
      server,
      port,
      name,
      plugin: plugin as SSConfig['plugin'],
    }

    // Parse plugin options
    if (plugin === 'v2ray-plugin') {
      result.tls = pluginOpts.tls ? 'tls' : ''
      result.mode = pluginOpts.mode || 'websocket'
      result.host = pluginOpts.host || ''
      result.path = pluginOpts.path || ''
      result.impl = (pluginOpts.impl || '') as SSConfig['impl']
    } else if (plugin === 'simple-obfs') {
      result.obfs = (pluginOpts.obfs || 'http') as SSConfig['obfs']
      result.host = pluginOpts['obfs-host'] || ''
      result.path = pluginOpts['obfs-path'] || ''
      result.impl = (pluginOpts.impl || '') as SSConfig['impl']
    }

    return result
  } catch {
    return null
  }
}

/**
 * Parse ShadowsocksR (SSR) protocol URL
 * Format: ssr://BASE64(server:port:proto:method:obfs:BASE64(password)/?remarks=BASE64(remarks)&...)
 */
export function parseSSRUrl(url: string): Partial<SSRConfig> | null {
  try {
    if (!url.startsWith('ssr://')) {
      return null
    }

    const decoded = decodeBase64Value(url.slice(6))
    if (decoded === null) return null
    const mainQuerySplit = decoded.split('/?')
    const mainPart = mainQuerySplit[0]
    const queryPart = mainQuerySplit[1] || ''

    // Parse main part: server:port:proto:method:obfs:password_base64
    const parts = mainPart.split(':')

    if (parts.length < 6) {
      return null
    }

    // Server might contain ':' in IPv6
    const password = decodeBase64Value(parts.at(-1) || '')
    if (password === null) return null
    const obfs = parts[parts.length - 2]
    const method = parts[parts.length - 3]
    const proto = parts[parts.length - 4]
    const port = Number.parseInt(parts[parts.length - 5], 10)
    const server = parts.slice(0, parts.length - 5).join(':')

    // Parse query parameters
    const params = new URLSearchParams(queryPart)
    const remarks = params.get('remarks')
    const protoParamValue = params.get('protoparam')
    const obfsParamValue = params.get('obfsparam')
    const name = remarks ? (decodeBase64Value(remarks) ?? remarks) : ''
    const protoParam = protoParamValue ? (decodeBase64Value(protoParamValue) ?? '') : ''
    const obfsParam = obfsParamValue ? (decodeBase64Value(obfsParamValue) ?? '') : ''

    return {
      server,
      port,
      proto: proto as SSRConfig['proto'],
      method: method as SSRConfig['method'],
      obfs: obfs as SSRConfig['obfs'],
      password,
      name,
      protoParam,
      obfsParam,
    }
  } catch {
    return null
  }
}

/**
 * Parse Trojan/Trojan-Go protocol URL
 * Format: trojan://password@server:port?sni=...&allowInsecure=...#name
 */
export function parseTrojanUrl(url: string): Partial<TrojanConfig> | null {
  try {
    const isTrojanGo = url.startsWith('trojan-go://')
    const isTrojan = url.startsWith('trojan://')

    if (!isTrojan && !isTrojanGo) {
      return null
    }

    const parsed = new URL(url)
    const params = parsed.searchParams

    const result: Partial<TrojanConfig> = {
      password: decodeURIComponent(parsed.username),
      server: parsed.hostname,
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 443,
      name: decodeURIComponent(parsed.hash.slice(1) || ''),
      peer: params.get('sni') || params.get('peer') || '',
      alpn: params.get('alpn') || '',
      allowInsecure: parseAllowInsecure(params),
    }

    // Trojan-Go specific fields
    if (isTrojanGo) {
      const type = params.get('type') || 'original'
      result.obfs =
        type === 'ws' ? 'websocket' : type === 'httpupgrade' ? 'httpupgrade' : type === 'grpc' ? 'grpc' : 'none'

      if (result.obfs === 'websocket' || result.obfs === 'httpupgrade') {
        result.host = params.get('host') || ''
        result.path = params.get('path') || '/'
      }
      if (result.obfs === 'grpc') {
        result.host = params.get('host') || ''
        result.path = params.get('serviceName') || params.get('path') || ''
      }

      const encryption = params.get('encryption')

      if (encryption && encryption.startsWith('ss;')) {
        const encParts = encryption.split(';')
        result.method = 'shadowsocks'
        result.ssCipher = (encParts[1] || 'aes-128-gcm') as TrojanConfig['ssCipher']
        result.ssPassword = encParts[2] || ''
      } else {
        result.method = 'origin'
      }
    } else {
      result.method = 'origin'
      result.obfs = 'none'
    }

    return result
  } catch {
    return null
  }
}

/**
 * Parse TUIC protocol URL
 * Format: tuic://uuid:password@server:port?...#name
 */
export function parseTuicUrl(url: string): Partial<TuicConfig> | null {
  try {
    if (!url.startsWith('tuic://')) {
      return null
    }

    const parsed = new URL(url)
    const params = parsed.searchParams

    return {
      uuid: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      server: parsed.hostname,
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 443,
      name: decodeURIComponent(parsed.hash.slice(1) || ''),
      congestion_control: params.get('congestion_control') || '',
      alpn: params.get('alpn') || '',
      sni: params.get('sni') || '',
      allowInsecure: parseAllowInsecure(params),
      disable_sni: params.get('disable_sni') === '1' || params.get('disable_sni') === 'true',
      udp_relay_mode: params.get('udp_relay_mode') || '',
    }
  } catch {
    return null
  }
}

/**
 * Parse Juicity protocol URL
 * Format: juicity://uuid:password@server:port?...#name
 */
export function parseJuicityUrl(url: string): Partial<JuicityConfig> | null {
  try {
    if (!url.startsWith('juicity://')) {
      return null
    }

    const parsed = new URL(url)
    const params = parsed.searchParams

    return {
      uuid: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      server: parsed.hostname,
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 443,
      name: decodeURIComponent(parsed.hash.slice(1) || ''),
      congestion_control: params.get('congestion_control') || '',
      pinned_certchain_sha256: params.get('pinned_certchain_sha256') || '',
      sni: params.get('sni') || '',
      allowInsecure: parseAllowInsecure(params),
    }
  } catch {
    return null
  }
}

/**
 * Parse Hysteria2 protocol URL
 * Format: hysteria2://auth@hostname:port/?...
 */
export function parseHysteria2Url(url: string): Partial<Hysteria2Config> | null {
  try {
    if (!url.startsWith('hysteria2://') && !url.startsWith('hy2://')) {
      return null
    }

    const [, rest] = url.split('://')
    const [withoutHash, rawName = ''] = rest.split('#')
    const [authorityPath, rawQuery = ''] = withoutHash.split('?')
    const authority = authorityPath.replace(TRAILING_SLASH_PATTERN, '')
    const lastAtIndex = authority.lastIndexOf('@')
    const rawAuth = lastAtIndex === -1 ? '' : authority.slice(0, lastAtIndex)
    const rawServer = lastAtIndex === -1 ? authority : authority.slice(lastAtIndex + 1)
    const { server, port, ports } = parseHysteria2Authority(rawServer)
    const params = new URLSearchParams(rawQuery)
    if (params.getAll('insecure').length > 1) return null
    const allowInsecure = parseAllowInsecure(params, ['insecure'])

    return {
      auth: decodeURIComponent(rawAuth),
      server,
      port,
      name: decodeURIComponent(rawName || ''),
      sni: params.get('sni') || '',
      ports: ports || params.get('ports') || params.get('mport') || '',
      obfs: (params.get('obfs') || '') as Hysteria2Config['obfs'],
      obfsPassword: params.get('obfs-password') || params.get('obfsPassword') || '',
      allowInsecure,
      pinSHA256: params.get('pinSHA256') || '',
      maxTx: params.get('maxTx') || '',
      maxRx: params.get('maxRx') || '',
    }
  } catch {
    return null
  }
}

function parseHysteria2Authority(rawServer: string): { server: string; port: number; ports: string } {
  let server = rawServer
  let portPart = ''

  if (rawServer.startsWith('[')) {
    const closeIndex = rawServer.indexOf(']')
    if (closeIndex !== -1) {
      server = rawServer.slice(1, closeIndex)
      if (rawServer.slice(closeIndex + 1).startsWith(':')) {
        portPart = rawServer.slice(closeIndex + 2)
      }
    }
  } else {
    const colonIndex = rawServer.lastIndexOf(':')
    if (colonIndex !== -1) {
      server = rawServer.slice(0, colonIndex)
      portPart = rawServer.slice(colonIndex + 1)
    }
  }

  const firstPort = portPart.split(',')[0]?.split('-')[0] || ''
  const port = firstPort ? Number.parseInt(firstPort, 10) : 443
  const ports = portPart.includes(',') || portPart.includes('-') ? portPart : ''

  return {
    server,
    port: Number.isFinite(port) ? port : 443,
    ports,
  }
}

/**
 * Parse AnyTLS protocol URL
 * Format: anytls://auth@hostname:port/?...
 */
export function parseAnytlsUrl(url: string): Partial<AnytlsConfig> | null {
  try {
    if (!url.startsWith('anytls://')) {
      return null
    }

    const parsed = new URL(url)
    const params = parsed.searchParams

    return {
      auth: decodeURIComponent(parsed.username),
      server: parsed.hostname,
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 443,
      name: decodeURIComponent(parsed.hash.slice(1) || ''),
      sni: params.get('sni') || params.get('peer') || '',
      allowInsecure: parseAllowInsecure(params),
    }
  } catch {
    return null
  }
}

/**
 * Parse VMess protocol URL
 * Supports two formats:
 * 1. Legacy: vmess://BASE64(JSON) - v2rayN format
 * 2. Standard: vmess://uuid@server:port?params#name - XTLS proposal format
 * Reference: https://github.com/XTLS/Xray-core/discussions/716
 */
export function parseVMessUrl(url: string): (Partial<V2rayConfig> & { protocol: 'vmess' }) | null {
  try {
    if (!url.startsWith('vmess://')) {
      return null
    }

    const content = url.slice(8)

    // Try to detect if it's standard URL format (contains @ for uuid@host)
    // by checking if it starts with a valid UUID pattern or can be parsed as URL
    const hashIndex = content.indexOf('#')
    const mainContent = hashIndex !== -1 ? content.slice(0, hashIndex) : content

    if (mainContent.includes('@')) {
      return parseVMessStandardUrl(url)
    }

    const decoded = decodeBase64Value(content.split('#')[0])
    if (decoded === null) return null

    try {
      const config = JSON.parse(decoded)

      const net = normalizeNetworkType(config.net || 'tcp')
      const grpcMode = net === 'grpc' ? parseGrpcMode(config.grpcMode ?? config.mode) : 'gun'
      if (grpcMode === null) return null

      return {
        protocol: 'vmess',
        ps: config.ps || '',
        add: config.add || '',
        port: Number(config.port) || 0,
        id: config.id || '',
        aid: Number(config.aid) || 0,
        net,
        type: config.type || 'none',
        host: config.host || '',
        path: config.path || '',
        tls: config.tls || 'none',
        sni: config.sni || '',
        alpn: config.alpn || '',
        fp: config.fp || '',
        scy: config.scy || 'auto',
        allowInsecure: mergeInsecureValues(ALLOW_INSECURE_KEYS.map((key) => config[key])),
        mux: false,
        flow: config.flow || 'none',
        v: config.v || '',
        // Reality fields (usually not in legacy format but support anyway)
        pbk: config.pbk || '',
        sid: config.sid || '',
        spx: config.spx || '',
        pqv: '',
        ech: '',
        grpcMode,
        grpcAuthority: net === 'grpc' ? config.grpcAuthority || config.authority || '' : '',
        xhttpMode: '',
        xhttpExtra: '',
        xPaddingBytes: '',
        xPaddingObfsMode: false,
        xPaddingKey: '',
        xPaddingHeader: '',
        xPaddingPlacement: '',
        xPaddingMethod: '',
        noSSEHeader: false,
        scMaxEachPostBytes: '',
        scMinPostsIntervalMs: '',
        scMaxBufferedPosts: 0,
        uplinkHTTPMethod: '',
        sessionPlacement: '',
        sessionKey: '',
        seqPlacement: '',
        seqKey: '',
        uplinkDataPlacement: '',
        uplinkDataKey: '',
        uplinkChunkSize: '',
        downloadSettingsRaw: '',
        xmuxRaw: '',
      }
    } catch {
      return null
    }
  } catch {
    return null
  }
}

/**
 * Parse VMess standard URL format (XTLS proposal)
 * Format: vmess://uuid@server:port?params#name
 */
function parseVMessStandardUrl(url: string): (Partial<V2rayConfig> & { protocol: 'vmess' }) | null {
  try {
    const parsed = new URL(url)
    const params = parsed.searchParams

    // Normalize network type: http -> h2 for HTTP/2
    const netType = params.get('type') || 'tcp'
    const grpcMode = netType === 'grpc' ? parseGrpcMode(params.get('mode')) : 'gun'
    if (grpcMode === null) return null

    return {
      id: decodeURIComponent(parsed.username),
      add: parsed.hostname,
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 443,
      ps: decodeURIComponent(parsed.hash.slice(1) || ''),
      // Protocol fields
      scy: (params.get('encryption') || 'auto') as V2rayConfig['scy'],
      aid: 0, // AEAD VMess doesn't use alterId
      // Transport fields
      net: normalizeNetworkType(netType),
      type: (params.get('headerType') || 'none') as V2rayConfig['type'],
      host: params.get('host') || '',
      path: getPathValue(params, netType),
      // gRPC specific
      grpcMode,
      grpcAuthority: params.get('authority') || '',
      // XHTTP specific
      xhttpMode: netType === 'xhttp' ? params.get('mode') || '' : '',
      xhttpExtra: params.get('extra') || '',
      ...parseXhttpExtra(params.get('extra') || ''),
      protocol: 'vmess',
      // TLS fields
      tls: (params.get('security') || 'none') as V2rayConfig['tls'],
      fp: params.get('fp') || '',
      sni: params.get('sni') || '',
      alpn: params.get('alpn') || '',
      ech: params.get('ech') || '',
      // XTLS flow (VMess doesn't use this but include for completeness)
      flow: 'none',
      // Reality fields
      pbk: params.get('pbk') || '',
      sid: params.get('sid') || '',
      spx: params.get('spx') || '',
      pqv: params.get('pqv') || '',
      // Other
      allowInsecure: parseAllowInsecure(params),
      mux: false,
      v: '',
    }
  } catch {
    return null
  }
}

/**
 * Normalize network type to internal representation
 * Handles 'http' -> 'h2' mapping per proposal
 */
function knownNetworkType(type: string): V2rayConfig['net'] | undefined {
  const network = type.toLowerCase()
  switch (network) {
    case 'tcp':
    case 'kcp':
    case 'ws':
    case 'h2':
    case 'grpc':
    case 'httpupgrade':
    case 'xhttp':
    case 'meek':
      return network
    case 'http':
      return 'h2'
  }
}

function normalizeNetworkType(type: string): V2rayConfig['net'] {
  return knownNetworkType(type) ?? 'tcp'
}

function normalizeVlessNetworkType(type: string): V2rayConfig['net'] | undefined {
  switch (type.toLowerCase()) {
    case '':
    case 'raw':
      return 'tcp'
    case 'websocket':
      return 'ws'
    case 'splithttp':
      return 'xhttp'
    case 'mkcp':
      return 'kcp'
    case 'hysteria':
      return 'hysteria'
    case 'xdrive':
      return 'xdrive'
    default:
      return knownNetworkType(type)
  }
}

/**
 * Get path value based on network type
 * Different transports use different field names
 */
function getPathValue(params: URLSearchParams, netType: string): string {
  switch (netType.toLowerCase()) {
    case 'grpc':
      return params.get('serviceName') || ''
    case 'kcp':
      return params.get('seed') || ''
    case 'meek':
      return params.get('url') || ''
    case 'xdrive':
      return params.get('remoteFolder') || ''
    default:
      return params.get('path') || ''
  }
}

function parseXhttpExtra(extraRaw: string): Partial<V2rayConfig> {
  const defaults: Partial<V2rayConfig> = {
    xPaddingBytes: '',
    xPaddingObfsMode: false,
    xPaddingKey: '',
    xPaddingHeader: '',
    xPaddingPlacement: '',
    xPaddingMethod: '',
    noSSEHeader: false,
    scMaxEachPostBytes: '',
    scMinPostsIntervalMs: '',
    scMaxBufferedPosts: 0,
    uplinkHTTPMethod: '',
    sessionPlacement: '',
    sessionKey: '',
    seqPlacement: '',
    seqKey: '',
    uplinkDataPlacement: '',
    uplinkDataKey: '',
    uplinkChunkSize: '',
    downloadSettingsRaw: '',
    xmuxRaw: '',
  }

  if (!extraRaw) {
    return defaults
  }

  try {
    const extra = JSON.parse(extraRaw) as Record<string, unknown>
    return {
      ...defaults,
      xPaddingBytes:
        typeof extra.xPaddingBytes === 'string' || typeof extra.xPaddingBytes === 'number'
          ? String(extra.xPaddingBytes)
          : '',
      xPaddingObfsMode: extra.xPaddingObfsMode === true,
      xPaddingKey: typeof extra.xPaddingKey === 'string' ? extra.xPaddingKey : '',
      xPaddingHeader: typeof extra.xPaddingHeader === 'string' ? extra.xPaddingHeader : '',
      xPaddingPlacement: typeof extra.xPaddingPlacement === 'string' ? extra.xPaddingPlacement : '',
      xPaddingMethod: typeof extra.xPaddingMethod === 'string' ? extra.xPaddingMethod : '',
      noSSEHeader: extra.noSSEHeader === true,
      scMaxEachPostBytes:
        typeof extra.scMaxEachPostBytes === 'string' || typeof extra.scMaxEachPostBytes === 'number'
          ? String(extra.scMaxEachPostBytes)
          : '',
      scMinPostsIntervalMs:
        typeof extra.scMinPostsIntervalMs === 'string' || typeof extra.scMinPostsIntervalMs === 'number'
          ? String(extra.scMinPostsIntervalMs)
          : '',
      scMaxBufferedPosts: typeof extra.scMaxBufferedPosts === 'number' ? extra.scMaxBufferedPosts : 0,
      uplinkHTTPMethod: typeof extra.uplinkHTTPMethod === 'string' ? extra.uplinkHTTPMethod : '',
      sessionPlacement:
        typeof extra.sessionIDPlacement === 'string'
          ? extra.sessionIDPlacement
          : typeof extra.sessionPlacement === 'string'
            ? extra.sessionPlacement
            : '',
      sessionKey:
        typeof extra.sessionIDKey === 'string'
          ? extra.sessionIDKey
          : typeof extra.sessionKey === 'string'
            ? extra.sessionKey
            : '',
      seqPlacement: typeof extra.seqPlacement === 'string' ? extra.seqPlacement : '',
      seqKey: typeof extra.seqKey === 'string' ? extra.seqKey : '',
      uplinkDataPlacement: typeof extra.uplinkDataPlacement === 'string' ? extra.uplinkDataPlacement : '',
      uplinkDataKey: typeof extra.uplinkDataKey === 'string' ? extra.uplinkDataKey : '',
      uplinkChunkSize:
        typeof extra.uplinkChunkSize === 'string' || typeof extra.uplinkChunkSize === 'number'
          ? String(extra.uplinkChunkSize)
          : '',
      downloadSettingsRaw: extra.downloadSettings ? JSON.stringify(extra.downloadSettings, null, 2) : '',
      xmuxRaw: extra.xmux ? JSON.stringify(extra.xmux, null, 2) : '',
    }
  } catch {
    return defaults
  }
}

/**
 * Parse VLESS protocol URL
 * Format: vless://uuid@server:port?params#name
 * Reference: https://github.com/XTLS/Xray-core/discussions/716
 */
export function parseVLessUrl(url: string): (Partial<V2rayConfig> & { protocol: 'vless' }) | null {
  try {
    if (!url.startsWith('vless://')) {
      return null
    }

    const parsed = new URL(url)
    const params = parsed.searchParams

    // Get network type
    const netType = normalizeVlessNetworkType(params.get('type') ?? '')
    if (!netType) return null
    if (netType === 'xdrive' && params.get('service') !== 'local') return null
    if (netType === 'hysteria' && !params.get('auth')) return null
    const grpcMode = netType === 'grpc' ? parseGrpcMode(params.get('mode')) : 'gun'
    if (grpcMode === null) return null

    return {
      id: decodeURIComponent(parsed.username),
      add: parsed.hostname,
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 443,
      ps: decodeURIComponent(parsed.hash.slice(1) || ''),
      // Protocol fields
      // VMess `scy` remains a typed cipher selector. VLESS Encryption is a
      // separate Xray account field and must be preserved verbatim.
      scy: 'none',
      vlessEncryption: params.get('encryption') || 'none',
      aid: 0,
      // Transport fields (4.3)
      net: netType,
      type: (params.get('headerType') || 'none') as V2rayConfig['type'],
      host: params.get('host') || '',
      path: getPathValue(params, netType),
      // gRPC specific
      grpcMode,
      grpcAuthority: params.get('authority') || '',
      // XHTTP specific
      xhttpMode: netType === 'xhttp' ? params.get('mode') || '' : '',
      xhttpExtra: params.get('extra') || '',
      ...parseXhttpExtra(params.get('extra') || ''),
      protocol: 'vless',
      // TLS fields (4.4)
      tls: (params.get('security') || 'none') as V2rayConfig['tls'],
      fp: params.get('fp') || '',
      sni: params.get('sni') || '',
      alpn: params.get('alpn') || '',
      ech: params.get('ech') || '',
      // XTLS flow
      flow: (params.get('flow') || 'none') as V2rayConfig['flow'],
      // Reality fields
      pbk: params.get('pbk') || '',
      sid: params.get('sid') || '',
      spx: params.get('spx') || '',
      pqv: params.get('pqv') || '',
      // Other
      allowInsecure: parseAllowInsecure(params),
      mux: parseBoolParam(params.get('mux') ?? params.get('muxEnabled')),
      concurrency: parseVlessMuxConcurrency(params.get('concurrency')),
      xudpConcurrency: parseVlessMuxConcurrency(params.get('xudpConcurrency')),
      xudpProxyUDP443: parseVlessMuxUdp443(params.get('xudpProxyUDP443')),
      hysteriaAuth: netType === 'hysteria' ? (params.get('auth') ?? '') : undefined,
      v: '',
    }
  } catch {
    return null
  }
}

function parseVlessMuxConcurrency(value: string | null): number | undefined {
  if (value === null) return undefined
  const parsed = Number(value)
  if (!VLESS_MUX_CONCURRENCY_PATTERN.test(value) || parsed < -32768 || parsed > 32767) {
    throw new Error('Invalid VLESS mux concurrency')
  }
  return parsed
}

function parseVlessMuxUdp443(value: string | null): V2rayConfig['xudpProxyUDP443'] {
  if (value === null) return undefined
  if (value === 'reject' || value === 'allow' || value === 'skip') return value
  throw new Error('Invalid VLESS mux UDP/443 policy')
}

/**
 * Parse V2Ray (VMess/VLESS) protocol URL
 */
export function parseV2rayUrl(url: string): (Partial<V2rayConfig> & { protocol: 'vmess' | 'vless' }) | null {
  if (url.startsWith('vmess://')) {
    return parseVMessUrl(url)
  }

  if (url.startsWith('vless://')) {
    return parseVLessUrl(url)
  }

  return null
}

/**
 * Detect protocol from URL and parse accordingly
 */
export function parseNodeUrl(
  url: string,
):
  | { type: 'http'; data: ReturnType<typeof parseHTTPUrl> }
  | { type: 'socks5'; data: ReturnType<typeof parseSocks5Url> }
  | { type: 'ss'; data: ReturnType<typeof parseSSUrl> }
  | { type: 'ssr'; data: ReturnType<typeof parseSSRUrl> }
  | { type: 'trojan'; data: ReturnType<typeof parseTrojanUrl> }
  | { type: 'tuic'; data: ReturnType<typeof parseTuicUrl> }
  | { type: 'juicity'; data: ReturnType<typeof parseJuicityUrl> }
  | { type: 'hysteria2'; data: ReturnType<typeof parseHysteria2Url> }
  | { type: 'anytls'; data: ReturnType<typeof parseAnytlsUrl> }
  | { type: 'masque'; data: ReturnType<typeof parseMasqueUrl> }
  | { type: 'mieru'; data: ReturnType<typeof parseMieruUrl> }
  | { type: 'v2ray'; data: ReturnType<typeof parseV2rayUrl> }
  | null {
  const trimmedUrl = url.trim()

  if (trimmedUrl.startsWith('http://') || trimmedUrl.startsWith('https://')) {
    const data = parseHTTPUrl(trimmedUrl)
    return data ? { type: 'http', data } : null
  }

  if (trimmedUrl.startsWith('socks5://')) {
    const data = parseSocks5Url(trimmedUrl)
    return data ? { type: 'socks5', data } : null
  }

  if (trimmedUrl.startsWith('ss://')) {
    const data = parseSSUrl(trimmedUrl)
    return data ? { type: 'ss', data } : null
  }

  if (trimmedUrl.startsWith('ssr://')) {
    const data = parseSSRUrl(trimmedUrl)
    return data ? { type: 'ssr', data } : null
  }

  if (trimmedUrl.startsWith('trojan://') || trimmedUrl.startsWith('trojan-go://')) {
    const data = parseTrojanUrl(trimmedUrl)
    return data ? { type: 'trojan', data } : null
  }

  if (trimmedUrl.startsWith('tuic://')) {
    const data = parseTuicUrl(trimmedUrl)
    return data ? { type: 'tuic', data } : null
  }

  if (trimmedUrl.startsWith('juicity://')) {
    const data = parseJuicityUrl(trimmedUrl)
    return data ? { type: 'juicity', data } : null
  }

  if (trimmedUrl.startsWith('hysteria2://') || trimmedUrl.startsWith('hy2://')) {
    const data = parseHysteria2Url(trimmedUrl)
    return data ? { type: 'hysteria2', data } : null
  }

  if (trimmedUrl.startsWith('anytls://')) {
    const data = parseAnytlsUrl(trimmedUrl)
    return data ? { type: 'anytls', data } : null
  }

  if (trimmedUrl.startsWith('masque://')) {
    const data = parseMasqueUrl(trimmedUrl)
    return data ? { type: 'masque', data } : null
  }

  if (trimmedUrl.startsWith('mierus://')) {
    const data = parseMieruUrl(trimmedUrl)
    return data ? { type: 'mieru', data } : null
  }

  if (trimmedUrl.startsWith('vmess://') || trimmedUrl.startsWith('vless://')) {
    const data = parseV2rayUrl(trimmedUrl)
    return data ? { type: 'v2ray', data } : null
  }

  return null
}

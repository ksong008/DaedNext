import type { MieruConfig } from './mieru'

/**
 * Supported proxy protocol types
 */
export type ProxyProtocol =
  | 'http'
  | 'https'
  | 'socks5'
  | 'ss'
  | 'ssr'
  | 'trojan'
  | 'trojan-go'
  | 'tuic'
  | 'juicity'
  | 'hysteria2'
  | 'anytls'
  | 'mierus'
  | 'masque'
  | 'vmess'
  | 'vless'

/**
 * V2Ray schema (VMess/VLESS)
 * Based on XTLS/Xray-core share link standard proposal:
 * https://github.com/XTLS/Xray-core/discussions/716
 */
export interface V2rayConfig {
  protocol?: 'vmess' | 'vless'
  // Basic info (4.1)
  ps: string // descriptive-text
  add: string // remote-host
  port: number // remote-port
  id: string // uuid
  // Protocol fields (4.2)
  aid: number // alterId (VMess only, deprecated for AEAD)
  scy: 'auto' | 'aes-128-gcm' | 'chacha20-poly1305' | 'none' | 'zero' // encryption
  /** VLESS Encryption account string (Xray mlkem768x25519plus.* form). */
  vlessEncryption?: string
  // Transport fields (4.3)
  net: 'tcp' | 'kcp' | 'ws' | 'http' | 'h2' | 'grpc' | 'httpupgrade' | 'xhttp' | 'meek' | 'hysteria' | 'xdrive'
  type: 'none' | 'http' | 'srtp' | 'utp' | 'wechat-video' | 'dtls' | 'wireguard' // headerType (mKCP/TCP)
  host: string // host (WebSocket/HTTP/2/3/HTTPUpgrade/XHTTP)
  path: string // path (WebSocket/HTTP/2/3/HTTPUpgrade/XHTTP) or serviceName (gRPC) or seed (mKCP)
  // gRPC specific
  grpcMode: 'gun' | 'multi' // mode
  grpcAuthority: string // authority
  // XHTTP specific
  xhttpMode: string // mode
  xhttpExtra: string // extra
  xPaddingBytes: string
  xPaddingObfsMode: boolean
  xPaddingKey: string
  xPaddingHeader: string
  xPaddingPlacement: string
  xPaddingMethod: string
  noSSEHeader: boolean
  scMaxEachPostBytes: string
  scMinPostsIntervalMs: string
  scMaxBufferedPosts: number
  uplinkHTTPMethod: string
  sessionPlacement: string
  sessionKey: string
  seqPlacement: string
  seqKey: string
  uplinkDataPlacement: string
  uplinkDataKey: string
  uplinkChunkSize: string
  downloadSettingsRaw: string
  xmuxRaw: string
  // TLS fields (4.4)
  tls: 'none' | 'tls' | 'reality' // security (removed 'xtls' as deprecated)
  fp: string // fingerprint
  sni: string // serverName
  alpn: string // alpn (comma-separated)
  ech: string // Encrypted Client Hello (echConfigList)
  // XTLS/VLESS flow
  flow: 'none' | 'xtls-rprx-vision' | 'xtls-rprx-vision-udp443'
  // Reality fields
  pbk: string // REALITY password (publicKey alias)
  sid: string // REALITY shortId
  spx: string // REALITY spiderX
  pqv: string // REALITY ML-DSA-65 public key (mldsa65Verify)
  // Other
  allowInsecure: boolean | null
  mux: boolean // VLESS mux and XUDP
  concurrency?: number
  xudpConcurrency?: number
  xudpProxyUDP443?: 'reject' | 'allow' | 'skip'
  hysteriaAuth?: string
  v: string // version (legacy)
}

/**
 * Shadowsocks (SS) schema
 */
export interface SSConfig {
  type: 'ss' | 'ss2022'
  method:
    | 'aes-128-gcm'
    | 'aes-256-gcm'
    | 'chacha20-poly1305'
    | 'chacha20-ietf-poly1305'
    | '2022-blake3-aes-128-gcm'
    | '2022-blake3-aes-256-gcm'
    | '2022-blake3-chacha20-poly1305'
  plugin: '' | 'simple-obfs' | 'v2ray-plugin'
  obfs: 'http' | 'tls'
  tls: '' | 'tls'
  path: string
  mode: string
  host: string
  password: string
  server: string
  port: number
  name: string
  impl: '' | 'chained' | 'transport'
}

/**
 * ShadowsocksR (SSR) schema
 */
export interface SSRConfig {
  method: 'aes-128-cfb' | 'aes-192-cfb' | 'aes-256-cfb'
  password: string
  server: string
  port: number
  name: string
  proto: 'origin'
  protoParam: string
  obfs: 'http_simple'
  obfsParam: string
}

/**
 * Trojan/Trojan-Go schema
 */
export interface TrojanConfig {
  name: string
  server: string
  peer: string
  alpn: string
  host: string
  path: string
  allowInsecure: boolean | null
  port: number
  password: string
  method: 'origin' | 'shadowsocks'
  ssCipher: 'aes-128-gcm' | 'aes-256-gcm' | 'chacha20-poly1305' | 'chacha20-ietf-poly1305'
  ssPassword: string
  obfs: 'none' | 'websocket' | 'httpupgrade' | 'grpc'
}

/**
 * TUIC schema
 */
export interface TuicConfig {
  name: string
  server: string
  port: number
  uuid: string
  password: string
  allowInsecure: boolean | null
  disable_sni: boolean
  sni: string
  congestion_control: string
  alpn: string
  udp_relay_mode: string
}

/**
 * Juicity schema
 */
export interface JuicityConfig {
  name: string
  server: string
  port: number
  uuid: string
  password: string
  allowInsecure: boolean | null
  pinned_certchain_sha256: string
  sni: string
  congestion_control: string
}

/**
 * Hysteria2 schema
 */
export interface Hysteria2Config {
  name: string
  server: string
  port: number
  auth: string
  sni: string
  ports?: string
  obfs: '' | 'salamander'
  obfsPassword: string
  /** null inherits the global TLS verification policy. */
  allowInsecure: boolean | null
  pinSHA256: string
  maxTx: string
  maxRx: string
}

/**
 * AnyTLS schema
 */
export interface AnytlsConfig {
  name: string
  server: string
  port: number
  auth: string
  sni: string
  allowInsecure: boolean | null
}

/**
 * HTTP/HTTPS schema
 */
export interface HTTPConfig {
  protocol?: 'http' | 'https'
  username: string
  password: string
  host: string
  port: number
  name: string
  sni: string
  allowInsecure: boolean | null
  transport: boolean
  transportHost: string
  transportPath: string
  tlsImplementation: 'tls' | 'utls'
  alpn: string
  utlsImitate: string
}

/**
 * SOCKS5 schema
 */
export interface Socks5Config {
  username: string
  password: string
  host: string
  port: number
  name: string
}

/**
 * Explicit CONNECT-UDP/MASQUE source shape.
 *
 * The transport selects the wire protocol and its ALPN (`h2` or `h3`).
 * Ordinary HTTP(S) proxy links are intentionally represented separately.
 */
export interface MasqueConfig {
  name: string
  host: string
  port: number
  transport: 'h2' | 'h3'
  authentication: 'none' | 'basic'
  username: string
  password: string
  targetTemplate: string
  sni: string
  allowInsecure: boolean
}

/**
 * URL generation parameters
 */
export interface GenerateURLParams {
  username?: string
  password?: string
  protocol: string
  host: string
  port: number
  params?: Record<string, unknown>
  hash: string
  path?: string
}

/**
 * Hysteria2 URL generation parameters
 */
export interface GenerateHysteria2URLParams {
  protocol: string
  auth: string
  host: string
  port: number
  params: Record<string, string | number | boolean>
  hash?: string
}

/**
 * Parse result type union
 */
export type ParseResult =
  | { type: 'http'; data: Partial<HTTPConfig> & { protocol: 'http' | 'https' } }
  | { type: 'socks5'; data: Partial<Socks5Config> }
  | { type: 'ss'; data: Partial<SSConfig> }
  | { type: 'ssr'; data: Partial<SSRConfig> }
  | { type: 'trojan'; data: Partial<TrojanConfig> }
  | { type: 'tuic'; data: Partial<TuicConfig> }
  | { type: 'juicity'; data: Partial<JuicityConfig> }
  | { type: 'hysteria2'; data: Partial<Hysteria2Config> }
  | { type: 'anytls'; data: Partial<AnytlsConfig> }
  | { type: 'mieru'; data: MieruConfig }
  | { type: 'masque'; data: Partial<MasqueConfig> }
  | { type: 'v2ray'; data: Partial<V2rayConfig> & { protocol: 'vmess' | 'vless' } }

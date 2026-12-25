import type { z } from 'zod'

import type {
  anytlsSchema,
  httpSchema,
  hysteria2Schema,
  juicitySchema,
  socks5Schema,
  ssrSchema,
  ssSchema,
  trojanSchema,
  tuicSchema,
  v2raySchema,
} from './schema'
import type { GlobalInput } from '~/apis/types'

import { DEFAULT_RESIDENT_RUNTIME_PROFILE, Policy } from '~/apis/types'
import { DEFAULT_DNS_BOOTSTRAP_LINE } from './dns'
import { DialMode, LogLevel, TcpCheckHttpMethod, TLSImplementation, UTLSImitate } from './misc'

function defaultEndpointURL() {
  if (import.meta.env.DEV && location.protocol && location.hostname) {
    return `${location.protocol}//${location.hostname}:2023/api`
  }
  if (location.origin && location.origin !== 'null') {
    return `${location.origin}/api`
  }
  return 'http://127.0.0.1:2023/api'
}

export const DEFAULT_ENDPOINT_URL = defaultEndpointURL()

export const DEFAULT_LOG_LEVEL = LogLevel.error
export const DEFAULT_TPROXY_PORT = 12345
export const DEFAULT_TPROXY_PORT_PROTECT = true
export const DEFAULT_SO_MARK_FROM_DAE = 0
export const DEFAULT_ALLOW_INSECURE = false
export const DEFAULT_CHECK_INTERVAL_SECONDS = 30
export const DEFAULT_CHECK_TOLERANCE_MS = 0
export const DEFAULT_SNIFFING_TIMEOUT_MS = 100
export const DEFAULT_UDP_CHECK_DNS = ['dns.google:53', '8.8.8.8', '2001:4860:4860::8888']
export const DEFAULT_TCP_CHECK_URL = ['http://cp.cloudflare.com', '1.1.1.1', '2606:4700:4700::1111']
export const DEFAULT_DIAL_MODE = DialMode.domain
export const DEFAULT_TCP_CHECK_HTTP_METHOD = TcpCheckHttpMethod.HEAD
export const DEFAULT_DISABLE_WAITING_NETWORK = false
export const DEFAULT_AUTO_CONFIG_KERNEL_PARAMETER = true
export const DEFAULT_TLS_IMPLEMENTATION = TLSImplementation.tls
export const DEFAULT_UTLS_IMITATE = UTLSImitate.chrome_auto
export const DEFAULT_MPTCP = false
export const DEFAULT_ENABLE_LOCAL_TCP_FAST_REDIRECT = false
export const DEFAULT_PPROF_PORT = 0
export const DEFAULT_BANDWIDTH_MAX_TX = '200 mbps'
export const DEFAULT_BANDWIDTH_MAX_RX = '1 gbps'
export const DEFAULT_FALLBACK_RESOLVER = '8.8.8.8:53'

export const DEFAULT_CONFIG_NAME = 'global'
export const DEFAULT_DNS_NAME = 'default'
export const DEFAULT_ROUTING_NAME = 'default'
export const DEFAULT_GROUP_NAME = 'default'

export function DEFAULT_CONFIG_WITH_LAN_INTERFACEs(interfaces: string[] = []): GlobalInput {
  return {
    residentRuntimeProfile: DEFAULT_RESIDENT_RUNTIME_PROFILE,
    logLevel: DEFAULT_LOG_LEVEL,
    tproxyPort: DEFAULT_TPROXY_PORT,
    tproxyPortProtect: DEFAULT_TPROXY_PORT_PROTECT,
    pprofPort: DEFAULT_PPROF_PORT,
    soMarkFromDae: DEFAULT_SO_MARK_FROM_DAE,
    allowInsecure: DEFAULT_ALLOW_INSECURE,
    checkInterval: `${DEFAULT_CHECK_INTERVAL_SECONDS}s`,
    checkTolerance: `${DEFAULT_CHECK_TOLERANCE_MS}ms`,
    sniffingTimeout: `${DEFAULT_SNIFFING_TIMEOUT_MS}ms`,
    lanInterface: interfaces,
    wanInterface: ['auto'],
    udpCheckDns: DEFAULT_UDP_CHECK_DNS,
    tcpCheckUrl: DEFAULT_TCP_CHECK_URL,
    tcpCheckHttpMethod: DEFAULT_TCP_CHECK_HTTP_METHOD,
    dialMode: DEFAULT_DIAL_MODE,
    autoConfigKernelParameter: DEFAULT_AUTO_CONFIG_KERNEL_PARAMETER,
    tlsImplementation: DEFAULT_TLS_IMPLEMENTATION,
    utlsImitate: DEFAULT_UTLS_IMITATE,
    disableWaitingNetwork: DEFAULT_DISABLE_WAITING_NETWORK,
    enableLocalTcpFastRedirect: DEFAULT_ENABLE_LOCAL_TCP_FAST_REDIRECT,
    mptcp: DEFAULT_MPTCP,
    bandwidthMaxTx: DEFAULT_BANDWIDTH_MAX_TX,
    bandwidthMaxRx: DEFAULT_BANDWIDTH_MAX_RX,
    fallbackResolver: DEFAULT_FALLBACK_RESOLVER,
  }
}

export const DEFAULT_GROUP_POLICY = Policy.Random

export const DEFAULT_ROUTING = `
pname(NetworkManager, systemd-resolved, dnsmasq) -> must_direct
dip(geoip:private) -> direct
dip(geoip:cn) -> direct
domain(geosite:cn) -> direct
fallback: ${DEFAULT_GROUP_NAME}
`.trim()

export const DEFAULT_DNS = `
${DEFAULT_DNS_BOOTSTRAP_LINE}
upstream {
  alidns: 'udp://223.5.5.5:53'
  googledns: 'tcp+udp://8.8.8.8:53'
}
routing {
  request {
    qname(geosite:cn) -> alidns
    fallback: googledns
  }
}
`.trim()

export const DEFAULT_V2RAY_FORM_VALUES: z.infer<typeof v2raySchema> = {
  type: 'none',
  tls: 'none',
  net: 'tcp',
  scy: 'auto',
  vlessEncryption: 'none',
  add: '',
  aid: 0,
  allowInsecure: false,
  mux: false,
  alpn: '',
  ech: '',
  flow: 'none',
  host: '',
  id: '',
  path: '',
  port: 0,
  ps: '',
  v: '',
  sni: '',
  // gRPC specific
  grpcMode: 'gun',
  grpcAuthority: '',
  // XHTTP specific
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
  // Reality-specific fields
  pbk: '',
  fp: '',
  sid: '',
  spx: '',
  pqv: '',
}

export const DEFAULT_SS_FORM_VALUES: z.infer<typeof ssSchema> = {
  type: 'ss',
  plugin: '',
  method: 'aes-128-gcm',
  obfs: 'http',
  host: '',
  impl: '',
  mode: '',
  name: '',
  password: '',
  path: '',
  port: 0,
  server: '',
  tls: '',
}

export const DEFAULT_SSR_FORM_VALUES: z.infer<typeof ssrSchema> = {
  method: 'aes-128-cfb',
  proto: 'origin',
  obfs: 'http_simple',
  name: '',
  obfsParam: '',
  password: '',
  port: 0,
  protoParam: '',
  server: '',
}

export const DEFAULT_TROJAN_FORM_VALUES: z.infer<typeof trojanSchema> = {
  method: 'origin',
  obfs: 'none',
  allowInsecure: false,
  alpn: '',
  host: '',
  name: '',
  password: '',
  path: '',
  peer: '',
  port: 0,
  server: '',
  ssCipher: 'aes-128-gcm',
  ssPassword: '',
}

export const DEFAULT_TUIC_FORM_VALUES: z.infer<typeof tuicSchema> = {
  name: '',
  port: 0,
  server: '',
  alpn: '',
  congestion_control: '',
  disable_sni: false,
  allowInsecure: false,
  uuid: '',
  password: '',
  udp_relay_mode: '',
  sni: '',
}

export const DEFAULT_JUICITY_FORM_VALUES: z.infer<typeof juicitySchema> = {
  name: '',
  port: 0,
  server: '',
  congestion_control: '',
  allowInsecure: false,
  uuid: '',
  password: '',
  pinned_certchain_sha256: '',
  sni: '',
}

export const DEFAULT_HYSTERIA2_FORM_VALUES: z.infer<typeof hysteria2Schema> = {
  name: '',
  port: 443,
  server: '',
  auth: '',
  sni: '',
  ports: '',
  obfs: '',
  obfsPassword: '',
  allowInsecure: false,
  pinSHA256: '',
  maxTx: '',
  maxRx: '',
}

export const DEFAULT_ANYTLS_FORM_VALUES: z.infer<typeof anytlsSchema> = {
  name: '',
  port: 443,
  server: '',
  auth: '',
  sni: '',
  allowInsecure: false,
}

export const DEFAULT_HTTP_FORM_VALUES: z.infer<typeof httpSchema> = {
  alpn: '',
  allowInsecure: false,
  host: '',
  name: '',
  password: '',
  port: 0,
  sni: '',
  tlsImplementation: 'tls',
  transport: false,
  transportHost: '',
  transportPath: '',
  username: '',
  utlsImitate: '',
}

export const DEFAULT_SOCKS5_FORM_VALUES: z.infer<typeof socks5Schema> = {
  host: '',
  name: '',
  password: '',
  port: 0,
  username: '',
}

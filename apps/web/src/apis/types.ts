export enum Policy {
  Random = 'random',
  Fixed = 'fixed',
  MinAvg10 = 'min_avg10',
  MinMovingAvg = 'min_moving_avg',
  Min = 'min',
}

export interface PolicyParam {
  key?: string | null
  val: string
}

export interface ImportArgument {
  link: string
  tag?: string | null
  useProxy?: boolean
  fetchDns?: string | null
  nodeDns?: string | null
  excludeKeywords?: string | null
}

export const RESIDENT_RUNTIME_PROFILES = ['auto', 'low-memory', 'balanced', 'high-performance'] as const
export type ResidentRuntimeProfile = (typeof RESIDENT_RUNTIME_PROFILES)[number]
export const DEFAULT_RESIDENT_RUNTIME_PROFILE: ResidentRuntimeProfile = 'auto'

export interface GlobalInput {
  residentRuntimeProfile?: ResidentRuntimeProfile
  logLevel?: string
  tproxyPort?: number
  tproxyPortProtect?: boolean
  pprofPort?: number
  soMarkFromDae?: number
  allowInsecure?: boolean
  checkInterval?: string
  checkTolerance?: string
  sniffingTimeout?: string
  lanInterface?: string[]
  wanInterface?: string[]
  udpCheckDns?: string[]
  tcpCheckUrl?: string[]
  dialMode?: string
  tcpCheckHttpMethod?: string
  tcpCheckHttpStatus?: string
  disableWaitingNetwork?: boolean
  autoConfigKernelParameter?: boolean
  tlsImplementation?: string
  utlsImitate?: string
  fallbackResolver?: string
  mptcp?: boolean
  enableLocalTcpFastRedirect?: boolean
  bandwidthMaxTx?: string
  bandwidthMaxRx?: string
}

export interface NodeResource {
  id: string
  link: string
  name: string
  address: string
  protocol: string
  transport?: string | null
  tag?: string | null
  subscriptionID?: string | null
}

export interface NodeCollection {
  totalCount: number
  items: NodeResource[]
}

export interface SectionSummaryResource {
  id: string
  name: string
  selected: boolean
  version: number
  parseStatus?: string | null
  parseError?: string | null
}

export interface SubscriptionResource {
  id: string
  tag?: string | null
  status: string
  link: string
  info: string
  updatedAt: string
  cronExp: string
  cronEnable: boolean
  useProxy: boolean
  fetchDns?: string | null
  nodeDns?: string | null
  excludeKeywords?: string | null
  nodeCount: number
  nodes: NodeCollection
}

export interface SubscriptionSummaryResource {
  id: string
  tag?: string | null
  status: string
  link: string
  info: string
  updatedAt: string
  cronExp: string
  cronEnable: boolean
  useProxy: boolean
  fetchDns?: string | null
  nodeDns?: string | null
  excludeKeywords?: string | null
  nodeCount: number
}

export type NameCondition =
  | { nameRegex: string }
  | { protocol: string }
  | { all: NameCondition[] }
  | { any: NameCondition[] }
  | { not: NameCondition }
export interface SubscriptionNameFilter {
  version: 1
  include?: string
  exclude?: string
  protocols?: string[]
  condition?: NameCondition
}
export interface GroupSubscriptionResource {
  nameFilter?: SubscriptionNameFilter | null
  nameFilterRegex?: string | null
  matchedCount: number
  subscription: {
    id: string
    updatedAt: string
    tag?: string | null
    link: string
    status: string
    info: string
  }
  matchedNodes: NodeResource[]
}

export type PoolPreset = 'info_nodes' | 'high_multiplier'
export interface PoolFilter {
  version: 1
  rules: Omit<SubscriptionNameFilter, 'version'>[]
  globalExclude: { presets: PoolPreset[]; regex: string }
}
export interface PoolFields {
  subscriptionScope?: 'selected' | 'all'
  nodeFilter?: PoolFilter | null
  excludedSubscriptionIds?: number[]
}
export interface FixedWarning {
  changeId: string
  updatedAt: string
  changedFields: ('address' | 'port' | 'protocol' | 'auth' | 'parameters')[]
}
export interface PoolState extends PoolFields {
  followSubscriptionUpdates?: boolean
  pendingWarning?: FixedWarning | null
  dormantSourceFilters?: DAEBundleGroupSubscription[]
  fixedIssue?: string | null
  referenced?: boolean
  inputVersion?: number
}
export interface GroupResource extends PoolState {
  id: string
  name: string
  version: number
  nodes: NodeResource[]
  subscriptions: GroupSubscriptionResource[]
  policy: Policy
  policyParams: PolicyParam[]
}

export interface GroupSummarySubscriptionResource {
  nameFilter?: SubscriptionNameFilter | null
  nameFilterRegex?: string | null
  matchedCount: number
  subscription: {
    id: string
    updatedAt: string
    tag?: string | null
    link: string
    status: string
    info: string
  }
  sampleMatchedNodes: NodeResource[]
}

export interface GroupSummaryResource extends PoolState {
  id: string
  name: string
  policy: Policy
  policyParams: PolicyParam[]
  version: number
  nodeCount: number
  subscriptionCount: number
  firstNode?: NodeResource | null
  sampleNodes: NodeResource[]
  materializedCandidateCount: number
  sampleMaterializedCandidates: NodeResource[]
  currentNode?: NodeResource | null
  bestNode?: NodeResource | null
  runtimeSelectedNode?: NodeResource | null
  runtimeSelectedNetworkType?: string | null
  runtimeSelectedLatencyMs?: number | null
  runtimeSelectionSource?: string | null
  runtimeAliveCandidateCount?: number | null
  runtimeTcpInitializing?: boolean | null
  runtimeCandidateCount?: number | null
  subscriptions: GroupSummarySubscriptionResource[]
}

export interface ConfigGlobal {
  residentRuntimeProfile: ResidentRuntimeProfile
  logLevel: string
  tproxyPort: number
  allowInsecure: boolean
  checkInterval: string
  checkTolerance: string
  lanInterface: string[]
  wanInterface: string[]
  udpCheckDns: string[]
  tcpCheckUrl: string[]
  fallbackResolver: string
  dialMode: string
  tcpCheckHttpMethod: string
  tcpCheckHttpStatus?: string
  disableWaitingNetwork: boolean
  autoConfigKernelParameter: boolean
  sniffingTimeout: string
  tlsImplementation: string
  utlsImitate: string
  tproxyPortProtect: boolean
  soMarkFromDae: number
  pprofPort: number
  enableLocalTcpFastRedirect: boolean
  mptcp: boolean
  bandwidthMaxTx: string
  bandwidthMaxRx: string
}

export interface ConfigResource {
  id: string
  name: string
  selected: boolean
  global: ConfigGlobal
  rawGlobal: string
  parseError?: string | null
}

export type GeodataKind = 'geosite' | 'geoip'

export interface GeodataProgress {
  generation: number
  phase: 'connecting' | 'downloading' | 'validating' | 'writing' | 'done' | 'failed'
  bytes: number
  total?: number | null
  changed?: boolean
  runtimeReloadRequired?: boolean
  reason?: 'timeout' | 'invalid' | 'transfer'
}

export type GeodataJobs = Record<GeodataKind, GeodataProgress | null>

export interface GeodataResource {
  available: boolean
  version: string
  categoryCount: number
  ruleCount?: number
  cidrCount?: number
  fileSize?: number
  sha256?: string | null
  updatedAt?: string | null
  lastError?: string | null
}

export interface GeodataView {
  geosite: GeodataResource
  geoip: GeodataResource
  updated?: GeodataKind
  runtimeReloadRequired?: boolean
  runtimeReloaded?: boolean
  runtimeReloadSource?: string
  runtimeReloadElapsed?: string
  runtimeReloadStatus?: unknown
  runtimeReloadMessage?: string
}

export interface GeodataSourceResource {
  kind: GeodataKind
  url: string
  defaultUrl: string
  usingDefault: boolean
  sourceType?: 'release' | 'direct'
  useProxy?: boolean
}

export interface GeodataSettingsView {
  geosite: GeodataSourceResource
  geoip: GeodataSourceResource
}

export interface GeodataUpdateResult {
  geosite?: GeodataResource
  geoip?: GeodataResource
  updated: GeodataKind
  runtimeReloadRequired?: boolean
  runtimeReloaded?: boolean
  runtimeReloadSource?: string
  runtimeReloadElapsed?: string
  runtimeReloadStatus?: unknown
  runtimeReloadMessage?: string
}

export interface ConfigPreviewResult {
  global: string
  parsedGlobal: ConfigGlobal
}

export interface DAEBundleDefaults {
  configId?: number
  dnsId?: number
  routingId?: number
  groupId?: number
}

export interface DAEBundleSelected {
  configId?: number
  dnsId?: number
  routingId?: number
}

export interface DAEBundleConfig {
  id: number
  name: string
  global: string
}

export interface DAEBundleDNS {
  id: number
  name: string
  dns: string
}

export interface DAEBundleRouting {
  id: number
  name: string
  routing: string
}

export interface DAEBundleSubscription {
  id: number
  updatedAt: string
  link: string
  cronExp: string
  cronEnable: boolean
  useProxy: boolean
  fetchDns?: string | null
  nodeDns?: string | null
  excludeKeywords?: string | null
  status: string
  info: string
  tag?: string | null
}

export interface DAEBundleNode {
  id: number
  link: string
  name: string
  address: string
  protocol: string
  tag?: string | null
  subscriptionId?: number | null
}

export interface DAEBundleGroupSubscription {
  subscriptionId: number
  nameFilter?: SubscriptionNameFilter | null
  nameFilterRegex?: string | null
}

export interface DAEBundleGroup extends PoolFields {
  followSubscriptionUpdates?: boolean
  id: number
  name: string
  policy: Policy
  policyParams: PolicyParam[]
  nodeIds: number[]
  subscriptionBindings: DAEBundleGroupSubscription[]
}

export interface DAEBundleGroupSortState {
  version: 1
  groupSortableKeys: string[]
  groupSortOrders: Record<string, { nodes: string[]; subscriptions: string[] }>
}

export interface DAEBundle {
  schemaVersion: number
  exportedAt: string
  mode: string
  defaults: DAEBundleDefaults
  selected: DAEBundleSelected
  configs: DAEBundleConfig[]
  dnss: DAEBundleDNS[]
  routings: DAEBundleRouting[]
  subscriptions: DAEBundleSubscription[]
  nodes: DAEBundleNode[]
  groups: DAEBundleGroup[]
  groupSortState?: DAEBundleGroupSortState | null
}

export interface DAEConfigFileExportResult {
  filename: string
  content: string
  warnings?: DAEConfigFileIssue[]
}

export interface DAEConfigFileImportResult {
  imported: boolean
  warnings?: DAEConfigFileIssue[]
}

export interface DAEConfigFilePreviewResult {
  bundle: DAEBundle
  warnings?: DAEConfigFileIssue[]
}

export type DAEConfigFileIssueLevel = 'info' | 'warn' | 'lossy'

export interface DAEConfigFileIssue {
  level: DAEConfigFileIssueLevel
  code: string
  message: string
}

export interface RoutingView {
  string: string
}

export interface DNSView {
  string: string
  routing: {
    request: RoutingView
    response: RoutingView
  }
}

export interface RoutingResource {
  id: string
  name: string
  selected: boolean
  routing: RoutingView
}

export interface DNSResource {
  id: string
  name: string
  selected: boolean
  dns: DNSView
}

export interface UserResource {
  username: string
  name?: string | null
  avatar?: string | null
}

export interface InterfaceAddressDetail {
  family?: string
  local: string
  prefixlen?: number
  scope?: string | null
}

export interface InterfaceResource {
  name: string
  index: number
  up: boolean
  recommendedLan?: boolean
  addresses: string[]
  addressDetails?: InterfaceAddressDetail[]
  defaultRoutes?: Array<{
    ipVersion?: string
    gateway?: string | null
    source?: string | null
  }>
}

export interface GeneralResourceCounts {
  configs: number
  dns: number
  routings: number
  groups: number
  nodes: number
  subscriptions: number
  logs: number
}

export interface GeneralDaemonState {
  residentRuntimeProfile?: { name: Exclude<ResidentRuntimeProfile, 'auto'>; environmentOverride: boolean }
  running: boolean
  modified: boolean
  version: string
  netnsLinkMode?: string
  attachBackend?: string
  runtime?: RuntimeOverviewRuntimeState
  runtimeRevision?: RuntimeRevisionReport
}

export interface GeneralStateView {
  general: {
    dae: GeneralDaemonState
    counts: GeneralResourceCounts
    interfaces: InterfaceResource[]
  }
}

export interface RuntimeOverviewRuntimeState {
  running?: boolean
  state?: string
  attachBackend?: string | null
  netnsLinkMode?: string | null
  fakeRuntime?: boolean
  residentRuntimeStarted?: boolean
  startedAt?: string | null
  lastTransitionAt?: string | null
  reloadCount?: number
  stopCount?: number
  activeGeneration?: string | null
  lastError?: string | null
  pendingProcessTransition?: Record<string, unknown> | null
  cleanup?: {
    running?: boolean
    state?: string
    lastError?: string | null
  } | null
  apply?: {
    generationId?: string | null
    phase?: string | null
    rollbackResult?: string | null
    reconciliationRequired?: boolean
    updatedAt?: string | null
  } | null
  applyCoordinator?: {
    state?: string
    activeIntent?: number | null
    activeSource?: string | null
    lastCompletedIntent?: number | null
    lastResult?: string | null
    coalescedCount?: number
    supersededCount?: number
    updatedAt?: string | null
  } | null
  startupEvidence?: {
    cgroupPname?: {
      source?: string | null
      semantics?: string | null
      coreStatus?: string | null
      coreEnabled?: boolean
      currentTaskArgvEnabled?: boolean
      nonCoreTaskCommEnabled?: boolean
    } | null
  } | null
  residentDataplane?: {
    metrics?: {
      resources?: {
        manualProbe?: {
          concurrency?: {
            value?: number
            source?: string
            default?: number
            min?: number
            max?: number
          }
        }
      }
    }
  }
}

export interface RuntimeRevisionSection {
  id?: number | null
  version?: number | null
}

export interface RuntimeRevisionIdentity {
  blockedGroups?: string[]
  config?: RuntimeRevisionSection | null
  dns?: RuntimeRevisionSection | null
  routing?: RuntimeRevisionSection | null
  groupVersionSum?: number
  groupIds?: string
  externalInputVersion?: number
}

export interface RuntimeRevisionReport {
  desired?: RuntimeRevisionIdentity | null
  active?: RuntimeRevisionIdentity | null
  desiredMatchesActive?: boolean
  pending?: boolean
  activeProductGeneration?: string | null
  persistedProductGeneration?: string | null
  activeResidentProbeGeneration?: number | null
  persistedResidentProbeGeneration?: number | null
  productGenerationMatches?: boolean | null
  probeGenerationMatches?: boolean
  activationIdentityConsistent?: boolean
  error?: string
}

export interface DNSCacheOverview {
  entries: number
  entryLimit: number
  firstHits: number
  firstMisses: number
  capacityEvictions: number
  upstreamExchanges: number
}

export interface TrafficOverviewQueryData {
  dnsCache?: DNSCacheOverview | null
  updatedAt: string
  uploadRate: number
  downloadRate: number
  uploadTotal: string
  downloadTotal: string
  activeConnections: number
  udpSessions: number
  cpuUsagePercent: number
  rssBytes: string
  heapLiveBytes: string
  goroutines: number
  trafficAvailable?: boolean
  trafficSampleStatus?: 'active' | 'temporarily-unavailable' | 'runtime-stopped' | 'unknown'
  trafficScope?: string
  directIncluded?: boolean
  counterEpoch?: number
  trafficAgeMs?: number | null
  lastTrafficSampleAt?: string | null
  sequence?: number
  runtime?: RuntimeOverviewRuntimeState
  runtimeRevision?: RuntimeRevisionReport
  samples: Array<{
    timestamp: string
    uploadRate: number
    downloadRate: number
  }>
}

export interface LatencyFamily {
  diagnostic?: {
    reason?: string | null
    httpStatus?: number | null
    elapsedMs?: number | null
    host?: string | null
  } | null
  error_kind?:
    | 'timeout'
    | 'dns_error'
    | 'connect_error'
    | 'tls_error'
    | 'http_error'
    | 'unsupported_family'
    | 'unknown'
    | null
  family: 'ipv4' | 'ipv6'
  probeType: string
  testedAt: string
  status: 'ok' | 'timeout' | 'failed' | 'not_applicable'
  alive: boolean
  latencyMs?: number | null
  lastSuccessMs?: number | null
  lastSuccessAt?: string | null
}
export interface NodeLatencyProbeResult {
  familyResults?: LatencyFamily[]
  ttlSec?: number
  serverOffset?: number
  sampledAt?: number
  needsRetest?: boolean
  rankFamily?: string
  expiredLatency?: { ms: number; family: 'ipv4' | 'ipv6' }
  id: string
  latencyMs?: number | null
  alive: boolean
  testedAt: string
  message?: string | null
}

export interface NodeLatencyJob {
  snapshotSeq?: number
  recovered?: boolean
  failedIds?: string[]
  unfinishedIds?: string[]
  partial?: number
  timeouts?: number
  revision?: number
  unfinished?: number
  saved?: number
  id: string
  status: string
  total: number
  completed: number
  succeeded: number
  failed: number
  queuedAt: string
  startedAt?: string | null
  finishedAt?: string | null
  message?: string | null
}

export interface NodeLatencyJobView {
  job: NodeLatencyJob | null
}

export type NodeLatencyProbeAdmission = 'started' | 'existing'

export interface NodeLatencyProbeResponse {
  items: NodeLatencyProbeResult[]
  admission: NodeLatencyProbeAdmission
  job: NodeLatencyJob
}

export interface LogEntry {
  id: number
  ts: string
  level: string
  message: string
  fields?: Record<string, string>
}

export interface LogSnapshot {
  items: LogEntry[]
  generation?: string
  visibleCount?: number
  earliestId?: number
  latestId?: number
  droppedCount?: number
  lastExitSummary?: {
    ts: string
    version: string
    stage: string
    errorCode: string
    opId?: string
    reason?: string
  } | null
  gap?: boolean
  nextBeforeId?: number
}
export interface LogRange {
  category?: string
  from?: number
  to?: number
  before_id?: number
  generation?: string
  snapshot_id?: number
  earliest_id?: number
}
export interface LogSettings {
  maxEntries: number
  maxBytes: number
  minMaxEntries: number
  maxMaxEntries: number
  minMaxBytes: number
  maxMaxBytes: number
}

export interface ConfigListView {
  configs: ConfigResource[]
}

export interface ConfigSummaryListView {
  configs: SectionSummaryResource[]
}

export interface GroupListView {
  groups: GroupResource[]
}

export interface GroupSummaryListView {
  groups: GroupSummaryResource[]
}

export interface NodeListView {
  nodes: NodeCollection
}

export interface SubscriptionListView {
  subscriptions: SubscriptionResource[]
}

export interface SubscriptionSummaryListView {
  subscriptions: SubscriptionSummaryResource[]
}

export interface RoutingListView {
  routings: RoutingResource[]
}

export interface RoutingSummaryListView {
  routings: SectionSummaryResource[]
}

export interface DNSListView {
  dnss: DNSResource[]
}

export interface DNSSummaryListView {
  dnss: SectionSummaryResource[]
}

export interface CurrentUserView {
  user: UserResource
}

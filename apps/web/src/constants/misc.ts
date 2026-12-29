import type { TFunction } from 'i18next'

export enum LogLevel {
  error = 'error',
  warn = 'warn',
  info = 'info',
  debug = 'debug',
  trace = 'trace',
}

export enum DialMode {
  ip = 'ip',
  domain = 'domain',
  domainP = 'domain+',
  domainPP = 'domain++',
}

export enum TcpCheckHttpMethod {
  HEAD = 'HEAD',
  GET = 'GET',
}

const statusPattern = /^[2-5]\d{2}$/
export function validCheckStatus(value: string) {
  return (
    value.trim() === '' || (value.length <= 256 && value.split(',').every((code) => statusPattern.test(code.trim())))
  )
}

export enum TLSImplementation {
  tls = 'tls',
  utls = 'utls',
}

export enum UTLSImitate {
  chrome_auto = 'chrome_auto',
  chrome = 'chrome',
  chrome_155 = 'chrome_155',
  chrome_152 = 'chrome_152',
  chrome_132 = 'chrome_132',
  chrome_102 = 'chrome_102',
  chrome_100 = 'chrome_100',
  chrome_96 = 'chrome_96',
  chrome_87 = 'chrome_87',
  chrome_83 = 'chrome_83',
  chrome_72 = 'chrome_72',
  chrome_70 = 'chrome_70',
  chrome_62 = 'chrome_62',
  chrome_58 = 'chrome_58',
  firefox_auto = 'firefox_auto',
  firefox = 'firefox',
  firefox_150 = 'firefox_150',
  firefox_105 = 'firefox_105',
  firefox_102 = 'firefox_102',
  firefox_99 = 'firefox_99',
  firefox_65 = 'firefox_65',
  firefox_63 = 'firefox_63',
  firefox_56 = 'firefox_56',
  firefox_55 = 'firefox_55',
  safari_auto = 'safari_auto',
  safari = 'safari',
  safari_27_2 = 'safari_27_2',
  safari_16_0 = 'safari_16_0',
  random = 'random',
  randomized = 'randomized',
  randomizedalpn = 'randomizedalpn',
  randomizednoalpn = 'randomizednoalpn',
  ios_auto = 'ios_auto',
  ios = 'ios',
  ios_14 = 'ios_14',
  ios_13 = 'ios_13',
  ios_12_1 = 'ios_12_1',
  ios_11_1 = 'ios_11_1',
  android_11_okhttp = 'android_11_okhttp',
  edge_auto = 'edge_auto',
  edge = 'edge',
  edge_106 = 'edge_106',
  edge_85 = 'edge_85',
  utls_360_auto = '360_auto',
  utls_360 = '360',
  utls_360_11_0 = '360_11_0',
  utls_360_7_5 = '360_7_5',
  qq_auto = 'qq_auto',
  qq = 'qq',
  qq_11_1 = 'qq_11_1',
}

export function GET_LOG_LEVEL_STEPS(t: TFunction) {
  return [
    [t('error'), LogLevel.error],
    [t('warn'), LogLevel.warn],
    [t('info'), LogLevel.info],
    [t('debug'), LogLevel.debug],
    [t('trace'), LogLevel.trace],
  ]
}

export enum MODE {
  simple = 'simple',
  advanced = 'advanced',
  rule = 'rule',
}

export const COLS_PER_ROW = 3
export const QUERY_KEY_HEALTH_CHECK = ['healthCheck']
export const QUERY_KEY_GENERAL = ['general']
export const QUERY_KEY_GENERAL_STATE = [...QUERY_KEY_GENERAL, 'state']
export const QUERY_KEY_GENERAL_INTERFACES = [...QUERY_KEY_GENERAL, 'interfaces']
export const QUERY_KEY_USER = ['user']
export const QUERY_KEY_NODE = ['node']
export const QUERY_KEY_SUBSCRIPTION = ['subscription']
export const QUERY_KEY_CONFIG = ['config']
export const QUERY_KEY_ROUTING = ['routing']
export const QUERY_KEY_DNS = ['dns']
export const QUERY_KEY_GROUP = ['group']
export const QUERY_KEY_STORAGE = ['storage']
export const QUERY_KEY_TRAFFIC = ['traffic']
export const QUERY_KEY_NODE_LATENCY = ['nodeLatency']
export const QUERY_KEY_NODE_LATENCY_JOB = [...QUERY_KEY_NODE_LATENCY, 'job']
export const QUERY_KEY_LOG = ['log']
export const QUERY_KEY_GEODATA = ['geodata']

export enum DraggableResourceType {
  node = 'node',
  subscription = 'subscription',
  subscription_node = 'subscription_node',
  groupNode = 'group_node',
  groupSubscription = 'group_subscription',
}

export interface DraggingResource {
  type: DraggableResourceType
  nodeID?: string
  groupID?: string
  subscriptionID?: string
  rect?: { width: number; height: number }
}

export enum RuleType {
  config = 'config',
  dns = 'dns',
  routing = 'routing',
  group = 'group',
}

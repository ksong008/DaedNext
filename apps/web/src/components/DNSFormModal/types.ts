import type { ECSMode, ECSSettings } from './ecs'
export interface Upstream {
  ecs?: ECSMode
  id: string
  name: string
  link: string
  referenceName?: string
}

export type ResolverStrategy = 'parallel' | 'staggered' | 'ordered'

export interface ResolverGroup {
  id: string
  name: string
  strategy: ResolverStrategy
  members: string[]
  referenceName?: string
}

export interface RoutingRule {
  ecs?: ECSMode
  id: string
  matcher: string
  target: string
}

export interface DNSPreservedLines {
  upstream: string[]
  resolver: string[]
  routing: string[]
  request: string[]
  response: string[]
}

export interface DNSConfig {
  ecs?: ECSSettings
  bootstrap?: string
  cacheTtl?: number
  staleRetention?: number
  upstreams: Upstream[]
  resolvers: ResolverGroup[]
  requestRules: RoutingRule[]
  responseRules: RoutingRule[]
  others: string // Stores content that cannot be structured, e.g. global settings or comments
  wrappedInDNSBlock: boolean
  preserved: DNSPreservedLines
}

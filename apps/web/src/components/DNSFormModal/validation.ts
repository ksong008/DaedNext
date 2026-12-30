import type { ECSReferences } from './ecs'
import type { DNSConfig } from './types'
import { z } from 'zod'

import { isDnsAddress as isBootstrapAddress } from '~/utils/dnsAddress'
import { ecsIssue, ecsNeedsBootstrap } from './ecs'
import { InvalidBootstrapDirective, InvalidCacheSize, parseDNSConfig } from './parser'
import { resolverIssue } from './resolvers'

export { isBootstrapAddress }

const ipv4 = z.ipv4()
const ipv6 = z.ipv6()
const PORT = /:\d+$/
const UPSTREAM_AUTHORITY = /^[\w+]+:\/\/([^/]+)/

export function bootstrapRequired(config: DNSConfig): boolean {
  return (
    ecsNeedsBootstrap(config.ecs) ||
    config.upstreams.some(({ link }) => {
      const authority = UPSTREAM_AUTHORITY.exec(link.trim())?.[1]
      if (!authority || ipv6.safeParse(authority).success) return false
      const host = authority.replace(PORT, '')
      if (host.startsWith('[') && host.endsWith(']')) return !ipv6.safeParse(host.slice(1, -1)).success
      return !ipv4.safeParse(host).success
    })
  )
}

export interface DNSFormValues {
  name: string
  text: string
}

export interface DNSFormValidationErrors {
  name?: 'required'
  text?:
    | 'required'
    | 'bootstrapRequired'
    | 'bootstrapInvalid'
    | 'bootstrapQuoteIPv6'
    | 'invalidConfig'
    | 'cacheSizeInvalid'
    | ReturnType<typeof ecsIssue>
    | ReturnType<typeof resolverIssue>
}

export function validateDNSFormValues(
  values: DNSFormValues,
  references?: ECSReferences | null,
): DNSFormValidationErrors {
  const errors: DNSFormValidationErrors = {}
  if (!values.name.trim()) {
    errors.name = 'required'
  }
  if (!values.text.trim()) {
    errors.text = 'required'
    return errors
  }
  try {
    const config = parseDNSConfig(values.text)
    if (config.bootstrap !== undefined && !isBootstrapAddress(config.bootstrap)) {
      errors.text = 'bootstrapInvalid'
    } else if (!config.bootstrap && bootstrapRequired(config)) {
      errors.text = 'bootstrapRequired'
    } else if (ecsIssue(config, references)) {
      errors.text = ecsIssue(config, references)
    } else {
      for (const group of config.resolvers) {
        const issue = resolverIssue(config, group)
        if (issue) {
          errors.text = issue
          break
        }
      }
    }
  } catch (error) {
    errors.text =
      error instanceof InvalidCacheSize
        ? 'cacheSizeInvalid'
        : error instanceof InvalidBootstrapDirective
          ? error.reason
          : 'invalidConfig'
  }
  return errors
}

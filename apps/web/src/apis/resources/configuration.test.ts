import { describe, expect, it, vi } from 'vitest'
import { createDNSFormDocument, updateDNSFormDocumentFromSimple } from '~/components/DNSFormModal/document'
import { DEFAULT_CONFIG_WITH_LAN_INTERFACEs, DEFAULT_DNS } from '~/constants/default'
import { DEFAULT_DNS_BOOTSTRAP_LINE } from '~/constants/dns'
import { UTLSImitate } from '~/constants/misc'
import { RESIDENT_RUNTIME_PROFILES } from '../types'
import { normalizeConfigGlobal } from './configuration'

vi.hoisted(() => {
  vi.stubGlobal('location', { protocol: 'http:', hostname: '127.0.0.1' })
})

describe('initial DNS settings', () => {
  it('disables emergency DNS for new profiles and preserves existing settings', () => {
    expect(DEFAULT_CONFIG_WITH_LAN_INTERFACEs().fallbackResolver).toBe('')
    expect(normalizeConfigGlobal({}).fallbackResolver).toBe('8.8.8.8:53')
    for (const fallbackResolver of ['', '1.1.1.1:53', 'tcp+udp://223.5.5.5:53']) {
      expect(normalizeConfigGlobal({ fallbackResolver }).fallbackResolver).toBe(fallbackResolver)
    }
  })

  it('pre-fills Bootstrap in both the initial profile and the new DNS form', () => {
    for (const text of [DEFAULT_DNS, DEFAULT_DNS_BOOTSTRAP_LINE]) {
      const { document, mode } = createDNSFormDocument(text)
      expect(mode).toBe('simple')
      expect(document.parsed.bootstrap).toBe('119.29.29.29:53')
      const cleared = updateDNSFormDocumentFromSimple({ ...document.parsed, bootstrap: '' })
      expect(createDNSFormDocument(cleared.text).document.parsed.bootstrap).toBeUndefined()
    }
  })

  it('leaves saved DNS settings alone', () => {
    expect(createDNSFormDocument('').document.parsed.bootstrap).toBeUndefined()
    const saved = createDNSFormDocument("bootstrap: '192.0.2.53:5353'")
    expect(saved.document.parsed.bootstrap).toBe('192.0.2.53:5353')
  })
})

describe('performance profile', () => {
  it('uses automatic selection for new and legacy configurations', () => {
    expect(DEFAULT_CONFIG_WITH_LAN_INTERFACEs().residentRuntimeProfile).toBe('auto')
    expect(normalizeConfigGlobal({ logLevel: 'info' }).residentRuntimeProfile).toBe('auto')
  })

  it.each(RESIDENT_RUNTIME_PROFILES)('preserves %s and explicit resource limits', (residentRuntimeProfile) => {
    const config = { residentRuntimeProfile, residentTcpConnectionLimit: 1000 }
    expect(normalizeConfigGlobal(config)).toMatchObject(config)
  })
})

describe('uTLS fingerprints', () => {
  it('keeps plain TLS as the default and selects automatic Chrome when uTLS is enabled', () => {
    expect(DEFAULT_CONFIG_WITH_LAN_INTERFACEs()).toMatchObject({ tlsImplementation: 'tls', utlsImitate: 'chrome_auto' })
  })

  it.each([
    'chrome',
    'chrome_auto',
    'chrome_155',
    'chrome_152',
    'chrome_132',
    'firefox',
    'firefox_auto',
    'firefox_150',
    'firefox_105',
    'safari',
    'safari_auto',
    'safari_27_2',
    'safari_16_0',
  ])('offers and preserves %s', (utlsImitate) => {
    expect(Object.values(UTLSImitate)).toContain(utlsImitate)
    expect(normalizeConfigGlobal({ utlsImitate }).utlsImitate).toBe(utlsImitate)
  })
})

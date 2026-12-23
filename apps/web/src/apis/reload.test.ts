import { beforeAll, describe, expect, it, vi } from 'vitest'
import { i18n, resources } from '~/i18n'
import { describeReloadError, describeReloadPreview } from './reload'

beforeAll(async () => {
  vi.stubGlobal('location', { protocol: 'http:', hostname: '127.0.0.1' })
  await i18n.init({ lng: 'en', resources })
})

describe('reload diagnostics', () => {
  it('keeps server retry and capacity information independent of message wording', async () => {
    const { APIClient } = await import('./client')
    for (const error of ['资源不足', 'busy']) {
      const body = {
        error,
        errorCode: 'POLICY_MEMORY_BUSY',
        retryable: true,
        active_policy_preserved: true,
        capacity: 256,
        active_slots: 200,
        quarantined_slots: 4,
        required_new_slots: 50,
        reused_slots: 10,
      }
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(JSON.stringify(body), {
              status: 503,
              headers: { 'Content-Type': 'application/json', 'Retry-After': '3' },
            }),
        ),
      )
      const client = new APIClient('http://127.0.0.1:2023/api')
      const result = await client
        .post('/runtime/reload', {}, undefined, { suppressErrorToast: true })
        .catch(describeReloadError)
      expect(result).toContain('previous policy is still active')
      expect(result).toContain('active 200')
      expect(result).toContain('50 new slots')
      expect(result).toContain('retry in 3 seconds')
    }
    vi.unstubAllGlobals()
  })

  it('distinguishes unknown state, failed recovery and superseded requests', async () => {
    const { APIResponseError, reloadDiagnostics } = await import('./client')
    for (const reconciliationRequired of [false, true]) {
      const details = reloadDiagnostics({ reconciliationRequired, active_policy_preserved: null }, '1')
      const error = new APIResponseError('superseded', 409, 'RELOAD_SUPERSEDED', false, details)
      const text = describeReloadError(error)
      expect(text).toContain(reconciliationRequired ? 'reconciliation' : 'unknown')
      expect(text).not.toContain('retry')
    }
  })

  it('warns before replacing an owner at the ID boundary', () => {
    const text = describeReloadPreview({
      transition: 'KernelRebind',
      rebindReason: 'outboundCapacity',
      interruptionPossible: true,
      outboundIds: { capacity: 250, assigned: 250, remaining: 0, active: 1, retired: 249, required: 1 },
    })
    expect(text).toContain('0 / 250')
    expect(text).toContain('retired 249')
    expect(text).toContain('Insufficient outbound IDs')
    expect(text).toContain('interrupt existing connections')
  })
})

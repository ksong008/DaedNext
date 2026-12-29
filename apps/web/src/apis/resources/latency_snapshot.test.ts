import { describe, expect, it } from 'vitest'
import { mergeLatencySnapshot } from './latency_result'

describe('latency snapshot reconciliation', () => {
  const older = { id: '12', alive: true, testedAt: '2026-12-29T08:00:00Z' }
  const newer = { ...older, alive: false, testedAt: '2026-12-29T08:01:00Z' }

  it('keeps a fresher manual result across a slow poll', () => {
    expect(mergeLatencySnapshot([newer], [older])).toEqual([newer])
  })

  it('accepts newer and corrected server results', () => {
    expect(mergeLatencySnapshot([older], [newer])).toEqual([newer])
    const corrected = { ...newer, alive: true }
    expect(mergeLatencySnapshot([newer], [corrected])).toEqual([corrected])
  })

  it('does not revive removed nodes or assume unknown timestamps are newer', () => {
    const other = { ...older, id: '15' }
    expect(mergeLatencySnapshot([newer], [other])).toEqual([other])
    expect(mergeLatencySnapshot([{ ...newer, testedAt: '' }], [older])).toEqual([older])
  })
})

import type { GeodataProgress } from '~/apis'
import { describe, expect, it } from 'vitest'
import { geodataPercent } from './GeodataProgress'

describe('geodata transfer progress', () => {
  const job: GeodataProgress = { generation: 7, phase: 'downloading', bytes: 625, total: 1000 }
  it('only shows a percentage for a known download length', () => {
    expect(geodataPercent(job)).toBe(62)
    expect(geodataPercent({ ...job, total: null })).toBeNull()
    expect(geodataPercent({ ...job, total: 0 })).toBeNull()
    expect(geodataPercent({ ...job, phase: 'writing' })).toBeNull()
  })
  it('does not claim success before validation and publication', () => {
    expect(geodataPercent({ ...job, bytes: 1000 })).toBe(99)
  })
})

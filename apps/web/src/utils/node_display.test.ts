import type { TFunction } from 'i18next'
import type { LatencyFamily, NodeLatencyJob } from '~/apis/types'
import { failureCounts, formatNodeLatencyCardLabel, getNodeLatencyCardTone } from './node_display'

it('formats successful latency without failure message details', () => {
  const result = {
    latencyMs: 123,
    message: 'resident TCP probe got empty response; handler_error=long failure',
  }

  expect(formatNodeLatencyCardLabel(result, 'Unavailable')).toBe('123 ms')
  expect(getNodeLatencyCardTone(result)).toBe('success')
})

it('formats failed latency as fail without exposing the reason', () => {
  const result = {
    latencyMs: null,
    message: 'resident TCP probe got empty response; handler_error=long failure',
  }

  expect(formatNodeLatencyCardLabel(result, 'Unavailable')).toBe('fail')
  expect(getNodeLatencyCardTone(result)).toBe('failure')
})

it('keeps no-result latency unavailable', () => {
  const result = { latencyMs: null, message: 'no latency result' }

  expect(formatNodeLatencyCardLabel(result, 'Unavailable')).toBe('Unavailable')
  expect(getNodeLatencyCardTone(result)).toBe('failure')
  expect(getNodeLatencyCardTone(undefined)).toBe('unavailable')
})

it('shows response codes without using a failed family for a successful node', () => {
  const ok: LatencyFamily = {
    family: 'ipv6',
    probeType: 'tcp',
    alive: true,
    latencyMs: 35,
    status: 'ok',
    testedAt: 'a',
    diagnostic: { reason: 'http', httpStatus: 400 },
  }
  const failed: LatencyFamily = {
    ...ok,
    family: 'ipv4',
    alive: false,
    status: 'failed',
    latencyMs: null,
    diagnostic: { reason: 'ws', httpStatus: 403 },
  }
  const row = { id: '1', alive: true, rankFamily: 'ipv6', latencyMs: 35, testedAt: 'a', familyResults: [failed, ok] }
  expect(formatNodeLatencyCardLabel(row, '—')).toBe('35 ms · IPv6 · HTTP 400')
  const t = ((key: string) => key) as TFunction
  const failure = {
    ...row,
    alive: false,
    latencyMs: null,
    familyResults: [{ ...failed, family: 'ipv6' as const, diagnostic: { reason: 'refused' } }, failed],
  }
  expect(formatNodeLatencyCardLabel(failure, '—', 'fail', t)).toBe('latency.probe.ws · 403')
  expect(formatNodeLatencyCardLabel({ ...failure, testedAt: 'b' }, '—', 'fail', t)).toBe('—')
  expect(
    failureCounts({ failed: 2, failedIds: ['1', '2'] } as NodeLatencyJob, { '1': failure, '3': failure }, t),
  ).toEqual([
    ['latency.probe.ws · 403', 1],
    ['latency.probe.unknown', 1],
  ])
})

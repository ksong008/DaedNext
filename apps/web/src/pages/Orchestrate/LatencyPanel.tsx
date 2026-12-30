import type { useManualLatencyJob } from './useManualLatencyJob'
import type {
  GroupSummaryResource,
  NodeLatencyProbeResult,
  NodeResource,
  SubscriptionSummaryResource,
} from '~/apis/types'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isNodeLatencyJobActive } from '~/apis/node_latency_job'
import { useGroupsQuery } from '~/apis/resources/groups'
import { isFresh, observationAge, rankedLatency } from '~/apis/resources/latency_result'
import { ProbeDetails } from '~/components/ProbeDetails'
import { LatencyBadge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { failureCounts, familyLabel } from '~/utils/node_display'
import { diagnosticRows, diagnosticStates, groupMemberIds } from './diagnostic_rows'
import { LatencyScopePicker, LatencyScopeTags } from './LatencyScopePicker'

type Results = Record<string, NodeLatencyProbeResult>
interface Props {
  nodes: NodeResource[]
  groups: GroupSummaryResource[]
  subscriptions: SubscriptionSummaryResource[]
  results: Results
  now: number
  probe: ReturnType<typeof useManualLatencyJob>
}
const pageSize = 30
export function useRankedLatencies(data?: NodeLatencyProbeResult[]) {
  const [tick, setTick] = useState(() => performance.now())
  const now = useMemo(() => data?.reduce((max, item) => Math.max(max, item.sampledAt ?? 0), tick) ?? tick, [tick, data])
  useEffect(() => {
    if (!data?.length) return
    // Refresh at the next expiry. Relative time labels only require minute ticks.
    const sample = performance.now()
    let delay = 60000
    for (const item of data) {
      if (!item.ttlSec || item.serverOffset === undefined) continue
      const expiry = Date.parse(item.testedAt) + 1000 * item.ttlSec - item.serverOffset - sample
      if (expiry > 0) delay = Math.min(delay, Math.ceil(expiry))
    }
    const timer = setTimeout(() => setTick(performance.now()), delay)
    return () => clearTimeout(timer)
  }, [now, data])
  return useMemo(() => {
    const rows: Results = Object.create(null)
    for (const row of data ?? []) rows[row.id] = rankedLatency(row, now)
    return { rows, now }
  }, [data, now])
}

function FamilyResult({ family, row, now }: { family: 'ipv4' | 'ipv6'; row?: NodeLatencyProbeResult; now: number }) {
  const { t } = useTranslation()
  const value = row?.familyResults?.find(
    (r) => r.family === family && r.probeType === 'tcp' && r.testedAt === row.testedAt,
  )
  const label = family === 'ipv4' ? 'IPv4' : 'IPv6'
  const ageLabel = (at: string) => {
    const age = row ? observationAge(row, at, now) : Number.NaN
    return !Number.isFinite(age) || age < 0
      ? ''
      : age < 60
        ? t('latency.justNow')
        : t('latency.ago', { n: Math.floor(age / 60) })
  }
  if (!value || !row || row.needsRetest)
    return (
      <div data-family={family}>
        <LatencyBadge>
          {label} · {row?.needsRetest ? t('latency.retest') : t('latency.untested')}
        </LatencyBadge>
      </div>
    )
  const stale = value.status !== 'not_applicable' && !isFresh(row, value.testedAt, now)
  const ok = value.status === 'ok' && value.alive && typeof value.latencyMs === 'number'
  const tone = stale || value.status === 'not_applicable' ? 'unavailable' : ok ? 'success' : 'failure'
  return (
    <div data-family={family} className="min-w-0 space-y-1">
      <LatencyBadge tone={tone}>
        <ProbeDetails result={row}>
          {label} · {familyLabel(value, t)}
          {stale && <> · {t('latency.stale')}</>}
        </ProbeDetails>
      </LatencyBadge>
      {value.status !== 'not_applicable' && (
        <div className="text-xs text-muted-foreground">{ageLabel(value.testedAt)}</div>
      )}
      {!ok && value.lastSuccessMs != null && value.lastSuccessAt && (
        <div className="text-xs text-muted-foreground">
          {t('latency.baseline')} {value.lastSuccessMs} ms · {ageLabel(value.lastSuccessAt)}
        </div>
      )}
    </div>
  )
}

export function LatencyPanel({ nodes, groups, subscriptions, results, now, probe }: Props) {
  const { t } = useTranslation()
  const [status, setStatus] = useState('')
  const [descending, setDescending] = useState(false)
  const [selection, setSelection] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(0)
  const [groupIds, setGroupIds] = useState(() => new Set<string>())
  const [subIds, setSubIds] = useState(() => new Set<string>())
  const { job, start, progress } = probe
  const busy = !!progress
  const listRef = useRef<HTMLUListElement>(null)
  const sources = useMemo(() => new Map(subscriptions.map((s) => [s.id, s.tag || `#${s.id}`])), [subscriptions])
  const groupNames = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups])
  const expanded = useGroupsQuery(groupIds.size > 0)
  const missingScope = [...subIds].some((id) => !sources.has(id)) || [...groupIds].some((id) => !groupNames.has(id))
  const loading = groupIds.size > 0 && expanded.isFetching
  const members = useMemo(() => {
    if (!groupIds.size) return null
    const chosen = expanded.data?.groups.filter((g) => groupIds.has(g.id)) ?? []
    // Never run a partial union while a selected group is missing or refreshing.
    if (loading || expanded.isError || chosen.length !== groupIds.size) return undefined
    return groupMemberIds(chosen)
  }, [expanded.data, expanded.isError, loading, groupIds])
  const visible = useMemo(
    () =>
      missingScope || members === undefined
        ? []
        : diagnosticRows(nodes, results, subIds, members, filter, descending, status),
    [nodes, results, subIds, members, filter, descending, status, missingScope],
  )
  const ids = useMemo(() => new Set(visible.map((node) => node.id)), [visible])
  const selected = selection.filter((id) => ids.has(id))
  const rowFilter = !!(filter.trim() || status)
  const filtered = !!(groupIds.size || subIds.size || rowFilter)
  const selectionUnavailable = selection.length !== selected.length
  const primaryLabel = selection.length
    ? t('latency.selected', { n: selected.length })
    : filtered
      ? t('latency.filtered', { n: visible.length })
      : t('latency.all', { n: visible.length })
  const testTarget = () => {
    if (busy || !visible.length || selectionUnavailable) return
    if (selected.length) return start({ scope: 'selected', ids: selected })
    if (!filtered) return start()
    if (!rowFilter && groupIds.size === 1 && !subIds.size) return start({ scope: 'group', id: [...groupIds][0] })
    if (!rowFilter && subIds.size === 1 && !groupIds.size) return start({ scope: 'subscription', id: [...subIds][0] })
    return start({ scope: 'selected', ids: [...ids] })
  }
  const resetPage = () => {
    setSelection([])
    setPage(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }
  const subscriptionScope = {
    label: t('latency.chooseSubscription'),
    options: sources,
    selected: subIds,
    onChange: (next: Set<string>) => {
      setSubIds(next)
      resetPage()
    },
  }
  const groupScope = {
    label: t('latency.chooseGroup'),
    options: groupNames,
    selected: groupIds,
    onChange: (next: Set<string>) => {
      setGroupIds(next)
      resetPage()
    },
  }
  const failedIds = job?.failedIds?.filter((id) => ids.has(id)) ?? []
  const unfinishedIds = job?.unfinishedIds?.filter((id) => ids.has(id)) ?? []
  const maxPage = Math.max(0, Math.ceil(visible.length / pageSize) - 1)
  const currentPage = Math.min(page, maxPage)
  const pending = new Set(busy ? job?.unfinishedIds : [])
  const active = isNodeLatencyJobActive(job)
  const control = 'max-w-full min-w-0 rounded-md border bg-background px-2 py-1.5 text-sm'
  const ready = visible.filter((n) => results[n.id]?.alive).length
  return (
    <section
      aria-label={t('latency.panel')}
      data-testid="latency-panel"
      className="min-w-0 rounded-xl border bg-card px-4 py-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <strong className="tabular-nums">{t('latency.matched', { n: visible.length, total: nodes.length })}</strong>
        <span className="mr-auto rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
          {t('latency.valid', { n: ready })}
        </span>
      </div>
      {job && (
        <div role="status" className="mt-3 space-y-1 rounded-md bg-muted/50 px-3 py-2 text-xs tabular-nums sm:text-sm">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {!active && <span className="text-muted-foreground">{t('latency.latestJob')}</span>}
            <strong>{t(`latency.${job.status}`, { defaultValue: job.status })}</strong>
            <span>
              {t('latency.progress', {
                done: job.completed,
                total: job.total,
                ok: job.succeeded,
                failed: job.failed,
                leftLabel: t(active ? 'latency.untested' : 'latency.unfinished'),
                left: job.total - job.completed,
              })}
            </span>
            <span className="text-muted-foreground">
              {t('latency.more', { partial: job.partial ?? 0, timeout: job.timeouts ?? 0, saved: job.saved ?? 0 })}
            </span>
          </div>
          {!active && job.failed > 0 && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs" data-testid="failure-reasons">
              <span className="text-muted-foreground">{t('latency.probe.reasons')}</span>
              {failureCounts(job, results, t).map(([reason, count]) => (
                <span key={reason}>
                  {reason} <strong>{count}</strong>
                </span>
              ))}
            </div>
          )}
          {active && <progress className="h-1.5 w-full accent-primary" max={job.total || 1} value={job.completed} />}
          {job.status === 'failed' && <div className="text-destructive">{t('latency.error')}</div>}
        </div>
      )}
      <div className="sticky top-[61px] z-20 mt-2 flex flex-wrap items-center gap-2 bg-card py-2 md:static">
        {busy ? (
          <Button
            size="sm"
            variant="outline"
            disabled={probe.cancelling || job?.status === 'finalizing' || job?.status === 'cancelling'}
            onClick={() => void probe.cancel()}
          >
            {t('latency.stop')}
          </Button>
        ) : (
          <>
            <Button size="sm" disabled={!visible.length || selectionUnavailable} onClick={() => void testTarget()}>
              {primaryLabel}
            </Button>
            {job && failedIds.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void start({ scope: 'selected', ids: failedIds, sourceJobId: job.id })}
              >
                {t('latency.failedRetry', { n: failedIds.length })}
              </Button>
            )}
            {job && unfinishedIds.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void start({ scope: 'selected', ids: unfinishedIds, sourceJobId: job.id })}
              >
                {t('latency.resume', { n: unfinishedIds.length })}
              </Button>
            )}
            {selection.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setSelection([])}>
                {t('latency.clearSelection')}
              </Button>
            )}
          </>
        )}
      </div>
      <div className="space-y-3 border-t pt-3">
        <p className="text-xs text-muted-foreground">{t('latency.hint')}</p>
        <div className="grid min-w-0 grid-cols-2 gap-2 xl:grid-cols-[1fr_1fr_1.35fr_auto_auto]">
          <LatencyScopePicker {...subscriptionScope} />
          <LatencyScopePicker {...groupScope} />
          <input
            type="search"
            aria-label={t('latency.clearSearch')}
            placeholder={t('latency.clearSearch')}
            value={filter}
            className={`${control} col-span-2 xl:col-span-1`}
            onChange={(e) => {
              setFilter(e.target.value)
              resetPage()
            }}
          />
          <select
            className={control}
            aria-label={t('latency.statusFilter')}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              resetPage()
            }}
          >
            <option value="">{t('latency.statusFilter')}</option>
            {diagnosticStates.map((state) => (
              <option key={state} value={state}>
                {t(`latency.${state}`)}
              </option>
            ))}
          </select>
          <select
            className={control}
            aria-label={t('latency.sort')}
            value={descending ? 'desc' : 'asc'}
            onChange={(e) => {
              setDescending(e.target.value === 'desc')
              setPage(0)
              if (listRef.current) listRef.current.scrollTop = 0
            }}
          >
            <option value="asc">{t('latency.ascending')}</option>
            <option value="desc">{t('latency.descending')}</option>
          </select>
        </div>
        {filtered && (
          <div className="flex flex-wrap items-center gap-2">
            <LatencyScopeTags {...subscriptionScope} />
            <LatencyScopeTags {...groupScope} />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setGroupIds(new Set())
                setSubIds(new Set())
                setFilter('')
                setStatus('')
                resetPage()
              }}
            >
              {t('latency.reset')}
            </Button>
          </div>
        )}
        {missingScope ? (
          <p className="py-6 text-center text-muted-foreground">{t('latency.scopeError')}</p>
        ) : loading ? (
          <p className="py-6 text-center">{t('latency.loadingGroup')}</p>
        ) : members === undefined ? (
          <button type="button" className="text-destructive" onClick={() => void expanded.refetch()}>
            {t('latency.groupError')}
          </button>
        ) : (
          !visible.length && <p className="py-6 text-center text-muted-foreground">{t('latency.none')}</p>
        )}
        <ul ref={listRef} className="max-h-[max(24rem,calc(100dvh-24rem))] divide-y overflow-y-auto overscroll-contain">
          {visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map((n) => {
            const title = n.name || n.tag || n.address
            return (
              <li
                key={n.id}
                data-probe-node={n.id}
                className="grid min-w-0 grid-cols-1 hover:bg-muted/35 items-center gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
              >
                <label className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={selected.includes(n.id)}
                    onChange={(e) =>
                      setSelection(e.target.checked ? [...selected, n.id] : selected.filter((id) => id !== n.id))
                    }
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-medium" title={title}>
                      {title}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {n.subscriptionID
                        ? (sources.get(n.subscriptionID) ?? `#${n.subscriptionID}`)
                        : t('workspaceSummary.manualNode')}
                    </span>
                  </span>
                  {pending.has(n.id) && (
                    <span className="shrink-0 text-xs text-muted-foreground">{t('latency.testing')}</span>
                  )}
                </label>
                <div className="grid gap-2 pl-5 sm:grid-cols-2 sm:pl-0">
                  <FamilyResult family="ipv4" row={results[n.id]} now={now} />
                  <FamilyResult family="ipv6" row={results[n.id]} now={now} />
                </div>
              </li>
            )
          })}
        </ul>
        {maxPage > 0 && (
          <div className="flex items-center justify-center gap-3">
            <Button
              variant="outline"
              size="sm"
              disabled={!currentPage}
              onClick={() => {
                setPage(currentPage - 1)
                if (listRef.current) listRef.current.scrollTop = 0
              }}
            >
              {t('latency.previous')}
            </Button>
            {currentPage + 1}/{maxPage + 1}
            <Button
              size="sm"
              variant="outline"
              disabled={currentPage === maxPage}
              onClick={() => {
                setPage(currentPage + 1)
                if (listRef.current) listRef.current.scrollTop = 0
              }}
            >
              {t('latency.next')}
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}

export function LatencyConflict({ probe, onView }: Pick<Props, 'probe'> & { onView: () => void }) {
  const { t } = useTranslation()
  const { conflict, setConflict, job } = probe
  const active = isNodeLatencyJobActive(job)
  const modalRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (conflict) modalRef.current?.showModal()
    else modalRef.current?.close()
  }, [conflict])
  return (
    <dialog
      className="fixed inset-0 m-auto max-w-[92vw] rounded-xl border bg-card p-5 text-foreground shadow-xl backdrop:bg-black/40"
      ref={modalRef}
      onCancel={() => setConflict(null)}
      aria-label={t('latency.conflict')}
    >
      <h3 className="font-semibold">{t('latency.conflict')}</h3>
      <p className="py-2">
        #{conflict?.id} · {conflict?.completed}/{conflict?.total}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => {
            setConflict(null)
            onView()
          }}
        >
          {t('latency.view')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!active || job?.id !== conflict?.id || job?.status === 'finalizing'}
          onClick={() => void probe.stopConflict()}
        >
          {t('latency.stopOther')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setConflict(null)}>
          {t('latency.back')}
        </Button>
      </div>
    </dialog>
  )
}

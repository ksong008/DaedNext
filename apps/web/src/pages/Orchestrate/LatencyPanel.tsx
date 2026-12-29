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
import { LatencyBadge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { diagnosticRows, diagnosticStates, groupMemberIds } from './diagnostic_rows'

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
  const value = row?.familyResults?.find((r) => r.family === family && r.probeType === 'tcp')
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
        {ok ? `${value.latencyMs} ms · ${label}` : `${label} · ${t(`latency.${value.status}`)}`}
        {stale && <> · {t('latency.stale')}</>}
      </LatencyBadge>
      {value.status === 'failed' && value.error_kind && (
        <div className="text-xs text-muted-foreground">{t(`latency.errors.${value.error_kind}`)}</div>
      )}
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
  const [group, setGroup] = useState('')
  const [sub, setSub] = useState('')
  const { job, start, progress } = probe
  const busy = !!progress
  const listRef = useRef<HTMLUListElement>(null)
  const expanded = useGroupsQuery(!!group)
  const groupInfo = groups.find((g) => g.id === group)
  const fullGroup = expanded.data?.groups.find((g) => g.id === group)
  const missingSub = !!sub && !subscriptions.some((s) => s.id === sub)
  const unavailable = !!group && (expanded.isError || !groupInfo || !fullGroup)
  const loading = !!group && expanded.isFetching
  const members = useMemo(
    () => (group ? groupMemberIds(unavailable || loading ? undefined : fullGroup) : null),
    [group, fullGroup, unavailable, loading],
  )
  const visible = useMemo(
    () => (missingSub ? [] : diagnosticRows(nodes, results, sub, members, filter, descending, status)),
    [nodes, results, sub, members, filter, descending, status, missingSub],
  )
  const ids = useMemo(() => new Set(visible.map((node) => node.id)), [visible])
  const selected = selection.filter((id) => ids.has(id))
  const filtered = !!(group || sub || filter.trim() || status)
  const onlyGroup = !!group && !sub && !filter.trim() && !status
  const onlySub = !!sub && !group && !filter.trim() && !status
  const testVisible = () => {
    if (!visible.length || busy) return
    if (!filtered) return start()
    if (onlyGroup) return start({ scope: 'group', id: group })
    if (onlySub) return start({ scope: 'subscription', id: sub })
    return start({ scope: 'selected', ids: [...ids] })
  }
  const resetPage = () => {
    setSelection([])
    setPage(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }
  const failedIds = job?.failedIds?.filter((id) => !filtered || ids.has(id)) ?? []
  const unfinishedIds = job?.unfinishedIds?.filter((id) => !filtered || ids.has(id)) ?? []
  const sources = useMemo(() => new Map(subscriptions.map((s) => [s.id, s.tag || `#${s.id}`])), [subscriptions])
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
          <Button size="sm" disabled={!visible.length} onClick={() => void testVisible()}>
            {onlyGroup
              ? t('latency.group')
              : onlySub
                ? t('latency.subscription')
                : filtered
                  ? t('latency.filtered', { n: visible.length })
                  : t('latency.all')}
          </Button>
        )}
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
          {active && <progress className="h-1.5 w-full accent-primary" max={job.total || 1} value={job.completed} />}
          {job.status === 'failed' && <div className="text-destructive">{t('latency.error')}</div>}
          {!busy && (
            <div className="flex flex-wrap gap-2">
              {!!failedIds.length && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void start({ scope: 'selected', ids: failedIds, sourceJobId: job.id })}
                >
                  {t('latency.failedRetry')}
                </Button>
              )}
              {!!unfinishedIds.length && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void start({ scope: 'selected', ids: unfinishedIds, sourceJobId: job.id })}
                >
                  {t('latency.resume')}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      <div className="mt-3 space-y-3 border-t pt-3">
        <p className="text-xs text-muted-foreground">{t('latency.hint')}</p>
        <div className="grid min-w-0 grid-cols-2 gap-2 xl:grid-cols-[1fr_1fr_1.35fr_auto_auto_auto]">
          <select
            aria-label={t('latency.chooseSubscription')}
            className={control}
            value={sub}
            onChange={(e) => {
              setSub(e.target.value)
              resetPage()
            }}
          >
            <option value="">{t('latency.chooseSubscription')}</option>
            {subscriptions.map((s) => (
              <option key={s.id} value={s.id}>
                {sources.get(s.id)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('latency.chooseGroup')}
            className={control}
            value={group}
            onChange={(e) => {
              setGroup(e.target.value)
              resetPage()
            }}
          >
            <option value="">{t('latency.chooseGroup')}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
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
          <Button
            className="col-span-2 xl:col-span-1"
            size="sm"
            variant="outline"
            disabled={busy || !selected.length}
            onClick={() => void start({ scope: 'selected', ids: selected })}
          >
            {t('latency.selected', { n: selected.length })}
          </Button>
        </div>
        {filtered && (
          <div className="flex flex-wrap items-center gap-2">
            {sub && (
              <span className="max-w-full truncate rounded bg-muted px-2 py-1 text-xs">
                {sources.get(sub) ?? `#${sub}`}
              </span>
            )}
            {group && (
              <span className="max-w-full truncate rounded bg-muted px-2 py-1 text-xs">
                {groupInfo?.name ?? `#${group}`}
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setGroup('')
                setSub('')
                setFilter('')
                setStatus('')
                resetPage()
              }}
            >
              {t('latency.reset')}
            </Button>
          </div>
        )}
        {missingSub ? (
          <p className="py-6 text-center text-muted-foreground">{t('latency.scopeError')}</p>
        ) : loading ? (
          <p className="py-6 text-center">{t('latency.loadingGroup')}</p>
        ) : unavailable ? (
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
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] hover:bg-muted/35 items-center gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]"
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
                </label>
                <div className="col-span-2 grid gap-2 pl-5 sm:col-span-1 sm:grid-cols-2 sm:pl-0">
                  <FamilyResult family="ipv4" row={results[n.id]} now={now} />
                  <FamilyResult family="ipv6" row={results[n.id]} now={now} />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="col-start-2 row-start-1 sm:col-start-3"
                  disabled={busy}
                  onClick={() => void start({ scope: 'selected', ids: [n.id] })}
                >
                  {pending.has(n.id) ? t('latency.testing') : t('latency.single')}
                </Button>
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

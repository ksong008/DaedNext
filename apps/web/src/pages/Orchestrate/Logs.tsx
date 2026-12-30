import type { CSSProperties } from 'react'
import type { LogEntry, NodeResource, SubscriptionSummaryResource } from '~/apis'
import { useStore } from '@nanostores/react'
import { FileText, RefreshCw, Search, Settings2, Trash2 } from 'lucide-react'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  useClearLogsMutation,
  useLogSettingsQuery,
  useRuntimeLogLevelQuery,
  useSetRuntimeLogLevelMutation,
  useUpdateLogSettingsMutation,
} from '~/apis'
import { isLogSnapshotUnstable } from '~/apis/resources/logs_query'
import { Button } from '~/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import { Select } from '~/components/ui/select'
import { Switch } from '~/components/ui/switch'
import { Textarea } from '~/components/ui/textarea'
import { SimpleTooltip } from '~/components/ui/tooltip'
import { cn } from '~/lib/utils'
import { endpointURLAtom, tokenAtom } from '~/store'
import { copyLog } from './copyLog'
import { buildLogNodeNames, categories, levelNotice, outsideCapture, presentLog } from './logPresentation'
import { exportLogs, shareLog } from './logSharing'
import { useLogFeed } from './useLogFeed'

const runtimeLevelOptions = ['error', 'warn', 'info', 'debug', 'trace'] as const
const levelFilterOptions = ['all', ...runtimeLevelOptions] as const
const searchDebounceMs = 300
const logEntryContainmentStyle: CSSProperties = {
  contentVisibility: 'auto',
  containIntrinsicSize: '72px',
}

function formatBytes(value: number) {
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${Math.round(value / 1024 / 1024)} MB`
}

function levelTone(level: string) {
  switch (level) {
    case 'panic':
    case 'fatal':
    case 'error':
      return 'text-destructive'
    case 'warning':
    case 'warn':
      return 'text-amber-600 dark:text-amber-300'
    case 'debug':
      return 'text-sky-600 dark:text-sky-300'
    case 'trace':
      return 'text-violet-600 dark:text-violet-300'
    default:
      return 'text-primary'
  }
}

function displayLevel(level: string) {
  return level === 'warning' ? 'warn' : level
}

function formatLogTime(timestamp: string) {
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) return '—'
  return date.toDateString() === new Date().toDateString() ? date.toLocaleTimeString() : date.toLocaleString()
}

const groups = [
  ['result', /^(?:event|stage|outcome|category|truncated|op_id|reply_forwarded)$/],
  ['error', /error|reason/],
  ['metrics', /bytes|_ms$|_len$|count|additional|rcode/],
  ['route', /.*/],
] as const
interface LogEntryProps {
  entry: LogEntry
  strict: boolean
  historical: boolean
  onCopy: (entry: LogEntry) => void
  nodeNames: ReadonlyMap<string, string>
}

const LogEntryItem = memo(({ entry, strict, historical, nodeNames, onCopy }: LogEntryProps) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const shown = presentLog(entry, strict, nodeNames, t('logs.fields.dialer'))
  const f = shown.fields
  const status = f.outcome ? t(`logs.results.${f.outcome}`, { defaultValue: f.outcome }) : t('logs.legacyRow')
  const label = f.event ? t(`logs.events.${f.event}`, { defaultValue: f.event.replaceAll('_', ' ') }) : status
  const detail = [
    historical ? t('logs.historyLabel') : null,
    label,
    f.event &&
    f.outcome &&
    f.outcome !== 'ok' &&
    !f.event.endsWith('_failed') &&
    !f.event.endsWith('_blocked') &&
    !f.event.endsWith('_dropped')
      ? status
      : null,
    f.peer,
    f.qname || f.sniffed || f.ip || f.original_dst,
    f.dialer || f.node_tag || f.upstream || f.outbound,
    f.elapsed_ms || f.total_ms ? `${f.elapsed_ms ?? f.total_ms} ms` : null,
    f.error_code !== f.event ? f.error_code : null,
    f.count ? t('logs.repeats', { count: Number(f.count), extra: f.additional }) : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const seen = new Set<string>()
  return (
    <article
      style={logEntryContainmentStyle}
      className="rounded-lg border border-[color:var(--shell-line)]/60 bg-[color:var(--shell-surface)]/72"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="grid w-full grid-cols-[auto_auto_1fr_auto] items-baseline gap-2 px-3 py-2 text-left hover:bg-muted/50 sm:grid-cols-[7rem_4rem_5rem_minmax(0,1fr)_auto]"
      >
        <time className="text-muted-foreground">{formatLogTime(shown.ts)}</time>
        <b className={cn('uppercase', levelTone(shown.level))}>{displayLevel(shown.level)}</b>
        <span>{t(`logs.categories.${f.category ?? 'unknown'}`, { defaultValue: '—' })}</span>
        <span className="col-span-4 row-start-2 break-all sm:col-span-1 sm:row-auto">{detail}</span>
        <span aria-hidden>{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="border-t p-3">
          <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
            <span>{shown.ts}</span>
            <Button size="sm" variant="outline" onClick={() => onCopy(entry)}>
              {t('logs.copy')}
            </Button>
            {f.truncated === 'true' && <strong>{t('logs.truncated')}</strong>}
          </div>
          {groups.map(([name, match]) => {
            const rows = Object.entries(shown.fields).filter(([k]) => match.test(k) && !seen.has(k))
            rows.forEach(([k]) => seen.add(k))
            return (
              rows.length > 0 && (
                <div className="mt-2" key={name}>
                  <strong>{t(`logs.groups.${name}`, { defaultValue: name })}</strong>
                  <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-3 break-all">
                    {rows.map(([k, v]) => (
                      <div className="contents" key={k}>
                        <dt className="text-muted-foreground">{t(`logs.fields.${k}`, { defaultValue: k })}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )
            )
          })}
        </div>
      )}
    </article>
  )
})

interface LogResourceProps {
  nodes: readonly NodeResource[]
  subscriptionNodes: readonly NodeResource[]
  subscriptions: readonly SubscriptionSummaryResource[]
}

export function LogResource({ nodes, subscriptionNodes, subscriptions }: LogResourceProps) {
  const { t } = useTranslation()
  const nodeNames = useMemo(
    () =>
      buildLogNodeNames(nodes, subscriptionNodes, subscriptions, {
        manual: t('logs.manual'),
        subscription: t('logs.categories.subscription'),
      }),
    [nodes, subscriptionNodes, subscriptions, t],
  )
  const endpointURL = useStore(endpointURLAtom)
  const token = useStore(tokenAtom)
  const [levelFilter, setLevelFilter] = useState('all')
  const [searchDraft, setSearchDraft] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [autoScroll, setAutoScroll] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [entriesDraft, setEntriesDraft] = useState<string>()
  const [sizeDraft, setSizeDraft] = useState<string>()
  const logViewportRef = useRef<HTMLDivElement>(null)
  const logListRef = useRef<HTMLDivElement>(null)
  const previousFirstRowRef = useRef<Element | null>(null)
  const scrollPositionRef = useRef(0)
  const [category, setCategory] = useState('all')
  const [strict, setStrict] = useState(() => {
    try {
      return localStorage.getItem('logPrivacy') === 'strict'
    } catch {
      return true
    }
  })
  const [dismissed, setDismissed] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const from = start ? Math.floor(Date.parse(start) / 1000) : undefined
  const to = end ? Math.floor(Date.parse(end) / 1000) + 59 : undefined
  const feed = useLogFeed(endpointURL, token || '', levelFilter, appliedSearch, category, from, to)
  const { logsQuery, modern, entries, paused } = feed
  // Keep the feed in cursor order for SSE, pagination and export. Reverse only the rendered copy.
  const newestFirst = useMemo(() => [...entries].reverse(), [entries])
  const generation = logsQuery.data?.generation ?? ''
  const summary = logsQuery.data?.lastExitSummary
  const summaryKey =
    summary && JSON.stringify([endpointURL, generation, summary.ts, summary.stage, summary.errorCode, summary.opId])
  const sharing = useMemo(() => ({ strict, nodeName: nodeNames.sharedName }), [strict, nodeNames])
  const [manualCopy, setManualCopy] = useState<{ text: string; strict: boolean }>()
  const copyFieldRef = useRef<HTMLTextAreaElement>(null)
  const copy = useCallback(
    async (entry: LogEntry) => {
      const text = JSON.stringify(shareLog(entry, sharing), null, 2)
      if (await copyLog(text)) toast.success(t('logs.copied'))
      else setManualCopy({ text, strict: sharing.strict })
    },
    [sharing, t],
  )
  const download = () => {
    const data = exportLogs(
      entries,
      generation,
      { level: levelFilter, category, from, to, searched: !!appliedSearch },
      feed.gap,
      sharing,
    )
    const uri = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    const link = document.createElement('a')
    link.download = 'daed-logs.json'
    link.href = uri
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(uri), 1000)
  }
  const settingsQuery = useLogSettingsQuery()
  const runtimeLevelQuery = useRuntimeLogLevelQuery()
  const setRuntimeLogLevelMutation = useSetRuntimeLogLevelMutation()
  const clearLogsMutation = useClearLogsMutation()
  const updateLogSettingsMutation = useUpdateLogSettingsMutation()
  const runtimeLevel = runtimeLevelQuery.isError ? '' : (runtimeLevelQuery.data?.level ?? '')
  const settingsEntries = entriesDraft ?? String(settingsQuery.data?.maxEntries ?? '')
  const settingsMaxMb =
    sizeDraft ?? (settingsQuery.data ? String(Math.round(settingsQuery.data.maxBytes / 1024 / 1024)) : '')

  function openSettings() {
    setEntriesDraft(undefined)
    setSizeDraft(undefined)
    setSettingsOpen(true)
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedSearch(searchDraft.trim())
    }, searchDebounceMs)
    return () => window.clearTimeout(timer)
  }, [searchDraft])

  function showNewest() {
    scrollPositionRef.current = 0
    if (logViewportRef.current) logViewportRef.current.scrollTop = 0
  }

  function handleAutoScrollChange(checked: boolean) {
    setAutoScroll(checked)
    if (checked) showNewest()
  }

  function handleLogViewportScroll() {
    scrollPositionRef.current = logViewportRef.current?.scrollTop ?? 0
  }

  useLayoutEffect(() => {
    const viewport = logViewportRef.current
    const first = logListRef.current?.firstElementChild ?? null
    const previous = previousFirstRowRef.current
    previousFirstRowRef.current = first
    if (!viewport || !first || !previous?.isConnected) {
      showNewest()
      return
    }
    if (first === previous) return
    if (autoScroll && scrollPositionRef.current <= 1) {
      showNewest()
      return
    }
    // The former first row moves by exactly the height of the inserted rows,
    // even when an equal number of old rows leave the 500-entry window.
    const added = previous.getBoundingClientRect().top - first.getBoundingClientRect().top
    viewport.scrollTop = scrollPositionRef.current + added
    scrollPositionRef.current = viewport.scrollTop
  }, [newestFirst, autoScroll])

  function refreshLogs() {
    showNewest()
    void logsQuery.refetch()
    void runtimeLevelQuery.refetch()
    void settingsQuery.refetch()
  }

  const logLevelLabels: Record<(typeof runtimeLevelOptions)[number], string> = {
    error: t('logs.levels.error'),
    warn: t('logs.levels.warn'),
    info: t('logs.levels.info'),
    debug: t('logs.levels.debug'),
    trace: t('logs.levels.trace'),
  }
  const levelFilterLabels: Record<(typeof levelFilterOptions)[number], string> = {
    all: t('logs.levels.all'),
    ...logLevelLabels,
  }

  const logLevelData = runtimeLevelOptions.map((level) => ({
    value: level,
    label: logLevelLabels[level],
  }))
  const levelFilterData = levelFilterOptions.map((level) => ({
    value: level,
    label: levelFilterLabels[level],
  })) as { value: string; label: string }[]
  if (feed.canFilter)
    levelFilterData.push(
      ...runtimeLevelOptions.map((v) => ({ value: `${v}+`, label: logLevelLabels[v] + t('logs.andAbove') })),
      { value: 'panic', label: 'Panic' },
      { value: 'fatal', label: 'Fatal' },
    )

  const applySearch = () => {
    setAppliedSearch(searchDraft.trim())
  }

  const saveSettings = async () => {
    const maxEntries = Number(settingsEntries)
    const maxBytesMb = Number(settingsMaxMb)
    if (!Number.isFinite(maxEntries) || !Number.isFinite(maxBytesMb)) return

    await updateLogSettingsMutation.mutateAsync({
      maxEntries: Math.round(maxEntries),
      maxBytes: Math.round(maxBytesMb * 1024 * 1024),
    })
    setSettingsOpen(false)
  }

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[color:var(--shell-line)] bg-[color:var(--shell-surface)]/96 shadow-[0_10px_24px_color-mix(in_oklab,var(--foreground)_6%,transparent)] sm:rounded-[22px]">
      <div className="flex max-h-[50%] shrink-0 flex-col gap-2 overflow-auto border-b border-[color:var(--shell-line)]/80 p-3 sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[color:var(--shell-line)] bg-[color:var(--shell-surface-soft)] text-primary shadow-sm sm:h-10 sm:w-10">
            <FileText className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-foreground sm:text-lg">{t('logs.title')}</h3>
          </div>
        </div>

        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-end">
          <Select
            label={t('logs.logLevel')}
            disabled={!modern || !runtimeLevel || setRuntimeLogLevelMutation.isPending}
            data={logLevelData}
            value={runtimeLevel}
            onChange={(level) => {
              if (level && modern && level !== runtimeLevel) setRuntimeLogLevelMutation.mutate(level)
            }}
            className="w-full sm:min-w-[7.5rem] sm:flex-none"
          />

          <Select
            label={t('logs.category')}
            data={['all', ...categories].map((value) => ({
              value,
              label: t(`logs.categories.${value}`, { defaultValue: value }),
            }))}
            value={category}
            disabled={!feed.canFilter}
            onChange={(v) => setCategory(v || 'all')}
          />
          <div className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_2.25rem] items-end gap-2 sm:contents">
            <Select
              label={t('logs.levelFilter')}
              data={levelFilterData}
              value={levelFilter}
              onChange={(level) => {
                if (level) setLevelFilter(level)
              }}
              className="w-full sm:min-w-[7.5rem]"
            />
            <Input
              label={t('logs.search')}
              type={strict ? 'password' : 'search'}
              autoComplete="off"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  applySearch()
                }
              }}
              wrapperClassName="min-w-0 sm:min-w-[13rem] sm:flex-1"
              placeholder={t('logs.searchPlaceholder')}
            />
            <SimpleTooltip label={t('logs.applyQuery')}>
              <Button variant="outline" size="icon" className="size-9 sm:size-8" onClick={applySearch}>
                <Search className="h-4 w-4" />
              </Button>
            </SimpleTooltip>
          </div>

          <div className="flex items-center justify-between gap-2 sm:contents">
            <label className="flex h-9 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-[color:var(--shell-line)] bg-[color:var(--shell-control)] px-3 text-xs font-semibold text-muted-foreground sm:flex-none sm:justify-start">
              <Switch size="xs" checked={autoScroll} onCheckedChange={handleAutoScrollChange} />
              <span className="truncate">{t('logs.autoScroll')}</span>
            </label>
            <div className="flex shrink-0 items-center gap-2 sm:contents">
              <SimpleTooltip label={t('actions.refresh')}>
                <Button variant="outline" size="icon" className="size-9 sm:size-8" onClick={refreshLogs}>
                  <RefreshCw className={cn('h-4 w-4', logsQuery.isFetching && 'animate-spin')} />
                </Button>
              </SimpleTooltip>
              <SimpleTooltip label={t('logs.settings')}>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-9 sm:size-8"
                  aria-label={t('logs.settings')}
                  onClick={openSettings}
                >
                  <Settings2 className="h-4 w-4" />
                </Button>
              </SimpleTooltip>
              <SimpleTooltip label={t('logs.clear')}>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-9 text-destructive hover:text-destructive sm:size-8"
                  loading={clearLogsMutation.isPending}
                  onClick={() => setConfirm(true)}
                  disabled={!modern}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </SimpleTooltip>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Button
            variant="outline"
            size="sm"
            disabled={!modern}
            onClick={() => {
              if (paused && autoScroll) showNewest()
              feed.togglePause()
            }}
          >
            {paused ? t('logs.resume', { count: feed.unread }) : t('logs.pause')}
          </Button>
          <label className="flex items-center gap-2">
            <Switch
              size="xs"
              checked={strict}
              onCheckedChange={(v) => {
                setManualCopy(undefined)
                setStrict(v)
                try {
                  localStorage.setItem('logPrivacy', v ? 'strict' : 'daily')
                } catch {
                  /* keep this tab's setting */
                }
              }}
            />
            {t('logs.privacy')}
          </label>
          <Button size="sm" variant="outline" disabled={!entries.length || !modern} onClick={download}>
            {t('logs.export')}
          </Button>
          <span className="text-muted-foreground">{strict ? t('logs.shareStrict') : t('logs.shareDaily')}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={
              !modern ||
              (!logsQuery.data?.nextBeforeId &&
                !(entries.length === 500 && entries[0]?.id > (logsQuery.data?.earliestId ?? 0)))
            }
            onClick={feed.older}
          >
            {t('logs.older')}
          </Button>
          <details>
            <summary className="cursor-pointer">{t('logs.range')}</summary>
            <div className="flex flex-wrap gap-2">
              <Input
                type="datetime-local"
                label={t('logs.from')}
                disabled={!feed.canFilter}
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
              <Input
                type="datetime-local"
                label={t('logs.to')}
                disabled={!feed.canFilter}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
          </details>
          <span className="text-muted-foreground">
            {t(`logs.${levelNotice(runtimeLevel, levelFilter, category)}`, {
              capture: logLevelData.find((item) => item.value === runtimeLevel)?.label ?? runtimeLevel,
              defaultValue: runtimeLevel,
            })}
            {modern && entries.some((entry) => outsideCapture(runtimeLevel, entry.level)) && (
              <button
                type="button"
                className="ml-2 font-medium text-primary underline"
                onClick={() => setLevelFilter(`${runtimeLevel}+`)}
              >
                {t('logs.matchCapture')}
              </button>
            )}
          </span>
        </div>
        {summary && summaryKey && dismissed !== summaryKey && (
          <div
            className="flex flex-wrap items-center gap-2 rounded-md border border-amber-400/40 bg-amber-400/10 p-2 text-xs"
            role="status"
          >
            <strong>{t('logs.lastExit')}</strong> {formatLogTime(summary.ts)} · {summary.stage} · {summary.errorCode}
            {!strict && (
              <span>
                {summary.version} {summary.opId}
              </span>
            )}
            <button className="ml-auto underline" onClick={() => setDismissed(summaryKey)}>
              {t('logs.dismiss')}
            </button>
          </div>
        )}
        {feed.gap && (
          <div role="status" className="text-xs text-amber-600">
            {t('logs.gap')}
          </div>
        )}
        {feed.overflow > 0 && <div className="text-xs">{t('logs.overflow', { count: feed.overflow })}</div>}
        {logsQuery.data && !modern && <div className="text-xs">{t('logs.legacy')}</div>}
      </div>

      <div
        ref={logViewportRef}
        onScroll={handleLogViewportScroll}
        className="min-h-0 flex-1 overflow-y-auto bg-[color-mix(in_oklab,var(--background)_72%,var(--card))] p-2 font-mono text-[11px] leading-relaxed sm:p-4 sm:text-xs"
      >
        {logsQuery.isError && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-destructive/30 p-3 text-sm"
          >
            <span>{t(isLogSnapshotUnstable(logsQuery.error) ? 'logs.snapshotUnstable' : 'logs.queryFailed')}</span>
            <Button variant="outline" size="sm" disabled={logsQuery.isFetching} onClick={refreshLogs}>
              {t('logs.retry')}
            </Button>
          </div>
        )}
        {entries.length === 0 && !logsQuery.isError ? (
          <div className="grid h-full min-h-[16rem] place-items-center text-sm text-muted-foreground">
            {logsQuery.isLoading ? t(logsQuery.failureCount > 0 ? 'logs.retrying' : 'logs.loading') : t('logs.empty')}
          </div>
        ) : (
          <div ref={logListRef} className="space-y-1.5">
            {newestFirst.map((entry) => (
              <LogEntryItem
                key={`${generation}-${entry.id}`}
                entry={entry}
                strict={strict}
                historical={outsideCapture(runtimeLevel, entry.level)}
                nodeNames={nodeNames.display}
                onCopy={copy}
              />
            ))}
          </div>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
        <span>
          {t('logs.stats', {
            shown: entries.length,
            stored: modern ? feed.totals.stored : '—',
            dropped: modern ? feed.totals.dropped : '—',
          })}
        </span>
        <span>
          {feed.lastSync > 0 && (
            <span>{t('logs.lastSync', { time: new Date(feed.lastSync).toLocaleTimeString() })} · </span>
          )}
          {t(`logs.${feed.status}`, { defaultValue: feed.status })} {paused && t('logs.paused')}
        </span>
      </footer>
      <Dialog open={manualCopy?.strict === strict} onOpenChange={(open) => !open && setManualCopy(undefined)}>
        <DialogContent
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            copyFieldRef.current?.focus()
            copyFieldRef.current?.select()
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('logs.manualCopy')}</DialogTitle>
          </DialogHeader>
          <Textarea
            ref={copyFieldRef}
            className="max-h-[50vh] font-mono"
            aria-label={t('logs.copy')}
            value={manualCopy?.text ?? ''}
            readOnly
          />
        </DialogContent>
      </Dialog>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('logs.clear')}</DialogTitle>
          </DialogHeader>
          <p>{t('logs.confirmClear')}</p>
          <DialogFooter>
            <Button variant="outline" disabled={clearLogsMutation.isPending} onClick={() => setConfirm(false)}>
              {t('confirmModal.cancel')}
            </Button>
            <Button
              disabled={clearLogsMutation.isPending}
              loading={clearLogsMutation.isPending}
              onClick={async () => {
                if (clearLogsMutation.isPending) return
                try {
                  await clearLogsMutation.mutateAsync()
                } catch {
                  await logsQuery.refetch()
                } finally {
                  setConfirm(false)
                }
              }}
            >
              {t('confirmModal.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-[calc(100vw-1rem)] p-4 sm:max-w-lg sm:p-6">
          <DialogHeader>
            <DialogTitle>{t('logs.settings')}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <Input
              type="number"
              label={t('logs.maxEntries')}
              value={settingsEntries}
              min={settingsQuery.data?.minMaxEntries}
              max={settingsQuery.data?.maxMaxEntries}
              onChange={(event) => setEntriesDraft(event.target.value)}
              description={
                settingsQuery.data
                  ? t('logs.maxEntriesRange', {
                      min: settingsQuery.data.minMaxEntries,
                      max: settingsQuery.data.maxMaxEntries,
                    })
                  : undefined
              }
            />
            <Input
              type="number"
              label={t('logs.maxBytesMb')}
              value={settingsMaxMb}
              min={settingsQuery.data ? Math.round(settingsQuery.data.minMaxBytes / 1024 / 1024) : undefined}
              max={settingsQuery.data ? Math.round(settingsQuery.data.maxMaxBytes / 1024 / 1024) : undefined}
              onChange={(event) => setSizeDraft(event.target.value)}
              description={
                settingsQuery.data
                  ? t('logs.maxBytesRange', {
                      min: formatBytes(settingsQuery.data.minMaxBytes),
                      max: formatBytes(settingsQuery.data.maxMaxBytes),
                    })
                  : undefined
              }
            />
            <p className="text-xs text-muted-foreground">{t('logs.settingsHint')}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSettingsOpen(false)}>
              {t('confirmModal.cancel')}
            </Button>
            <Button loading={updateLogSettingsMutation.isPending} onClick={() => void saveSettings()}>
              {t('confirmModal.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

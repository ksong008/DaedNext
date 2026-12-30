import type {
  ConfigResource,
  GeodataKind,
  GeodataProgress,
  GeodataResource,
  GeodataSettingsView,
  GeodataView,
  GroupSummaryResource,
  InterfaceResource,
  NodeLatencyProbeResult,
  NodeResource,
  SectionSummaryResource,
  SubscriptionSummaryResource,
} from '~/apis/types'
import { useQueryClient } from '@tanstack/react-query'
import { CloudCog, Map as MapIcon, Pencil, RefreshCw, Settings } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useGeodataSettingsQuery, useUpdateGeodataMutation, useUpdateGeodataSourceMutation } from '~/apis'
import { webQueryKeys } from '~/apis/query_cache'
import { geodataRunning, useGeodataProgressQuery } from '~/apis/resources/geodata'
import { NodeProtocolBadge } from '~/components/NodeProtocolBadge'
import { Badge, LatencyBadge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Switch } from '~/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip'
import { cn } from '~/lib/utils'
import { fallbackEndpoint } from '~/utils/dnsAddress'
import { hasDefaultRoutes, interfaceAddresses } from '~/utils/interfaces'
import { cardLatency, getNodeLatencyCardTone } from '~/utils/node_display'
import { geodataProgressText, GeodataRing } from './GeodataProgress'
import { tcpGroupHealth } from './pool_status'

const summaryActionButtonClassName =
  'max-w-[7.5rem] shrink-0 rounded-full border-primary/14 bg-primary/7 px-2.5 text-primary shadow-none hover:border-primary/24 hover:bg-primary/12 hover:text-primary sm:max-w-[10rem] dark:border-primary/16 dark:bg-primary/8 dark:hover:bg-primary/12'

const summaryInnerCardClassName =
  'rounded-lg border border-border/70 bg-muted/30 shadow-none transition-colors hover:border-primary/30'

const summaryResourceCardClassName =
  'rounded-lg border border-border/70 bg-muted/30 shadow-none transition-colors hover:border-primary/30'

const summaryStatusPillClassName =
  'rounded-full border border-primary/12 bg-primary/8 px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/8'

const summaryTypePillClassName =
  'rounded-full bg-primary/7 px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/7 sm:px-2.5 sm:text-xs'

const geodataActionButtonClassName =
  'h-6 w-6 rounded-md border-0 bg-transparent text-muted-foreground shadow-none hover:bg-primary/8 hover:text-primary disabled:opacity-40'

const geodataActionIconClassName = 'h-3 w-3'

const geodataSourceUrlMaxLength = 2048
const geodataDataFileNames: Record<GeodataKind, string> = {
  geosite: 'geosite.dat',
  geoip: 'geoip.dat',
}

type GeodataSourceValidationError =
  | { key: 'workspaceSummary.geodataSourceRequired' }
  | { key: 'workspaceSummary.geodataSourceInvalid' }
  | { key: 'workspaceSummary.geodataSourceTooLong' }
  | { key: 'workspaceSummary.geodataSourceUnsupportedScheme' }
  | {
      key: 'workspaceSummary.geodataSourceWrongKind'
      options: {
        kind: string
        otherKind: string
      }
    }

interface SummaryNodeIdentity {
  title: string
  protocol?: string
  transport?: string
}

interface SummaryDestination extends SummaryNodeIdentity {
  subtitle: string
  tooltipNodes?: SummaryNodeIdentity[]
}

function otherGeodataKind(kind: GeodataKind): GeodataKind {
  return kind === 'geosite' ? 'geoip' : 'geosite'
}

function normalizeComparableUrl(value: string) {
  try {
    return new URL(value.trim()).href
  } catch {
    return value.trim()
  }
}

function validateGeodataSourceUrl(
  rawUrl: string,
  kind: GeodataKind,
  settings: GeodataSettingsView | undefined,
): GeodataSourceValidationError | null {
  const value = rawUrl.trim()
  if (!value) return { key: 'workspaceSummary.geodataSourceRequired' }
  if (value.length > geodataSourceUrlMaxLength) return { key: 'workspaceSummary.geodataSourceTooLong' }

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return { key: 'workspaceSummary.geodataSourceInvalid' }
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { key: 'workspaceSummary.geodataSourceUnsupportedScheme' }
  }

  const otherKind = otherGeodataKind(kind)
  const otherDefaultUrl = settings?.[otherKind]?.defaultUrl
  if (otherDefaultUrl && normalizeComparableUrl(value) === normalizeComparableUrl(otherDefaultUrl)) {
    return {
      key: 'workspaceSummary.geodataSourceWrongKind',
      options: {
        kind: kind === 'geosite' ? 'Geosite' : 'Geoip',
        otherKind: otherKind === 'geosite' ? 'Geosite' : 'Geoip',
      },
    }
  }
  const lastSegment = url.pathname.split('/').pop() ?? ''
  if (lastSegment.toLowerCase() === geodataDataFileNames[otherKind].toLowerCase()) {
    return {
      key: 'workspaceSummary.geodataSourceWrongKind',
      options: {
        kind: kind === 'geosite' ? 'Geosite' : 'Geoip',
        otherKind: otherKind === 'geosite' ? 'Geosite' : 'Geoip',
      },
    }
  }

  return null
}

function SummaryShell({
  title,
  subtitle,
  icon,
  actionLabel,
  onAction,
  actionDisabled,
  children,
}: {
  title: string
  subtitle: string
  icon: React.ReactNode
  actionLabel: string
  onAction?: () => void | Promise<void>
  actionDisabled?: boolean
  children: React.ReactNode
}) {
  return (
    <section className="summary-panel flex min-h-[400px] max-h-[580px] flex-col overflow-hidden rounded-xl border border-border bg-card lg:h-[500px] lg:min-h-0 lg:max-h-none">
      <div className="flex min-h-[76px] items-start justify-between gap-3 border-b border-border px-4 py-4">
        <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-primary/14 bg-primary/7 text-primary sm:h-9 sm:w-9">
            {icon}
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-[0.98rem] font-semibold text-foreground sm:text-base">{title}</h3>
            <p className="mt-1 truncate text-xs text-muted-foreground sm:text-sm">{subtitle}</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="xs"
          className={summaryActionButtonClassName}
          disabled={actionDisabled}
          onClick={onAction}
        >
          <span className="truncate">{actionLabel}</span>
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3 sm:gap-3 sm:p-4">{children}</div>
    </section>
  )
}

function SummaryNodeProtocolStack({
  protocol,
  transport,
  compact,
}: {
  protocol?: string
  transport?: string
  compact?: boolean
}) {
  return <NodeProtocolBadge protocol={protocol} transport={transport} compact={compact} className="max-w-[5rem]" />
}

function SummaryNodeIdentityView({
  node,
  compact,
  badgeCompact,
}: {
  node: SummaryNodeIdentity
  compact?: boolean
  badgeCompact?: boolean
}) {
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-2">
        <SummaryNodeProtocolStack
          protocol={node.protocol}
          transport={node.transport}
          compact={badgeCompact ?? compact}
        />
        <strong
          className={cn(
            'block min-w-0 truncate font-bold leading-none text-foreground',
            compact ? 'text-xs' : 'text-[1rem] sm:text-[1.08rem]',
          )}
        >
          {node.title || '—'}
        </strong>
      </div>
    </div>
  )
}

function SummaryConfigCard({
  label,
  value,
  tag,
  detail,
  scrollDetail,
}: {
  label: string
  value: string
  tag?: string
  detail?: string
  scrollDetail?: boolean
}) {
  return (
    <div
      className={cn(
        summaryInnerCardClassName,
        'flex min-h-[74px] min-w-0 flex-col justify-between px-3 py-2.5 sm:min-h-[78px] sm:px-3.5 sm:py-3',
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0 truncate">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
        </div>
        {tag ? <Badge className={summaryStatusPillClassName}>{tag}</Badge> : null}
      </div>
      <div className="min-w-0">
        <strong className="block truncate text-base font-bold leading-none text-foreground sm:text-lg">{value}</strong>
        {detail ? (
          <span
            className={cn(
              'mt-1 block text-xs text-muted-foreground',
              scrollDetail ? 'max-h-8 overflow-y-auto overscroll-contain break-all pr-1 leading-snug' : 'truncate',
            )}
          >
            {detail}
          </span>
        ) : null}
      </div>
    </div>
  )
}

function SummaryGeodataCard({
  kind,
  title,
  versionLabel,
  categoryLabel,
  itemLabel,
  data,
  settingsLabel,
  updateLabel,
  updating,
  progress,
  reconnecting,
  disabled,
  settingsDisabled,
  onOpenSettings,
  onUpdate,
}: {
  kind: GeodataKind
  title: string
  versionLabel: string
  categoryLabel: string
  itemLabel: string
  data?: GeodataResource
  settingsLabel: string
  updateLabel: string
  updating?: boolean
  progress?: GeodataProgress | null
  reconnecting?: boolean
  disabled?: boolean
  settingsDisabled?: boolean
  onOpenSettings?: (kind: GeodataKind) => void
  onUpdate?: (kind: GeodataKind) => void | Promise<void>
}) {
  const formatter = useMemo(() => new Intl.NumberFormat(), [])
  const { t } = useTranslation()
  const busy = updating || geodataRunning(progress)
  const active = geodataRunning(progress) ? (progress ?? null) : null
  const label = busy ? geodataProgressText(active, t, reconnecting) : ''
  const itemCount = kind === 'geosite' ? data?.ruleCount : data?.cidrCount
  const valueOrDash = (value?: number) => (typeof value === 'number' ? formatter.format(value) : '—')

  return (
    <div
      className={cn(
        summaryInnerCardClassName,
        'relative flex min-h-[108px] min-w-0 flex-col gap-2 px-3 py-2.5 pr-14 sm:min-h-[112px] sm:px-3.5 sm:py-3 sm:pr-16',
      )}
    >
      <div className="absolute top-2 right-2 flex items-center gap-0.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={geodataActionButtonClassName}
              aria-label={settingsLabel}
              disabled={settingsDisabled || busy}
              onClick={() => onOpenSettings?.(kind)}
            >
              <Settings className={geodataActionIconClassName} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{settingsLabel}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={geodataActionButtonClassName}
              aria-label={busy ? label : updateLabel}
              disabled={disabled || busy}
              onClick={() => void onUpdate?.(kind)}
            >
              {busy ? <GeodataRing job={active} label={label} /> : <RefreshCw className={geodataActionIconClassName} />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{busy ? label : updateLabel}</TooltipContent>
        </Tooltip>
      </div>
      <div className="min-w-0">
        <span className="block truncate text-xs font-medium text-muted-foreground">{title}</span>
      </div>
      <div className="space-y-1.5 text-xs">
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
          {busy ? (
            <span role="status" title={label} className="col-span-2 truncate font-medium text-primary tabular-nums">
              {label}
            </span>
          ) : (
            <>
              <span className="text-muted-foreground">{versionLabel}</span>
              <strong className="min-w-0 truncate text-right text-sm font-semibold leading-none text-foreground">
                {data?.version || '—'}
              </strong>
            </>
          )}
        </div>
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
          <span className="text-muted-foreground">{categoryLabel}</span>
          <strong className="min-w-0 truncate text-right text-sm font-semibold leading-none text-foreground tabular-nums">
            {valueOrDash(data?.categoryCount)}
          </strong>
        </div>
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
          <span className="text-muted-foreground">{itemLabel}</span>
          <strong className="min-w-0 truncate text-right text-sm font-semibold leading-none text-foreground tabular-nums">
            {valueOrDash(itemCount)}
          </strong>
        </div>
      </div>
    </div>
  )
}

function CurrentGroupPathCard({
  groupName,
  currentLabel,
  policy,
  policyLabel,
  healthLabel,
  failed,
  destination,
  latencyLabel,
  latencyTone = 'unavailable',
  editGroupLabel,
  onEditGroup,
}: {
  groupName: string
  currentLabel: string
  policy?: string
  policyLabel: string
  healthLabel?: string
  failed?: boolean
  destination?: SummaryDestination
  latencyLabel?: string
  latencyTone?: 'success' | 'failure' | 'unavailable'
  editGroupLabel?: string
  onEditGroup?: () => void
}) {
  const groupNameMaxWidth = destination?.title && destination.title.length > 16 ? '7.25rem' : '9rem'
  const destinationTitleContent = (
    <div className={cn('min-w-0', destination?.tooltipNodes?.length ? 'cursor-default' : '')}>
      <SummaryNodeIdentityView node={destination || { title: '—' }} badgeCompact />
    </div>
  )

  return (
    <article
      className={cn(
        'relative rounded-[16px] border border-border/55 bg-accent/18 py-2.5 pl-3 shadow-none transition-colors hover:border-border/70 sm:py-3 sm:pl-3.5',
        onEditGroup ? 'pr-10 sm:pr-11' : 'pr-3 sm:pr-3.5',
      )}
    >
      {onEditGroup && editGroupLabel ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute top-2.5 right-2.5 h-7 w-7 rounded-full border border-primary/10 bg-primary/6 text-primary shadow-none hover:bg-primary/10 hover:text-primary"
          aria-label={editGroupLabel}
          onClick={onEditGroup}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1">
        <span
          className="min-w-0 truncate text-[11px] font-medium text-muted-foreground/75 sm:text-xs"
          style={{ maxWidth: groupNameMaxWidth }}
        >
          {currentLabel}
        </span>
        <span aria-hidden="true" />
        <span className="min-w-0 truncate text-[11px] font-medium text-muted-foreground/75 sm:text-xs">
          {destination?.subtitle || '—'}
        </span>

        <strong
          className="min-w-0 truncate text-[1rem] font-bold leading-none text-foreground sm:text-[1.08rem]"
          style={{ maxWidth: groupNameMaxWidth }}
        >
          {groupName}
        </strong>

        <div className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border border-primary/10 bg-primary/6 text-[10px] font-medium leading-none text-primary/85">
          →
        </div>

        <div className="min-w-0">
          {destination?.tooltipNodes?.length ? (
            <Tooltip>
              <TooltipTrigger asChild>{destinationTitleContent}</TooltipTrigger>
              <TooltipContent side="top" align="end" className="max-h-72 w-80 overflow-y-auto p-2 text-xs">
                <div className="mb-2 border-b border-border/70 px-1 pb-1.5 font-semibold text-muted-foreground">
                  {destination.subtitle}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {destination.tooltipNodes.map((node, index) => (
                    <div
                      key={`${node.title}-${index}`}
                      className="min-w-0 max-w-full rounded-md border border-border/60 bg-background/70 px-2 py-1.5 text-foreground sm:max-w-[15rem]"
                    >
                      <SummaryNodeIdentityView node={node} compact />
                    </div>
                  ))}
                </div>
              </TooltipContent>
            </Tooltip>
          ) : (
            destinationTitleContent
          )}
        </div>
      </div>

      {healthLabel && (
        <div className={cn('mt-2 text-xs tabular-nums', failed ? 'text-destructive' : 'text-muted-foreground')}>
          {healthLabel}
        </div>
      )}
      <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border/55 pt-2.5 sm:mt-3">
        <Badge className={cn(summaryTypePillClassName, 'min-w-0 max-w-full justify-self-start')}>
          <span className="mr-1 shrink-0 text-primary/70">{policyLabel}</span>
          <span className="truncate">{policy || '—'}</span>
        </Badge>
        <LatencyBadge tone={latencyTone} className="justify-self-end">
          {latencyLabel || '—'}
        </LatencyBadge>
      </div>
    </article>
  )
}

function NodeRow({
  rank,
  title,
  subtitle,
  protocol,
  transport,
  latencyLabel,
}: {
  rank: number | null
  title: string
  subtitle: string
  protocol?: string
  transport?: string
  latencyLabel: string
}) {
  return (
    <div
      data-latency-rank={rank ?? 'expired'}
      className={cn(
        summaryResourceCardClassName,
        'grid grid-cols-[28px_minmax(0,1fr)] items-center gap-2 px-2.5 py-2.5 sm:grid-cols-[32px_minmax(0,1fr)_auto] sm:gap-3 sm:px-3',
      )}
    >
      <span
        className={cn(
          'grid h-7 w-7 place-items-center rounded-[11px] text-xs font-extrabold sm:h-8 sm:w-8 sm:rounded-[12px]',
          rank === null ? 'bg-muted text-muted-foreground' : 'bg-primary/8 text-primary',
        )}
      >
        {rank ?? '—'}
      </span>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <NodeProtocolBadge protocol={protocol} transport={transport} compact className="max-w-[5rem]" />
          <strong className="block min-w-0 truncate text-sm font-semibold text-foreground">{title}</strong>
        </div>
        <span className="block truncate text-sm text-muted-foreground">{subtitle}</span>
      </div>
      <LatencyBadge tone={rank === null ? 'unavailable' : 'success'} className="col-start-2 sm:col-start-3">
        {latencyLabel}
      </LatencyBadge>
    </div>
  )
}

function StatusRow({ title, subtitle, badge }: { title: string; subtitle: string; badge: string }) {
  return (
    <div className="grid min-h-[50px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 rounded-[14px] border border-border/35 bg-accent/10 px-2.5 py-2 sm:gap-x-3 sm:px-3">
      <strong className="truncate text-sm font-semibold text-foreground">{title}</strong>
      <Badge className={summaryStatusPillClassName}>{badge}</Badge>
      <span className="col-span-2 truncate text-sm text-muted-foreground">{subtitle}</span>
    </div>
  )
}

function SummarySplitActions({
  leftLabel,
  rightLabel,
  onLeft,
  onRight,
}: {
  leftLabel: string
  rightLabel: string
  onLeft?: () => void
  onRight?: () => void
}) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-[16px] border border-border/55 bg-accent/18 p-1">
      <button
        type="button"
        className="flex items-center justify-between rounded-[12px] px-3 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-background/70 sm:px-3.5"
        onClick={onLeft}
      >
        <span>{leftLabel}</span>
        <span className="text-muted-foreground">›</span>
      </button>
      <button
        type="button"
        className="flex items-center justify-between rounded-[12px] px-3 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-background/70 sm:px-3.5"
        onClick={onRight}
      >
        <span>{rightLabel}</span>
        <span className="text-muted-foreground">›</span>
      </button>
    </div>
  )
}

function getNodeDisplayName(node: NodeResource) {
  return node.tag || node.name || node.address || '—'
}

function getNodeIdentity(node: NodeResource): SummaryNodeIdentity {
  return {
    title: getNodeDisplayName(node),
    protocol: node.protocol || undefined,
    transport: node.transport || undefined,
  }
}

function formatInterfaceSummary(items: Array<{ name: string; addresses?: string[] }>) {
  if (items.length === 0) {
    return { value: '—' }
  }
  const detail = items.flatMap((item) => item.addresses ?? []).join(', ')

  return {
    value: items.map((item) => item.name).join(', '),
    detail: detail || undefined,
  }
}

interface RankedNode {
  node: NodeResource
  latency: number
  expired: boolean
  source: { type: 'manual' } | { type: 'subscription'; name: string }
}

function getTopNodes(
  nodes: NodeResource[],
  subscriptionBackedNodes: NodeResource[],
  subscriptionNameById: Map<string, string>,
  nodeLatencies?: Record<string, NodeLatencyProbeResult>,
): RankedNode[] {
  const rankedNodes: RankedNode[] = []
  const seenNodeIds = new Set<string>()
  function add(node: NodeResource, source: RankedNode['source']) {
    if (seenNodeIds.has(node.id)) return
    const result = nodeLatencies?.[node.id]
    const latency = result?.latencyMs ?? result?.expiredLatency?.ms
    if (latency == null || !Number.isFinite(latency)) return
    seenNodeIds.add(node.id)
    rankedNodes.push({ node, source, latency, expired: !!result?.expiredLatency })
  }
  for (const node of nodes) {
    if (!node.subscriptionID) add(node, { type: 'manual' })
  }
  for (const node of subscriptionBackedNodes) {
    add(node, {
      type: 'subscription',
      name: (node.subscriptionID && subscriptionNameById.get(node.subscriptionID)) || '—',
    })
  }

  // Expired observations can fill unused slots, never displace a current result.
  return rankedNodes.sort((a, b) => Number(a.expired) - Number(b.expired) || a.latency - b.latency).slice(0, 3)
}

export const WorkspaceSummaryCards = memo(
  ({
    selectedConfig,
    geodata,
    configs,
    groups,
    sortedNodes,
    subscriptionBackedNodes,
    subscriptions,
    manualNodeCount,
    interfaces,
    nodeLatencies,
    onOpenConfig,
    onOpenGroup,
    onEditGroupResources,
    onOpenNodes,
    onOpenSubscriptions,
    onTestAllNodeLatencies,
    onCancelNodeLatencies,
    testingLatencies,
    cancellingLatencies,
    testingLatencyProgress,
  }: {
    selectedConfig?: ConfigResource
    geodata?: GeodataView
    configs: SectionSummaryResource[]
    groups: GroupSummaryResource[]
    sortedNodes: NodeResource[]
    subscriptionBackedNodes: NodeResource[]
    subscriptions: SubscriptionSummaryResource[]
    manualNodeCount?: number
    interfaces: InterfaceResource[]
    nodeLatencies?: Record<string, NodeLatencyProbeResult>
    onOpenConfig?: () => void
    onOpenGroup?: () => void
    onEditGroupResources?: (groupId: string) => void
    onOpenNodes?: () => void
    onOpenSubscriptions?: () => void
    onTestAllNodeLatencies?: () => void | Promise<void>
    onCancelNodeLatencies?: () => void | Promise<void>
    testingLatencies?: boolean
    cancellingLatencies?: boolean
    testingLatencyProgress?: { completed: number; total: number } | null
  }) => {
    const { t } = useTranslation()
    const geodataSettingsQuery = useGeodataSettingsQuery(false)
    const updateGeodataMutation = useUpdateGeodataMutation()
    const updateGeodataSourceMutation = useUpdateGeodataSourceMutation()
    const jobs = useGeodataProgressQuery()
    const queryClient = useQueryClient()
    const watchedRef = useRef(new Map<GeodataKind, number>())
    const updatingGeodataKind = updateGeodataMutation.isPending ? updateGeodataMutation.variables : undefined
    useEffect(() => {
      if (!jobs.data || jobs.isFetching || jobs.isError) return
      for (const kind of ['geosite', 'geoip'] as const) {
        const job = jobs.data[kind]
        if (job && geodataRunning(job)) {
          watchedRef.current.set(kind, job.generation)
          continue
        }
        const expected = watchedRef.current.get(kind)
        if (!watchedRef.current.delete(kind)) continue
        void queryClient.invalidateQueries({ queryKey: webQueryKeys.geodata.status(), exact: true })
        void queryClient.invalidateQueries({ queryKey: webQueryKeys.general.state() })
        if (!job?.phase || job.generation !== expected) {
          toast.error(t('workspaceSummary.geoInterrupted'))
        } else if (job.phase === 'failed') {
          toast.error(
            job.reason === 'invalid'
              ? t('workspaceSummary.geoInvalid')
              : job.reason === 'timeout'
                ? t('workspaceSummary.geoTimeout')
                : t('workspaceSummary.geoFailed'),
          )
        } else {
          toast.success(
            job.changed === false
              ? t('workspaceSummary.geoUnchanged')
              : job.runtimeReloadRequired
                ? t('workspaceSummary.geodataUpdateNeedsReload')
                : t('workspaceSummary.geodataUpdateSuccess'),
          )
        }
      }
    }, [jobs.data, jobs.isFetching, jobs.isError, queryClient, t])
    const [geodataSettingsKind, setGeodataSettingsKind] = useState<GeodataKind | null>(null)
    const [geodataSourceUrl, setGeodataSourceUrl] = useState('')
    const [geodataSourceUseProxy, setGeodataSourceUseProxy] = useState(false)
    const [geodataSourceError, setGeodataSourceError] = useState<string | undefined>()
    const activeGeodataSource = geodataSettingsKind ? geodataSettingsQuery.data?.[geodataSettingsKind] : undefined

    const selectedConfigSummary = useMemo(() => configs.find((config) => config.selected) ?? configs[0], [configs])
    const activeConfigName = selectedConfig?.name || selectedConfigSummary?.name || 'default'
    const subscriptionNameById = useMemo(
      () => new Map(subscriptions.map((subscription) => [subscription.id, subscription.tag || subscription.link])),
      [subscriptions],
    )
    const groupPathCards = useMemo(
      () =>
        groups.map((group) => {
          const directNodes =
            group.sampleNodes.length > 0 ? group.sampleNodes : group.firstNode ? [group.firstNode] : []
          const isRandomGroup = group.policy === 'random'
          const subscriptionBindings = group.subscriptions
          const subscriptionNodes = subscriptionBindings.flatMap((binding) => binding.sampleMatchedNodes)
          const subscriptionMatchedCount = subscriptionBindings.reduce((sum, binding) => sum + binding.matchedCount, 0)
          const fallbackCandidateNodes = directNodes.length > 0 ? directNodes : subscriptionNodes
          const candidateNodes =
            group.sampleMaterializedCandidates.length > 0 ? group.sampleMaterializedCandidates : fallbackCandidateNodes
          const fallbackCandidateCount = directNodes.length > 0 ? group.nodeCount : subscriptionMatchedCount
          const candidateCount = group.materializedCandidateCount || fallbackCandidateCount
          const health = tcpGroupHealth(group)
          const healthLabel = health
            ? t(`groupCheck.${health}` as 'groupCheck.ready', {
                alive: group.runtimeAliveCandidateCount ?? 0,
                total: group.runtimeCandidateCount ?? 0,
              })
            : undefined
          const runtimeSelectedNode = group.runtimeSelectedNode ?? null
          const resolvedCandidateNode =
            runtimeSelectedNode ?? (isRandomGroup ? null : (group.currentNode ?? group.bestNode ?? null))
          const hasSubscriptionBackedCandidates =
            subscriptionBindings.length > 0 || candidateNodes.some((node) => Boolean(node.subscriptionID))
          const candidateSubtitle = hasSubscriptionBackedCandidates
            ? `${t('workspaceSummary.fromSubscription')} · ${t('groupPicker.subscriptionPreviewMatchedCount', {
                count: candidateCount,
              })}`
            : `${t('workspaceSummary.manualNode')} · ${t('groupPicker.nodesCount', { count: candidateCount })}`
          const destination =
            candidateCount > 0
              ? resolvedCandidateNode
                ? {
                    ...getNodeIdentity(resolvedCandidateNode),
                    subtitle: candidateSubtitle,
                    tooltipNodes: candidateNodes.map(getNodeIdentity),
                  }
                : {
                    title: t('groupPicker.nodesCount', { count: candidateCount }),
                    subtitle: candidateSubtitle,
                    tooltipNodes: candidateNodes.map(getNodeIdentity),
                  }
              : undefined
          // Summary samples are truncated and cannot represent a group's minimum.
          const result = resolvedCandidateNode ? nodeLatencies?.[resolvedCandidateNode.id] : undefined
          return {
            group,
            destination,
            selected: !!runtimeSelectedNode,
            healthLabel,
            failed: health === 'down',
            latencyLabel: cardLatency(result, t),
            latencyTone: getNodeLatencyCardTone(result),
          }
        }),
      [groups, nodeLatencies, t],
    )
    const topNodes = useMemo(
      () => getTopNodes(sortedNodes, subscriptionBackedNodes, subscriptionNameById, nodeLatencies),
      [nodeLatencies, sortedNodes, subscriptionBackedNodes, subscriptionNameById],
    )
    const visibleSubscriptions = useMemo(() => subscriptions, [subscriptions])
    const displayedManualNodeCount = useMemo(
      () =>
        manualNodeCount ??
        (sortedNodes.length > 0 ? sortedNodes.filter((node) => !node.subscriptionID).length : undefined),
      [manualNodeCount, sortedNodes],
    )
    const nodeLatencyActionLabel = testingLatencies
      ? `${t('actions.cancel')} · ${testingLatencyProgress?.completed ?? 0}/${testingLatencyProgress?.total ?? 0}`
      : t('latency.testAllNodes')

    const wanInterfaceSummary = useMemo(() => {
      const wanInterfaceItems = (selectedConfig?.global.wanInterface ?? []).flatMap((value) => {
        if (value === 'auto') {
          return interfaces.filter(hasDefaultRoutes).map((iface) => ({
            name: iface.name,
            addresses: interfaceAddresses(iface),
          }))
        }

        const iface = interfaces.find((item) => item.name === value)
        return iface ? [{ name: iface.name, addresses: interfaceAddresses(iface) }] : [{ name: value }]
      })
      return formatInterfaceSummary(wanInterfaceItems)
    }, [interfaces, selectedConfig?.global.wanInterface])
    const lanInterfaceSummary = useMemo(() => {
      const lanInterfaceItems = (selectedConfig?.global.lanInterface ?? []).map((value) => {
        const iface = interfaces.find((item) => item.name === value)
        return iface ? { name: iface.name, addresses: interfaceAddresses(iface) } : { name: value }
      })
      return formatInterfaceSummary(lanInterfaceItems)
    }, [interfaces, selectedConfig?.global.lanInterface])
    const updateGeodata = async (kind: GeodataKind) => {
      try {
        const result = await updateGeodataMutation.mutateAsync(kind)
        if (!('accepted' in result)) {
          toast.success(
            result.runtimeReloadRequired
              ? t('workspaceSummary.geodataUpdateNeedsReload')
              : t('workspaceSummary.geodataUpdateSuccess'),
          )
          return
        }
        watchedRef.current.set(kind, result.generation)
      } catch {
        // A lost acknowledgement or another tab can leave a live job.
        const latest = await jobs.refetch()
        if (!geodataRunning(latest.data?.[kind])) {
          void queryClient.invalidateQueries({ queryKey: webQueryKeys.geodata.status(), exact: true })
          toast.error(t('workspaceSummary.geoUnconfirmed'))
        }
        return
      }
      await jobs.refetch()
    }
    const openGeodataSettings = async (kind: GeodataKind) => {
      const { data, isError } = await geodataSettingsQuery.refetch()
      const source = data?.[kind]
      if (isError || !source) {
        toast.error(t('error'))
        return
      }
      setGeodataSettingsKind(kind)
      setGeodataSourceUrl(source.url)
      setGeodataSourceUseProxy(source.useProxy ?? false)
      setGeodataSourceError(undefined)
    }
    const closeGeodataSettings = () => {
      setGeodataSettingsKind(null)
      setGeodataSourceUseProxy(false)
      setGeodataSourceError(undefined)
    }
    const saveGeodataSource = async () => {
      if (!geodataSettingsKind) return
      const error = validateGeodataSourceUrl(geodataSourceUrl, geodataSettingsKind, geodataSettingsQuery.data)
      if (error) {
        setGeodataSourceError('options' in error ? t(error.key, error.options) : t(error.key))
        return
      }
      try {
        await updateGeodataSourceMutation.mutateAsync({
          kind: geodataSettingsKind,
          url: geodataSourceUrl.trim(),
          useProxy: geodataSourceUseProxy,
        })
        toast.success(t('workspaceSummary.geodataSourceSaved'))
        closeGeodataSettings()
      } catch {
        toast.error(t('error'))
      }
    }
    const resetGeodataSource = async () => {
      if (!geodataSettingsKind) return
      try {
        await updateGeodataSourceMutation.mutateAsync({
          kind: geodataSettingsKind,
          restoreDefault: true,
          useProxy: geodataSourceUseProxy,
        })
        toast.success(t('workspaceSummary.geodataSourceReset'))
        closeGeodataSettings()
      } catch {
        toast.error(t('error'))
      }
    }
    const geodataSettingsTitle =
      geodataSettingsKind === 'geoip'
        ? t('workspaceSummary.geoipSourceTitle')
        : t('workspaceSummary.geositeSourceTitle')

    return (
      <>
        <section className="grid items-stretch gap-4 lg:grid-cols-3 lg:gap-5">
          <SummaryShell
            title={t('config')}
            subtitle={t('workspaceSummary.configSubtitle')}
            icon={<Settings className="h-4.5 w-4.5" />}
            actionLabel={t('actions.settings')}
            onAction={onOpenConfig}
          >
            <div className="grid grid-cols-2 content-start items-start gap-2">
              <SummaryConfigCard
                label={t('workspaceSummary.currentConfig')}
                value={activeConfigName}
                tag={t('workspaceSummary.applied')}
              />
              <SummaryConfigCard label={t('tproxyPort')} value={String(selectedConfig?.global.tproxyPort ?? '—')} />
              <SummaryConfigCard
                label={t('wanInterface')}
                value={wanInterfaceSummary.value}
                detail={wanInterfaceSummary.detail}
                scrollDetail
              />
              <SummaryConfigCard
                label={t('lanInterface')}
                value={lanInterfaceSummary.value}
                detail={lanInterfaceSummary.detail}
                scrollDetail
              />
              <SummaryConfigCard label={t('dialMode')} value={selectedConfig?.global.dialMode || '—'} />
              <SummaryConfigCard
                label={t('workspaceSummary.fallbackDns')}
                value={fallbackEndpoint(selectedConfig?.global.fallbackResolver) || '—'}
              />
              <SummaryGeodataCard
                kind="geosite"
                title={t('workspaceSummary.geosite')}
                versionLabel={t('workspaceSummary.version')}
                categoryLabel={t('workspaceSummary.categoryCount')}
                itemLabel={t('workspaceSummary.ruleCount')}
                data={geodata?.geosite}
                settingsLabel={t('workspaceSummary.geositeSourceSettings')}
                updateLabel={t('workspaceSummary.updateGeosite')}
                updating={updatingGeodataKind === 'geosite'}
                progress={jobs.data?.geosite}
                reconnecting={jobs.isError}
                disabled={updateGeodataMutation.isPending}
                settingsDisabled={geodataSettingsQuery.isFetching}
                onOpenSettings={(kind) => void openGeodataSettings(kind)}
                onUpdate={updateGeodata}
              />
              <SummaryGeodataCard
                kind="geoip"
                title={t('workspaceSummary.geoip')}
                versionLabel={t('workspaceSummary.version')}
                categoryLabel={t('workspaceSummary.categoryCount')}
                itemLabel={t('workspaceSummary.cidrCount')}
                data={geodata?.geoip}
                settingsLabel={t('workspaceSummary.geoipSourceSettings')}
                updateLabel={t('workspaceSummary.updateGeoip')}
                updating={updatingGeodataKind === 'geoip'}
                progress={jobs.data?.geoip}
                reconnecting={jobs.isError}
                disabled={updateGeodataMutation.isPending}
                settingsDisabled={geodataSettingsQuery.isFetching}
                onOpenSettings={(kind) => void openGeodataSettings(kind)}
                onUpdate={updateGeodata}
              />
            </div>
          </SummaryShell>

          <SummaryShell
            title={t('group')}
            subtitle={t('workspaceSummary.groupSubtitle')}
            icon={<MapIcon className="h-4.5 w-4.5" />}
            actionLabel={t('actions.viewDetails')}
            onAction={onOpenGroup}
          >
            <div className="min-h-0 max-h-[340px] flex-1 space-y-2.5 overflow-y-auto overscroll-contain py-0.5 pr-1 lg:max-h-none">
              {groupPathCards.map(
                ({ group, destination, selected, latencyLabel, latencyTone, healthLabel, failed }) => (
                  <CurrentGroupPathCard
                    key={group.id}
                    groupName={group.name || '—'}
                    currentLabel={selected ? t('latency.current') : t('latency.candidate')}
                    policy={t(`groupPolicies.${group.policy}` as 'groupPolicies.min', { defaultValue: group.policy })}
                    healthLabel={healthLabel}
                    failed={failed}
                    policyLabel={t('policy')}
                    destination={destination}
                    latencyLabel={latencyLabel}
                    latencyTone={latencyTone}
                    editGroupLabel={t('groupPicker.editGroupResources')}
                    onEditGroup={onEditGroupResources ? () => onEditGroupResources(group.id) : undefined}
                  />
                ),
              )}
            </div>
          </SummaryShell>

          <SummaryShell
            title={t('workspaceSummary.nodeSubscriptionTitle')}
            subtitle={t('workspaceSummary.nodeSubscriptionSubtitle')}
            icon={<CloudCog className="h-4.5 w-4.5" />}
            actionLabel={nodeLatencyActionLabel}
            actionDisabled={testingLatencies ? cancellingLatencies || !onCancelNodeLatencies : false}
            onAction={testingLatencies ? onCancelNodeLatencies : onTestAllNodeLatencies}
          >
            <div className="min-h-0 max-h-[326px] space-y-2 overflow-y-auto overscroll-contain pr-1 lg:max-h-[276px]">
              <div className="space-y-2">
                {topNodes.length === 0 && <p className="text-sm text-muted-foreground">{t('latency.empty')}</p>}
                {topNodes.map(({ node, source, expired }, index) => {
                  const sourceLabel =
                    source.type === 'subscription'
                      ? `${t('workspaceSummary.fromSubscription')} · ${source.name}`
                      : t('workspaceSummary.customNode')
                  const nodeMeta = [sourceLabel, node.address].filter(Boolean).join(' · ')

                  return (
                    <NodeRow
                      key={node.id}
                      rank={expired ? null : index + 1}
                      title={node.name || node.tag || node.address}
                      subtitle={nodeMeta}
                      protocol={node.protocol || undefined}
                      transport={node.transport || undefined}
                      latencyLabel={cardLatency(nodeLatencies?.[node.id], t)}
                    />
                  )
                })}
              </div>
              <div className="space-y-1.5">
                {visibleSubscriptions.map((subscription) => (
                  <StatusRow
                    key={subscription.id}
                    title={subscription.tag || subscription.link}
                    subtitle={`${t('workspaceSummary.subscriptionUpdated')} · ${subscription.nodeCount} ${t('node')}`}
                    badge={t('workspaceSummary.healthy')}
                  />
                ))}
                <div className="grid min-h-[48px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] border border-border/35 bg-accent/10 px-3 py-2">
                  <strong className="truncate text-sm font-semibold text-foreground">
                    {t('workspaceSummary.customNodes')}
                  </strong>
                  <span className="text-sm font-bold text-muted-foreground">{displayedManualNodeCount ?? '—'}</span>
                </div>
              </div>
            </div>
            <SummarySplitActions
              leftLabel={t('node')}
              rightLabel={t('subscription')}
              onLeft={onOpenNodes}
              onRight={onOpenSubscriptions}
            />
          </SummaryShell>
        </section>

        <Dialog open={geodataSettingsKind !== null} onOpenChange={(open) => !open && closeGeodataSettings()}>
          <DialogContent className="max-w-[calc(100vw-1rem)] p-4 sm:max-w-xl sm:p-6">
            <DialogHeader>
              <DialogTitle>{geodataSettingsTitle}</DialogTitle>
            </DialogHeader>
            <Input
              aria-label={geodataSettingsTitle}
              value={geodataSourceUrl}
              placeholder={activeGeodataSource?.defaultUrl}
              error={geodataSourceError}
              disabled={geodataSettingsQuery.isPending && !activeGeodataSource}
              onChange={(event) => {
                setGeodataSourceUrl(event.target.value)
                setGeodataSourceError(undefined)
              }}
            />
            <div className="flex items-center gap-2 pt-1">
              <Switch
                id="geodata-use-proxy"
                size="sm"
                checked={geodataSourceUseProxy}
                disabled={updateGeodataSourceMutation.isPending}
                onCheckedChange={(checked) => setGeodataSourceUseProxy(checked)}
              />
              <Label htmlFor="geodata-use-proxy" className="cursor-pointer font-normal">
                {t('workspaceSummary.geodataUseProxy')}
              </Label>
            </div>
            <DialogFooter className="!flex-row !justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={!geodataSettingsKind || updateGeodataSourceMutation.isPending}
                onClick={() => void resetGeodataSource()}
              >
                {t('workspaceSummary.restoreDefaultSource')}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={updateGeodataSourceMutation.isPending}
                onClick={closeGeodataSettings}
              >
                {t('actions.cancel')}
              </Button>
              <Button
                type="button"
                disabled={!geodataSettingsKind || !geodataSourceUrl.trim() || updateGeodataSourceMutation.isPending}
                onClick={() => void saveGeodataSource()}
              >
                {t('actions.confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </>
    )
  },
)

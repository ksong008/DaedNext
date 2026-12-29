import type { ReactNode } from 'react'
import type { FilterDraft } from '~/apis/subscription_filters'
import type { GroupResource, GroupSummaryResource, PoolFilter, PoolPreset } from '~/apis/types'
import type { GroupPickerSelectionMode } from '~/components/group_picker_selection'
import { Search } from 'lucide-react'

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useGroupSubscriptionFilterPreviewQuery, useReplaceGroupSubscriptionsMutation } from '~/apis'
import { draftBindings, filterDraft, poolDocument, poolDrafts } from '~/apis/subscription_filters'
import { nextGroupPickerSelectedIds } from '~/components/group_picker_selection'
import { NodeProtocolBadge } from '~/components/NodeProtocolBadge'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import {
  ScrollableDialogBody,
  ScrollableDialogContent,
  ScrollableDialogFooter,
  ScrollableDialogHeader,
} from '~/components/ui/scrollable-dialog'
import { cn } from '~/lib/utils'
import { SubscriptionFilterEditor } from './SubscriptionFilterEditor'

const PICKER_ITEM_WINDOW_SIZE = 80
const SUBSCRIPTION_PREVIEW_GROUP_WINDOW_SIZE = 8
const SUBSCRIPTION_PREVIEW_GROUP_WINDOW_INCREMENT = 8

export interface GroupPickerItem {
  id: string
  title: string
  description?: string
  meta?: string
  metaTone?: 'default' | 'primary'
  latency?: string
  latencyTone?: 'default' | 'primary' | 'destructive'
  badge?: ReactNode
  protocols?: string[]
  keywords?: string[]
}

type SelectionDialogLayout = 'node-card' | 'subscription-chip'

interface SelectionDialogProps {
  opened: boolean
  onClose: () => void
  title: string
  searchPlaceholder: string
  emptyLabel: string
  noResultsLabel: string
  submitLabel: string
  loading?: boolean
  items: GroupPickerItem[]
  initialSelectedIds?: string[]
  allowEmptySubmit?: boolean
  selectionMode?: GroupPickerSelectionMode
  resetKey: string
  layout: SelectionDialogLayout
  onSubmit: (ids: string[]) => Promise<void>
}

function useWindowedItems<T>(items: T[], initialSize: number, resetKey: string) {
  const [visibleCount, setVisibleCount] = useState(initialSize)

  useEffect(() => {
    setVisibleCount(initialSize)
  }, [initialSize, resetKey])

  const visibleItems = useMemo(() => items.slice(0, visibleCount), [items, visibleCount])

  return {
    visibleItems,
    hasMore: visibleCount < items.length,
    showMore: () => setVisibleCount((current) => Math.min(current + initialSize, items.length)),
  }
}

function ExpandWindowButton({
  visibleCount,
  totalCount,
  onClick,
}: {
  visibleCount: number
  totalCount: number
  onClick: () => void
}) {
  const { t } = useTranslation()

  return (
    <div className="flex w-full justify-center pt-1">
      <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={onClick}>
        {t('actions.expand')} {visibleCount}/{totalCount}
      </Button>
    </div>
  )
}

function SelectionDialog({
  opened,
  onClose,
  title,
  searchPlaceholder,
  emptyLabel,
  noResultsLabel,
  submitLabel,
  loading,
  items,
  initialSelectedIds = [],
  allowEmptySubmit = false,
  selectionMode = 'multiple',
  resetKey,
  layout,
  onSubmit,
}: SelectionDialogProps) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const initialSelectedKey = initialSelectedIds.join('\u0000')

  useEffect(() => {
    setQuery('')
    setSelectedIds(initialSelectedKey ? initialSelectedKey.split('\u0000') : [])
  }, [initialSelectedKey, opened, resetKey])

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()

    if (!normalizedQuery) return items

    return items.filter((item) =>
      [item.title, item.description, item.meta, ...(item.keywords || [])]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalizedQuery)),
    )
  }, [items, query])
  const {
    visibleItems: visibleFilteredItems,
    hasMore: hasMoreFilteredItems,
    showMore: showMoreFilteredItems,
  } = useWindowedItems(filteredItems, PICKER_ITEM_WINDOW_SIZE, `${opened ? 'open' : 'closed'}:${resetKey}:${query}`)

  const selectedCount = selectedIds.length
  const isSubscriptionChipLayout = layout === 'subscription-chip'

  const toggleItem = (id: string) => {
    setSelectedIds((current) => nextGroupPickerSelectedIds(current, id, selectionMode))
  }

  const handleClose = () => {
    onClose()
    setQuery('')
    setSelectedIds([])
  }

  const handleSubmit = async () => {
    if (!allowEmptySubmit && selectedCount === 0) return

    await onSubmit(selectedIds)
    handleClose()
  }

  return (
    <Dialog open={opened} onOpenChange={(nextOpen) => !nextOpen && handleClose()}>
      <ScrollableDialogContent size="xl">
        <ScrollableDialogHeader>
          <div className="pr-8">
            <DialogTitle>{title}</DialogTitle>
            <p className="mt-2 text-sm text-muted-foreground">
              {t('groupPicker.selectedCount', { count: selectedCount })}
            </p>
          </div>
        </ScrollableDialogHeader>

        <ScrollableDialogBody className="flex flex-col gap-4">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            icon={<Search className="h-4 w-4" />}
          />

          <div className="flex flex-wrap gap-2.5">
            {filteredItems.length > 0 ? (
              <>
                {visibleFilteredItems.map((item) => {
                  const checked = selectedIds.includes(item.id)
                  const tooltipLabel = [item.title, item.description, item.meta, item.latency]
                    .filter(Boolean)
                    .join('\n')

                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={checked}
                      title={tooltipLabel || undefined}
                      className={cn(
                        'cursor-pointer rounded-lg border transition-colors outline-none',
                        'hover:border-primary/30 hover:bg-accent/40 focus-visible:border-primary/40',
                        checked && 'border-primary bg-primary/5',
                        isSubscriptionChipLayout
                          ? 'inline-flex max-w-full items-center gap-2 px-3 py-2'
                          : 'min-w-[240px] max-w-full flex-1 basis-[260px] p-3',
                      )}
                      onClick={() => toggleItem(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          toggleItem(item.id)
                        }
                      }}
                    >
                      <div
                        className={cn('flex min-w-0 gap-3', isSubscriptionChipLayout ? 'items-center' : 'items-start')}
                      >
                        <Checkbox
                          checked={checked}
                          className={cn('shrink-0', !isSubscriptionChipLayout && 'mt-0.5')}
                          onCheckedChange={() => toggleItem(item.id)}
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(e) => e.stopPropagation()}
                        />

                        {isSubscriptionChipLayout ? (
                          <div className="flex min-w-0 items-center gap-2">
                            <p className="max-w-[20rem] truncate text-sm font-medium">{item.title}</p>
                            {item.meta && (
                              <span
                                className={cn(
                                  'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium',
                                  item.metaTone === 'primary'
                                    ? 'bg-primary/10 text-primary'
                                    : 'bg-muted text-muted-foreground',
                                )}
                              >
                                {item.meta}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-sm font-medium">{item.title}</p>
                                {item.badge}
                              </div>

                              {item.description && (
                                <p className="mt-1 truncate text-xs text-muted-foreground">{item.description}</p>
                              )}
                              {item.meta && (
                                <p
                                  className={cn(
                                    'mt-1 text-[11px]',
                                    item.metaTone === 'primary' ? 'text-primary' : 'text-muted-foreground',
                                  )}
                                >
                                  {item.meta}
                                </p>
                              )}
                            </div>

                            {item.latency && (
                              <span
                                className={cn(
                                  'inline-block min-w-0 max-w-full truncate self-start rounded-full px-2.5 py-1 text-[10px] font-semibold leading-none sm:mt-0.5 sm:max-w-[13rem]',
                                  item.latencyTone === 'primary'
                                    ? 'bg-primary/10 text-primary'
                                    : item.latencyTone === 'destructive'
                                      ? 'bg-destructive/10 text-destructive'
                                      : 'bg-muted text-muted-foreground',
                                )}
                              >
                                {item.latency}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
                {hasMoreFilteredItems && (
                  <ExpandWindowButton
                    visibleCount={visibleFilteredItems.length}
                    totalCount={filteredItems.length}
                    onClick={showMoreFilteredItems}
                  />
                )}
              </>
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {query.trim() ? noResultsLabel : emptyLabel}
              </p>
            )}
          </div>
        </ScrollableDialogBody>

        <ScrollableDialogFooter>
          <Button variant="ghost" onClick={handleClose} disabled={loading}>
            {t('actions.cancel')}
          </Button>
          <Button
            onClick={handleSubmit}
            loading={loading}
            disabled={(!allowEmptySubmit && selectedCount === 0) || loading}
          >
            {submitLabel}
          </Button>
        </ScrollableDialogFooter>
      </ScrollableDialogContent>
    </Dialog>
  )
}

export function GroupAddNodesModal({
  opened,
  onClose,
  groupName,
  items,
  title,
  submitLabel,
  initialSelectedIds = [],
  allowEmptySubmit,
  selectionMode,
  loading,
  resetKey,
  onSubmit,
}: {
  opened: boolean
  onClose: () => void
  groupName: string
  items: GroupPickerItem[]
  title?: string
  submitLabel?: string
  initialSelectedIds?: string[]
  allowEmptySubmit?: boolean
  selectionMode?: GroupPickerSelectionMode
  loading?: boolean
  resetKey: string
  onSubmit: (ids: string[]) => Promise<void>
}) {
  const { t } = useTranslation()

  return (
    <SelectionDialog
      opened={opened}
      onClose={onClose}
      title={title ?? t('groupPicker.addNodesTitle', { name: groupName })}
      searchPlaceholder={t('groupPicker.searchNodesPlaceholder')}
      emptyLabel={t('groupPicker.noAvailableNodes')}
      noResultsLabel={t('groupPicker.noSearchResults')}
      submitLabel={submitLabel ?? t('groupPicker.addSelectedNodes')}
      items={items}
      initialSelectedIds={initialSelectedIds}
      allowEmptySubmit={allowEmptySubmit}
      selectionMode={selectionMode}
      loading={loading}
      resetKey={resetKey}
      layout="node-card"
      onSubmit={onSubmit}
    />
  )
}

interface SubscriptionPickerProps {
  opened: boolean
  onClose: () => void
  groupName: string
  items: GroupPickerItem[]
  title?: string
  submitLabel?: string
  group?: GroupResource | GroupSummaryResource | null
  resetKey: string
  removeId?: string
}
export function GroupAddSubscriptionsModal(props: SubscriptionPickerProps) {
  if (!props.opened || !props.group) return null
  return <SubscriptionPicker key={props.group.id} {...props} group={props.group} />
}

function SubscriptionPicker({
  opened,
  onClose,
  groupName,
  items,
  title,
  submitLabel,
  group,
  resetKey,
  removeId,
}: Omit<SubscriptionPickerProps, 'group'> & { group: GroupResource | GroupSummaryResource }) {
  const { t } = useTranslation()
  const mutation = useReplaceGroupSubscriptionsMutation()
  const loading = mutation.isPending
  const [query, setQuery] = useState('')
  const [all, setAll] = useState(group.subscriptionScope === 'all')
  const [excluded, setExcluded] = useState(() => [
    ...new Set([...(group.excludedSubscriptionIds ?? []).map(String), ...(removeId ? [removeId] : [])]),
  ])
  const [chosen, setChosen] = useState(() =>
    group.subscriptions.map((b) => b.subscription.id).filter((id) => id !== removeId),
  )
  const selectedIds = all ? items.map((i) => i.id).filter((id) => !excluded.includes(id)) : chosen
  const [rules, setRules] = useState(() => poolDrafts(group.nodeFilter))
  const [global, setGlobal] = useState<PoolFilter['globalExclude']>(
    () => group.nodeFilter?.globalExclude ?? { presets: [], regex: '' },
  )
  const pool = poolDocument(rules, global)
  const choices = [...new Set(items.filter((i) => selectedIds.includes(i.id)).flatMap((i) => i.protocols ?? []))].sort()
  const [drafts, setDrafts] = useState<Record<string, FilterDraft>>(() =>
    Object.fromEntries([
      ...(group.dormantSourceFilters ?? []).map((b) => [String(b.subscriptionId), filterDraft(b)]),
      ...group.subscriptions.map((b) => [b.subscription.id, filterDraft(b)]),
    ]),
  )
  const [activeId, setActiveId] = useState(selectedIds[0] ?? '')
  const [serverRegexError, setServerRegexError] = useState<string | null>(null)
  const [snapshot] = useState(() => ({ id: group.id, version: group.version }))

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    if (!normalizedQuery) return items

    return items.filter((item) =>
      [item.title, item.description, item.meta, ...(item.keywords || [])]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalizedQuery)),
    )
  }, [items, query])
  const {
    visibleItems: visibleFilteredItems,
    hasMore: hasMoreFilteredItems,
    showMore: showMoreFilteredItems,
  } = useWindowedItems(filteredItems, PICKER_ITEM_WINDOW_SIZE, `${opened ? 'open' : 'closed'}:${resetKey}:${query}`)

  const selectedItems = useMemo(() => items.filter((item) => selectedIds.includes(item.id)), [items, selectedIds])

  const rawBindings = draftBindings(all ? Object.keys(drafts) : selectedIds, drafts)
  const bindings = all ? rawBindings?.filter((b) => b.nameFilter || b.nameFilterRegex) : rawBindings
  const fields = {
    subscriptionScope: all ? ('all' as const) : ('selected' as const),
    excludedSubscriptionIds: all ? excluded.map(Number) : [],
    nodeFilter: pool?.filter,
  }
  const proposal =
    bindings && pool ? { groupId: snapshot.id, expectedVersion: snapshot.version, bindings, ...fields } : undefined
  const filterPreviewQuery = useGroupSubscriptionFilterPreviewQuery(selectedIds, '', opened && !!proposal, proposal)
  const result = filterPreviewQuery.data
  const selected = selectedIds.includes(activeId) ? activeId : selectedIds[0]
  const draft = drafts[selected] ?? filterDraft()
  const selectedProtocols = items.find((i) => i.id === selected)?.protocols ?? []
  const protocols = selectedProtocols.length
    ? selectedProtocols
    : (result?.items.find((i) => i.subscriptionID === selected)?.protocols ?? [])
  const unsupported = !!result && (result.filterVersion !== 2 || result.poolVersion !== 1)
  const invalid = !pool
    ? t('groupPicker.invalidRow')
    : !bindings
      ? t('groupPicker.invalidCondition')
      : unsupported
        ? t('groupPicker.filterUnsupported')
        : result?.validationError
  const previewError = filterPreviewQuery.error
    ? filterPreviewQuery.error instanceof Error
      ? filterPreviewQuery.error.message
      : t('groupPicker.subscriptionPreviewFailed')
    : null
  const regexError = serverRegexError || invalid || previewError
  const previewBySubscriptionID = useMemo(
    () => new Map((filterPreviewQuery.data?.items ?? []).map((preview) => [preview.subscriptionID, preview] as const)),
    [filterPreviewQuery.data?.items],
  )

  const previewGroups = useMemo(() => {
    return selectedItems.map((item) => {
      const preview = previewBySubscriptionID.get(item.id)

      return {
        item,
        matchedCount: preview?.matchedCount ?? 0,
        excluded: preview?.excludedCount ?? 0,
        total: preview?.totalCount ?? 0,
        dropped: preview?.sampleExcludedNodes ?? [],
        matchedNodes: preview?.sampleMatchedNodes ?? [],
        sampleTruncated: preview?.sampleTruncated ?? false,
      }
    })
  }, [previewBySubscriptionID, selectedItems])
  const [visiblePreviewGroupCount, setVisiblePreviewGroupCount] = useState(SUBSCRIPTION_PREVIEW_GROUP_WINDOW_SIZE)

  const visiblePreviewGroups = useMemo(
    () => previewGroups.slice(0, visiblePreviewGroupCount),
    [previewGroups, visiblePreviewGroupCount],
  )

  const [confirming, setConfirming] = useState(false)
  const previewPending = filterPreviewQuery.isFetching
  const toggleItem = (id: string) => {
    setServerRegexError(null)
    setVisiblePreviewGroupCount(SUBSCRIPTION_PREVIEW_GROUP_WINDOW_SIZE)
    if (!selectedIds.includes(id)) setActiveId(id)
    const toggle = (current: string[]) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id])
    if (all) setExcluded(toggle)
    else setChosen(toggle)
  }
  const handleClose = () => {
    if (!loading) onClose()
  }
  const submitDisabled =
    !!regexError ||
    previewPending ||
    loading ||
    !proposal ||
    result?.inputVersion == null ||
    snapshot.version !== group.version
  const handleSubmit = async () => {
    if (submitDisabled || !proposal || !result || result.inputVersion == null) return
    if (result.warning && !confirming) {
      setConfirming(true)
      return
    }
    setConfirming(false)
    try {
      await mutation.mutateAsync({
        id: snapshot.id,
        expectedVersion: snapshot.version,
        bindings: proposal.bindings,
        ...fields,
        expectedInputVersion: result.inputVersion,
        confirmEmpty: !!result.warning,
      })
      onClose()
    } catch (error) {
      setServerRegexError(error instanceof Error ? error.message : t('groupPicker.invalidRegex'))
    }
  }

  return (
    <Dialog open={opened} onOpenChange={(nextOpen) => !nextOpen && handleClose()}>
      <ScrollableDialogContent size="xl">
        <ScrollableDialogHeader>
          <div className="pr-8">
            <DialogTitle>{title ?? t('groupPicker.addSubscriptionsTitle', { name: groupName })}</DialogTitle>
            <p className="mt-2 text-sm text-muted-foreground">
              {t('groupPicker.selectedCount', { count: selectedIds.length })}
            </p>
          </div>
        </ScrollableDialogHeader>

        <ScrollableDialogBody className="flex flex-col gap-4">
          <fieldset className="flex flex-wrap gap-4 text-sm">
            <legend className="mb-2 font-medium">{t('groupPicker.sources')}</legend>
            <label>
              <input type="radio" checked={!all} onChange={() => setAll(false)} /> {t('groupPicker.selectedSources')}
            </label>
            <label>
              <input type="radio" checked={all} onChange={() => setAll(true)} /> {t('groupPicker.allSources')}
            </label>
          </fieldset>
          {all && (
            <p className="text-xs text-muted-foreground">
              {t('groupPicker.excludeSources', { count: excluded.length })}
            </p>
          )}
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('groupPicker.searchSubscriptionsPlaceholder')}
            icon={<Search className="h-4 w-4" />}
          />

          <div className="flex flex-wrap gap-2.5">
            {filteredItems.length > 0 ? (
              <>
                {visibleFilteredItems.map((item) => {
                  const checked = selectedIds.includes(item.id)
                  const tooltipLabel = [item.title, item.description, item.meta].filter(Boolean).join('\n')

                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={checked}
                      title={tooltipLabel || undefined}
                      className={cn(
                        'inline-flex max-w-full cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 transition-colors outline-none',
                        'hover:border-primary/30 hover:bg-accent/40 focus-visible:border-primary/40',
                        checked && 'border-primary bg-primary/5',
                      )}
                      onClick={() => toggleItem(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          toggleItem(item.id)
                        }
                      }}
                    >
                      <Checkbox
                        checked={checked}
                        className="shrink-0"
                        onCheckedChange={() => toggleItem(item.id)}
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                      />

                      <div className="flex min-w-0 items-center gap-2">
                        <p className="max-w-[20rem] truncate text-sm font-medium">{item.title}</p>
                        {item.meta && (
                          <span
                            className={cn(
                              'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium',
                              item.metaTone === 'primary'
                                ? 'bg-primary/10 text-primary'
                                : 'bg-muted text-muted-foreground',
                            )}
                          >
                            {item.meta}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
                {hasMoreFilteredItems && (
                  <ExpandWindowButton
                    visibleCount={visibleFilteredItems.length}
                    totalCount={filteredItems.length}
                    onClick={showMoreFilteredItems}
                  />
                )}
              </>
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {query.trim() ? t('groupPicker.noSearchResults') : t('groupPicker.noAvailableSubscriptions')}
              </p>
            )}
          </div>

          <section className="space-y-3">
            <h3 className="text-sm font-medium">{t('groupPicker.shared')}</h3>
            {!rules.length && <p className="text-xs text-muted-foreground">{t('groupPicker.unrestricted')}</p>}
            {rules.map((row, i) => (
              <div key={row.id} className="space-y-2">
                {i > 0 && <div className="text-center text-xs text-muted-foreground">{t('groupPicker.or')}</div>}
                <div className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between text-sm">
                    <span>{t('groupPicker.row', { count: i + 1 })}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setServerRegexError(null)
                        setRules(rules.filter((r) => r.id !== row.id))
                      }}
                    >
                      {t('groupPicker.removeRow')}
                    </Button>
                  </div>
                  <SubscriptionFilterEditor
                    value={row.value}
                    protocols={choices}
                    onChange={(value) => {
                      setServerRegexError(null)
                      setRules(rules.map((r) => (r.id === row.id ? { ...r, value } : r)))
                    }}
                  />
                </div>
              </div>
            ))}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={rules.length >= 16}
              onClick={() => {
                setRules([...rules, { id: (rules.at(-1)?.id ?? 0) + 1, value: filterDraft() }])
                setServerRegexError(null)
              }}
            >
              {t('groupPicker.addRow')}
            </Button>
            <fieldset className="space-y-3 rounded-lg border p-3 text-sm">
              <legend>{t('groupPicker.globalExclude')}</legend>
              <div className="flex flex-wrap gap-4">
                {(['info_nodes', 'high_multiplier'] as PoolPreset[]).map((id) => (
                  <label key={id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={global.presets.includes(id)}
                      onChange={(e) => {
                        setServerRegexError(null)
                        setGlobal({
                          ...global,
                          presets: e.target.checked ? [...global.presets, id] : global.presets.filter((p) => p !== id),
                        })
                      }}
                    />
                    {t(id === 'info_nodes' ? 'groupPicker.infoPreset' : 'groupPicker.ratePreset')}
                  </label>
                ))}
              </div>
              <Input
                label={t('groupPicker.customExclude')}
                placeholder="测试|维护"
                value={global.regex}
                onChange={(e) => {
                  setServerRegexError(null)
                  setGlobal({ ...global, regex: e.target.value })
                }}
              />
            </fieldset>
          </section>
          {selected && (
            <details
              className="space-y-3 rounded-lg border border-border/70 bg-card/60 p-4"
              open={
                Object.values(drafts).some((d) => d.include || d.exclude || d.condition || d.protocols.length) ||
                undefined
              }
            >
              <summary className="cursor-pointer text-sm">{t('groupPicker.extra')}</summary>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{t('groupPicker.editRuleFor')}</span>
                <select
                  aria-label={t('groupPicker.editRuleFor')}
                  className="min-w-0 max-w-full flex-1 rounded-md border bg-background p-2 text-sm"
                  value={selected}
                  onChange={(e) => setActiveId(e.target.value)}
                >
                  {selectedItems.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.title}
                    </option>
                  ))}
                </select>
                {selectedIds.length > 1 && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDrafts({ ...drafts, ...Object.fromEntries(selectedIds.map((id) => [id, draft])) })
                      setServerRegexError(null)
                    }}
                  >
                    {t('groupPicker.copyAll')}
                  </Button>
                )}
              </div>
              <SubscriptionFilterEditor
                key={selected}
                value={draft}
                protocols={protocols}
                onChange={(next) => {
                  setDrafts({ ...drafts, [selected]: next })
                  setServerRegexError(null)
                }}
              />
            </details>
          )}
          {regexError && (
            <p role="alert" className="break-words text-sm text-destructive">
              {regexError}
            </p>
          )}
          {snapshot && snapshot.version !== group?.version && <p role="alert">{t('groupPicker.filterStale')}</p>}
          {result?.warning && (
            <p role="alert" className="text-sm text-amber-600">
              {t('groupPicker.emptyWarning')}
            </p>
          )}
          <div className="rounded-lg border border-border/70 bg-card/60 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">{t('groupPicker.subscriptionPreviewTitle')}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {previewPending
                    ? t('groupPicker.subscriptionPreviewLoading')
                    : result && t('groupPicker.finalCount', { count: result.finalCount ?? 0 })}
                </p>
              </div>
            </div>

            {selectedItems.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">{t('groupPicker.subscriptionPreviewSelectFirst')}</p>
            ) : previewPending && !filterPreviewQuery.data ? (
              <p className="mt-4 text-sm text-muted-foreground">{t('groupPicker.subscriptionPreviewLoading')}</p>
            ) : (
              <div className="mt-4 flex flex-col gap-3">
                {visiblePreviewGroups.map(
                  ({ item, matchedCount, matchedNodes, sampleTruncated, excluded, total, dropped }) => (
                    <div key={item.id} className="rounded-lg border border-border/60 bg-background/40 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{item.title}</p>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {t('groupPicker.countBreakdown', { total, excluded, count: matchedCount })}
                        </span>
                      </div>

                      {dropped.length > 0 && (
                        <p className="mt-2 break-words text-xs text-muted-foreground">
                          {t('groupPicker.excludedSamples')} {dropped.map((n) => n.name).join(' · ')}
                        </p>
                      )}
                      {matchedNodes.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {matchedNodes.map((node) => (
                            <span
                              key={node.id}
                              className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                            >
                              <NodeProtocolBadge
                                protocol={node.protocol}
                                transport={node.transport}
                                compact
                                className="max-w-[4.75rem] rounded-md"
                              />
                              <span className="max-w-[16rem] truncate">{node.title}</span>
                            </span>
                          ))}
                          {sampleTruncated && (
                            <p className="w-full text-xs text-muted-foreground">
                              {t('groupPicker.subscriptionPreviewSample', { count: matchedNodes.length })}
                            </p>
                          )}
                        </div>
                      ) : matchedCount > 0 ? (
                        <p className="mt-3 text-xs text-muted-foreground">
                          {t('groupPicker.subscriptionPreviewSampleOmitted', { count: matchedCount })}
                        </p>
                      ) : (
                        <p className="mt-3 text-xs text-muted-foreground">
                          {t('groupPicker.subscriptionPreviewNoMatchForItem')}
                        </p>
                      )}
                    </div>
                  ),
                )}
                {visiblePreviewGroupCount < previewGroups.length && (
                  <ExpandWindowButton
                    visibleCount={visiblePreviewGroups.length}
                    totalCount={previewGroups.length}
                    onClick={() =>
                      setVisiblePreviewGroupCount((current) =>
                        Math.min(current + SUBSCRIPTION_PREVIEW_GROUP_WINDOW_INCREMENT, previewGroups.length),
                      )
                    }
                  />
                )}
              </div>
            )}
          </div>
        </ScrollableDialogBody>

        <ScrollableDialogFooter>
          <Button variant="ghost" onClick={handleClose} disabled={loading}>
            {t('actions.cancel')}
          </Button>
          <Button onClick={handleSubmit} loading={loading} disabled={submitDisabled}>
            {submitLabel ?? t('groupPicker.addSelectedSubscriptions')}
          </Button>
        </ScrollableDialogFooter>
        <Dialog open={confirming} onOpenChange={setConfirming}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('groupPicker.emptyWarning')}</DialogTitle>
            </DialogHeader>
            <p>{t('groupPicker.confirmEmpty', { name: groupName })}</p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirming(false)}>
                {t('confirmModal.cancel')}
              </Button>
              <Button variant="destructive" onClick={handleSubmit} disabled={submitDisabled}>
                {t('confirmModal.confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </ScrollableDialogContent>
    </Dialog>
  )
}

import type { NodeLatencyProbeResult } from '~/apis'
import type { SubscriptionListView } from '~/apis/types'
import type { QRCodeModalRef } from '~/components/QRCodeModal'
import { Droppable } from '@hello-pangea/dnd'
import dayjs from 'dayjs'
import { CloudCog, CloudUpload, Download, Eye, Gauge, Pencil, Square } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  useImportSubscriptionsMutation,
  useRemoveSubscriptionsMutation,
  useUpdateSubscriptionMutation,
  useUpdateSubscriptionsMutation,
} from '~/apis'
import { APIResponseError } from '~/apis/client'
import { DuplicateSubscriptionTagError } from '~/apis/subscription_import'
import { EditSubscriptionFormModal } from '~/components/EditSubscriptionFormModal'
import { ImportResourceFormModal } from '~/components/ImportResourceFormModal'
import { QRCodeModal } from '~/components/QRCodeModal'
import { Section } from '~/components/Section'
import { SortableSubscriptionCard } from '~/components/SortableSubscriptionCard'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '~/components/ui/accordion'
import { Button } from '~/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '~/components/ui/dialog'
import { SimpleTooltip } from '~/components/ui/tooltip'
import { UpdateSubscriptionAction } from '~/components/UpdateSubscriptionAction'
import { useDisclosure } from '~/hooks'
import { cn } from '~/lib/utils'
import { SubscriptionNodeWindow } from './SubscriptionNodeWindow'

function revealSubscription(item: HTMLElement) {
  const list = item.closest<HTMLElement>('[data-subscription-list]')
  if (!list) return

  const bounds = list.getBoundingClientRect()
  const panel = item.getBoundingClientRect()
  const header = document.querySelector('.console-header')?.getBoundingClientRect().bottom ?? 0
  const nav = document.querySelector('.shell-mobile-nav')?.getBoundingClientRect()
  const bottom = nav?.height ? nav.top : window.innerHeight
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'

  // Reveal the whole panel when it fits, otherwise keep its trigger and first rows in view.
  const inside = Math.max(0, Math.min(panel.bottom - bounds.bottom, panel.top - bounds.top))
  const visibleEnd = Math.min(panel.bottom - inside, bounds.bottom)
  const page = Math.max(0, Math.min(visibleEnd - bottom, panel.top - inside - header))
  if (inside > 0) list.scrollBy({ top: Math.ceil(inside), behavior })
  if (page > 0) window.scrollBy({ top: Math.ceil(page), behavior })
}

function SubscriptionNodes({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const itemRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const item = itemRef.current
    if (!open || !item) return

    let cancelled = false
    const frame = requestAnimationFrame(async () => {
      const content = item.querySelector('[data-slot="accordion-content"]')
      if (!content) return
      await Promise.allSettled(content.getAnimations().map((animation) => animation.finished))
      if (!cancelled && item.dataset.state === 'open') revealSubscription(item)
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [open])

  return (
    <Accordion type="single" collapsible className="mt-2 w-full" onValueChange={(value) => setOpen(!!value)}>
      <AccordionItem ref={itemRef} value="node" className="border-none">
        <AccordionTrigger className="py-1 text-xs hover:no-underline">{t('actions.show content')}</AccordionTrigger>
        <AccordionContent>{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}

export function SubscriptionResource({
  sortedSubscriptions,
  nodeLatencies,
  onProbe,
  testingLatencies,
  cancellingLatencies,
  testingLatencyProgress,
  lastLatencyProbeAt,
  onTestAllNodeLatencies,
  onCancelNodeLatencies,
}: {
  sortedSubscriptions: SubscriptionListView['subscriptions']
  onProbe?: (id: string) => void
  nodeLatencies?: Record<string, NodeLatencyProbeResult>
  testingLatencies?: boolean
  cancellingLatencies?: boolean
  testingLatencyProgress?: { completed: number; total: number } | null
  lastLatencyProbeAt?: string | null
  onTestAllNodeLatencies: () => Promise<void>
  onCancelNodeLatencies: () => Promise<void>
}) {
  const { t } = useTranslation()

  const [openedQRCodeModal, { open: openQRCodeModal, close: closeQRCodeModal }] = useDisclosure(false)
  const [
    openedImportSubscriptionFormModal,
    { open: openImportSubscriptionFormModal, close: closeImportSubscriptionFormModal },
  ] = useDisclosure(false)
  const [
    openedEditSubscriptionFormModal,
    { open: openEditSubscriptionFormModal, close: closeEditSubscriptionFormModal },
  ] = useDisclosure(false)
  const [editingSubscription, setEditingSubscription] = useState<{
    id: string
    link: string
    tag: string
    cronExp: string
    cronEnable: boolean
    useProxy: boolean
    fetchDns?: string | null
    nodeDns?: string | null
    excludeKeywords?: string | null
  }>()
  const qrCodeModalRef = useRef<QRCodeModalRef>(null)
  const removeSubscriptionsMutation = useRemoveSubscriptionsMutation()
  const [removal, setRemoval] = useState<{ id: string; confirmation: string; names: string }>()
  function removeSource(id: string, confirmation?: string) {
    removeSubscriptionsMutation.mutate(
      { ids: [id], confirmation },
      {
        onError(error) {
          if (error instanceof APIResponseError && error.deletion)
            setRemoval({
              id,
              confirmation: error.deletion.confirmation,
              names: error.deletion.groups.map((g) => g.name).join('、'),
            })
          else setRemoval(undefined)
        },
        onSuccess: () => setRemoval(undefined),
      },
    )
  }
  const importSubscriptionsMutation = useImportSubscriptionsMutation()
  const updateSubscriptionsMutation = useUpdateSubscriptionsMutation()
  const updateSubscriptionMutation = useUpdateSubscriptionMutation()
  const measuredNodeCount = Object.values(nodeLatencies || {}).filter(
    (row) => row.alive && Number.isFinite(row.latencyMs),
  ).length
  const latencyActionStatus = testingLatencyProgress
    ? `${testingLatencyProgress.completed}/${testingLatencyProgress.total}`
    : lastLatencyProbeAt
      ? `${t('latency.lastTested', { time: dayjs(lastLatencyProbeAt).format('HH:mm:ss') })} · ${t('latency.nodesMeasured', { count: measuredNodeCount })}`
      : undefined

  return (
    <Section
      title={t('subscription')}
      icon={<CloudCog className="h-5 w-5" />}
      iconPlus={<CloudUpload className="h-4 w-4" />}
      onCreate={openImportSubscriptionFormModal}
      bordered
      actions={
        <Fragment>
          {sortedSubscriptions.length > 0 && (
            <div className="flex items-center gap-2">
              {latencyActionStatus && (
                <span className="hidden max-w-[18rem] truncate text-right text-xs font-medium leading-none text-muted-foreground sm:inline-block">
                  {latencyActionStatus}
                </span>
              )}
              {testingLatencyProgress && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {testingLatencyProgress.completed}/{testingLatencyProgress.total}
                </span>
              )}
              <SimpleTooltip label={testingLatencies ? t('actions.cancel') : t('latency.testAllNodes')}>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    void (testingLatencies ? onCancelNodeLatencies() : onTestAllNodeLatencies())
                  }}
                  loading={cancellingLatencies}
                >
                  {testingLatencies ? <Square className="h-4 w-4" /> : <Gauge className="h-4 w-4" />}
                </Button>
              </SimpleTooltip>
            </div>
          )}
          {sortedSubscriptions.length > 2 && (
            <SimpleTooltip label={t('actions.updateAll')}>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  updateSubscriptionsMutation.mutate(sortedSubscriptions.map(({ id }) => id))
                }}
                loading={updateSubscriptionsMutation.isPending}
              >
                <Download className="h-4 w-4" />
              </Button>
            </SimpleTooltip>
          )}
        </Fragment>
      }
    >
      {latencyActionStatus && (
        <div className="-mt-1 flex justify-center px-1 sm:hidden">
          <span className="max-w-full truncate text-center text-[11px] font-medium leading-none text-muted-foreground sm:text-xs">
            {latencyActionStatus}
          </span>
        </div>
      )}
      <Droppable droppableId="subscription-list" type="SUBSCRIPTION">
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            data-subscription-list=""
            className={cn(
              'flex max-h-[min(760px,calc(100vh-16rem))] min-h-[100px] flex-col gap-3 overflow-y-auto overscroll-contain pr-1',
              snapshot.isDraggingOver && 'bg-primary/5 rounded-lg',
            )}
          >
            {sortedSubscriptions.map(
              (
                {
                  id: subscriptionID,
                  tag,
                  link,
                  updatedAt,
                  cronExp,
                  cronEnable,
                  useProxy,
                  fetchDns,
                  nodeDns,
                  excludeKeywords,
                  nodes,
                },
                index,
              ) => (
                <SortableSubscriptionCard
                  key={subscriptionID}
                  id={`subscription-${subscriptionID}`}
                  index={index}
                  name={tag || link}
                  leftSection={`${nodes.items.length} ${t('node')}`}
                  actions={
                    <Fragment>
                      <SimpleTooltip label={t('latency.subscription')}>
                        <Button
                          size="xs"
                          variant="ghost"
                          aria-label={t('latency.subscription')}
                          disabled={!onProbe}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                          onClick={() => onProbe?.(subscriptionID)}
                        >
                          <Gauge className="h-4 w-4" />
                        </Button>
                      </SimpleTooltip>
                      <SimpleTooltip label={t('actions.edit')}>
                        <Button
                          variant="ghost"
                          size="xs"
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                          aria-label={t('editSubscription')}
                          onClick={() => {
                            setEditingSubscription({
                              id: subscriptionID,
                              link,
                              tag: tag || '',
                              cronExp,
                              cronEnable,
                              useProxy,
                              fetchDns,
                              nodeDns,
                              excludeKeywords,
                            })
                            openEditSubscriptionFormModal()
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </SimpleTooltip>
                      <SimpleTooltip label={t('actions.viewQRCode')}>
                        <Button
                          variant="ghost"
                          size="xs"
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                          onClick={() => {
                            qrCodeModalRef.current?.setProps({
                              name: tag!,
                              link,
                            })
                            openQRCodeModal()
                          }}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </SimpleTooltip>
                      <UpdateSubscriptionAction id={subscriptionID} loading={updateSubscriptionsMutation.isPending} />
                    </Fragment>
                  }
                  onRemove={() => removeSource(subscriptionID)}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs opacity-70">
                    <span>{dayjs(updatedAt).format('YYYY-MM-DD HH:mm:ss')}</span>
                    {cronEnable && (
                      <span className="inline-flex items-center gap-1 text-primary">
                        <span>⏱</span>
                        <span>{cronExp}</span>
                      </span>
                    )}
                    {useProxy && (
                      <span className="inline-flex items-center rounded-full border border-primary/25 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                        {t('useProxySubscription')}
                      </span>
                    )}
                  </div>

                  <Spoiler label={link} showLabel={t('actions.show sensitive')} hideLabel={t('actions.hide')} />

                  <SubscriptionNodes>
                    <SubscriptionNodeWindow
                      subscriptionId={subscriptionID}
                      revision={updatedAt}
                      nodes={nodes.items}
                      nodeLatencies={nodeLatencies}
                    />
                  </SubscriptionNodes>
                </SortableSubscriptionCard>
              ),
            )}
            {provided.placeholder}
          </div>
        )}
      </Droppable>

      <QRCodeModal ref={qrCodeModalRef} opened={openedQRCodeModal} onClose={closeQRCodeModal} />

      <ImportResourceFormModal
        title={t('subscription')}
        opened={openedImportSubscriptionFormModal}
        onClose={closeImportSubscriptionFormModal}
        showUseProxySubscription
        handleSubmit={async (values) => {
          try {
            return await importSubscriptionsMutation.mutateAsync(
              values.resources.map((resource) => ({ ...resource, useProxy: values.useProxySubscription })),
            )
          } catch (error) {
            if (error instanceof DuplicateSubscriptionTagError) {
              return [{ error: t('subscriptionTagDuplicateInImport') }]
            }
            throw error
          }
        }}
      />

      <EditSubscriptionFormModal
        opened={openedEditSubscriptionFormModal}
        onClose={closeEditSubscriptionFormModal}
        subscription={editingSubscription}
        onSubmit={async (values) => {
          await updateSubscriptionMutation.mutateAsync(values)
        }}
      />
      <Dialog
        open={!!removal}
        onOpenChange={(v) => {
          if (!v) setRemoval(undefined)
        }}
      >
        <DialogContent>
          <DialogTitle>{t('groupPicker.sync')}</DialogTitle>
          <p>{t('groupPicker.deleteWarning', { names: removal?.names })}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoval(undefined)}>
              {t('confirmModal.cancel')}
            </Button>
            <Button
              disabled={removeSubscriptionsMutation.isPending}
              onClick={() => removal && removeSource(removal.id, removal.confirmation)}
            >
              {t('confirmModal.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  )
}

function Spoiler({ label, showLabel, hideLabel }: { label: string; showLabel: string; hideLabel: string }) {
  const [show, setShow] = useState(false)

  return (
    <div>
      {show && <p className="text-sm break-all">{label}</p>}
      <button type="button" className="text-xs text-primary hover:underline" onClick={() => setShow(!show)}>
        {show ? hideLabel : showLabel}
      </button>
    </div>
  )
}

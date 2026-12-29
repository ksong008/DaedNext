import type { DraggableProvidedDragHandleProps, DraggableStateSnapshot } from '@hello-pangea/dnd'
import type { NodeLatencyProbeResult } from '~/apis'
import type {
  GroupListView,
  GroupResource as GroupResourceView,
  GroupSubscriptionResource,
  NodeListView,
  SubscriptionListView,
} from '~/apis/types'
import type { GroupFormModalRef } from '~/components/GroupFormModal'
import type { GroupPickerItem } from '~/components/GroupResourcePickerModal'
import type { DraggingResource } from '~/constants'
import { Draggable, Droppable } from '@hello-pangea/dnd'
import { useStore } from '@nanostores/react'

import { Settings2, Table2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  useGroupAddNodesMutation,
  useGroupDelNodesMutation,
  useGroupReplaceNodesMutation,
  useGroupsQuery,
  useNodesQuery,
  useRemoveGroupMutation,
  useRenameGroupMutation,
  useSubscriptionsQuery,
} from '~/apis'
import { Policy } from '~/apis/types'
import { DroppableGroupCard } from '~/components/DroppableGroupCard'
import { GroupFormModal } from '~/components/GroupFormModal'
import { GroupAddNodesModal, GroupAddSubscriptionsModal } from '~/components/GroupResourcePickerModal'
import { NodeProtocolBadge } from '~/components/NodeProtocolBadge'
import { Section } from '~/components/Section'
import { SortableGroupContent } from '~/components/SortableGroupContent'
import { Button } from '~/components/ui/button'
import { SimpleTooltip } from '~/components/ui/tooltip'
import { DraggableResourceType } from '~/constants'
import { useDisclosure } from '~/hooks'
import { cn } from '~/lib/utils'
import { appStateAtom, defaultResourcesAtom } from '~/store'
import { getInstantDropStyle } from '~/utils'
import { formatNodeLatencyCardLabel, getNodeLatencyCardTone } from '~/utils/node_display'
import { reconcileSortOrder } from '~/utils/sort_order'

const GROUP_DROPPABLE_ID = 'group-list'

interface NodePickerCandidate {
  node: NodeListView['nodes']['items'][number]
  sourceLabel: string
}

export function GroupResource({
  highlight,
  draggingResource,
  dragDestinationDroppableId,
  hoveredGroupId,
  nodeLatencies,
}: {
  highlight?: boolean
  draggingResource?: DraggingResource | null
  dragDestinationDroppableId?: string | null
  hoveredGroupId?: string | null
  nodeLatencies?: Record<string, NodeLatencyProbeResult>
}) {
  const { t } = useTranslation()
  const { data: groupsQuery } = useGroupsQuery()
  const { data: nodesQuery } = useNodesQuery()
  const appState = useStore(appStateAtom)
  const { defaultGroupID } = useStore(defaultResourcesAtom)
  const [openedCreateGroupFormModal, { open: openCreateGroupFormModal, close: closeCreateGroupFormModal }] =
    useDisclosure(false)
  const [openedUpdateGroupFormModal, { open: openUpdateGroupFormModal, close: closeUpdateGroupFormModal }] =
    useDisclosure(false)
  const removeGroupMutation = useRemoveGroupMutation()
  const renameGroupMutation = useRenameGroupMutation()
  const groupAddNodesMutation = useGroupAddNodesMutation()
  const groupDelNodesMutation = useGroupDelNodesMutation()
  const [removeId, setRemoveId] = useState<string>()
  const groupReplaceNodesMutation = useGroupReplaceNodesMutation()
  const updateGroupFormModalRef = useRef<GroupFormModalRef>(null)
  const { data: subscriptionsQuery } = useSubscriptionsQuery()
  const [addingNodesGroupId, setAddingNodesGroupId] = useState<string | null>(null)
  const [addingSubscriptionsGroupId, setAddingSubscriptionsGroupId] = useState<string | null>(null)
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(() => new Set())

  // Determine which accordion sections should be auto-expanded based on drag type
  const autoExpandValue = useMemo(() => {
    if (!draggingResource) return undefined

    const { type } = draggingResource
    if (
      type === DraggableResourceType.node ||
      type === DraggableResourceType.groupNode ||
      type === DraggableResourceType.subscription_node
    ) {
      return 'node'
    }
    if (type === DraggableResourceType.subscription || type === DraggableResourceType.groupSubscription) {
      return 'subscription'
    }
    return undefined
  }, [draggingResource])

  const groups = useMemo<GroupListView['groups']>(() => groupsQuery?.groups ?? [], [groupsQuery?.groups])
  const nodes = useMemo<NodeListView['nodes']['items']>(() => nodesQuery?.nodes.items ?? [], [nodesQuery?.nodes.items])
  const subscriptions = useMemo<SubscriptionListView['subscriptions']>(
    () => subscriptionsQuery?.subscriptions ?? [],
    [subscriptionsQuery?.subscriptions],
  )
  const groupSortOrder = appState.groupSortableKeys as string[]

  const setGroupExpanded = useCallback((groupId: string, expanded: boolean) => {
    setExpandedGroupIds((current) => {
      const isExpanded = current.has(groupId)
      if (isExpanded === expanded) return current

      const next = new Set(current)
      if (expanded) {
        next.add(groupId)
      } else {
        next.delete(groupId)
      }
      return next
    })
  }, [])

  useEffect(() => {
    if (!dragDestinationDroppableId) return

    if (dragDestinationDroppableId.endsWith('-nodes')) {
      setGroupExpanded(dragDestinationDroppableId.replace('-nodes', ''), true)
    } else if (dragDestinationDroppableId.endsWith('-subscriptions')) {
      setGroupExpanded(dragDestinationDroppableId.replace('-subscriptions', ''), true)
    }
  }, [dragDestinationDroppableId, setGroupExpanded])

  useEffect(() => {
    if (hoveredGroupId) {
      setGroupExpanded(hoveredGroupId, true)
    }
  }, [hoveredGroupId, setGroupExpanded])

  const addingNodesGroup = useMemo(
    () => groups.find((group) => group.id === addingNodesGroupId) || null,
    [groups, addingNodesGroupId],
  )

  const addingSubscriptionsGroup = useMemo(
    () => groups.find((group) => group.id === addingSubscriptionsGroupId) || null,
    [groups, addingSubscriptionsGroupId],
  )

  const nodePickerCandidates = useMemo<NodePickerCandidate[]>(() => {
    const candidates: NodePickerCandidate[] = []
    const seenNodeIds = new Set<string>()
    const pushNode = (node: NodeListView['nodes']['items'][number], sourceLabel: string) => {
      if (seenNodeIds.has(node.id)) return
      seenNodeIds.add(node.id)
      candidates.push({ node, sourceLabel })
    }

    for (const node of nodes) {
      pushNode(node, t('groupPicker.manualNode'))
    }

    for (const subscription of subscriptions) {
      const subscriptionName = subscription.tag || subscription.link
      const sourceLabel = t('groupPicker.fromSubscription', { name: subscriptionName })
      for (const node of subscription.nodes.items) {
        pushNode(node, sourceLabel)
      }
    }

    return candidates
  }, [nodes, subscriptions, t])

  const toNodePickerItem = useCallback(
    ({ node, sourceLabel }: NodePickerCandidate): GroupPickerItem => {
      const title = node.tag || node.name || node.address || node.id
      const description = [node.name && node.name !== title ? node.name : '', node.address].filter(Boolean).join(' · ')
      const latencyResult = nodeLatencies?.[node.id]
      const latency = formatNodeLatencyCardLabel(latencyResult, t('latency.unavailable'))
      const latencyCardTone = getNodeLatencyCardTone(latencyResult)
      const latencyTone: GroupPickerItem['latencyTone'] =
        latencyCardTone === 'success' ? 'primary' : latencyCardTone === 'failure' ? 'destructive' : 'default'

      return {
        id: node.id,
        title,
        description: description || undefined,
        meta: sourceLabel,
        latency,
        latencyTone,
        badge: (
          <NodeProtocolBadge protocol={node.protocol} transport={node.transport} compact className="max-w-[5rem]" />
        ),
        keywords: [node.name, node.tag, node.address, node.protocol, node.transport, sourceLabel, latency].filter(
          Boolean,
        ) as string[],
      }
    },
    [nodeLatencies, t],
  )

  const addableNodeItems = useMemo<GroupPickerItem[]>(() => {
    if (!addingNodesGroup) return []

    const existingNodeKeys = new Set(addingNodesGroup.nodes.flatMap(getNodeIdentityKeys))
    return nodePickerCandidates
      .filter(({ node }) => !getNodeIdentityKeys(node).some((key) => existingNodeKeys.has(key)))
      .map((candidate) => toNodePickerItem(candidate))
  }, [addingNodesGroup, nodePickerCandidates, toNodePickerItem])

  const addableSubscriptionItems = useMemo<GroupPickerItem[]>(() => {
    if (!addingSubscriptionsGroup) return []

    return subscriptions.map((subscription) => {
      const title = subscription.tag || subscription.link
      const description = subscription.tag && subscription.tag !== subscription.link ? subscription.link : undefined

      return {
        id: subscription.id,
        title,
        description,
        meta: `${subscription.nodes.items.length} ${t('node')}`,
        protocols: [...new Set(subscription.nodes.items.map((n) => n.protocol.toLowerCase()))],
        keywords: [subscription.tag, subscription.link, subscription.status, subscription.info].filter(
          Boolean,
        ) as string[],
      }
    })
  }, [addingSubscriptionsGroup, subscriptions, t])

  const sortedGroupIds = useMemo(() => {
    const currentIds = groups.map((group) => group.id)
    return reconcileSortOrder(groupSortOrder, currentIds)
  }, [groupSortOrder, groups])

  const sortedGroups = useMemo(() => {
    const groupMap = new Map(groups.map((group) => [group.id, group]))
    return sortedGroupIds.map((id) => groupMap.get(id)).filter(Boolean) as GroupListView['groups']
  }, [groups, sortedGroupIds])

  const renderGroupCard = ({
    groupId,
    name,
    policy,
    groupNodes,
    followSubscriptionUpdates,
    version,
    groupSubscriptions,
    dragHandleProps,
    snapshot,
  }: {
    groupId: string
    name: string
    policy: Policy
    followSubscriptionUpdates?: boolean
    version: number
    groupNodes: GroupResourceView['nodes']
    groupSubscriptions: GroupSubscriptionResource[]
    dragHandleProps?: DraggableProvidedDragHandleProps | null
    snapshot?: DraggableStateSnapshot
  }) => (
    <div data-group-card-id={groupId} className={cn(snapshot?.isDragging && 'z-50 opacity-90')}>
      <DroppableGroupCard
        id={groupId}
        name={name}
        summary={
          <>
            <span className="rounded bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground/80">
              {policy}
              {policy === Policy.Fixed &&
                (followSubscriptionUpdates ? t('groupPicker.followBadge') : t('groupPicker.strictBadge'))}
            </span>
          </>
        }
        collapsed={!expandedGroupIds.has(groupId)}
        dragHandleProps={dragHandleProps}
        onToggleCollapsed={() => setGroupExpanded(groupId, !expandedGroupIds.has(groupId))}
        onRemove={() => removeGroupMutation.mutate({ id: groupId, defaultGroupID })}
        onRename={(newName) => renameGroupMutation.mutate({ id: groupId, name: newName })}
        actions={
          <SimpleTooltip label={t('actions.settings')}>
            <Button
              variant="ghost"
              size="xs"
              aria-label={t('actions.settings')}
              onClick={() => {
                updateGroupFormModalRef.current?.setEditingID(groupId)

                updateGroupFormModalRef.current?.initOrigins({
                  name,
                  policy,
                  version,
                  followSubscriptionUpdates: policy === Policy.Fixed ? !!followSubscriptionUpdates : true,
                })

                openUpdateGroupFormModal()
              }}
            >
              <Settings2 className="h-4 w-4" />
            </Button>
          </SimpleTooltip>
        }
      >
        <SortableGroupContent
          fixed={policy === Policy.Fixed}
          groupId={groupId}
          nodes={groupNodes}
          subscriptions={groupSubscriptions}
          nodeLatencies={nodeLatencies}
          autoExpandValue={autoExpandValue}
          collapsed={!expandedGroupIds.has(groupId)}
          onExpand={() => setGroupExpanded(groupId, true)}
          onDelNode={(nodeId) =>
            policy === Policy.Fixed
              ? setAddingNodesGroupId(groupId)
              : groupDelNodesMutation.mutate({
                  id: groupId,
                  nodeIDs: [nodeId],
                })
          }
          onDelSubscription={(subscriptionId) => {
            setRemoveId(subscriptionId)
            setAddingSubscriptionsGroupId(groupId)
          }}
          onOpenAddNodes={() => {
            setGroupExpanded(groupId, true)
            setAddingNodesGroupId(groupId)
          }}
          onOpenAddSubscriptions={() => {
            setRemoveId(undefined)
            setGroupExpanded(groupId, true)
            setAddingSubscriptionsGroupId(groupId)
          }}
        />
      </DroppableGroupCard>
    </div>
  )

  return (
    <Section
      title={t('group')}
      icon={<Table2 className="h-5 w-5" />}
      onCreate={openCreateGroupFormModal}
      highlight={highlight}
      bordered
    >
      <Droppable droppableId={GROUP_DROPPABLE_ID} type="GROUP">
        {(provided) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className="flex max-h-[min(760px,calc(100vh-16rem))] flex-col gap-3 overflow-y-auto overscroll-contain pr-1"
          >
            {sortedGroups.map(
              (
                {
                  id: groupId,
                  name,
                  policy,
                  version,
                  followSubscriptionUpdates,
                  nodes: groupNodes,
                  subscriptions: groupSubscriptions,
                },
                index,
              ) => (
                <Draggable key={groupId} draggableId={`group-${groupId}`} index={index}>
                  {(draggableProvided, snapshot) => (
                    <div
                      ref={draggableProvided.innerRef}
                      {...draggableProvided.draggableProps}
                      style={getInstantDropStyle(draggableProvided, snapshot)}
                    >
                      {renderGroupCard({
                        groupId,
                        name,
                        policy,
                        groupNodes,
                        version,
                        followSubscriptionUpdates,
                        groupSubscriptions,
                        dragHandleProps: draggableProvided.dragHandleProps,
                        snapshot,
                      })}
                    </div>
                  )}
                </Draggable>
              ),
            )}
            {provided.placeholder}
          </div>
        )}
      </Droppable>

      <GroupFormModal opened={openedCreateGroupFormModal} onClose={closeCreateGroupFormModal} />
      <GroupFormModal
        ref={updateGroupFormModalRef}
        opened={openedUpdateGroupFormModal}
        onClose={closeUpdateGroupFormModal}
      />

      <GroupAddNodesModal
        opened={!!addingNodesGroupId}
        onClose={() => setAddingNodesGroupId(null)}
        groupName={addingNodesGroup?.name || t('group')}
        items={addableNodeItems}
        loading={
          groupAddNodesMutation.isPending || groupDelNodesMutation.isPending || groupReplaceNodesMutation.isPending
        }
        resetKey={addingNodesGroupId || ''}
        selectionMode={addingNodesGroup?.policy === Policy.Fixed ? 'single' : 'multiple'}
        onSubmit={async (nodeIDs) => {
          if (!addingNodesGroupId) return

          if (addingNodesGroup?.policy === Policy.Fixed) {
            await groupReplaceNodesMutation.mutateAsync({
              id: addingNodesGroupId,
              nodeIDs,
              expectedVersion: addingNodesGroup.version,
              expectedInputVersion: addingNodesGroup.inputVersion,
            })
            return
          }

          await groupAddNodesMutation.mutateAsync({
            id: addingNodesGroupId,
            nodeIDs,
          })
        }}
      />

      <GroupAddSubscriptionsModal
        opened={!!addingSubscriptionsGroupId}
        removeId={removeId}
        onClose={() => setAddingSubscriptionsGroupId(null)}
        groupName={addingSubscriptionsGroup?.name || t('group')}
        items={addableSubscriptionItems}
        group={addingSubscriptionsGroup}
        resetKey={addingSubscriptionsGroupId || ''}
        title={t('groupPicker.editSubscriptionsTitle', { name: addingSubscriptionsGroup?.name ?? '' })}
        submitLabel={t('groupPicker.saveSubscriptionSelection')}
      />
    </Section>
  )
}

function getNodeIdentityKeys(node: {
  id?: string | null
  tag?: string | null
  name?: string | null
  link?: string | null
  address?: string | null
}) {
  return [
    node.id ? `id:${node.id}` : null,
    node.tag ? `tag:${node.tag}` : null,
    node.name ? `name:${node.name}` : null,
    node.link ? `link:${node.link}` : null,
    node.address ? `address:${node.address}` : null,
  ].filter(Boolean) as string[]
}

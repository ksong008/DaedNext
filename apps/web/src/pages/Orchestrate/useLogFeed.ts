import type { LogEntry, LogRange } from '~/apis'
import { useStore } from '@nanostores/react'
import { useQueryClient } from '@tanstack/react-query'
import { atom } from 'nanostores'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { buildLogEventsURL, useLogsQuery } from '~/apis'
import { subscribeEventStream } from '~/apis/event_stream'
import { webQueryKeys } from '~/apis/query_cache'
import { isMockMode } from '~/mocks'

export function useLogFeed(
  endpoint: string,
  token: string,
  level: string,
  query: string,
  category: string,
  from?: number,
  to?: number,
) {
  const client = useQueryClient()
  const key = JSON.stringify([endpoint, level, query, category, from, to])
  const [page, setPage] = useState<{ key: string; range: LogRange; gap: boolean; overflow: number }>(() => ({
    key,
    range: {},
    gap: false,
    overflow: 0,
  }))
  // A new filter must never query the previous filter's history cursor.
  if (page.key !== key) setPage({ key, range: {}, gap: false, overflow: 0 })
  const range = page.key === key ? page.range : {}
  const history = !!range.before_id
  const logsQuery = useLogsQuery({ level, query, category, from, to, ...range })
  const snapshot = logsQuery.data
  const modern = snapshot?.generation !== undefined && snapshot.latestId !== undefined
  // Keep filters editable after an invalid range. A valid snapshot is still
  // required for live streaming, level changes and destructive operations.
  const [capableEndpoint, setCapableEndpoint] = useState<string | null>(null)
  const capability = modern ? endpoint : null
  if (snapshot && capableEndpoint !== capability) setCapableEndpoint(capability)
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(false)
  const flushRef = useRef<() => void>(() => {})
  const updatedAt = logsQuery.dataUpdatedAt
  // A fresh snapshot owns its stream buffer. Old callbacks can never append
  // rows to a new page, even when two snapshots have the same latest ID.
  const feed = useMemo(() => {
    const canStream = modern && !snapshot?.gap && !isMockMode() && !!token
    return {
      canStream,
      entries: atom<LogEntry[]>(snapshot?.items ?? []),
      unread: atom(0),
      lastSync: atom(snapshot ? updatedAt : 0),
      totals: atom({ stored: snapshot?.visibleCount ?? 0, dropped: snapshot?.droppedCount ?? 0 }),
      status: atom<string>(
        !snapshot || snapshot.gap ? 'connecting' : !modern ? 'legacy' : canStream ? 'connecting' : 'offline',
      ),
    }
  }, [snapshot, updatedAt, modern, token])
  const entries = useStore(feed.entries)
  const totals = useStore(feed.totals)
  const lastSync = useStore(feed.lastSync)
  const unread = useStore(feed.unread)
  const status = useStore(feed.status)
  const reset = useCallback(() => {
    feed.entries.set([])
    feed.unread.set(0)
    setPage((current) => ({ ...current, range: {}, gap: true }))
    void client.resetQueries({ queryKey: webQueryKeys.log.items() })
  }, [client, feed])
  useLayoutEffect(() => {
    if (!feed.canStream || !snapshot) return
    let safe = snapshot.latestId ?? 0
    let received = safe
    let pending: LogEntry[] = []
    let unreadDelta = 0
    let nextTotals: typeof totals | undefined
    let timer: number | undefined
    let active = true
    const commit = () => {
      window.clearTimeout(timer)
      timer = undefined
      if (!active) return
      const batch = pending
      pending = []
      if (batch.length) feed.entries.set([...feed.entries.get(), ...batch].slice(-500))
      if (unreadDelta) feed.unread.set(feed.unread.get() + unreadDelta)
      unreadDelta = 0
      if (nextTotals) {
        feed.totals.set(nextTotals)
        nextTotals = undefined
      }
      if (received > safe) feed.lastSync.set(Date.now())
      safe = received
    }
    flushRef.current = commit
    const stop = subscribeEventStream({
      url: () =>
        buildLogEventsURL(endpoint, level, query, safe, { generation: snapshot.generation, category, from, to }),
      token,
      completeFramesOnly: true,
      onOpen() {
        if (active) feed.status.set('connected')
      },
      onError() {
        if (active) {
          commit()
          feed.status.set('reconnecting')
        }
      },
      onMessage({ event, data }) {
        if (!active || !event.startsWith('log.')) return
        if (event === 'log.reset') {
          active = false
          reset()
          return
        }
        const value = JSON.parse(data)
        if (event === 'log.cursor') {
          if (value.generation !== snapshot.generation || !Number.isSafeInteger(value.afterId))
            throw new Error('Invalid log cursor')
          received = Math.max(received, value.afterId)
          if (typeof value.visibleCount === 'number')
            nextTotals = { stored: value.visibleCount, dropped: value.droppedCount }
        } else if (event === 'log.entry') {
          if (!Number.isSafeInteger(value.id) || typeof value.ts !== 'string' || typeof value.level !== 'string')
            throw new Error('Invalid log entry')
          if (value.id <= received) return
          if (pausedRef.current || history) unreadDelta++
          else pending.push(value as LogEntry)
          received = value.id
        } else return
        if (pending.length >= 500) commit()
        else timer ??= window.setTimeout(commit, 100)
      },
    })
    return () => {
      active = false
      stop()
      window.clearTimeout(timer)
      flushRef.current = () => {}
    }
  }, [feed, snapshot, endpoint, token, level, query, category, from, to, history, reset])
  function togglePause() {
    flushRef.current()
    if (paused || history) {
      setPage({ ...page, range: {}, overflow: Math.max(0, feed.unread.get() - 500) })
      if (!history) void logsQuery.refetch()
    }
    pausedRef.current = history ? false : !paused
    setPaused(pausedRef.current)
  }
  function older() {
    if (!snapshot || (!snapshot.nextBeforeId && !entries.length)) return
    setPage({
      ...page,
      range: {
        before_id: entries.length === 500 ? entries[0].id : snapshot.nextBeforeId,
        generation: snapshot.generation,
        snapshot_id: range.snapshot_id ?? Math.max(snapshot.latestId ?? 0, entries.at(-1)?.id ?? 0),
        earliest_id: range.earliest_id ?? snapshot.earliestId,
      },
    })
  }
  return {
    logsQuery,
    modern,
    canFilter: modern || (!snapshot && capableEndpoint === endpoint),
    lastSync,
    entries,
    totals,
    status,
    paused: paused || history,
    unread,
    gap: page.gap || !!snapshot?.gap,
    overflow: page.overflow,
    togglePause,
    reset,
    older,
    history,
  }
}

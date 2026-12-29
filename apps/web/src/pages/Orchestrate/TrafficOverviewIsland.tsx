import type { TrafficOverviewProps } from './TrafficOverview'
import { memo } from 'react'
import { useTrafficOverviewQuery } from '~/apis'
import { REALTIME_TRAFFIC_MAX_POINTS, REALTIME_TRAFFIC_WINDOW_SECONDS, TrafficOverview } from './TrafficOverview'

export const TrafficOverviewIsland = memo((props: Omit<TrafficOverviewProps, 'runtimeOverview'>) => {
  const { data: runtimeOverview } = useTrafficOverviewQuery(
    REALTIME_TRAFFIC_WINDOW_SECONDS,
    REALTIME_TRAFFIC_MAX_POINTS,
  )

  return <TrafficOverview {...props} runtimeOverview={runtimeOverview} />
})

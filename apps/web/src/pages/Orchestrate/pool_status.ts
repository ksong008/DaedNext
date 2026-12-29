import type { GeneralDaemonState, GroupSummaryResource } from '~/apis/types'

type GroupState = Pick<GroupSummaryResource, 'name' | 'referenced' | 'fixedIssue' | 'materializedCandidateCount'>
type DaemonState = Pick<GeneralDaemonState, 'running' | 'runtimeRevision'>

export function derivePoolStatus<G extends GroupState>(daemon: DaemonState | undefined, groups: G[]) {
  const revision = daemon?.runtimeRevision
  const problems = groups.filter((g) => g.fixedIssue || g.materializedCandidateCount === 0)
  const blocked = revision?.desired?.blockedGroups ?? problems.filter((g) => g.referenced).map((g) => g.name)
  return { problems, blocked, configStatus: configStatus(daemon, blocked.length > 0) } as const
}

// The runtime badge already describes startup, shutdown and stopped states.
function configStatus(daemon: DaemonState | undefined, blocked: boolean) {
  if (blocked) return 'blocked'
  if (!daemon?.running) return null
  const revision = daemon.runtimeRevision
  if (revision?.activationIdentityConsistent === false) return 'inconsistent'
  if (revision?.pending) return 'pending'
  return revision?.desiredMatchesActive ? 'aligned' : 'unknown'
}

export type ConfigStatus = ReturnType<typeof configStatus>

export function tcpGroupHealth(
  group: Pick<
    GroupSummaryResource,
    'policy' | 'runtimeAliveCandidateCount' | 'runtimeTcpInitializing' | 'runtimeCandidateCount'
  >,
) {
  if (
    group.policy === 'fixed' ||
    group.runtimeTcpInitializing == null ||
    group.runtimeAliveCandidateCount == null ||
    !group.runtimeCandidateCount
  )
    return null
  if (group.runtimeAliveCandidateCount > 0) return 'ready'
  return group.runtimeTcpInitializing ? 'pending' : 'down'
}

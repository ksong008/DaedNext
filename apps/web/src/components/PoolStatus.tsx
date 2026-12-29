import type { GeneralDaemonState, GroupSummaryResource, RuntimeRevisionIdentity } from '~/apis/types'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { APIResponseError } from '~/apis/client'
import { useAcknowledgeFixedWarning } from '~/apis/resources/groups'
import { Button } from '~/components/ui/button'

export function revisionText(v?: RuntimeRevisionIdentity | null) {
  if (!v) return '—'
  return [v.config?.version, v.dns?.version, v.routing?.version, v.groupVersionSum, v.externalInputVersion]
    .map((x) => x ?? '–')
    .join(' / ')
}
export function PoolStatus({
  daemon,
  groups,
  onEdit,
}: {
  daemon?: GeneralDaemonState
  groups: GroupSummaryResource[]
  onEdit: (id: string) => void
}) {
  const { t } = useTranslation()
  const ack = useAcknowledgeFixedWarning()
  const revision = daemon?.runtimeRevision
  const problems = groups.filter((g) => g.fixedIssue || g.materializedCandidateCount === 0)
  const blocked = revision?.desired?.blockedGroups ?? problems.filter((g) => g.referenced).map((g) => g.name)
  const state = blocked.length
    ? 'blocked'
    : !daemon?.running
      ? 'stopped'
      : revision?.activationIdentityConsistent === false
        ? 'inconsistent'
        : revision?.pending
          ? 'pending'
          : revision?.desiredMatchesActive
            ? 'aligned'
            : 'unknown'
  return (
    <section aria-label={t('groupPicker.sync')} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{t('groupPicker.sync')}</strong>
        <span
          role="status"
          className={
            state === 'aligned' ? 'text-emerald-600' : state === 'stopped' ? 'text-muted-foreground' : 'text-amber-600'
          }
        >
          {t(`groupPicker.syncStates.${state}`)}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums">
        <span>
          {t('groupPicker.generation')} {daemon?.running ? (revision?.activeProductGeneration ?? '—') : '—'}
        </span>
        <span>
          {t('groupPicker.applied')} {revisionText(daemon?.running ? revision?.active : null)}
        </span>
        <span>
          {t('groupPicker.latest')} {revisionText(revision?.desired)}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{t('groupPicker.revisionLegend')}</p>
      {groups.map((g) => {
        const warning = g.pendingWarning
        if (!warning || g.fixedIssue || g.policy !== 'fixed') return null
        const pending = ack.isPending && ack.variables.id === g.id
        return (
          <div
            role="alert"
            key={`${g.id}:${warning.changeId}`}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <p className="break-words">
                <strong className="mr-2">{g.name}</strong>
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  {t('groupPicker.importantUpdate')}
                </span>
              </p>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <span>{warning.changedFields.map((field) => t(`groupPicker.pinFields.${field}`)).join(' · ')}</span>
                <time dateTime={warning.updatedAt} className="text-muted-foreground">
                  {new Date(warning.updatedAt).toLocaleString()}
                </time>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={ack.isPending}
              loading={pending}
              onClick={() =>
                ack.mutate(
                  { id: g.id, changeId: warning.changeId },
                  {
                    onError: (error) =>
                      toast.error(
                        t(
                          error instanceof APIResponseError && error.status === 409
                            ? 'groupPicker.ackConflict'
                            : 'groupPicker.ackFailed',
                        ),
                      ),
                  },
                )
              }
            >
              {t('groupPicker.ackWarning')}
            </Button>
          </div>
        )
      })}
      {problems.map((g) => (
        <button
          key={g.id}
          type="button"
          className="block w-full rounded-md border px-3 py-2 text-left text-xs hover:bg-accent"
          onClick={() => onEdit(g.id)}
        >
          <span className={blocked.includes(g.name) ? 'text-destructive' : 'text-amber-600'}>
            {t(blocked.includes(g.name) ? 'groupPicker.blocking' : 'groupPicker.warningOnly')}
          </span>
          <strong className="mx-2">{g.name}</strong>
          {g.fixedIssue === 'identity_changed'
            ? t('groupPicker.identityChanged')
            : g.fixedIssue === 'ambiguous'
              ? t('groupPicker.pinAmbiguous')
              : g.policy === 'fixed'
                ? t('groupPicker.selectFixed')
                : t('groupPicker.noMatch')}
          <span className="ml-2 underline">{t('groupPicker.repair')}</span>
        </button>
      ))}
    </section>
  )
}

import type { APIResponseError } from './client'
import { i18n } from '~/i18n'

export interface ReloadPreview {
  transition: string
  rebindReason: string | null
  interruptionPossible: boolean
  outboundIds: {
    capacity: number
    assigned: number
    active: number
    remaining: number
    retired: number
    required: number
  } | null
}

export function describeReloadPreview(preview: ReloadPreview) {
  const lines: string[] = []
  const ids = preview.outboundIds
  if (ids) lines.push(i18n.t('reloadFeedback.ids', { ...ids }))
  if (preview.interruptionPossible) {
    const reason = i18n.t(`reloadFeedback.reason.${preview.rebindReason}`, {
      defaultValue: i18n.t('reloadFeedback.reason.unknown'),
    })
    lines.push(i18n.t('reloadFeedback.interruption', { reason }))
  }
  return lines.join('\n')
}

export function describeReloadError(error: APIResponseError) {
  const details = error.diagnostics
  if (!details) return error.message
  const lines = [error.errorCode ? `[${error.errorCode}] ${error.message}` : error.message]
  if (details.reconciliationRequired) lines.push(i18n.t('reloadFeedback.reconciliation'))
  else if (details.activePolicyPreserved === true) lines.push(i18n.t('reloadFeedback.preserved'))
  else if (details.activePolicyPreserved === false) lines.push(i18n.t('reloadFeedback.changed'))
  else lines.push(i18n.t('reloadFeedback.unknown'))
  const { active, quarantined, capacity, required, reused, retryAfter } = details
  if (capacity !== null && active !== null && quarantined !== null) {
    lines.push(i18n.t('reloadFeedback.slots', { capacity, active, quarantined }))
  }
  if (required !== null && reused !== null) lines.push(i18n.t('reloadFeedback.demand', { required, reused }))
  if (error.retryable && retryAfter !== null && !details.reconciliationRequired) {
    lines.push(i18n.t('reloadFeedback.retry', { seconds: retryAfter }))
  }
  return lines.join('\n')
}

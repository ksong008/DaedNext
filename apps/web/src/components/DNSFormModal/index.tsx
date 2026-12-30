import type { DNSFormValues } from './validation'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useGroupsQuery } from '~/apis'
import { Button } from '~/components/ui/button'
import { Dialog, DialogTitle } from '~/components/ui/dialog'
import {
  ScrollableDialogBody,
  ScrollableDialogContent,
  ScrollableDialogFooter,
  ScrollableDialogHeader,
} from '~/components/ui/scrollable-dialog'

import { DNSForm } from './DNSForm'
import { validateDNSFormValues } from './validation'

interface DNSFormDisplayErrors {
  name?: string
  text?: string
}

export interface DNSFormModalProps {
  opened: boolean
  onClose: () => void
  title?: string
  initialValues?: {
    name: string
    text: string
  }
  handleSubmit: (values: { name: string; text: string }) => Promise<void>
}

export function DNSFormModal({ opened, onClose, title, initialValues, handleSubmit }: DNSFormModalProps) {
  const { t } = useTranslation()
  const groups = useGroupsQuery(opened).data?.groups
  const nodes = new Map(
    groups?.flatMap((g) =>
      [...g.nodes, ...g.subscriptions.flatMap((s) => s.matchedNodes)].map((n) => [n.id, n.name] as const),
    ),
  )
  const refs = groups && {
    groups: new Set(groups.map((g) => g.name)),
    nodes: new Set(nodes.keys()),
  }
  const [submitting, setSubmitting] = useState(false)
  const [validationErrors, setValidationErrors] = useState<DNSFormDisplayErrors>({})
  const submitInFlightRef = useRef(false)

  const getValuesRef = useRef<(() => DNSFormValues | null) | null>(null)

  const bodyRef = useRef<HTMLDivElement>(null)
  const [blocked, setBlocked] = useState(false)
  const revealError = () => {
    setBlocked(true)
    requestAnimationFrame(() => {
      const root = bodyRef.current
      const first =
        root?.querySelector<HTMLElement>('[aria-invalid=true],[data-dns-error]') ??
        root?.querySelector<HTMLElement>('[data-validation-alert]')
      if (!first) return
      const holder = first.closest('details')
      if (holder) holder.open = true
      first.focus({ preventScroll: true })
      first.scrollIntoView({ block: 'center' })
    })
  }

  const onSubmit = async () => {
    if (!getValuesRef.current || submitInFlightRef.current) return

    const values = getValuesRef.current()
    if (!values) return revealError()
    const errors = validateDNSFormValues(values, refs ?? null)
    if (errors.name || errors.text) {
      setValidationErrors({
        name: errors.name ? t('dnsConfig.nameRequired') : undefined,
        text: errors.text ? t(`dnsConfig.${errors.text === 'required' ? 'configRequired' : errors.text}`) : undefined,
      })
      return revealError()
    }

    setBlocked(false)
    setValidationErrors({})
    submitInFlightRef.current = true
    setSubmitting(true)
    try {
      await handleSubmit(values)
      onClose()
    } catch (e) {
      console.error(e)
    } finally {
      submitInFlightRef.current = false
      setSubmitting(false)
    }
  }

  const clearValidationError = useCallback((field: keyof DNSFormDisplayErrors) => {
    setBlocked(false)
    setValidationErrors((current) => {
      if (!current[field]) return current
      return { ...current, [field]: undefined }
    })
  }, [])

  const closeModal = useCallback(() => {
    setBlocked(false)
    setValidationErrors({})
    onClose()
  }, [onClose])

  return (
    <Dialog open={opened} onOpenChange={closeModal}>
      <ScrollableDialogContent size="xl">
        <ScrollableDialogHeader>
          <DialogTitle>{title || t('dns')}</DialogTitle>
        </ScrollableDialogHeader>

        <ScrollableDialogBody>
          <datalist id="dns-ecs-groups">
            {Array.from(refs?.groups ?? []).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <datalist id="dns-ecs-nodes">
            {Array.from(nodes, ([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </datalist>
          <div ref={bodyRef}>
            <DNSForm
              references={refs ?? null}
              onInvalid={revealError}
              key={`${initialValues?.name ?? 'new'}::${initialValues?.text ?? ''}`}
              initialName={initialValues?.name}
              initialConfig={initialValues?.text}
              opened={opened}
              bindGetValues={(fn) => {
                getValuesRef.current = fn
              }}
              validationErrors={validationErrors}
              onFieldChange={clearValidationError}
            />
          </div>
        </ScrollableDialogBody>

        <ScrollableDialogFooter>
          {blocked && (
            <button type="button" className="text-sm text-destructive underline sm:mr-auto" onClick={revealError}>
              {t('dnsConfig.locate')}
            </button>
          )}
          <Button variant="ghost" onClick={closeModal} disabled={submitting}>
            {t('actions.cancel')}
          </Button>
          <Button onClick={onSubmit} loading={submitting}>
            {t('actions.confirm')}
          </Button>
        </ScrollableDialogFooter>
      </ScrollableDialogContent>
    </Dialog>
  )
}

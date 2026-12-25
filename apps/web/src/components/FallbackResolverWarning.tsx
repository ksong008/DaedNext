import type { Upstream } from './DNSFormModal/types'
import { AlertTriangle } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '~/components/ui/alert'
import { createDNSFormDocument } from './DNSFormModal/document'
import { fallbackConflict } from './DNSFormModal/fallbackConflict'

interface Props {
  resolver?: string
  dns?: string | Upstream[]
}

export function FallbackResolverWarning({ resolver, dns }: Props) {
  const { t } = useTranslation()
  const enabled = resolver?.startsWith('tcp+udp://')
  const upstreams = useMemo(() => {
    if (!enabled) return
    return typeof dns === 'string' ? createDNSFormDocument(dns).document.parsed.upstreams : dns
  }, [dns, enabled])
  const conflict = upstreams && fallbackConflict(resolver, upstreams)
  if (!conflict) return null

  return (
    <Alert
      data-testid="fallback-conflict"
      className="border-amber-400/70 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <AlertTriangle aria-hidden="true" />
      <AlertDescription className="min-w-0 wrap-anywhere text-inherit">
        {t('fallbackConflict', conflict)}
      </AlertDescription>
    </Alert>
  )
}

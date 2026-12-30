import type { DomainTTL } from './domainTTL'
import type { DNSConfig } from './types'
import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { retainedSections, ttlIssue } from './domainTTL'

export function RetainedContent({ config }: { config: DNSConfig }) {
  const { t } = useTranslation()
  const sections = retainedSections(config)
  if (!sections.length) return null
  return (
    <details className="min-w-0 space-y-2 rounded-lg border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">{t('dnsConfig.unparsedTitle')}</summary>
      <p className="text-muted-foreground">{t('dnsConfig.unparsedDesc')}</p>
      {sections.map(([key, lines]) => (
        <div key={key}>
          <span className="font-mono text-xs">{key}</span>
          <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs">
            {lines.join('\n').trim()}
          </pre>
        </div>
      ))}
    </details>
  )
}

export function DomainCache({ config, onChange }: { config: DNSConfig; onChange: (entries: DomainTTL[]) => void }) {
  const { t } = useTranslation()
  const rows = config.domainTTLs ?? []
  function update(row: DomainTTL, patch: Partial<DomainTTL>) {
    onChange(rows.map((r) => (r.id === row.id ? { ...r, ...patch } : r)))
  }
  return (
    <div className="space-y-3 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">{t('dnsConfig.ttlTitle')}</h4>
        {!config.rawDomainTTLs && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              onChange([
                ...rows,
                { id: Date.now().toString(36) + Math.random().toString(36).slice(2), domain: '', seconds: '' },
              ])
            }
          >
            <Plus />
            {t('dnsConfig.ttlAdd')}
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {t(config.rawDomainTTLs ? 'dnsConfig.ttlRaw' : 'dnsConfig.ttlNote')}
      </p>
      {rows.map((row) => {
        const issue = ttlIssue(rows, row)
        const badDomain = issue === 'ttlBadDomain' || issue === 'ttlDuplicate'
        return (
          <div
            key={row.id}
            className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
          >
            <Input
              aria-label={t('dnsConfig.ttlDomain')}
              placeholder="dns.example.com"
              value={row.domain}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => update(row, { domain: e.target.value })}
              aria-invalid={badDomain}
            />
            <Input
              aria-label={t('dnsConfig.ttlSeconds')}
              placeholder={t('dnsConfig.ttlSeconds')}
              value={row.seconds}
              inputMode="numeric"
              onChange={(e) => update(row, { seconds: e.target.value })}
              aria-invalid={issue === 'ttlBadSeconds'}
            />
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t('dnsConfig.ttlDelete')}
              onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
            >
              <Trash2 className="text-destructive" />
            </Button>
            {issue && (
              <p className="col-span-full text-sm text-destructive" role="alert">
                {t(`dnsConfig.${issue}`)}
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}

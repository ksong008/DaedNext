import { useTranslation } from 'react-i18next'

import { Input } from './ui/input'

type Field = 'fetchDns' | 'nodeDns'

interface Props {
  values?: Partial<Record<Field, string>>
  errors?: Partial<Record<Field, unknown>>
  onChange: (field: Field, value: string) => void
}

export function SubscriptionDnsFields({ values, errors, onChange }: Props) {
  const { t } = useTranslation()
  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2">
        {(['fetchDns', 'nodeDns'] as const).map((field) => (
          <Input
            key={field}
            label={t(field)}
            placeholder={field === 'fetchDns' ? 'https://dns.example/dns-query' : 'tls://dns.example:853'}
            value={values?.[field] ?? ''}
            onChange={(event) => onChange(field, event.target.value)}
            autoComplete="off"
            spellCheck={false}
            error={errors?.[field] ? t('subscriptionDnsInvalid') : undefined}
          />
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{t('subscriptionDnsHelp')}</p>
    </div>
  )
}

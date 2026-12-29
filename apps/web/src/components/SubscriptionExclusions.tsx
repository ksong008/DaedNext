import { useTranslation } from 'react-i18next'
import { Input } from './ui/input'

export function SubscriptionExclusions({ value, onChange }: { value?: string; onChange: (value: string) => void }) {
  const { t } = useTranslation()
  return (
    <Input
      label={t('excludeKeywords')}
      placeholder={t('excludeKeywordsExample')}
      description={t('excludeKeywordsHint')}
      maxLength={512}
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

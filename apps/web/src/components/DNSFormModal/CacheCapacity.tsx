import { useTranslation } from 'react-i18next'
import { Input } from '~/components/ui/input'
import { selectStyle } from './ECSModeField'

const presets = [8192, 16384, 32768, 65536, 131072]

interface Props {
  value?: number
  custom?: string
  invalid: boolean
  onChange: (size?: number, custom?: string) => void
}

export function CacheCapacity({ value, custom, invalid, onChange }: Props) {
  const { t, i18n } = useTranslation()
  const number = (n: number) => n.toLocaleString(i18n.language)
  const isCustom = custom !== undefined || (!!value && !presets.includes(value))
  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0 space-y-1 text-sm font-medium">
          <span>{t('dnsConfig.cacheSize')}</span>
          <select
            className={selectStyle}
            aria-label={t('dnsConfig.cacheSize')}
            value={isCustom ? 'custom' : value || ''}
            onChange={(e) => {
              const option = e.target.value
              if (option === 'custom') onChange(value, value ? String(value) : '')
              else onChange(option ? Number(option) : undefined)
            }}
          >
            <option value="">{t('dnsConfig.cacheAuto')}</option>
            {presets.map((n) => (
              <option key={n} value={n}>
                {number(n)}
              </option>
            ))}
            <option value="custom">{t('dnsConfig.cacheCustom')}</option>
          </select>
        </label>
        {isCustom && (
          <Input
            label={t('dnsConfig.cacheCount')}
            inputMode="numeric"
            placeholder="256–262144"
            aria-invalid={invalid}
            value={custom ?? value ?? ''}
            onChange={(event) => onChange(Number(event.target.value), event.target.value)}
            error={invalid ? t('dnsConfig.cacheSizeInvalid') : undefined}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t('dnsConfig.cacheSizeHelp')}</p>
    </div>
  )
}

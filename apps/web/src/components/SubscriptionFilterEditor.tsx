import type { FilterDraft } from '~/apis/subscription_filters'
import { useTranslation } from 'react-i18next'
import { Input } from '~/components/ui/input'

export function SubscriptionFilterEditor({
  value,
  protocols,
  onChange,
}: {
  value: FilterDraft
  protocols: string[]
  onChange: (next: FilterDraft) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-2">
        <Input
          label={t('groupPicker.includeFilter')}
          value={value.include}
          onChange={(e) => onChange({ ...value, include: e.target.value })}
          placeholder="(?i)HK|香港"
        />
        <details open={value.exclude.length > 0 || undefined}>
          <summary className="cursor-pointer text-sm leading-none font-medium">
            {t('groupPicker.optionalExclude')}
          </summary>
          <Input
            aria-label={t('groupPicker.excludeFilter')}
            wrapperClassName="pt-2"
            value={value.exclude}
            onChange={(e) => onChange({ ...value, exclude: e.target.value })}
            placeholder="过期|到期|维护"
          />
        </details>
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-medium">{t('groupPicker.filterProtocols')}</legend>
        {[...new Set([...protocols, ...value.protocols])].sort().map((p) => {
          const selected = value.protocols.includes(p)
          return (
            <button
              type="button"
              key={p}
              aria-pressed={selected}
              className="rounded-md border px-3 py-1.5 text-xs font-medium hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() =>
                onChange({
                  ...value,
                  protocols: selected ? value.protocols.filter((x) => x !== p) : [...value.protocols, p],
                })
              }
            >
              {p.toUpperCase()}
            </button>
          )
        })}
      </fieldset>
      <details open={value.condition.length > 0 || undefined}>
        <summary className="cursor-pointer text-sm">{t('groupPicker.advancedFilter')}</summary>
        <p className="my-2 text-xs text-muted-foreground">{t('groupPicker.filterConditionHelp')}</p>
        <textarea
          aria-label={t('groupPicker.advancedFilter')}
          className="w-full rounded-md border bg-background p-2 font-mono text-xs"
          rows={5}
          placeholder='{"any":[{"protocol":"vless"},{"all":[{"nameRegex":"IEPL"},{"not":{"protocol":"ss"}}]}]}'
          value={value.condition}
          onChange={(e) => onChange({ ...value, condition: e.target.value })}
        />
      </details>
      <p className="text-xs text-muted-foreground">{t('groupPicker.subscriptionRegexHint')}</p>
    </div>
  )
}

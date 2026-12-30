import type { ECSMode, ECSReferences } from './ecs'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { modeIssue } from './ecs'
export const selectStyle = 'h-9 min-w-0 w-full rounded-md border bg-background px-2 text-sm'
export function Mode({
  references,
  enabled = true,
  label,
  value,
  inherit = false,
  onChange,
}: {
  references?: ECSReferences | null
  enabled?: boolean
  label: string
  value: ECSMode
  inherit?: boolean
  onChange: (mode: ECSMode) => void
}) {
  const { t } = useTranslation()
  const issue = modeIssue(value, enabled, references)
  return (
    <div className="grid gap-2 sm:grid-cols-2 sm:items-end">
      <label className="min-w-0 space-y-1 text-sm font-medium">
        <span className="block truncate" title={label}>
          {label}
        </span>
        <select
          aria-label={label}
          className={selectStyle}
          value={value.mode}
          onChange={(e) => onChange({ prefixes: '', mode: e.target.value as ECSMode['mode'] })}
        >
          {inherit && <option value="inherit">{t('dnsConfig.ecsInherit')}</option>}
          <option value="off">{t('dnsConfig.ecsOff')}</option>
          <option value="auto">{t('dnsConfig.ecsAuto')}</option>
          <option value="direct">{t('dnsConfig.ecsLocal')}</option>
          <option value="proxy_group">{t('dnsConfig.ecsGroup')}</option>
          <option value="node">{t('dnsConfig.ecsNode')}</option>
          <option value="manual">{t('dnsConfig.ecsManual')}</option>
        </select>
      </label>
      {(value.mode === 'node' || value.mode === 'proxy_group') && (
        <Input
          label={t(value.mode === 'node' ? 'dnsConfig.ecsNode' : 'dnsConfig.ecsGroup')}
          aria-invalid={!!issue}
          error={issue ? t(`dnsConfig.${issue}`) : undefined}
          value={value.prefixes}
          autoComplete="off"
          spellCheck={false}
          list={value.mode === 'node' ? 'dns-ecs-nodes' : 'dns-ecs-groups'}
          onChange={(e) => onChange({ ...value, prefixes: e.target.value })}
        />
      )}
      {value.mode === 'manual' && (
        <Input
          label={t('dnsConfig.ecsPrefixes')}
          aria-invalid={!!issue}
          error={issue ? t(`dnsConfig.${issue}`) : undefined}
          value={value.prefixes}
          autoComplete="off"
          spellCheck={false}
          placeholder="8.8.8.0/24 2606:4700::/56"
          onChange={(e) => onChange({ ...value, prefixes: e.target.value })}
        />
      )}
    </div>
  )
}

export interface InlineProps {
  enabled: boolean
  references?: ECSReferences | null
  onEnable: () => void
  onSettings: () => void
}

export function ECSOverride({
  enabled,
  references,
  onEnable,
  onSettings,
  label,
  value,
  allowed,
  onChange,
}: InlineProps & {
  label: string
  value?: ECSMode
  allowed: boolean
  onChange: (next: ECSMode) => void
}) {
  const { t } = useTranslation()
  const custom = value && value.mode !== 'inherit'
  if (!allowed && !custom) return null
  if (!allowed)
    return (
      <div
        className="flex flex-wrap items-center gap-1 text-sm text-destructive"
        data-dns-error=""
        tabIndex={-1}
        role="alert"
      >
        {t('dnsConfig.ecsInvalidTarget')}
        <Button type="button" variant="link" size="sm" onClick={() => onChange({ mode: 'inherit', prefixes: '' })}>
          {t('dnsConfig.ecsInherit')}
        </Button>
      </div>
    )
  if (!enabled && (!custom || !modeIssue(value, false)))
    return (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 px-1 text-xs text-muted-foreground"
        onClick={onEnable}
      >
        {t(custom ? 'dnsConfig.restoreECS' : 'dnsConfig.enableECS')}
      </Button>
    )
  return (
    <div className="min-w-0 space-y-1 border-t pt-2">
      <Mode
        inherit
        references={references}
        enabled={enabled}
        label={t('dnsConfig.override', { name: label })}
        value={value ?? { mode: 'inherit', prefixes: '' }}
        onChange={onChange}
      />
      {custom && !['manual', 'off'].includes(value.mode) && (
        <Button type="button" size="sm" variant="link" className="h-7 px-0 text-xs" onClick={onSettings}>
          {t('dnsConfig.probes')}
        </Button>
      )}
    </div>
  )
}

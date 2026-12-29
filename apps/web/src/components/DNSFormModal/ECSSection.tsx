import type { ECSMode, ECSSettings } from './ecs'
import type { DNSConfig } from './types'
import { useTranslation } from 'react-i18next'
import { Input } from '~/components/ui/input'
import { Switch } from '~/components/ui/switch'
import { defaultECS, ecsIssue } from './ecs'

const selectStyle = 'h-9 w-full rounded-md border bg-background px-2 text-sm'
function Mode({
  label,
  value,
  inherit = false,
  onChange,
}: {
  label: string
  value: ECSMode
  inherit?: boolean
  onChange: (mode: ECSMode) => void
}) {
  const { t } = useTranslation()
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
          onChange={(e) => onChange({ ...value, mode: e.target.value as ECSMode['mode'] })}
        >
          {inherit && <option value="inherit">{t('dnsConfig.ecsInherit')}</option>}
          <option value="off">{t('dnsConfig.ecsOff')}</option>
          <option value="auto">{t('dnsConfig.ecsAuto')}</option>
          <option value="manual">{t('dnsConfig.ecsManual')}</option>
        </select>
      </label>
      {value.mode === 'manual' && (
        <Input
          label={t('dnsConfig.ecsPrefixes')}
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
export function ECSSection({ config, onChange }: { config: DNSConfig; onChange: (config: DNSConfig) => void }) {
  const { t } = useTranslation()
  const ecs = config.ecs ?? defaultECS()
  const update = (value: Partial<ECSSettings>) => onChange({ ...config, ecs: { ...ecs, ...value } })
  const issue = ecsIssue(config)
  const modes = [ecs.default, ...config.upstreams.map((u) => u.ecs)]
  const automatic =
    modes.some((m) => m?.mode === 'auto') || ecs.direct_probe || ecs.proxy_probe || issue === 'ecsInvalidRange'
  return (
    <section className="space-y-4 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{t('dnsConfig.ecsTitle')}</h3>
          <p className="text-sm text-muted-foreground">{t('dnsConfig.ecsIntro')}</p>
        </div>
        <Switch
          aria-label={t('dnsConfig.ecsTitle')}
          checked={ecs.enabled}
          onCheckedChange={(enabled) => update({ enabled })}
        />
      </div>
      {(ecs.enabled || issue) && (
        <>
          <label className="block space-y-1 text-sm font-medium">
            {t('dnsConfig.ecsClient')}
            <select
              className={selectStyle}
              value={ecs.client}
              onChange={(e) => update({ client: e.target.value as ECSSettings['client'] })}
            >
              <option value="keep">{t('dnsConfig.ecsKeep')}</option>
              <option value="strip">{t('dnsConfig.ecsStrip')}</option>
            </select>
          </label>
          {ecs.client === 'strip' && <p className="text-sm text-muted-foreground">{t('dnsConfig.ecsStripHelp')}</p>}
          <Mode
            label={t('dnsConfig.ecsDefault')}
            value={ecs.default}
            onChange={(value) => update({ default: value })}
          />
          {config.upstreams.map((u) => (
            <Mode
              key={u.id}
              inherit
              label={u.name || t('dnsConfig.upstreamNamePlaceholder')}
              value={u.ecs ?? { mode: 'inherit', prefixes: '' }}
              onChange={(value) =>
                onChange({
                  ...config,
                  upstreams: config.upstreams.map((other) => (other.id === u.id ? { ...other, ecs: value } : other)),
                })
              }
            />
          ))}
          {modes.some((m) => m?.mode === 'manual') && (
            <p className="text-sm text-muted-foreground">{t('dnsConfig.ecsManualHelp')}</p>
          )}
          {automatic && (
            <div className="space-y-3 border-t pt-3">
              <p className="text-sm text-muted-foreground">{t('dnsConfig.ecsAutoHelp')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {(['direct_probe', 'proxy_probe'] as const).map((key) => (
                  <Input
                    key={key}
                    label={t(key === 'direct_probe' ? 'dnsConfig.ecsDirect' : 'dnsConfig.ecsProxy')}
                    placeholder="https://echo.example/ip"
                    autoComplete="off"
                    spellCheck={false}
                    value={ecs[key]}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3">
                {(['ipv4', 'ipv6', 'refresh'] as const).map((key) => (
                  <Input
                    key={key}
                    label={t(`dnsConfig.ecs_${key}`)}
                    inputMode="numeric"
                    value={ecs[key]}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                ))}
              </div>
            </div>
          )}
          {issue && (
            <p role="alert" className="text-sm text-destructive">
              {t(`dnsConfig.${issue}`)}
            </p>
          )}
        </>
      )}
    </section>
  )
}

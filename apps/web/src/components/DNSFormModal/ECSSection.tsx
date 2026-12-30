import type { ECSMode, ECSReferences, ECSSettings } from './ecs'
import type { DNSConfig } from './types'
import { useTranslation } from 'react-i18next'
import { Input } from '~/components/ui/input'
import { Switch } from '~/components/ui/switch'
import { defaultECS, ecsIssue, endpoint, inRange } from './ecs'
import { Mode, selectStyle } from './ECSModeField'

export function ECSSection({
  config,
  onChange,
  references,
}: {
  references?: ECSReferences | null
  config: DNSConfig
  onChange: (config: DNSConfig, selection?: ECSMode) => void
}) {
  const { t } = useTranslation()
  const ecs = config.ecs ?? defaultECS()
  const update = (value: Partial<ECSSettings>) => onChange({ ...config, ecs: { ...ecs, ...value } }, value.default)
  const issue = ecsIssue(config)
  const modes = [ecs.default, ...[...config.upstreams, ...config.requestRules].map((u) => u.ecs)]
  const auto = modes.some((m) => m?.mode === 'auto')
  const proxy = modes.some((m) => m?.mode === 'node' || m?.mode === 'proxy_group')
  const direct = modes.some((m) => m?.mode === 'direct')
  const automatic =
    auto ||
    proxy ||
    direct ||
    ecs.direct_probe ||
    ecs.proxy_probe ||
    issue === 'ecsInvalidRange' ||
    issue === 'ecsInvalidSource'
  const fields = (
    proxy ? (['proxy_probe', 'direct_probe'] as const) : (['direct_probe', 'proxy_probe'] as const)
  ).filter((key) => !!ecs[key] || auto || (key === 'direct_probe' ? direct : proxy))
  return (
    <section data-dns-ecs="" className="space-y-4 rounded-lg border p-4">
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
            references={references}
            enabled={ecs.enabled}
            label={t('dnsConfig.ecsDefault')}
            value={ecs.default}
            onChange={(value) => update({ default: value })}
          />
          {modes.some((m) => m?.mode === 'manual') && (
            <p className="text-sm text-muted-foreground">{t('dnsConfig.ecsManualHelp')}</p>
          )}
          {automatic && (
            <div className="space-y-3 border-t pt-3">
              <p className="text-sm text-muted-foreground">{t('dnsConfig.ecsAutoHelp')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {fields.map((key) => (
                  <Input
                    key={key}
                    label={t(key === 'direct_probe' ? 'dnsConfig.ecsDirect' : 'dnsConfig.ecsProxy')}
                    description={key === 'proxy_probe' ? t('dnsConfig.probePath') : undefined}
                    data-probe={key}
                    placeholder="https://echo.example/ip"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={
                      ecs[key]
                        ? !endpoint(ecs[key])
                        : (key === 'proxy_probe' ? proxy : direct) || issue === 'ecsMissingSource'
                    }
                    value={ecs[key]}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                ))}
              </div>
              <div className="grid grid-cols-3 items-end gap-3">
                {(['ipv4', 'ipv6', 'refresh'] as const).map((key) => (
                  <Input
                    key={key}
                    label={t(`dnsConfig.ecs_${key}`)}
                    inputMode="numeric"
                    aria-invalid={
                      !inRange(
                        ecs[key],
                        key === 'refresh' ? 60 : 1,
                        key === 'refresh' ? 3600 : key === 'ipv4' ? 24 : 56,
                      )
                    }
                    value={ecs[key]}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                ))}
              </div>
            </div>
          )}
          {issue && (
            <p role="alert" tabIndex={-1} data-dns-error="" className="text-sm text-destructive">
              {t(`dnsConfig.${issue}`)}
            </p>
          )}
        </>
      )}
    </section>
  )
}

import type { ECSMode } from './ecs'
import type { InlineProps } from './ECSModeField'
import type { Targets } from './RuleTarget'
import type { RoutingRule } from './types'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { ECSOverride } from './ECSModeField'
import { RuleTarget } from './RuleTarget'

interface Props extends Targets {
  rules: RoutingRule[]
  ecs?: InlineProps
  onChange: (rules: RoutingRule[], selection?: ECSMode) => void
}

const requestSuggestions = ['qtype(A)', 'qtype(AAAA)', 'qtype(a,aaaa)', 'qname(geosite:youtube)']
const responseSuggestions = ['upstream(asis)', 'ip(geoip:private)', 'ip(geoip:cn)', "ip(0.0.0.0/0,'::/0')"]

export function RoutingList({ rules, ecs, onChange, ...targets }: Props) {
  const { t } = useTranslation()
  const { type, upstreams, resolvers } = targets
  const request = type === 'request'
  const matcherId = useId()
  const names = new Set([...upstreams.map((u) => u.name), ...resolvers].filter(Boolean))
  const suggestions = request
    ? requestSuggestions
    : [...requestSuggestions, ...responseSuggestions, ...Array.from(names, (name) => `upstream(${name})`)]
  const special = rules.filter((r) => r.matcher !== 'fallback')
  const defaults = rules.filter((r) => r.matcher === 'fallback')
  const defaultLabel = t(request ? 'dnsConfig.requestDefault' : 'dnsConfig.responseDefault')
  const implicit = request ? 'asis' : 'accept'

  function add(matcher: string, target = '') {
    const next = [...rules]
    const index = rules.findIndex((r) => r.matcher === 'fallback')
    next.splice(index < 0 ? next.length : index, 0, { id: newRuleId(), matcher, target })
    onChange(next)
  }
  function update(rule: RoutingRule, patch: Partial<RoutingRule>) {
    onChange(
      rules.map((r) => (r.id === rule.id ? { ...r, ...patch } : r)),
      patch.ecs,
    )
  }
  function move(rule: RoutingRule, index: number) {
    const next = [...rules]
    const from = next.indexOf(rule)
    const to = next.indexOf(special[index])
    if (to < 0) return
    next[from] = special[index]
    next[to] = rule
    onChange(next)
  }

  function row(rule: RoutingRule | undefined, index: number, fallback: boolean) {
    const title = fallback ? defaultLabel : `${t('dnsConfig.targetPlaceholder')} ${index + 1}`
    const name = rule?.target.trim() ?? ''
    const invalid =
      !!rule &&
      (!name ||
        (request &&
          rule.ecs &&
          rule.ecs.mode !== 'inherit' &&
          (!names.has(name) || name === 'asis' || name === 'reject')))
    const label = fallback ? defaultLabel : `${t('dnsConfig.ecsRule')} ${index + 1}`
    return (
      <div
        key={fallback ? `default-${index}` : rule?.id}
        className={fallback ? 'space-y-2 rounded-lg bg-muted/50 p-3' : 'min-w-0 space-y-2 rounded-lg border p-3'}
        data-dns-row={fallback ? 'fallback' : type}
      >
        <div className="flex min-w-0 items-center gap-2">
          <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] sm:items-center">
            {fallback || !rule ? (
              <span className="text-sm font-medium">{defaultLabel}</span>
            ) : (
              <Input
                placeholder={t('dnsConfig.matcherPlaceholder')}
                aria-label={`${t('dnsConfig.matcherPlaceholder')} ${index + 1}`}
                list={matcherId}
                value={rule.matcher}
                aria-invalid={!rule.matcher.trim()}
                onChange={(e) => update(rule, { matcher: e.target.value })}
              />
            )}
            <RuleTarget
              {...targets}
              label={title}
              value={rule?.target ?? ''}
              invalid={!!invalid}
              placeholder={fallback && !rule ? t('dnsConfig.implicit', { action: implicit }) : undefined}
              onChange={(target) => (rule ? update(rule, { target }) : add('fallback', target))}
            />
          </div>
          {rule && (
            <div className="flex shrink-0 flex-col sm:flex-row">
              {!fallback && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('dnsConfig.moveUp')}
                    disabled={index === 0}
                    onClick={() => move(rule, index - 1)}
                  >
                    <ChevronDown className="rotate-180" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('dnsConfig.moveDown')}
                    disabled={index === special.length - 1}
                    onClick={() => move(rule, index + 1)}
                  >
                    <ChevronDown />
                  </Button>
                </>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-destructive"
                aria-label={fallback ? t('dnsConfig.resetDefault') : t('dnsConfig.deleteRule')}
                onClick={() => onChange(rules.filter((r) => r.id !== rule.id))}
              >
                <Trash2 />
              </Button>
            </div>
          )}
        </div>
        {fallback && (
          <p className="text-xs text-muted-foreground">
            {t(request ? 'dnsConfig.requestHelp' : 'dnsConfig.responseHelp')}
          </p>
        )}
        {rule && request && ecs && (
          <ECSOverride
            {...ecs}
            label={label}
            value={rule.ecs}
            allowed={names.has(name) && name !== 'asis' && name !== 'reject'}
            onChange={(value) => update(rule, { ecs: value })}
          />
        )}
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-2">
      <datalist id={matcherId}>
        {suggestions.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      {row(defaults[0], 0, true)}
      {defaults.slice(1).map((r, i) => row(r, i + 1, true))}
      {special.map((r, i) => row(r, i, false))}
      <Button type="button" variant="outline" size="sm" onClick={() => add('')}>
        <Plus />
        {t('dnsConfig.addRule')}
      </Button>
    </div>
  )
}

function newRuleId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2)
}

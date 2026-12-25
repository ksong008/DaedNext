import type { RoutingRule, Upstream } from './types'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'

interface Props {
  type: 'request' | 'response'
  rules: RoutingRule[]
  upstreams: Upstream[]
  resolvers: string[]
  onChange: (rules: RoutingRule[]) => void
}

const REQUEST_MATCHER_SUGGESTIONS = ['qtype(A)', 'qtype(AAAA)', 'qtype(a,aaaa)']

const RESPONSE_MATCHER_SUGGESTIONS = [
  ...REQUEST_MATCHER_SUGGESTIONS,
  'upstream(asis)',
  'ip(geoip:private)',
  'ip(geoip:cn)',
  "ip(0.0.0.0/0,'::/0')",
]

export function RoutingList({ type, rules, upstreams, resolvers, onChange }: Props) {
  const { t } = useTranslation()
  const matcherSuggestions = type === 'request' ? REQUEST_MATCHER_SUGGESTIONS : RESPONSE_MATCHER_SUGGESTIONS

  const matcherId = useId()
  const servers = [...new Set(upstreams.map((u) => u.name).filter(Boolean))]
  const groups = [...new Set(resolvers)].filter((name) => !servers.includes(name))
  const actions = type === 'request' ? ['asis', 'reject'] : ['accept', 'reject']
  const choices = [
    { label: t('dnsConfig.resolvers'), names: groups.filter((name) => !actions.includes(name)) },
    { label: t('dnsConfig.upstreams'), names: servers.filter((name) => !actions.includes(name)) },
    { label: t('dnsConfig.ruleActions'), names: actions },
  ].filter(({ names }) => names.length)

  const handleAdd = () => {
    const next = [...rules]
    const fallback = rules.findIndex((r) => r.matcher === 'fallback')
    next.splice(fallback === -1 ? rules.length : fallback, 0, {
      id: Date.now().toString() + Math.random(),
      matcher: '',
      target: '',
    })
    onChange(next)
  }

  const handleAddFallback = () => {
    if (rules.some((r) => r.matcher === 'fallback')) return
    onChange([
      ...rules,
      {
        id: Date.now().toString() + Math.random(),
        matcher: 'fallback',
        target: '',
      },
    ])
  }

  const handleRemove = (id: string) => {
    onChange(rules.filter((r) => r.id !== id))
  }

  const handleChange = (id: string, field: 'matcher' | 'target', value: string) => {
    onChange(
      rules.map((r) => {
        if (r.id === id) {
          return { ...r, [field]: value }
        }
        return r
      }),
    )
  }

  const hasFallback = rules.some((r) => r.matcher === 'fallback')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>{type === 'request' ? t('dnsConfig.requestRules') : t('dnsConfig.responseRules')}</Label>
        <div className="flex flex-wrap gap-2">
          {!hasFallback && (
            <Button variant="outline" size="sm" onClick={handleAddFallback}>
              <Plus className="mr-2 h-4 w-4" /> {t('dnsConfig.addFallback')}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleAdd}>
            <Plus className="mr-2 h-4 w-4" /> {t('dnsConfig.addRule')}
          </Button>
        </div>
      </div>

      <datalist id={matcherId}>
        {matcherSuggestions.map((value) => (
          <option key={value} value={value} />
        ))}
        {type === 'response' &&
          [...groups, ...servers].map((name) => <option key={name} value={`upstream(${name})`} />)}
      </datalist>
      <div className="space-y-2">
        {rules.map((rule) => (
          <div
            key={rule.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1.4fr)_auto_minmax(0,1fr)_auto]"
          >
            <div className="min-w-0">
              <Input
                placeholder={rule.matcher === 'fallback' ? 'fallback' : t('dnsConfig.matcherPlaceholder')}
                value={rule.matcher === 'fallback' ? 'Fallback' : rule.matcher}
                onChange={(e) => handleChange(rule.id, 'matcher', e.target.value)}
                disabled={rule.matcher === 'fallback'}
                className={rule.matcher === 'fallback' ? 'font-bold text-primary' : ''}
                list={rule.matcher === 'fallback' ? undefined : matcherId}
              />
            </div>
            <div className="hidden text-muted-foreground sm:block">→</div>
            <div className="relative col-start-1 row-start-2 min-w-0 sm:col-start-auto sm:row-auto">
              <Input
                placeholder={t('dnsConfig.targetPlaceholder')}
                className="pr-9"
                value={rule.target}
                onChange={(e) => handleChange(rule.id, 'target', e.target.value)}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute right-0.5 top-0.5"
                    aria-label={t('dnsConfig.chooseTarget')}
                  >
                    <ChevronDown />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44 max-w-xs">
                  {choices.map(({ label, names }, index) => (
                    <div key={label}>
                      {index > 0 && <DropdownMenuSeparator />}
                      <DropdownMenuLabel className="text-muted-foreground">{label}</DropdownMenuLabel>
                      {names.map((name) => (
                        <DropdownMenuItem key={name} onSelect={() => handleChange(rule.id, 'target', name)}>
                          <span className="truncate">{name}</span>
                        </DropdownMenuItem>
                      ))}
                    </div>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('dnsConfig.deleteRule')}
              className="col-start-2 row-span-2 row-start-1 text-destructive hover:text-destructive sm:col-start-4 sm:row-span-1"
              onClick={() => handleRemove(rule.id)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        {rules.length === 0 && (
          <div className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-md">
            {t('dnsConfig.noRules')}
          </div>
        )}
      </div>
    </div>
  )
}

import type { Upstream } from './types'
import { ChevronDown } from 'lucide-react'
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

export interface Targets {
  type: 'request' | 'response'
  upstreams: Upstream[]
  resolvers: string[]
}

export function RuleTarget({
  type,
  upstreams,
  resolvers,
  label,
  value,
  placeholder,
  onChange,
  invalid,
}: Targets & {
  label: string
  value: string
  placeholder?: string
  onChange: (target: string) => void
  invalid?: boolean
}) {
  const { t } = useTranslation()
  const servers = [...new Set(upstreams.map((u) => u.name).filter(Boolean))]
  const groups = [...new Set(resolvers)].filter((name) => !servers.includes(name))
  const actions = type === 'request' ? ['asis', 'reject'] : ['accept', 'reject']
  const choices = [
    { label: t('dnsConfig.resolvers'), names: groups.filter((name) => !actions.includes(name)) },
    { label: t('dnsConfig.upstreams'), names: servers.filter((name) => !actions.includes(name)) },
    { label: t('dnsConfig.ruleActions'), names: actions },
  ].filter(({ names }) => names.length)
  return (
    <div className="relative min-w-0">
      <Input
        aria-label={label}
        aria-invalid={invalid}
        placeholder={placeholder ?? t('dnsConfig.targetPlaceholder')}
        className="pr-9"
        value={value}
        onChange={(e) => onChange(e.target.value)}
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
                <DropdownMenuItem key={name} onSelect={() => onChange(name)}>
                  <span className="truncate">{name}</span>
                </DropdownMenuItem>
              ))}
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

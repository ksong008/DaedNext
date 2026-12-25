import type { DNSConfig, ResolverGroup, ResolverStrategy } from './types'
import { ArrowLeft, ArrowRight, Plus, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { SelectContent, SelectItem, SelectRoot, SelectTrigger, SelectValue } from '~/components/ui/select'
import { resolverInUse, resolverIssue } from './resolvers'

interface Props {
  config: DNSConfig
  onChange: (groups: ResolverGroup[]) => void
}

const strategies = ['parallel', 'staggered', 'ordered'] as const

export function ResolverList({ config, onChange }: Props) {
  const { t } = useTranslation()
  const groups = config.resolvers
  const upstreams = [...new Set(config.upstreams.map((u) => u.name).filter(Boolean))]
  const add = () =>
    onChange([
      ...groups,
      {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2),
        name: '',
        strategy: 'parallel',
        members: [],
      },
    ])

  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>{t('dnsConfig.resolvers')}</Label>
        <Button type="button" variant="outline" size="sm" onClick={add}>
          <Plus />
          {t('dnsConfig.addResolver')}
        </Button>
      </div>
      {!groups.length && <p className="text-sm text-muted-foreground">{t('dnsConfig.resolverHelp')}</p>}
      {groups.map((group) => {
        const { id, name, strategy, members } = group
        const issue = resolverIssue(config, group)
        const inUse = resolverInUse(config, group)
        const update = (change: Partial<ResolverGroup>) =>
          onChange(groups.map((item) => (item.id === id ? { ...item, ...change } : item)))
        const move = (index: number, offset: number) => {
          const next = [...members]
          next.splice(index + offset, 0, ...next.splice(index, 1))
          update({ members: next })
        }
        const nameError = issue === 'resolverInvalidName' || issue === 'resolverDuplicateName'
        return (
          <fieldset
            key={id}
            className="min-w-0 space-y-3 rounded-lg border p-3"
            aria-label={name || t('dnsConfig.resolverName')}
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <Input
                label={t('dnsConfig.resolverName')}
                value={name}
                placeholder="domestic"
                aria-invalid={nameError}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => update({ name: event.target.value })}
              />
              <div className="col-span-2 row-start-2 space-y-2 sm:col-span-1 sm:row-auto">
                <Label htmlFor={id}>{t('dnsConfig.resolverStrategy')}</Label>
                <SelectRoot value={strategy} onValueChange={(value) => update({ strategy: value as ResolverStrategy })}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {strategies.map((key) => (
                      <SelectItem key={key} value={key}>
                        {t(`dnsConfig.strategy.${key}`)} · {key}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </SelectRoot>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="col-start-2 row-start-1 text-destructive sm:col-start-3"
                aria-label={t('dnsConfig.deleteResolver', { name })}
                disabled={inUse}
                onClick={() => onChange(groups.filter((item) => item.id !== id))}
              >
                <Trash2 />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t(`dnsConfig.strategyHint.${strategy}`)}</p>
            <div className="space-y-2">
              <Label>
                {t('dnsConfig.members')} · {members.length}
              </Label>
              <div className="flex flex-wrap items-center gap-1.5">
                {members.map((member, index) => (
                  <div
                    key={`${member}-${index}`}
                    className="inline-flex max-w-full items-center gap-0.5 rounded-md border border-primary/30 bg-primary/10 pl-2 text-sm text-foreground"
                  >
                    {strategy !== 'parallel' && <span className="mr-1 text-xs tabular-nums">{index + 1}.</span>}
                    <span className="truncate" title={member}>
                      {member || '?'}
                    </span>
                    {strategy !== 'parallel' && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={index === 0}
                          aria-label={t('dnsConfig.moveEarlier', { name: member })}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowLeft />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={index === members.length - 1}
                          aria-label={t('dnsConfig.moveLater', { name: member })}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowRight />
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('dnsConfig.removeMember', { name: member })}
                      onClick={() => update({ members: members.filter((_, i) => i !== index) })}
                    >
                      <X />
                    </Button>
                  </div>
                ))}
                {upstreams
                  .filter((item) => !members.includes(item))
                  .map((item) => (
                    <Button
                      type="button"
                      key={item}
                      size="sm"
                      variant="outline"
                      className="max-w-full border-dashed"
                      aria-label={t('dnsConfig.addMember', { name: item })}
                      onClick={() => update({ members: [...members, item] })}
                    >
                      <Plus />
                      <span className="truncate">{item}</span>
                    </Button>
                  ))}
              </div>
            </div>
            {issue && (
              <p className="text-sm text-destructive" role="alert">
                {t(`dnsConfig.${issue}`)}
              </p>
            )}
            {inUse && <p className="text-xs text-muted-foreground">{t('dnsConfig.resolverInUse')}</p>}
          </fieldset>
        )
      })}
    </section>
  )
}

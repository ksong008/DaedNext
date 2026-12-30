import type { ReactNode } from 'react'
import type { Condition, Kind, Match, Rule } from './conditions'
import type { Row } from './document'
import type { RoutingSimpleMode } from './templates'
import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Dialog, DialogContent, DialogTitle } from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import {
  compatibleKinds,
  conditionOf,
  kindNames,
  kinds,
  literal,
  matchesOf,
  validCondition,
  validMatch,
} from './conditions'
import { actions, destination, isAction, writeRule } from './document'
import { buildRoutingTemplate, detectSimpleMode, modes } from './templates'

function Choice({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      <select
        className="h-9 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm font-normal focus-visible:ring-2 focus-visible:ring-ring"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {children}
      </select>
    </label>
  )
}

function Editor({
  title,
  children,
  preview,
  onApply,
  onCancel,
  confirm,
}: {
  title: string
  children: ReactNode
  preview: string
  onApply: () => void
  onCancel: () => void
  confirm: string
}) {
  const { t } = useTranslation()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <DialogContent className="sm:max-w-2xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
        <DialogTitle className="pr-6">{title}</DialogTitle>
        {children}
        {preview && (
          <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted p-3 text-xs">
            {preview}
          </pre>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            {t('actions.cancel')}
          </Button>
          <Button disabled={!preview} onClick={onApply}>
            {confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

interface RuleDialogProps {
  row?: Row
  fallback: boolean
  groups: string[]
  proxy: string
  onApply: (rule: Rule) => void
  onCancel: () => void
}
const macSeparator = /[\n,]/
const blank: Condition = { kind: 'geosite', value: '', not: false }

function MatchFields({ condition, onChange }: { condition: Condition; onChange: (c: Condition) => void }) {
  const { t } = useTranslation()
  const matches = matchesOf(condition)
  const mixed = matches.length > 1
  const choices = compatibleKinds(condition.kind)
  const nextKind =
    kinds[condition.kind][0] === 'domain'
      ? condition.kind === 'keyword'
        ? 'suffix'
        : 'keyword'
      : choices.find((kind) => kind !== matches.at(-1)?.kind)
  const replace = (next: Match[]) => onChange(conditionOf(next, condition.not))
  const edit = (index: number, patch: Partial<Match>) =>
    replace(matches.map((m, i) => (i === index ? { ...m, ...patch } : m)))
  return (
    <>
      {matches.map((m, index) => (
        <div key={index} className="min-w-0 space-y-2">
          {index > 0 && <span className="block text-xs font-medium text-muted-foreground">{t('routeEditor.or')}</span>}
          <div className="flex items-start gap-1">
            <div className="grid flex-1 min-w-0 items-start gap-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
              <Choice
                label={t('routeEditor.kind')}
                value={m.kind}
                onChange={(key) => edit(index, { kind: key as Kind })}
              >
                {(mixed ? choices : kindNames).map((k) => (
                  <option key={k} value={k}>
                    {t(`routeEditor.types.${k}`)}
                  </option>
                ))}
              </Choice>
              <Input
                label={t('routeEditor.value')}
                value={m.value}
                placeholder={kinds[m.kind][2]}
                onChange={(e) => edit(index, { value: e.target.value })}
                wrapperClassName="min-w-0"
                error={m.value && !validMatch(m) ? t('routeEditor.invalid', { example: kinds[m.kind][2] }) : undefined}
              />
            </div>
            {mixed && (
              <Button
                className="mt-6"
                variant="ghost"
                size="icon-sm"
                aria-label={t('routeEditor.removeAlternative')}
                onClick={() => replace(matches.filter((_, i) => i !== index))}
              >
                <X />
              </Button>
            )}
          </div>
        </div>
      ))}
      {matches.some((m) => m.kind === 'geosite' && m.value.includes('@!')) && (
        <p className="text-xs text-muted-foreground">{t('routeEditor.geoTag')}</p>
      )}
      {nextKind && (
        <Button size="sm" variant="outline" onClick={() => replace([...matches, { kind: nextKind, value: '' }])}>
          <Plus />
          {t('routeEditor.addAlternative')}
        </Button>
      )}
    </>
  )
}

export function RuleDialog({ row, fallback, groups, proxy, onCancel, onApply }: RuleDialogProps) {
  const { t } = useTranslation()
  const [conditions, setConditions] = useState(row?.rule?.conditions ?? (fallback ? [] : [blank]))
  const initial = destination(row?.rule?.target ?? (fallback ? 'direct' : proxy), fallback)
  const [name, setName] = useState(initial.name)
  const [must, setMust] = useState(initial.must)
  const reserved = !fallback && (name === 'must_rules' || name === 'rules')
  const target = must && !reserved ? `must_${name}` : name
  const rule = { conditions, target }
  const options = [...new Set([...actions, ...groups, proxy, initial.name])].filter(
    (option) => !option.startsWith('must_') || option === initial.name,
  )
  const update = (index: number, patch: Partial<Condition>) =>
    setConditions(conditions.map((c, i) => (i === index ? { ...c, ...patch } : c)))
  const valid = conditions.every(validCondition)
  const title = fallback ? t('routeEditor.fallback') : row ? t('routeEditor.edit') : t('routeEditor.add')
  return (
    <Editor
      title={title}
      preview={valid ? writeRule(rule, row) : ''}
      onCancel={onCancel}
      onApply={() => onApply(rule)}
      confirm={t('routeEditor.apply')}
    >
      {!fallback && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t('routeEditor.logic')}</p>
          {conditions.map((c, i) => (
            <div key={i} className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {t('routeEditor.condition', { n: i + 1 })}
                </span>
                <label className="ml-auto flex items-center gap-1 text-sm">
                  <input type="checkbox" checked={c.not} onChange={(e) => update(i, { not: e.target.checked })} />
                  {t('routeEditor.not')}
                </label>
                {conditions.length > 1 && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('routeEditor.removeCondition')}
                    onClick={() => setConditions(conditions.filter((_, j) => i !== j))}
                  >
                    <X />
                  </Button>
                )}
              </div>
              <MatchFields
                condition={c}
                onChange={(next) => setConditions(conditions.map((old, j) => (i === j ? next : old)))}
              />
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setConditions([...conditions, blank])}>
            <Plus />
            {t('routeEditor.addCondition')}
          </Button>
        </div>
      )}
      <div className="grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Choice label={t('routeEditor.target')} value={name} onChange={setName}>
          {options.map((name) => (
            <option value={name} key={name}>
              {isAction(name) ? t(`routeEditor.actions.${name}`) : name}
            </option>
          ))}
        </Choice>
        <div className="sm:pb-2">
          <Checkbox
            label={t('routeEditor.must')}
            checked={must && !reserved}
            disabled={reserved}
            onCheckedChange={(value) => setMust(value === true)}
          />
        </div>
      </div>
      {row?.disabled && <p className="text-sm text-muted-foreground">{t('routeEditor.inactive')}</p>}
    </Editor>
  )
}

export function Presets({
  text,
  proxy,
  onApply,
  onCancel,
}: {
  text: string
  proxy: string
  onApply: (text: string) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const initial = detectSimpleMode(text, proxy)
  const [mode, setMode] = useState<RoutingSimpleMode>(initial?.mode ?? 'gfw')
  const [macs, setMacs] = useState(initial?.macList.join('\n') ?? '')
  const [action, setAction] = useState(initial?.mode === 'macOnly' ? 'proxy' : (initial?.macAction ?? 'proxy'))
  const addresses = macs
    .split(macSeparator)
    .map((v) => v.trim())
    .filter(Boolean)
  const valid = !addresses.length || validCondition({ kind: 'mac', not: false, value: addresses.join(',') })
  const preview =
    valid && (mode !== 'macOnly' || (addresses.length > 0 && action === 'proxy'))
      ? buildRoutingTemplate(mode, literal(proxy), addresses, action)
      : ''
  return (
    <Editor
      title={t('routeEditor.presets')}
      onCancel={onCancel}
      onApply={() => onApply(preview)}
      preview={preview}
      confirm={text.trim() ? t('routeEditor.replace') : t('routeEditor.apply')}
    >
      <Choice
        label={t('routingSimple.label')}
        value={mode}
        onChange={(v) => {
          setMode(v as RoutingSimpleMode)
          if (v === 'macOnly') setAction('proxy')
        }}
      >
        {modes.map((m) => (
          <option key={m} value={m}>
            {t(`routingSimple.${m}`)}
          </option>
        ))}
      </Choice>
      <p className="text-sm text-muted-foreground">{t(`routingSimple.${mode}Desc`, { group: proxy })}</p>
      <label className="grid gap-1 text-sm">
        {t('routingSimple.macList')}
        <Textarea value={macs} placeholder={kinds.mac[2]} onChange={(e) => setMacs(e.target.value)} />
        <span className="text-xs text-muted-foreground">{t('routingSimple.macListDesc')}</span>
      </label>
      {!valid && (
        <p role="alert" className="text-sm text-destructive">
          {t('routingSimple.macInvalid')}
        </p>
      )}
      {mode === 'macOnly' && !addresses.length && (
        <p className="text-sm text-destructive">{t('routeEditor.needMac')}</p>
      )}
      {addresses.length > 0 && mode !== 'macOnly' && (
        <Choice
          label={t('routingSimple.macAction')}
          value={action}
          onChange={(v) => setAction(v === 'proxy' ? 'proxy' : 'direct')}
        >
          <option value="proxy">{t('routingSimple.macActionProxy')}</option>
          <option value="direct">{t('routingSimple.macActionDirect')}</option>
        </Choice>
      )}
      {text.trim() && <p className="text-sm text-destructive">{t('routeEditor.replaceWarning')}</p>}
    </Editor>
  )
}

import type { ReactNode } from 'react'
import type { Change, Row } from './document'
import { ArrowDown, ArrowRight, ArrowUp, Copy, GripVertical, Layers, LockKeyhole, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import { Switch } from '~/components/ui/switch'
import { cn } from '~/lib/utils'
import { matchesOf } from './conditions'
import { actions, changeDocument, conflicts, destination, isAction, parseDocument } from './document'
import { Presets, RuleDialog } from './RuleDialog'

interface Props {
  text: string
  proxy: string
  groups: string[]
  onChange: (text: string) => void
}
type Panel = 'preset' | 'add' | 'fallback' | Row
function Tool({
  label,
  children,
  onClick,
  disabled,
}: {
  label: string
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button variant="ghost" size="icon-sm" title={label} aria-label={label} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  )
}

export function Rules({ text, proxy, groups, onChange }: Props) {
  const { t } = useTranslation()
  const [panel, setPanel] = useState<Panel>()
  const [drag, setDrag] = useState<Row>()
  const [hover, setHover] = useState<Row>()
  const rows = useMemo(() => parseDocument(text), [text])
  const conflictsByLine = useMemo(() => conflicts(rows), [rows])
  const targets = useMemo(() => new Set([...groups, ...actions]), [groups])
  const movable = rows.filter((r) => r.block !== undefined)
  const hasFallback = rows.some((r) => r.fallback)
  const unsafeEnd = !hasFallback && rows.at(-1)?.unfinished
  const locked = rows.some((r) => r.note === undefined && !r.rule)
  function commit(value: string) {
    onChange(value)
    setPanel(undefined)
  }
  function update(change: Change) {
    commit(changeDocument(rows, change))
  }
  function stop() {
    setDrag(undefined)
    setHover(undefined)
  }
  let position = 0
  return (
    <>
      <div className="flex flex-wrap gap-2 items-center">
        <Button size="sm" disabled={unsafeEnd} onClick={() => setPanel('add')}>
          <Plus />
          {t('routeEditor.add')}
        </Button>
        {!hasFallback && (
          <Button size="sm" variant="outline" disabled={unsafeEnd} onClick={() => setPanel('fallback')}>
            {t('routeEditor.addFallback')}
          </Button>
        )}
        <Button size="sm" variant="outline" className="sm:ml-auto" onClick={() => setPanel('preset')}>
          <Layers />
          {t('routeEditor.presets')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {t('routeEditor.order')} {unsafeEnd ? t('routeEditor.unfinished') : locked && t('routeEditor.lockedHint')}
      </p>
      <div className="flex-1 min-h-0 space-y-2 overflow-y-auto pr-1" data-testid="route-list">
        {rows.map((row) => {
          const { line, rule } = row
          if (row.note !== undefined)
            return row.note ? (
              <pre className="break-all whitespace-pre-wrap text-xs text-muted-foreground" key={line}>
                {row.raw}
              </pre>
            ) : null
          if (!rule)
            return (
              <div key={line} className="rounded-lg bg-muted p-3 space-y-1">
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <LockKeyhole className="size-3" />
                  {t('routeEditor.locked', { line })}
                </span>
                <pre className="break-all whitespace-pre-wrap text-sm">{row.raw}</pre>
              </div>
            )
          const { name, must, special } = destination(rule.target, row.fallback)
          const previous = movable[position - 1]
          const next = movable[position + 1]
          if (row.block !== undefined) position++
          const conflict = conflictsByLine.get(line)
          const canDrop = drag && drag !== row && row.block === drag.block
          return (
            <div
              key={line}
              data-testid="route-row"
              className={cn(
                'rounded-lg border bg-card px-2 py-1.5',
                hover === row && 'ring-2 ring-primary',
                row.disabled && 'bg-muted/50',
              )}
              onDragOver={(e) => {
                if (canDrop) {
                  e.preventDefault()
                  setHover(row)
                }
              }}
              onDrop={(e) => {
                if (canDrop) {
                  e.preventDefault()
                  update({ type: 'move', row: drag, to: row })
                }
                stop()
              }}
            >
              <div className="flex flex-wrap items-center gap-x-1">
                {row.block !== undefined && (
                  <span
                    className="cursor-grab text-muted-foreground p-1"
                    title={t('routeEditor.drag')}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('text/plain', String(line))
                      setDrag(row)
                    }}
                    onDragEnd={stop}
                  >
                    <GripVertical className="size-4" />
                  </span>
                )}
                <span className="w-5 text-xs tabular-nums text-muted-foreground">{line}</span>
                <button
                  type="button"
                  className="flex flex-1 basis-36 min-w-0 items-center gap-2 rounded-md px-1 py-2 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => setPanel(row)}
                  title={t('routeEditor.edit')}
                >
                  <span
                    className={cn(
                      'flex-1 min-w-0 space-y-1 break-all',
                      row.disabled && 'text-muted-foreground line-through',
                    )}
                  >
                    {row.fallback
                      ? t('routeEditor.fallback')
                      : rule.conditions.map((c, i) => (
                          <span key={i} className="block">
                            {i > 0 && (
                              <span className="mr-1 text-xs text-muted-foreground">{t('routeEditor.and')}</span>
                            )}
                            {c.not && <span className="mr-1 text-destructive">{t('routeEditor.not')}</span>}
                            {c.alternatives && '('}
                            {matchesOf(c).map((m, j) => (
                              <span key={j} className={j > 0 ? 'block' : undefined}>
                                {j > 0 && (
                                  <span className="mr-1 text-xs text-muted-foreground">{t('routeEditor.or')}</span>
                                )}
                                <span className="mr-2 font-medium">{t(`routeEditor.types.${m.kind}`)}</span>
                                <span className="text-muted-foreground">{m.value}</span>
                                {j === c.alternatives?.length && ')'}
                              </span>
                            ))}
                          </span>
                        ))}
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                  <span className="max-w-[42%] break-all rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                    {must ? rule.target : isAction(name) ? t(`routeEditor.actions.${name}`) : name}
                  </span>
                </button>
                {row.block !== undefined && (
                  <div className="ml-auto flex gap-0.5 items-center">
                    <Switch
                      className="mr-1"
                      size="sm"
                      aria-label={t('routeEditor.enable')}
                      checked={!row.disabled}
                      onCheckedChange={() => update({ type: 'toggle', row })}
                    />
                    <Tool
                      label={t('routeEditor.up')}
                      disabled={previous?.block !== row.block}
                      onClick={() => update({ type: 'move', row, to: previous })}
                    >
                      <ArrowUp />
                    </Tool>
                    <Tool
                      label={t('routeEditor.down')}
                      disabled={next?.block !== row.block}
                      onClick={() => update({ type: 'move', row, to: next })}
                    >
                      <ArrowDown />
                    </Tool>
                    <Tool label={t('routeEditor.copy')} onClick={() => update({ type: 'copy', row })}>
                      <Copy />
                    </Tool>
                    <Tool label={t('actions.remove')} onClick={() => update({ type: 'remove', row })}>
                      <Trash2 />
                    </Tool>
                  </div>
                )}
              </div>
              {row.tail?.trim() && <p className="pl-6 text-xs text-muted-foreground break-all">{row.tail}</p>}
              {conflict && (
                <p role="status" className="text-xs text-destructive">
                  {t('routeEditor.conflict', { line: conflict })}
                </p>
              )}
              {!row.disabled && groups.length > 0 && !special && !targets.has(name) && (
                <p role="status" className="text-xs text-destructive">
                  {t('routeEditor.missing')}
                </p>
              )}
            </div>
          )
        })}
        {!rows.length && (
          <p className="rounded-lg border border-dashed py-8 px-4 text-center text-muted-foreground text-sm">
            {t('routeEditor.empty')}
          </p>
        )}
      </div>
      {panel === 'preset' ? (
        <Presets proxy={proxy} text={text} onApply={commit} onCancel={() => setPanel(undefined)} />
      ) : (
        panel && (
          <RuleDialog
            fallback={panel === 'fallback' || (typeof panel === 'object' && !!panel.fallback)}
            row={typeof panel === 'object' ? panel : undefined}
            groups={groups}
            proxy={proxy}
            onApply={(rule) =>
              update(typeof panel === 'object' ? { type: 'edit', row: panel, rule } : { type: 'add', rule })
            }
            onCancel={() => setPanel(undefined)}
          />
        )
      )}
    </>
  )
}

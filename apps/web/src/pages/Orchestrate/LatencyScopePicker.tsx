import { ChevronDown, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover'

interface LatencyScope {
  label: string
  options: ReadonlyMap<string, string>
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
}

function toggle(scope: LatencyScope, id: string) {
  const next = new Set(scope.selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  scope.onChange(next)
}

export function LatencyScopePicker(scope: LatencyScope) {
  const { t } = useTranslation()
  const { label, options, selected, onChange } = scope
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const search = query.trim().toLocaleLowerCase()
  const items = [...options].filter(([, name]) => !search || name.toLocaleLowerCase().includes(search))

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="flex min-w-0 items-center gap-1 rounded-md border bg-background px-2 py-1.5 text-sm hover:bg-muted"
        >
          <span className="mr-auto truncate">{label}</span>
          {selected.size > 0 && (
            <span className="rounded bg-primary/10 px-1.5 text-xs font-medium text-primary tabular-nums">
              {selected.size}
            </span>
          )}
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        aria-label={label}
        className="flex max-h-[min(22rem,var(--radix-popover-content-available-height))] w-[min(18rem,calc(100vw-2rem))] flex-col gap-1 p-2"
        onOpenAutoFocus={(event) => {
          if (options.size > 8) event.preventDefault()
        }}
      >
        {(options.size > 8 || query) && (
          <input
            className="min-w-0 rounded-md border bg-background px-2 py-1.5 text-sm"
            type="search"
            aria-label={t('latency.searchOptions')}
            placeholder={t('latency.searchOptions')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {items.map(([id, name]) => (
            <label
              key={id}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted focus-within:bg-muted"
            >
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-primary"
                checked={selected.has(id)}
                onChange={() => toggle(scope, id)}
              />
              <span className="min-w-0 break-all">{name}</span>
            </label>
          ))}
          {!items.length && (
            <p className="py-3 text-center text-sm text-muted-foreground">{t('latency.emptyOptions')}</p>
          )}
        </div>
        <div className="flex justify-between gap-2 border-t pt-2">
          <Button type="button" size="sm" variant="ghost" disabled={!selected.size} onClick={() => onChange(new Set())}>
            {t('latency.clearSelection')}
          </Button>
          <Button type="button" size="sm" onClick={() => setOpen(false)}>
            {t('latency.done')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function LatencyScopeTags(scope: LatencyScope) {
  const { t } = useTranslation()
  return Array.from(scope.selected, (id) => {
    const name = scope.options.get(id) ?? `#${id}`
    return (
      <button
        key={id}
        type="button"
        aria-label={t('a11y.removeSelected', { label: `${scope.label} · ${name}` })}
        className="flex max-w-full items-center gap-1 rounded bg-muted px-2 py-1.5 text-xs hover:bg-accent"
        onClick={() => toggle(scope, id)}
      >
        <span className="truncate">{name}</span>
        <X className="size-3.5 shrink-0" />
      </button>
    )
  })
}

import type { ECSReferences, modeIssue } from './ecs'
import { Check, ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '~/components/ui/dropdown-menu'
import { Input } from '~/components/ui/input'

interface Props {
  references?: ECSReferences | null
  node: boolean
  value: string
  issue: ReturnType<typeof modeIssue>
  choose: (value: string) => void
}

export function ECSChoice({ references, node, value, issue, choose }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const id = useId()
  const label = t(node ? 'dnsConfig.ecsNode' : 'dnsConfig.ecsGroup')
  const items = node ? references?.nodes : references?.groups
  const title = (key: string) =>
    node && references?.nodeNames?.get(key) ? [references.nodeNames.get(key), key].join(' · ') : key
  const needle = search.trim().toLowerCase()
  const options = open ? Array.from(items ?? []).filter((key) => title(key).toLowerCase().includes(needle)) : []
  const message = issue ? t(`dnsConfig.${issue}`) : undefined
  return (
    <div className="min-w-0 space-y-1">
      <label className="block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <DropdownMenu
        open={open}
        onOpenChange={(v) => {
          setOpen(v)
          setSearch('')
        }}
      >
        <DropdownMenuTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            aria-label={label}
            aria-invalid={!!issue}
            aria-describedby={message ? `${id}-issue` : undefined}
            title={value ? title(value) : undefined}
            className="w-full min-w-0 justify-between px-2 font-normal aria-invalid:border-destructive"
          >
            <span className="truncate">{value ? title(value) : t('dnsConfig.pickTarget')}</span>
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          onFocus={(event) => {
            if (event.currentTarget === event.target) event.currentTarget.querySelector('input')?.focus()
          }}
          align="start"
          aria-label={label}
          className="w-[var(--radix-dropdown-menu-trigger-width)] max-w-[calc(100vw-2rem)] p-2"
          onKeyDownCapture={(event) => {
            if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return
            const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
            const pos = buttons.findIndex((button) => button === event.target)
            if (event.key === 'Enter') {
              if (pos < 0 && !event.nativeEvent.isComposing) {
                event.preventDefault()
                buttons[0]?.click()
              }
              return
            }
            event.preventDefault()
            if (event.key === 'ArrowUp' && pos === 0) event.currentTarget.querySelector('input')?.focus()
            else
              buttons[
                event.key === 'ArrowDown' ? (pos + 1) % buttons.length : pos < 0 ? buttons.length - 1 : pos - 1
              ]?.focus()
          }}
        >
          <Input
            onKeyDown={(event) => {
              if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation()
            }}
            value={search}
            autoComplete="off"
            placeholder={t('dnsConfig.filterTargets')}
            aria-label={t('dnsConfig.filterTargets')}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="mt-1 max-h-[min(15rem,calc(var(--radix-dropdown-menu-content-available-height)-4rem))] overflow-y-auto overscroll-contain">
            {options.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === value}
                onClick={() => {
                  choose(key)
                  setOpen(false)
                  setSearch('')
                }}
                className="flex w-full items-center justify-between gap-1 rounded px-2 py-2 text-left text-sm hover:bg-muted focus:bg-muted aria-pressed:text-primary"
              >
                <span className="break-all">{title(key)}</span>
                {key === value && <Check className="size-4 shrink-0" />}
              </button>
            ))}
            {!options.length && (
              <p role="status" className="p-2 text-sm text-muted-foreground">
                {t(
                  !references
                    ? 'dnsConfig.ecsPendingTargets'
                    : items?.size
                      ? 'dnsConfig.noMatch'
                      : 'dnsConfig.noTargets',
                )}
              </p>
            )}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      {message && (
        <p id={`${id}-issue`} className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  )
}

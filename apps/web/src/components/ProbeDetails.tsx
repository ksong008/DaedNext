import type { ReactNode } from 'react'
import type { NodeLatencyProbeResult } from '~/apis/types'
import { useTranslation } from 'react-i18next'
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover'
import { currentFamilies, familyLabel } from '~/utils/node_display'

export function ProbeDetails({ result, children }: { result: NodeLatencyProbeResult; children: ReactNode }) {
  const { t } = useTranslation()
  const families = currentFamilies(result)
  if (!families.length) return <>{children}</>
  const host = families.find((r) => r.diagnostic?.host)?.diagnostic?.host
  const details = families.map((row) => {
    const elapsed = row.diagnostic?.elapsedMs
    const family = row.family === 'ipv4' ? 'IPv4' : 'IPv6'
    const label = familyLabel(row, t)
    return { family, label: label + (!row.alive && elapsed != null ? ` · ${elapsed} ms` : '') }
  })
  const heading = t('latency.probe.details')
  const target = host ? `${t('latency.probe.target')} · ${host}` : ''
  const title = [target, ...details.map((d) => `${d.family} · ${d.label}`)].filter(Boolean).join('\n')
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className="max-w-full cursor-help text-left underline decoration-dotted underline-offset-2 focus-visible:ring-2"
          type="button"
          title={title}
          aria-label={`${heading} · ${title}`}
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={heading}
        collisionPadding={12}
        className="max-w-[calc(100vw-24px)] space-y-2 text-xs tabular-nums"
      >
        <div className="font-semibold">{heading}</div>
        {host && <div className="break-all text-muted-foreground">{target}</div>}
        {details.map((d) => (
          <div key={d.family} className="flex justify-between gap-3">
            <span className="text-muted-foreground">{d.family}</span>
            <span className="text-right">{d.label}</span>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  )
}

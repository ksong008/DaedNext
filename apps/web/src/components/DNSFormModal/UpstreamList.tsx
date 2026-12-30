import type { ECSMode } from './ecs'
import type { InlineProps } from './ECSModeField'
import type { Upstream } from './types'
import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { ECSOverride } from './ECSModeField'

const ecsTag = /^[\w.-]+$/
interface Props {
  ecs: InlineProps
  upstreams: Upstream[]
  onChange: (upstreams: Upstream[], selection?: ECSMode) => void
  label?: string
  addLabel?: string
  emptyLabel?: string
  namePlaceholder?: string
  linkPlaceholder?: string
}

export function UpstreamList({
  upstreams,
  ecs,
  onChange,
  label,
  addLabel,
  emptyLabel,
  namePlaceholder,
  linkPlaceholder,
}: Props) {
  const { t } = useTranslation()

  const handleAdd = () => {
    onChange([
      ...upstreams,
      {
        id: Date.now().toString() + Math.random(),
        name: '',
        link: '',
      },
    ])
  }

  const handleRemove = (id: string) => {
    onChange(upstreams.filter((u) => u.id !== id))
  }

  const handleChange = (id: string, field: 'name' | 'link', value: string) => {
    onChange(
      upstreams.map((u) => {
        if (u.id === id) {
          return { ...u, [field]: value }
        }
        return u
      }),
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Label>{label || t('dnsConfig.upstreams')}</Label>
        <Button variant="outline" size="sm" onClick={handleAdd}>
          <Plus className="mr-2 h-4 w-4" /> {addLabel || t('dnsConfig.addUpstream')}
        </Button>
      </div>

      <div className="space-y-2">
        {upstreams.map((upstream) => (
          <div key={upstream.id} className="min-w-0 space-y-1 rounded-lg border p-2">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
              <div className="min-w-0">
                <Input
                  placeholder={namePlaceholder || t('dnsConfig.upstreamNamePlaceholder')}
                  aria-label={t('dnsConfig.upstreamNamePlaceholder')}
                  aria-invalid={
                    !upstream.name.trim() ||
                    (upstream.ecs && upstream.ecs.mode !== 'inherit' && !ecsTag.test(upstream.name))
                  }
                  value={upstream.name}
                  onChange={(e) => handleChange(upstream.id, 'name', e.target.value)}
                />
              </div>
              <div className="min-w-0 col-span-2 row-start-2 sm:col-auto sm:row-auto">
                <Input
                  placeholder={linkPlaceholder || t('dnsConfig.upstreamLinkPlaceholder')}
                  aria-label={t('dnsConfig.upstreamLinkPlaceholder')}
                  aria-invalid={!upstream.link.trim()}
                  value={upstream.link}
                  onChange={(e) => handleChange(upstream.id, 'link', e.target.value)}
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive hover:text-destructive"
                aria-label={t('actions.remove')}
                onClick={() => handleRemove(upstream.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <ECSOverride
              {...ecs}
              allowed={!!upstream.name.trim()}
              label={upstream.name}
              value={upstream.ecs}
              onChange={(value) =>
                onChange(
                  upstreams.map((u) => (u.id === upstream.id ? { ...u, ecs: value } : u)),
                  value,
                )
              }
            />
          </div>
        ))}
        {upstreams.length === 0 && (
          <div className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-md">
            {emptyLabel || t('dnsConfig.noUpstreams')}
          </div>
        )}
      </div>
    </div>
  )
}

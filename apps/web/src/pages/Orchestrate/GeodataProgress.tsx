import type { TFunction } from 'i18next'
import type { GeodataProgress } from '~/apis'
import { LoaderCircle } from 'lucide-react'

export function geodataPercent(job: GeodataProgress | null) {
  if (job?.phase !== 'downloading' || !job.total || job.total < 1) return null
  return Math.min(99, Math.max(0, Math.floor((100 * job.bytes) / job.total)))
}

export function geodataProgressText(job: GeodataProgress | null, t: TFunction, reconnecting = false) {
  if (reconnecting) return t('workspaceSummary.geoReconnecting')
  if (job?.phase === 'writing') return t('workspaceSummary.geoWriting')
  if (job?.phase === 'validating') return t('workspaceSummary.geoValidating')
  if (job?.phase !== 'downloading') return t('workspaceSummary.geoConnecting')
  const percent = geodataPercent(job)
  const size =
    job.bytes >= 1048576
      ? `${(job.bytes / 1048576).toFixed(1)} MiB`
      : job.bytes >= 1024
        ? `${Math.floor(job.bytes / 1024)} KiB`
        : `${job.bytes} B`
  return t('workspaceSummary.geoDownloading', { value: percent === null ? size : `${percent}%` })
}

export function GeodataRing({ job, label }: { job: GeodataProgress | null; label: string }) {
  const percent = geodataPercent(job)
  if (percent === null)
    return <LoaderCircle aria-hidden className="size-4 animate-spin text-primary motion-reduce:animate-none" />
  return (
    <svg
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      viewBox="0 0 20 20"
      className="size-4 -rotate-90 text-primary"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
    >
      <circle cx="10" cy="10" r="8" opacity="0.2" />
      <circle
        cx="10"
        cy="10"
        r="8"
        pathLength="100"
        strokeDasharray="100"
        strokeDashoffset={100 - percent}
        strokeLinecap="round"
        className="transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
      />
    </svg>
  )
}

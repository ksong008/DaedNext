import type { ECSMode, ECSReferences } from './ecs'
import type { DNSConfig } from './types'
import type { DNSFormValues } from './validation'
import { AlertCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useConfigsQuery } from '~/apis'
import { DaeEditor } from '~/components/DaeEditor'

import { FallbackResolverWarning } from '~/components/FallbackResolverWarning'
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert'
import { Input } from '~/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs'
import { DEFAULT_DNS_BOOTSTRAP } from '~/constants/dns'
import { CacheCapacity } from './CacheCapacity'

import {
  createDNSFormDocument,
  editDNSFormDocumentCode,
  updateDNSFormDocumentFromCode,
  updateDNSFormDocumentFromSimple,
} from './document'
import { DomainCache, RetainedContent } from './DomainCache'
import { ttlIssue } from './domainTTL'
import { defaultECS, ecsIssue, ecsNeedsBootstrap, withProxyProbe } from './ecs'
import { selectStyle } from './ECSModeField'
import { ECSSection } from './ECSSection'
import { parseCacheDurationInput, validCacheSize } from './parser'
import { ResolverList } from './ResolverList'
import { aliasNames, changeDnsNames, resolverIssue } from './resolvers'
import { RoutingList } from './RoutingList'
import { UpstreamList } from './UpstreamList'
import { bootstrapRequired, isBootstrapAddress } from './validation'

type CacheDurationField = 'cacheTtl' | 'staleRetention'

interface Props {
  references: ECSReferences | null
  onInvalid: () => void
  initialName?: string
  initialConfig?: string
  bindGetValues: (fn: () => DNSFormValues | null) => void
  opened?: boolean
  validationErrors?: { name?: string; text?: string }
  onFieldChange?: (field: 'name' | 'text') => void
}

export function DNSForm({
  references,
  onInvalid,
  initialName = '',
  initialConfig = '',
  bindGetValues,
  opened = true,
  validationErrors,
  onFieldChange,
}: Props) {
  const { t } = useTranslation()
  const [initialDocument] = useState(() => createDNSFormDocument(initialConfig))

  const [name, setName] = useState(() => initialName)
  const [mode, setMode] = useState<'simple' | 'code'>(() => initialDocument.mode)
  const [document, setDocument] = useState(() => initialDocument.document)
  const [modeError, setModeError] = useState<Error | null>(() => initialDocument.error ?? null)
  const { parsed: parsedConfig, text: configStr } = document
  const { data: configs } = useConfigsQuery(opened)
  const fallback = configs?.configs.find((item) => item.selected)?.global.fallbackResolver
  const needsBootstrap = bootstrapRequired(parsedConfig)
  const bootstrap = parsedConfig.bootstrap?.trim()
  const invalidBootstrap = Boolean(bootstrap && !isBootstrapAddress(bootstrap))
  const [invalidCacheInput, setInvalidCacheInput] = useState<Partial<Record<CacheDurationField, string>>>({})
  const [customSize, setCustomSize] = useState<string>()
  const invalidSize = customSize !== undefined && (!validCacheSize(customSize) || Number(customSize) === 0)
  const invalidCacheDuration =
    invalidCacheInput.cacheTtl !== undefined || invalidCacheInput.staleRetention !== undefined

  const ttlRows = parsedConfig.domainTTLs ?? []
  const invalidSimpleInput =
    ttlRows.some((row) => ttlIssue(ttlRows, row)) ||
    invalidSize ||
    invalidCacheDuration ||
    invalidBootstrap ||
    !!ecsIssue(parsedConfig)
  const invalidResolver = parsedConfig.resolvers.some((group) => resolverIssue(parsedConfig, group))
  const resolverNames = [...parsedConfig.resolvers.map((group) => group.name), ...aliasNames(parsedConfig)].filter(
    Boolean,
  )

  const setParsedConfig = (parsed: DNSConfig, selection?: ECSMode) => {
    setDocument(updateDNSFormDocumentFromSimple(withProxyProbe(parsed, selection)))
    setModeError(null)
    onFieldChange?.('text')
  }

  const changeCacheDuration = (field: CacheDurationField, value: string) => {
    const seconds = parseCacheDurationInput(value)
    setInvalidCacheInput((previous) => ({ ...previous, [field]: seconds === null ? value : undefined }))
    if (seconds !== null) setParsedConfig({ ...parsedConfig, [field]: seconds })
  }

  const [groupsOpen, setGroupsOpen] = useState(parsedConfig.resolvers.length > 0)
  const [responsesOpen, setResponsesOpen] = useState(parsedConfig.responseRules.length > 0)
  const formRef = useRef<HTMLDivElement>(null)
  const ecs = {
    enabled: !!parsedConfig.ecs?.enabled,
    references,
    onEnable: () => setParsedConfig({ ...parsedConfig, ecs: { ...(parsedConfig.ecs ?? defaultECS()), enabled: true } }),
    onSettings: () => {
      const section = formRef.current?.querySelector('[data-dns-ecs]')
      const target =
        section?.querySelector<HTMLInputElement>('input[aria-invalid=true]') ??
        section?.querySelector<HTMLInputElement>('input[data-probe]') ??
        section
      target?.scrollIntoView({ block: 'center' })
      if (target instanceof HTMLInputElement) target.focus({ preventScroll: true })
    },
  }
  const incomplete =
    parsedConfig.upstreams.some((u) => !u.name.trim() || !u.link.trim()) ||
    [...parsedConfig.requestRules, ...parsedConfig.responseRules].some((r) => !r.matcher.trim() || !r.target.trim())
  const probeBootstrap = ecsNeedsBootstrap(parsedConfig.ecs)
  const resolverDisabled =
    parsedConfig.upstreams.filter((u) => u.name.trim() && u.link.trim()).length < 2 && !parsedConfig.resolvers.length
  useEffect(() => {
    bindGetValues(() => {
      return mode === 'simple' && (invalidSimpleInput || invalidResolver || incomplete)
        ? null
        : { name, text: document.text }
    })
  }, [bindGetValues, document.text, incomplete, invalidSimpleInput, invalidResolver, mode, name])

  const handleModeChange = (newMode: 'simple' | 'code') => {
    if (newMode === mode) return
    if (mode === 'simple' && (invalidSimpleInput || incomplete)) return onInvalid()
    if (mode === 'code' && newMode === 'simple') {
      const synchronized = updateDNSFormDocumentFromCode(document)
      if (!synchronized.ok) {
        setModeError(synchronized.error)
        return
      }
      setCustomSize(undefined)
      setGroupsOpen(synchronized.document.parsed.resolvers.length > 0)
      setResponsesOpen(synchronized.document.parsed.responseRules.length > 0)
      setDocument(synchronized.document)
    }

    setModeError(null)
    setMode(newMode)
  }

  return (
    <div className="space-y-4" ref={formRef}>
      <div className="space-y-2">
        <Input
          label={t('dnsConfig.name')}
          aria-invalid={!!validationErrors?.name}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            onFieldChange?.('name')
          }}
          placeholder={t('dnsConfig.name')}
          error={validationErrors?.name}
          withAsterisk
        />
      </div>

      {validationErrors?.text && (
        <Alert variant="destructive" tabIndex={-1} data-validation-alert="">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t('dnsConfig.validationErrorTitle')}</AlertTitle>
          <AlertDescription>{validationErrors.text}</AlertDescription>
        </Alert>
      )}

      <Tabs value={mode} onValueChange={(v) => handleModeChange(v as 'simple' | 'code')}>
        <TabsList className="w-full justify-start">
          <TabsTrigger value="simple">{t('actions.simple mode')}</TabsTrigger>
          <TabsTrigger value="code">{t('actions.advanced mode')}</TabsTrigger>
        </TabsList>

        <TabsContent value="simple" className="space-y-5 pt-2">
          <RetainedContent config={parsedConfig} />
          <section className="space-y-3">
            <UpstreamList
              ecs={ecs}
              upstreams={parsedConfig.upstreams}
              onChange={(upstreams, selection) =>
                setParsedConfig(changeDnsNames(parsedConfig, { upstreams }), selection)
              }
            />
            <FallbackResolverWarning resolver={fallback} dns={parsedConfig.upstreams} />
            <Input
              label={t('dnsConfig.bootstrap')}
              description={t(probeBootstrap ? 'dnsConfig.bootstrapProbe' : 'dnsConfig.bootstrapDescription')}
              aria-invalid={invalidBootstrap || (needsBootstrap && !bootstrap)}
              placeholder={DEFAULT_DNS_BOOTSTRAP}
              value={parsedConfig.bootstrap ?? ''}
              onChange={(event) => setParsedConfig({ ...parsedConfig, bootstrap: event.target.value })}
              withAsterisk={needsBootstrap}
              aria-required={needsBootstrap}
              autoComplete="off"
              spellCheck={false}
              error={
                invalidBootstrap
                  ? t('dnsConfig.bootstrapInvalid')
                  : needsBootstrap && !bootstrap
                    ? t(probeBootstrap ? 'dnsConfig.probeRequired' : 'dnsConfig.bootstrapRequired')
                    : undefined
              }
            />
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t('dnsConfig.preference')}</span>
              <select
                aria-label={t('dnsConfig.preference')}
                className={selectStyle}
                value={parsedConfig.ipPreference ?? ''}
                onChange={(event) =>
                  setParsedConfig({
                    ...parsedConfig,
                    ipPreference: (event.target.value || undefined) as DNSConfig['ipPreference'],
                  })
                }
              >
                <option value="">{t('dnsConfig.ipDefault')}</option>
                <option value="0">{t('dnsConfig.ipNeutral')}</option>
                <option value="4">{t('dnsConfig.ipv4First')}</option>
                <option value="6">{t('dnsConfig.ipv6First')}</option>
              </select>
              <span className="block text-xs text-muted-foreground">{t('dnsConfig.preferenceHelp')}</span>
            </label>
          </section>
          <details
            className="space-y-3 border-t pt-3"
            open={groupsOpen}
            onToggle={(event) => setGroupsOpen(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-semibold">
              {t('dnsConfig.resolvers')}{' '}
              <span className="font-normal text-muted-foreground">
                {resolverDisabled
                  ? t('dnsConfig.needPair')
                  : t('dnsConfig.groupCount', { total: parsedConfig.resolvers.length })}
              </span>
            </summary>
            {resolverDisabled ? (
              <p className="text-sm text-muted-foreground">{t('dnsConfig.resolverHelp')}</p>
            ) : (
              <ResolverList
                config={parsedConfig}
                onChange={(resolvers) => setParsedConfig(changeDnsNames(parsedConfig, { resolvers }))}
              />
            )}
          </details>
          <section className="space-y-3 border-t pt-4">
            <h3 className="text-sm font-semibold">{t('dnsConfig.requestRules')}</h3>
            <RoutingList
              type="request"
              rules={parsedConfig.requestRules}
              ecs={ecs}
              upstreams={parsedConfig.upstreams}
              resolvers={resolverNames}
              onChange={(requestRules, selection) => setParsedConfig({ ...parsedConfig, requestRules }, selection)}
            />
          </section>
          <details
            className="space-y-3 border-t pt-3"
            open={responsesOpen}
            onToggle={(event) => setResponsesOpen(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-semibold">
              {t('dnsConfig.responseRules')}{' '}
              <span className="font-normal text-muted-foreground">
                {parsedConfig.responseRules.length
                  ? t('dnsConfig.ruleCount', { total: parsedConfig.responseRules.length })
                  : t('dnsConfig.implicit', { action: 'accept' })}
              </span>
            </summary>
            <RoutingList
              type="response"
              rules={parsedConfig.responseRules}
              upstreams={parsedConfig.upstreams}
              resolvers={resolverNames}
              onChange={(responseRules) => setParsedConfig({ ...parsedConfig, responseRules })}
            />
          </details>
          <ECSSection config={parsedConfig} references={references} onChange={setParsedConfig} />
          <details className="space-y-3 border-t pt-3">
            <summary className="cursor-pointer text-sm font-semibold">
              {t('dnsConfig.cacheTitle')}{' '}
              <span className="text-muted-foreground font-normal">
                {t('dnsConfig.cacheSummary', {
                  ttl: parsedConfig.cacheTtl ?? 0,
                  stale: parsedConfig.staleRetention ?? 0,
                })}
                {ttlRows.length > 0 && t('dnsConfig.ttlCount', { total: ttlRows.length })}
              </span>
            </summary>
            <CacheCapacity
              value={parsedConfig.cacheSize}
              custom={customSize}
              invalid={invalidSize}
              onChange={(size, custom) => {
                setCustomSize(custom)
                if (custom === undefined || (validCacheSize(custom) && Number(custom) !== 0))
                  setParsedConfig({ ...parsedConfig, cacheSize: size })
              }}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t('dnsConfig.cacheTtl')}
                description={t('dnsConfig.cacheTtlDescription')}
                inputMode="numeric"
                placeholder="0"
                value={invalidCacheInput.cacheTtl ?? parsedConfig.cacheTtl ?? ''}
                onChange={(event) => changeCacheDuration('cacheTtl', event.target.value)}
                aria-invalid={invalidCacheInput.cacheTtl !== undefined}
                error={invalidCacheInput.cacheTtl !== undefined ? t('dnsConfig.cacheDurationInvalid') : undefined}
              />
              <Input
                label={t('dnsConfig.staleRetention')}
                description={t('dnsConfig.staleRetentionDescription')}
                inputMode="numeric"
                placeholder="0"
                value={invalidCacheInput.staleRetention ?? parsedConfig.staleRetention ?? ''}
                onChange={(event) => changeCacheDuration('staleRetention', event.target.value)}
                aria-invalid={invalidCacheInput.staleRetention !== undefined}
                error={invalidCacheInput.staleRetention !== undefined ? t('dnsConfig.cacheDurationInvalid') : undefined}
              />
            </div>
            <DomainCache
              config={parsedConfig}
              onChange={(domainTTLs) => setParsedConfig({ ...parsedConfig, domainTTLs })}
            />
          </details>
        </TabsContent>
        <TabsContent value="code" className="flex flex-col gap-1 pt-2">
          <FallbackResolverWarning resolver={fallback} dns={configStr} />
          {modeError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>{t('dnsConfig.parseErrorTitle')}</AlertTitle>
              <AlertDescription>{t('dnsConfig.parseErrorDesc', { error: modeError.message })}</AlertDescription>
            </Alert>
          )}
          <div className="rounded border h-[400px] relative">
            <DaeEditor
              value={configStr || ''}
              onChange={(value) => {
                setDocument((current) => editDNSFormDocumentCode(current, value))
                setModeError(null)
                onFieldChange?.('text')
              }}
              configType="dns"
              height="400px"
              active={opened && mode === 'code'}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

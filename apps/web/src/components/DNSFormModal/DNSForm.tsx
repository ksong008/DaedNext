import type { DNSConfig } from './types'
import type { DNSFormValues } from './validation'
import { AlertCircle } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useTranslation } from 'react-i18next'
import { useConfigsQuery } from '~/apis'
import { DaeEditor } from '~/components/DaeEditor'
import { FallbackResolverWarning } from '~/components/FallbackResolverWarning'
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs'
import { DEFAULT_DNS_BOOTSTRAP } from '~/constants/dns'
import {
  createDNSFormDocument,
  editDNSFormDocumentCode,
  updateDNSFormDocumentFromCode,
  updateDNSFormDocumentFromSimple,
} from './document'
import { ecsIssue } from './ecs'
import { ECSSection } from './ECSSection'
import { parseCacheDurationInput } from './parser'
import { ResolverList } from './ResolverList'
import { aliasNames, changeDnsNames, resolverIssue } from './resolvers'
import { RoutingList } from './RoutingList'
import { UpstreamList } from './UpstreamList'
import { bootstrapRequired, isBootstrapAddress } from './validation'

type CacheDurationField = 'cacheTtl' | 'staleRetention'

interface Props {
  initialName?: string
  initialConfig?: string
  bindGetValues: (fn: () => DNSFormValues | null) => void
  opened?: boolean
  validationErrors?: { name?: string; text?: string }
  onFieldChange?: (field: 'name' | 'text') => void
}

export function DNSForm({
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
  const invalidCacheDuration =
    invalidCacheInput.cacheTtl !== undefined || invalidCacheInput.staleRetention !== undefined

  const invalidSimpleInput = invalidCacheDuration || invalidBootstrap || !!ecsIssue(parsedConfig)
  const invalidResolver = parsedConfig.resolvers.some((group) => resolverIssue(parsedConfig, group))
  const resolverNames = [...parsedConfig.resolvers.map((group) => group.name), ...aliasNames(parsedConfig)].filter(
    Boolean,
  )

  const setParsedConfig = (parsed: DNSConfig) => {
    setDocument(updateDNSFormDocumentFromSimple(parsed))
    setModeError(null)
    onFieldChange?.('text')
  }

  const changeCacheDuration = (field: CacheDurationField, value: string) => {
    const seconds = parseCacheDurationInput(value)
    setInvalidCacheInput((previous) => ({ ...previous, [field]: seconds === null ? value : undefined }))
    if (seconds !== null) setParsedConfig({ ...parsedConfig, [field]: seconds })
  }

  // Expose values getter
  useEffect(() => {
    bindGetValues(() => {
      return mode === 'simple' && (invalidSimpleInput || invalidResolver) ? null : { name, text: document.text }
    })
  }, [bindGetValues, document.text, invalidSimpleInput, invalidResolver, mode, name])

  const handleModeChange = (newMode: 'simple' | 'code') => {
    if (newMode === mode || (mode === 'simple' && invalidSimpleInput)) return
    if (mode === 'code' && newMode === 'simple') {
      const synchronized = updateDNSFormDocumentFromCode(document)
      if (!synchronized.ok) {
        setModeError(synchronized.error)
        return
      }
      setDocument(synchronized.document)
    }

    setModeError(null)
    setMode(newMode)
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label>{t('dnsConfig.name')}</Label>
        <Input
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
        <Alert variant="destructive">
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

        <FallbackResolverWarning resolver={fallback} dns={mode === 'simple' ? parsedConfig.upstreams : configStr} />

        <TabsContent value="simple" className="space-y-8 pt-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t('dnsConfig.cacheTtl')}
              description={t('dnsConfig.cacheTtlDescription')}
              inputMode="numeric"
              placeholder="0"
              value={invalidCacheInput.cacheTtl ?? parsedConfig.cacheTtl ?? ''}
              onChange={(event) => changeCacheDuration('cacheTtl', event.target.value)}
              error={invalidCacheInput.cacheTtl !== undefined ? t('dnsConfig.cacheDurationInvalid') : undefined}
            />
            <Input
              label={t('dnsConfig.staleRetention')}
              description={t('dnsConfig.staleRetentionDescription')}
              inputMode="numeric"
              placeholder="0"
              value={invalidCacheInput.staleRetention ?? parsedConfig.staleRetention ?? ''}
              onChange={(event) => changeCacheDuration('staleRetention', event.target.value)}
              error={invalidCacheInput.staleRetention !== undefined ? t('dnsConfig.cacheDurationInvalid') : undefined}
            />
          </div>
          <Input
            label={t('dnsConfig.bootstrap')}
            description={t('dnsConfig.bootstrapDescription')}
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
                  ? t('dnsConfig.bootstrapRequired')
                  : undefined
            }
          />
          <UpstreamList
            upstreams={parsedConfig.upstreams}
            onChange={(upstreams) => setParsedConfig(changeDnsNames(parsedConfig, { upstreams }))}
          />

          <ECSSection config={parsedConfig} onChange={setParsedConfig} />
          <ResolverList
            config={parsedConfig}
            onChange={(resolvers) => setParsedConfig(changeDnsNames(parsedConfig, { resolvers }))}
          />

          <div className="border-t pt-4">
            <RoutingList
              type="request"
              rules={parsedConfig.requestRules}
              upstreams={parsedConfig.upstreams}
              resolvers={resolverNames}
              onChange={(requestRules) => setParsedConfig({ ...parsedConfig, requestRules })}
            />
          </div>

          <div className="border-t pt-4">
            <RoutingList
              type="response"
              rules={parsedConfig.responseRules}
              upstreams={parsedConfig.upstreams}
              resolvers={resolverNames}
              onChange={(responseRules) => setParsedConfig({ ...parsedConfig, responseRules })}
            />
          </div>

          <p className="text-xs text-muted-foreground">{t('dnsConfig.simpleNote')}</p>

          {(parsedConfig.others || parsedConfig.preserved.resolver.length > 0) && (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>{t('dnsConfig.unparsedTitle')}</AlertTitle>
              <AlertDescription>{t('dnsConfig.unparsedDesc')}</AlertDescription>
            </Alert>
          )}
        </TabsContent>

        <TabsContent value="code" className="flex flex-col gap-1 pt-2">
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

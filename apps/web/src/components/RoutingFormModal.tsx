import type { DaeConfigType } from './DaeEditor'
import type { MacAction, RoutingSimpleMode, SimpleRouting } from './RoutingFormModal/templates'
import { zodResolver } from '@hookform/resolvers/zod'
import { useCallback, useImperativeHandle, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Dialog, DialogTitle } from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import { InputList } from '~/components/ui/input-list'
import { RadioGroup, RadioGroupItem } from '~/components/ui/radio-group'
import {
  ScrollableDialogBody,
  ScrollableDialogContent,
  ScrollableDialogHeader,
} from '~/components/ui/scrollable-dialog'
import { Switch } from '~/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs'
import { useSetValue } from '~/hooks/useSetValue'

import { DaeEditor } from './DaeEditor'
import { FormActions } from './FormActions'
import { detectSimpleMode, MAC_REGEX, renderSimpleRouting, simpleRoutingForText } from './RoutingFormModal/templates'

const schema = z.object({
  name: z.string().min(1, 'Name is required'),
  text: z.string().min(1, 'Text is required'),
})

type FormValues = z.infer<typeof schema>

const defaultValues: FormValues = {
  name: '',
  text: '',
}

export interface RoutingFormModalRef {
  form: {
    setValues: (values: FormValues) => void
    setFieldValue: (field: string, value: string) => void
    reset: () => void
    values: FormValues
    errors: Record<string, string | undefined>
  }
  editingID: string
  setEditingID: (id: string) => void
  initOrigins: (origins: FormValues) => void
}

export function RoutingFormModal({
  ref,
  title,
  opened,
  onClose,
  handleSubmit: onSubmitProp,
  configType = 'routing',
  proxyGroupName,
}: {
  ref?: React.Ref<RoutingFormModalRef>
  title: string
  opened: boolean
  onClose: () => void
  handleSubmit: (values: FormValues) => Promise<void>
  configType?: DaeConfigType
  proxyGroupName: string
}) {
  const { t } = useTranslation()
  const [editingID, setEditingID] = useState<string>()
  const [origins, setOrigins] = useState<FormValues>()
  const [tab, setTab] = useState<'simple' | 'advanced'>('simple')
  const [draft, setDraft] = useState<SimpleRouting>()

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: 'onChange',
  })

  const {
    handleSubmit,
    control,
    setValue: setValueOriginal,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = form

  const setValue = useSetValue(setValueOriginal)
  const formValues = useWatch({ control })

  const text = formValues.text ?? ''
  const simple = useMemo(() => simpleRoutingForText(text, proxyGroupName, draft), [text, proxyGroupName, draft])
  const activeTab = simple ? tab : 'advanced'

  function updateSimple(changes: Partial<SimpleRouting>) {
    if (!simple) return
    const next = { ...simple, ...changes }
    setDraft(next)
    setValue('text', renderSimpleRouting(next, proxyGroupName))
  }

  const initOrigins = useCallback(
    (nextOrigins: FormValues) => {
      reset(nextOrigins)
      setOrigins(nextOrigins)
      setDraft(undefined)
      setTab(detectSimpleMode(nextOrigins.text, proxyGroupName) ? 'simple' : 'advanced')
    },
    [proxyGroupName, reset],
  )

  const resetForm = useCallback(() => {
    reset(defaultValues)
    setTab('simple')
    setDraft(undefined)
  }, [reset])

  useImperativeHandle(ref, () => ({
    form: {
      setValues: (values: FormValues) => {
        setDraft(undefined)
        reset(values)
      },
      setFieldValue: (field: string, value: string) => setValue(field as keyof FormValues, value),
      reset: resetForm,
      values: formValues as FormValues,
      errors: {
        name: errors.name?.message,
        text: errors.text?.message,
      },
    },
    editingID: editingID || '',
    setEditingID,
    initOrigins,
  }))

  const handleClose = useCallback(() => {
    onClose()
    resetForm()
    setEditingID(undefined)
    setOrigins(undefined)
  }, [onClose, resetForm])

  const onSubmit = async (data: FormValues) => {
    await onSubmitProp(data)
    handleClose()
  }

  const simpleModeOptions = useMemo(
    () => [
      {
        value: 'gfw',
        label: t('routingSimple.gfw'),
        description: t('routingSimple.gfwDesc', { group: proxyGroupName }),
      },
      {
        value: 'nonCn',
        label: t('routingSimple.nonCn'),
        description: t('routingSimple.nonCnDesc', { group: proxyGroupName }),
      },
      {
        value: 'cnOnly',
        label: t('routingSimple.cnOnly'),
        description: t('routingSimple.cnOnlyDesc', { group: proxyGroupName }),
      },
      {
        value: 'global',
        label: t('routingSimple.global'),
        description: t('routingSimple.globalDesc', { group: proxyGroupName }),
      },
      {
        value: 'macOnly',
        label: t('routingSimple.macOnly'),
        description: t('routingSimple.macOnlyDesc', { group: proxyGroupName }),
      },
    ],
    [proxyGroupName, t],
  )

  return (
    <Dialog open={opened} onOpenChange={handleClose}>
      <ScrollableDialogContent size="full" className="h-[calc(100vh-2rem)] sm:h-[90vh]">
        <ScrollableDialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </ScrollableDialogHeader>

        <ScrollableDialogBody className="flex flex-col gap-4 min-h-0">
          <Input
            label={t('name')}
            withAsterisk
            value={formValues.name}
            onChange={(e) => setValue('name', e.target.value)}
            error={errors.name?.message}
            disabled={!!editingID}
            className="shrink-0"
          />

          <Tabs value={activeTab} onValueChange={(value) => setTab(value as 'simple' | 'advanced')} className="flex-1">
            <TabsList className="w-full justify-start">
              <TabsTrigger value="simple" disabled={!simple}>
                {t('actions.simple mode')}
              </TabsTrigger>
              <TabsTrigger value="advanced">{t('actions.advanced mode')}</TabsTrigger>
            </TabsList>

            {simple && (
              <TabsContent value="simple" className="flex flex-col gap-3 min-h-0 flex-1 overflow-y-auto pr-1">
                <RadioGroup
                  label={t('routingSimple.label')}
                  value={simple.mode}
                  onChange={(value) => updateSimple({ mode: value as RoutingSimpleMode })}
                >
                  {simpleModeOptions.map((opt) => (
                    <RadioGroupItem key={opt.value} value={opt.value} label={opt.label} description={opt.description} />
                  ))}
                </RadioGroup>

                <div className="rounded-lg border p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex flex-col gap-0.5">
                      <p className="text-sm font-medium">{t('routingSimple.macLabel')}</p>
                      <p className="text-xs text-muted-foreground">{t('routingSimple.macDesc')}</p>
                    </div>
                    <Switch
                      checked={simple.macControlEnabled}
                      onCheckedChange={(checked) => updateSimple({ macControlEnabled: checked })}
                      size="sm"
                    />
                  </div>

                  {simple.macControlEnabled && (
                    <>
                      <RadioGroup
                        label={t('routingSimple.macAction')}
                        value={simple.macAction}
                        onChange={(value) => updateSimple({ macAction: value as MacAction })}
                        className="grid-cols-2"
                      >
                        <RadioGroupItem value="proxy" label={t('routingSimple.macActionProxy')} />
                        <RadioGroupItem value="direct" label={t('routingSimple.macActionDirect')} />
                      </RadioGroup>

                      <InputList
                        label={t('routingSimple.macList')}
                        description={t('routingSimple.macListDesc')}
                        values={simple.macList}
                        placeholder="AA:BB:CC:DD:EE:FF"
                        withAsterisk={false}
                        errors={simple.macList.map((m) =>
                          m.trim() && !MAC_REGEX.test(m.trim()) ? t('routingSimple.macInvalid') : undefined,
                        )}
                        onChange={(macList) => updateSimple({ macList })}
                      />
                    </>
                  )}
                </div>

                <p className="text-xs text-muted-foreground">{t('routingSimple.note')}</p>
              </TabsContent>
            )}

            <TabsContent value="advanced" className="flex flex-col gap-1 min-h-0 flex-1">
              {!simple && (
                <p role="status" className="text-sm text-muted-foreground">
                  {t('routingSimple.customRules')}
                </p>
              )}
              <div className="flex-1 rounded border min-h-[200px] relative">
                <DaeEditor
                  value={text}
                  onChange={(value) => {
                    setDraft(undefined)
                    setTab('advanced')
                    setValue('text', value)
                  }}
                  configType={configType}
                  height="100%"
                  active={opened && activeTab === 'advanced'}
                />
              </div>

              {errors.text && <p className="text-xs text-destructive">{errors.text.message}</p>}
            </TabsContent>
          </Tabs>

          <form onSubmit={handleSubmit(onSubmit)} className="shrink-0">
            <FormActions
              reset={() => {
                if (editingID && origins) {
                  initOrigins(origins)
                } else {
                  resetForm()
                }
              }}
              isDirty={isDirty}
              errors={errors}
              loading={isSubmitting}
            />
          </form>
        </ScrollableDialogBody>
      </ScrollableDialogContent>
    </Dialog>
  )
}

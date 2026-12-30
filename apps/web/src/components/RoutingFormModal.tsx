import type { DaeConfigType } from './DaeEditor'
import { zodResolver } from '@hookform/resolvers/zod'
import { useCallback, useImperativeHandle, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Dialog, DialogTitle } from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import {
  ScrollableDialogBody,
  ScrollableDialogContent,
  ScrollableDialogHeader,
} from '~/components/ui/scrollable-dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs'
import { useSetValue } from '~/hooks/useSetValue'

import { DaeEditor } from './DaeEditor'
import { FormActions } from './FormActions'
import { Rules } from './RoutingFormModal/Rules'

const schema = z.object({
  name: z.string().min(1, 'Name is required'),
  text: z.string().refine((text) => text.trim().length > 0, 'Text is required'),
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
  groups,
}: {
  ref?: React.Ref<RoutingFormModalRef>
  title: string
  opened: boolean
  onClose: () => void
  handleSubmit: (values: FormValues) => Promise<void>
  configType?: DaeConfigType
  proxyGroupName: string
  groups: string[]
}) {
  const { t } = useTranslation()
  const [editingID, setEditingID] = useState<string>()
  const [origins, setOrigins] = useState<FormValues>()
  const [tab, setTab] = useState<'simple' | 'advanced'>('simple')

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

  const initOrigins = useCallback(
    (nextOrigins: FormValues) => {
      reset(nextOrigins)
      setOrigins(nextOrigins)
      setTab('simple')
    },
    [reset],
  )

  const resetForm = useCallback(() => {
    reset(defaultValues)
    setTab('simple')
  }, [reset])

  useImperativeHandle(ref, () => ({
    form: {
      setValues: (values: FormValues) => {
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

          <Tabs
            value={tab}
            onValueChange={(value) => setTab(value as 'simple' | 'advanced')}
            className="flex-1 min-h-0 min-w-0"
          >
            <TabsList className="w-full justify-start">
              <TabsTrigger value="simple">{t('actions.simple mode')}</TabsTrigger>
              <TabsTrigger value="advanced">{t('actions.advanced mode')}</TabsTrigger>
            </TabsList>

            <TabsContent value="simple" className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
              <Rules text={text} proxy={proxyGroupName} groups={groups} onChange={(value) => setValue('text', value)} />
            </TabsContent>
            <TabsContent value="advanced" className="flex flex-col gap-1 min-h-0 flex-1">
              <div className="flex-1 rounded border min-h-[200px] relative">
                <DaeEditor
                  value={text}
                  onChange={(value) => {
                    setTab('advanced')
                    setValue('text', value)
                  }}
                  configType={configType}
                  height="100%"
                  active={opened && tab === 'advanced'}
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

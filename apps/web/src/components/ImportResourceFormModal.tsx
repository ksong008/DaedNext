import { zodResolver } from '@hookform/resolvers/zod'
import { Minus, Plus } from 'lucide-react'
import { useCallback } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import { FormActions } from '~/components/FormActions'
import { Button } from '~/components/ui/button'
import { Dialog, DialogTitle } from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import {
  ScrollableDialogBody,
  ScrollableDialogContent,
  ScrollableDialogHeader,
} from '~/components/ui/scrollable-dialog'
import { Switch } from '~/components/ui/switch'
import { useSetValue } from '~/hooks/useSetValue'

import { optionalDnsAddress } from '~/utils/dnsAddress'
import { SubscriptionDnsFields } from './SubscriptionDnsFields'
import { SubscriptionExclusions } from './SubscriptionExclusions'

const schema = z.object({
  resources: z
    .array(
      z.object({
        link: z.string().min(1, 'Link is required'),
        tag: z.string().min(1, 'Tag is required'),
        fetchDns: optionalDnsAddress,
        nodeDns: optionalDnsAddress,
        excludeKeywords: z.string(),
      }),
    )
    .min(1, 'At least one resource is required'),
  useProxySubscription: z.boolean(),
})

type FormValues = z.infer<typeof schema>

type ImportResourceResult = Array<{
  error?: string | null
  nodeImportResult?: Array<{
    error?: string | null
  }>
}> | void

const defaultValues: FormValues = {
  resources: [{ link: '', tag: '', fetchDns: '', nodeDns: '', excludeKeywords: '' }],
  useProxySubscription: false,
}

export function ImportResourceFormModal({
  title,
  opened,
  onClose,
  handleSubmit: onSubmitProp,
  showUseProxySubscription = false,
}: {
  title: string
  opened: boolean
  onClose: () => void
  handleSubmit: (values: FormValues) => Promise<ImportResourceResult | void>
  showUseProxySubscription?: boolean
}) {
  const { t } = useTranslation()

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

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'resources',
  })

  const resources = useWatch({ control, name: 'resources' })
  const useProxySubscription = useWatch({ control, name: 'useProxySubscription' })

  const handleClose = useCallback(() => {
    onClose()
    reset(defaultValues)
  }, [onClose, reset])

  const onSubmit = async (data: FormValues) => {
    const result = await onSubmitProp(data)

    const importErrors = Array.isArray(result)
      ? result.flatMap((item) => {
          const topLevelError = item.error?.trim()
          if (topLevelError) return [topLevelError]
          return (item.nodeImportResult ?? []).map((nested) => nested.error?.trim() || '').filter(Boolean)
        })
      : []

    if (importErrors.length > 0) {
      toast.error(importErrors.join('\n'))
      return
    }

    handleClose()
  }

  return (
    <Dialog open={opened} onOpenChange={handleClose}>
      <ScrollableDialogContent size="lg">
        <ScrollableDialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </ScrollableDialogHeader>
        <ScrollableDialogBody>
          <form onSubmit={handleSubmit(onSubmit)}>
            <div className="flex flex-col gap-5">
              {fields.map((field, i) => (
                <div key={field.id} className="space-y-3">
                  <div className="flex gap-2.5">
                    <Input
                      wrapperClassName="flex-1"
                      withAsterisk
                      label={t('link')}
                      value={resources[i]?.link || ''}
                      onChange={(e) => setValue(`resources.${i}.link`, e.target.value)}
                      error={errors.resources?.[i]?.link?.message}
                    />
                    <Input
                      wrapperClassName="w-24"
                      withAsterisk
                      label={t('tag')}
                      value={resources[i]?.tag || ''}
                      onChange={(e) => setValue(`resources.${i}.tag`, e.target.value)}
                      error={errors.resources?.[i]?.tag?.message}
                    />

                    <div className="flex flex-col">
                      {/* Spacer for label height */}
                      <div className="h-[22px]" />
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="h-9 w-9 shrink-0"
                        onClick={() => remove(i)}
                        disabled={fields.length === 1}
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  {showUseProxySubscription && (
                    <>
                      <SubscriptionExclusions
                        value={resources[i]?.excludeKeywords}
                        onChange={(value) => setValue(`resources.${i}.excludeKeywords`, value)}
                      />
                      <SubscriptionDnsFields
                        values={resources[i]}
                        errors={errors.resources?.[i]}
                        onChange={(name, value) => setValue(`resources.${i}.${name}`, value)}
                      />
                    </>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between mt-5">
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="default"
                  size="icon"
                  className="bg-green-600 hover:bg-green-700"
                  onClick={() => append({ link: '', tag: '', fetchDns: '', nodeDns: '', excludeKeywords: '' })}
                >
                  <Plus className="h-4 w-4" />
                </Button>

                {showUseProxySubscription && (
                  <div className="flex items-center gap-1.5">
                    <Switch
                      id="import-use-proxy-subscription"
                      size="xs"
                      checked={useProxySubscription}
                      onCheckedChange={(checked) => setValue('useProxySubscription', checked)}
                    />
                    <Label
                      htmlFor="import-use-proxy-subscription"
                      className="whitespace-nowrap text-xs font-medium text-muted-foreground"
                    >
                      {t('useProxySubscription')}
                    </Label>
                  </div>
                )}
              </div>

              <FormActions
                reset={() => reset(defaultValues)}
                isDirty={isDirty}
                errors={errors}
                loading={isSubmitting}
              />
            </div>
          </form>
        </ScrollableDialogBody>
      </ScrollableDialogContent>
    </Dialog>
  )
}

import { zodResolver } from '@hookform/resolvers/zod'
import { useCallback, useImperativeHandle, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import {
  useCreateGroupMutation,
  useGroupSetPolicyMutation,
  useGroupsQuery,
  useNodesQuery,
  useSubscriptionsQuery,
} from '~/apis'
import { Policy } from '~/apis/types'
import { FormActions } from '~/components/FormActions'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import { Select } from '~/components/ui/select'
import { DEFAULT_GROUP_POLICY } from '~/constants'
import { useSetValue } from '~/hooks/useSetValue'
const schema = z.object({
  name: z.string().min(1, 'Name is required'),
  policy: z.nativeEnum(Policy),
  followSubscriptionUpdates: z.boolean().optional(),
  version: z.number().optional(),
})

type FormValues = z.infer<typeof schema>

const defaultValues: FormValues = {
  name: '',
  policy: DEFAULT_GROUP_POLICY,
  followSubscriptionUpdates: true,
}

export interface GroupFormModalRef {
  form: {
    setValues: (values: FormValues) => void
    reset: () => void
  }
  setEditingID: (id: string) => void
  initOrigins: (origins: FormValues) => void
}

export function GroupFormModal({
  ref,
  opened,
  onClose,
}: {
  ref?: React.Ref<GroupFormModalRef>
  opened: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [pin, setPin] = useState('')
  const [editingID, setEditingID] = useState<string>()
  const [origins, setOrigins] = useState<FormValues>()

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

  const initOrigins = (origins: FormValues) => {
    reset(origins)
    setOrigins(origins)
  }

  const resetForm = useCallback(() => {
    reset(defaultValues)
  }, [reset])

  const handleClose = useCallback(() => {
    onClose()
    resetForm()
    setEditingID(undefined)
    setOrigins(undefined)
    setPin('')
  }, [onClose, resetForm])

  useImperativeHandle(ref, () => ({
    form: {
      setValues: (values: FormValues) => reset(values),
      reset: resetForm,
    },
    setEditingID,
    initOrigins,
  }))

  const createGroupMutation = useCreateGroupMutation()
  const groupSetPolicyMutation = useGroupSetPolicyMutation()

  const fixing = opened && !!editingID && formValues.policy === Policy.Fixed && origins?.policy !== Policy.Fixed
  const group = useGroupsQuery(fixing).data?.groups.find((g) => g.id === editingID)
  const direct = useNodesQuery(fixing).data?.nodes.items ?? []
  const imported = useSubscriptionsQuery(fixing).data?.subscriptions ?? []
  const policyData = [
    {
      label: `${t('groupPolicies.min_moving_avg')} (${Policy.MinMovingAvg})`,
      value: Policy.MinMovingAvg,
      description: t('descriptions.group.MinMovingAvg'),
    },
    {
      label: `${t('groupPolicies.min_avg10')} (${Policy.MinAvg10})`,
      value: Policy.MinAvg10,
      description: t('descriptions.group.MinAvg10'),
    },
    {
      label: `${t('groupPolicies.min')} (${Policy.Min})`,
      value: Policy.Min,
      description: t('descriptions.group.Min'),
    },
    {
      label: `${t('groupPolicies.random')} (${Policy.Random})`,
      value: Policy.Random,
      description: t('descriptions.group.Random'),
    },
    {
      label: `${t('groupPolicies.fixed')} (${Policy.Fixed})`,
      value: Policy.Fixed,
      description: t('descriptions.group.Fixed'),
    },
  ]

  const onSubmit = async (data: FormValues) => {
    const policyParams = data.policy === Policy.Fixed ? [{ key: '', val: '0' }] : []

    const followSubscriptionUpdates = data.policy === Policy.Fixed ? !!data.followSubscriptionUpdates : undefined
    if (fixing && (!pin || !group)) return
    if (editingID) {
      await groupSetPolicyMutation.mutateAsync({
        id: editingID,
        expectedVersion: origins?.version,
        ...(fixing
          ? { fixedNodeId: Number(pin), expectedVersion: group?.version, expectedInputVersion: group?.inputVersion }
          : {}),
        policy: data.policy,
        followSubscriptionUpdates,
        policyParams,
      })
    } else {
      await createGroupMutation.mutateAsync({
        name: data.name,
        policy: data.policy,
        followSubscriptionUpdates,
        policyParams,
      })
    }

    handleClose()
  }

  return (
    <Dialog open={opened} onOpenChange={handleClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('group')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)}>
          <div className="space-y-4">
            <Input
              withAsterisk
              label={t('name')}
              value={formValues.name}
              onChange={(e) => setValue('name', e.target.value)}
              error={errors.name?.message}
              disabled={!!editingID}
            />

            <Select
              label={t('policy')}
              data={policyData}
              value={formValues.policy}
              onChange={(value) => setValue('policy', value as Policy)}
            />

            {formValues.policy === Policy.Fixed && (
              <label className="block rounded-lg border p-3">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={!!formValues.followSubscriptionUpdates}
                    onChange={(e) => setValue('followSubscriptionUpdates', e.target.checked)}
                  />
                  {t('groupPicker.followUpdates')}
                </span>
                <span className="mt-2 block text-xs text-muted-foreground">
                  {t(formValues.followSubscriptionUpdates ? 'groupPicker.followHint' : 'groupPicker.strictHint')}
                </span>
              </label>
            )}
            {fixing && (
              <label className="block text-sm">
                {t('groupPicker.switchFixed')}
                <select
                  required
                  className="mt-2 w-full rounded-md border bg-background p-2"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                >
                  <option value="">{t('groupPicker.chooseNode')}</option>
                  {direct.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} · {n.protocol} · #{n.id}
                    </option>
                  ))}
                  {imported.map((s) => (
                    <optgroup key={s.id} label={s.tag || s.id}>
                      {s.nodes.items.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name} · {n.protocol} · #{n.id}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            )}
            <FormActions
              reset={() => {
                if (editingID && origins) {
                  reset(origins)
                } else {
                  resetForm()
                }
              }}
              isDirty={isDirty}
              errors={errors}
              loading={isSubmitting}
            />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

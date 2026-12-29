import type { AnytlsFormValues } from './ConfigureNodeFormModal/AnyTLSForm.tsx'
import type { HTTPFormValues } from './ConfigureNodeFormModal/HTTPForm.tsx'
import type { Hysteria2FormValues } from './ConfigureNodeFormModal/Hysteria2Form.tsx'
import type { JuicityFormValues } from './ConfigureNodeFormModal/JuicityForm.tsx'
import type { MasqueFormValues } from './ConfigureNodeFormModal/protocols/masque'
import type { MieruFormValues } from './ConfigureNodeFormModal/protocols/mieru'
import type { Socks5FormValues } from './ConfigureNodeFormModal/Socks5Form.tsx'
import type { SSFormValues } from './ConfigureNodeFormModal/SSForm.tsx'
import type { SSRFormValues } from './ConfigureNodeFormModal/SSRForm.tsx'
import type { TrojanFormValues } from './ConfigureNodeFormModal/TrojanForm.tsx'
import type { TuicFormValues } from './ConfigureNodeFormModal/TuicForm.tsx'
import type { V2rayFormValues } from './ConfigureNodeFormModal/V2rayForm.tsx'
import { parseNodeUrl } from '@daeuniverse/dae-node-parser'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APIResponseError } from '../apis/client'
import { useTagNodeMutation, useUpdateNodeMutation } from '../apis/index.ts'
import { useNodeCapabilities } from '../apis/resources/nodes'
import { AnyTLSForm } from './ConfigureNodeFormModal/AnyTLSForm.tsx'
import { HTTPForm } from './ConfigureNodeFormModal/HTTPForm.tsx'
import { Hysteria2Form } from './ConfigureNodeFormModal/Hysteria2Form.tsx'
import { JuicityForm } from './ConfigureNodeFormModal/JuicityForm.tsx'
import { GenericNodeForm } from './ConfigureNodeFormModal/protocols/GenericNodeForm'
import { masqueProtocol } from './ConfigureNodeFormModal/protocols/masque'
import { mieruProtocol } from './ConfigureNodeFormModal/protocols/mieru'
import { Socks5Form } from './ConfigureNodeFormModal/Socks5Form.tsx'
import { SSForm } from './ConfigureNodeFormModal/SSForm.tsx'
import { SSRForm } from './ConfigureNodeFormModal/SSRForm.tsx'
import { TrojanForm } from './ConfigureNodeFormModal/TrojanForm.tsx'
import { TuicForm } from './ConfigureNodeFormModal/TuicForm.tsx'
import { V2rayForm } from './ConfigureNodeFormModal/V2rayForm.tsx'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogFooter, DialogTitle } from './ui/dialog.tsx'
import { Input } from './ui/input.tsx'
import {
  ScrollableDialogBody,
  ScrollableDialogContent,
  ScrollableDialogFooter,
  ScrollableDialogHeader,
} from './ui/scrollable-dialog.tsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs.tsx'

type NodeType =
  | 'v2ray'
  | 'ss'
  | 'ssr'
  | 'trojan'
  | 'juicity'
  | 'hysteria2'
  | 'anytls'
  | 'tuic'
  | 'http'
  | 'socks5'
  | 'masque'
  | 'mieru'
  | 'unknown'

export interface EditNodeFormModalProps {
  opened: boolean
  onClose: () => void
  node?: {
    id: string
    link: string
    tag: string
    name: string
  }
}

// Helper function to parse node link
function parseNode(link: string | undefined): { nodeType: NodeType; initialValues: unknown } {
  if (!link) {
    return { nodeType: 'unknown', initialValues: null }
  }

  const parsed = parseNodeUrl(link)

  if (!parsed) {
    return { nodeType: 'unknown', initialValues: null }
  }

  return {
    nodeType: parsed.type as NodeType,
    initialValues: parsed.data,
  }
}

export function EditNodeFormModal(props: EditNodeFormModalProps) {
  if (!props.opened || !props.node) return null
  // Discard the pending edit and its confirmation when closing or changing nodes.
  return <NodeEditor key={props.node.id} {...props} />
}

function NodeEditor({ opened, onClose, node }: EditNodeFormModalProps) {
  const { t } = useTranslation()
  const { inspect, describe } = useNodeCapabilities()
  const [diagnosis, setDiagnosis] = useState('')
  const [pendingPin, setPendingPin] = useState<{ nodeId: string; link: string; confirmation: string; names: string }>()
  const updateNodeMutation = useUpdateNodeMutation()
  const tagNodeMutation = useTagNodeMutation()
  const [actionsPortal, setActionsPortal] = useState<HTMLDivElement | null>(null)
  const [currentTag, setCurrentTag] = useState(node?.tag ?? '')

  // Parse the node link to detect protocol and get initial values
  const { nodeType, initialValues } = useMemo(() => parseNode(node?.link), [node?.link])

  // Track user's manual tab selection separately from detected type
  const [manualTab, setManualTab] = useState<NodeType | null>(null)

  // Use manual selection if user switched tabs, otherwise use detected type
  const activeTab = manualTab ?? (nodeType !== 'unknown' ? nodeType : 'v2ray')

  const handleTabChange = (val: string) => {
    setManualTab(val as NodeType)
  }

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setPendingPin(undefined)
      setCurrentTag('')
      setManualTab(null)
      onClose()
    }
  }

  const submitLink = async (link: string, fixedConfirmation?: string) => {
    if (node) {
      try {
        await updateNodeMutation.mutateAsync({ id: node.id, newLink: link, fixedConfirmation })
      } catch (error) {
        if (error instanceof APIResponseError && error.pinEdit) {
          setPendingPin({
            nodeId: node.id,
            link,
            confirmation: error.pinEdit.confirmation,
            names: error.pinEdit.groups.map((g) => g.name).join('、'),
          })
        } else {
          setPendingPin(undefined)
        }
        return
      }
      setPendingPin(undefined)

      // Update tag if it changed
      if (currentTag !== node.tag) {
        await tagNodeMutation.mutateAsync({
          id: node.id,
          tag: currentTag,
        })
      }

      setCurrentTag('')
      setManualTab(null)
      onClose()
    }
  }

  const onLinkGeneration = (link: string) => submitLink(link)
  if (!node) return null

  return (
    <Dialog open={opened} onOpenChange={handleOpenChange}>
      <ScrollableDialogContent size="lg">
        <ScrollableDialogHeader>
          <DialogTitle>{t('editNode')}</DialogTitle>
          <button
            type="button"
            className="text-sm underline"
            onClick={async () => {
              const items = await inspect([node.link]).catch(() => [])
              setDiagnosis(items[0] ? describe(items[0]) : t('nodeCheckUnavailable'))
            }}
          >
            {t('nodeInspect')}
          </button>
          {diagnosis && (
            <p role="status" className="text-muted-foreground text-sm">
              {diagnosis}
            </p>
          )}
        </ScrollableDialogHeader>
        <div className="flex-1 flex flex-col min-h-0">
          <ScrollableDialogBody className="flex-1 space-y-4">
            <Input
              label={t('tag')}
              value={currentTag}
              onChange={(e) => setCurrentTag(e.target.value)}
              placeholder={node.name}
            />

            <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full min-w-0">
              <div className="overflow-x-auto -mx-1 px-1">
                <TabsList className="inline-flex w-max gap-1">
                  <TabsTrigger value="v2ray">V2RAY</TabsTrigger>
                  <TabsTrigger value="ss">SS</TabsTrigger>
                  <TabsTrigger value="ssr">SSR</TabsTrigger>
                  <TabsTrigger value="trojan">Trojan</TabsTrigger>
                  <TabsTrigger value="juicity">Juicity</TabsTrigger>
                  <TabsTrigger value="hysteria2">Hysteria2</TabsTrigger>
                  <TabsTrigger value="anytls">AnyTLS</TabsTrigger>
                  <TabsTrigger value="tuic">Tuic</TabsTrigger>
                  <TabsTrigger value="http">HTTP</TabsTrigger>
                  <TabsTrigger value="socks5">SOCKS5</TabsTrigger>
                  <TabsTrigger value="mieru">Mieru</TabsTrigger>
                  <TabsTrigger value="masque">CONNECT-UDP</TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="v2ray" className="space-y-2 pt-2">
                <V2rayForm
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'v2ray' ? (initialValues as V2rayFormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>

              <TabsContent value="ss" className="space-y-2 pt-2">
                <SSForm
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'ss' ? (initialValues as SSFormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>

              <TabsContent value="ssr" className="space-y-2 pt-2">
                <SSRForm
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'ssr' ? (initialValues as SSRFormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>

              <TabsContent value="trojan" className="space-y-2 pt-2">
                <TrojanForm
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'trojan' ? (initialValues as TrojanFormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>

              <TabsContent value="juicity" className="space-y-2 pt-2">
                <JuicityForm
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'juicity' ? (initialValues as JuicityFormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>

              <TabsContent value="hysteria2" className="space-y-2 pt-2">
                <Hysteria2Form
                  actionsPortal={actionsPortal}
                  initialValues={nodeType === 'hysteria2' ? (initialValues as Hysteria2FormValues) : undefined}
                  onLinkGeneration={onLinkGeneration}
                />
              </TabsContent>
              <TabsContent value="anytls" className="space-y-2 pt-2">
                <AnyTLSForm
                  actionsPortal={actionsPortal}
                  initialValues={nodeType === 'anytls' ? (initialValues as AnytlsFormValues) : undefined}
                  onLinkGeneration={onLinkGeneration}
                />
              </TabsContent>
              <TabsContent value="tuic" className="space-y-2 pt-2">
                <TuicForm
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'tuic' ? (initialValues as TuicFormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>

              <TabsContent value="http" className="space-y-2 pt-2">
                <HTTPForm
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'http' ? (initialValues as HTTPFormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>

              <TabsContent value="socks5" className="space-y-2 pt-2">
                <Socks5Form
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'socks5' ? (initialValues as Socks5FormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>

              <TabsContent value="mieru" className="space-y-2 pt-2">
                <GenericNodeForm
                  config={mieruProtocol}
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'mieru' ? (initialValues as MieruFormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>

              <TabsContent value="masque" className="space-y-2 pt-2">
                <GenericNodeForm
                  config={masqueProtocol}
                  onLinkGeneration={onLinkGeneration}
                  initialValues={nodeType === 'masque' ? (initialValues as MasqueFormValues) : undefined}
                  actionsPortal={actionsPortal}
                />
              </TabsContent>
            </Tabs>
          </ScrollableDialogBody>
          <ScrollableDialogFooter>
            <div ref={setActionsPortal} className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end w-full" />
          </ScrollableDialogFooter>
        </div>
      </ScrollableDialogContent>
      <Dialog
        open={opened && pendingPin?.nodeId === node.id}
        onOpenChange={(open) => {
          if (!open) setPendingPin(undefined)
        }}
      >
        <DialogContent>
          <DialogTitle>{t('groupPicker.pinEditTitle')}</DialogTitle>
          <p>{t('groupPicker.pinEditHint', { names: pendingPin?.names })}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingPin(undefined)}>
              {t('confirmModal.cancel')}
            </Button>
            <Button
              disabled={updateNodeMutation.isPending}
              onClick={() => pendingPin && submitLink(pendingPin.link, pendingPin.confirmation)}
            >
              {t('confirmModal.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}

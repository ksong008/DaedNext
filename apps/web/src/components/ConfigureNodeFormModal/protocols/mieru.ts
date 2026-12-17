import type { ProtocolConfig } from './types'
import { generateMieruURL, isValidMieruCredential, isValidMieruHost, isValidMieruMtu, parseMieruUrl } from '@daeuniverse/dae-node-parser'
import { z } from 'zod'

const mieruSchema = z.object({
  host: z.string().trim().refine(isValidMieruHost),
  port: z.number().int().min(1).max(65535),
  username: z.string().refine(isValidMieruCredential),
  password: z.string().refine(isValidMieruCredential),
  name: z.string().optional(),
  profile: z.string().optional(),
  mtu: z.number().refine(isValidMieruMtu).optional(),
})

export type MieruFormValues = z.infer<typeof mieruSchema>

export const mieruProtocol: ProtocolConfig<MieruFormValues> = {
  id: 'mieru',
  label: 'Mieru',
  description: 'configureNode.mieruTransportHint',
  schema: mieruSchema,
  defaultValues: { host: '', port: 30775, username: '', password: '', name: '', profile: 'default' },
  generateLink: generateMieruURL,
  parseLink: parseMieruUrl,
  fields: [
    { name: 'host', label: 'configureNode.host', type: 'text', required: true },
    { name: 'port', label: 'configureNode.port', type: 'number', min: 1, max: 65535, required: true },
    { name: 'mtu', label: 'MTU', type: 'number', placeholder: '0 / 1280–1500' },
    { name: 'username', label: 'configureNode.username', type: 'text', required: true },
    { name: 'password', label: 'configureNode.password', type: 'password', required: true },
    { name: 'name', label: 'configureNode.name', type: 'text' },
  ],
}

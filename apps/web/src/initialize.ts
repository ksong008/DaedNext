import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { useEnsureDefaultResourcesMutation } from '~/apis'
import { interfacesQueryOptions } from '~/apis/resources/system'
import {
  DEFAULT_CONFIG_NAME,
  DEFAULT_CONFIG_WITH_LAN_INTERFACEs,
  DEFAULT_DNS,
  DEFAULT_DNS_NAME,
  DEFAULT_ROUTING,
  DEFAULT_ROUTING_NAME,
  MODE,
} from '~/constants'
import { useAPIClient } from '~/contexts'
import { isMockMode, MOCK_DEFAULT_IDS } from '~/mocks'
import { defaultResourcesAtom, modeAtom } from '~/store'
import { recommendedLanInterfaces } from '~/utils/interfaces'

export function useInitialize() {
  const ensureDefaultResourcesMutation = useEnsureDefaultResourcesMutation()
  const apiClient = useAPIClient()
  const queryClient = useQueryClient()

  return useCallback(async () => {
    // In mock mode, use mock default IDs directly
    if (isMockMode()) {
      modeAtom.set(MODE.rule)
      defaultResourcesAtom.set(MOCK_DEFAULT_IDS)
      return
    }

    const interfaces = await queryClient.fetchQuery(interfacesQueryOptions(apiClient))
    const lanInterfaces = recommendedLanInterfaces(interfaces)

    const { defaultConfigID, defaultDNSID, defaultGroupID, defaultRoutingID, mode } =
      await ensureDefaultResourcesMutation.mutateAsync({
        configName: DEFAULT_CONFIG_NAME,
        global: DEFAULT_CONFIG_WITH_LAN_INTERFACEs(lanInterfaces),
        dnsName: DEFAULT_DNS_NAME,
        dns: DEFAULT_DNS,
        routingName: DEFAULT_ROUTING_NAME,
        routing: DEFAULT_ROUTING,
        mode: MODE.simple,
      })

    modeAtom.set(mode as MODE)
    defaultResourcesAtom.set({ defaultConfigID, defaultDNSID, defaultGroupID, defaultRoutingID })
  }, [apiClient, ensureDefaultResourcesMutation, queryClient])
}

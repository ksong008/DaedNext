import { useCallback, useState } from 'react'

export { useMediaQuery } from './use-mobile'
export * from './useKeyboardShortcuts'
export * from './useNodeForm'
export * from './useSetValue'

export function useDisclosure(initialState = false) {
  const [opened, setOpened] = useState(initialState)

  const open = useCallback(() => setOpened(true), [])
  const close = useCallback(() => setOpened(false), [])
  const toggle = useCallback(() => setOpened((prev) => !prev), [])

  return [opened, { open, close, toggle }] as const
}

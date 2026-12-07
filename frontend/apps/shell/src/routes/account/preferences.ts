import { useCallback, useState } from 'react'

const START_PAGE_KEY = 'easybiz-start-page'
const DEFAULT_START_PAGE = '/'

/** The route the shell lands on after sign-in, persisted in localStorage. */
export function useStartPage() {
  const [startPage, setStartPageState] = useState(
    () => localStorage.getItem(START_PAGE_KEY) ?? DEFAULT_START_PAGE,
  )

  const setStartPage = useCallback((route: string) => {
    setStartPageState(route)
    localStorage.setItem(START_PAGE_KEY, route)
  }, [])

  return { startPage, setStartPage }
}

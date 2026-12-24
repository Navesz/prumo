import { useEffect } from 'react'

/** The name of the tab, in the language of the page. The file has it in English. */
export function useTitle(title: string): void {
  useEffect(() => {
    document.title = title
  }, [title])
}

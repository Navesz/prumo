import { errorCode } from './api.js'
import { useI18n } from './i18n/index.js'

/** What went wrong, in the reader's language: the server sends a code and English. */
export function Failure({ cause, otherwise }: { cause: unknown; otherwise?: string }) {
  const { m } = useI18n()
  const code = errorCode(cause) ?? ''
  const known = Object.entries(m.errors).find(([key]) => key === code)?.[1]
  return (
    <p role="status" aria-live="polite" className="text-sm text-(--color-falha-fg)">
      {known ?? otherwise ?? m.app.failed}
    </p>
  )
}

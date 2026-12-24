import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api.js'
import { newCommandId } from './command-id.js'
import { Failure } from './failure.js'
import { Rich, useI18n } from './i18n/index.js'
import { translate } from './i18n/server-text.js'

/**
 * The key screen.
 *
 * The warning at the top is not a disclaimer to be softened later. Prumo is a
 * vault whose security property is trust in the operator, not secrecy from the
 * operator, and the moment to say so is the moment somebody is about to paste a
 * key — not in a SECURITY.md they will never open.
 */

export const credentialKeys = {
  providers: ['providers'] as const,
  credentials: ['credentials'] as const,
}

export function Credentials() {
  const { m } = useI18n()
  const providers = useQuery({
    queryKey: credentialKeys.providers,
    queryFn: () => api.credential.providers(),
    staleTime: 5 * 60_000,
  })

  const credentials = useQuery({
    queryKey: credentialKeys.credentials,
    queryFn: () => api.credential.list(),
  })

  return (
    <section className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5">
      <header className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">{m.keys.title}</h2>
        <p className="rounded border-l-2 border-(--color-teto-fg) bg-background p-3 text-xs leading-relaxed text-muted-foreground">
          <strong className="text-foreground">{m.keys.warning}</strong>{' '}
          <Rich
            text={m.keys.warningText}
            parts={{ not: <strong className="text-foreground">{m.keys.not}</strong> }}
          />
          <br />
          <br />
          <Rich
            text={m.keys.dedicated}
            parts={{ only: <strong className="text-foreground">{m.keys.only}</strong> }}
          />
        </p>
      </header>

      <AddKey providers={providers.data?.providers ?? []} />

      {credentials.isPending ? (
        <p className="text-sm text-muted-foreground">{m.app.loading}</p>
      ) : credentials.data && credentials.data.credentials.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {credentials.data.credentials.map((credential) => (
            <StoredKey
              key={credential.id}
              credential={credential}
              notice={
                providers.data?.providers.find((p) => p.slug === credential.provider)?.notice ??
                null
              }
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{m.keys.none}</p>
      )}
    </section>
  )
}

type Provider = Awaited<ReturnType<typeof api.credential.providers>>['providers'][number]
type Credential = Awaited<ReturnType<typeof api.credential.list>>['credentials'][number]
type Verification = Awaited<ReturnType<typeof api.credential.add>>['verification']

function AddKey({ providers }: { providers: Provider[] }) {
  const { m } = useI18n()
  const queryClient = useQueryClient()
  const [slug, setSlug] = useState('')
  const [secret, setSecret] = useState('')
  const [label, setLabel] = useState('')
  const [result, setResult] = useState<Verification | null>(null)
  const [error, setError] = useState<unknown>(null)

  const chosen = providers.find((p) => p.slug === slug)

  const add = useMutation({
    retry: false,
    mutationFn: () =>
      api.credential.add({
        commandId: newCommandId(),
        provider: slug,
        secret,
        ...(label.trim() === '' ? {} : { label: label.trim() }),
      }),
    onSuccess: async (data) => {
      setError(null)
      setResult(data.verification)
      // The secret leaves component state the instant the request succeeds. It
      // was never in a query cache and it is not going into one now.
      setSecret('')
      await queryClient.invalidateQueries({ queryKey: credentialKeys.credentials })
    },
    onError: (cause: unknown) => {
      setResult(null)
      setError(cause)
    },
  })

  return (
    <form
      className="flex flex-col gap-3 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (slug !== '' && secret !== '') add.mutate()
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">{m.keys.provider}</span>
        <select
          required
          value={slug}
          onChange={(event) => {
            setSlug(event.target.value)
            setResult(null)
          }}
          className="w-full rounded border border-input bg-background px-3 py-2.5 text-sm"
        >
          <option value="">{m.keys.choose}</option>
          {providers.map((provider) => (
            <option key={provider.slug} value={provider.slug} disabled={!provider.active}>
              {provider.name}
              {provider.active ? '' : `, ${m.keys.disabled}`}
            </option>
          ))}
        </select>
      </label>

      {chosen?.notice && (
        <p
          role="status"
          aria-live="polite"
          className="rounded bg-background p-2 text-xs text-(--color-teto-fg)"
        >
          <Notice text={chosen.notice} />
        </p>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">{m.keys.key}</span>
        <input
          type="password"
          required
          autoComplete="off"
          spellCheck={false}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          placeholder={m.keys.paste}
          className="w-full rounded border border-input bg-background px-3 py-2.5 font-mono text-sm"
        />
        <span className="text-xs text-muted-foreground">{m.keys.keyHint}</span>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">{m.keys.label}</span>
        <input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          maxLength={80}
          className="w-full rounded border border-input bg-background px-3 py-2.5 text-sm"
        />
      </label>

      <button
        type="submit"
        disabled={add.isPending}
        className="rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
      >
        {add.isPending ? m.keys.storing : m.keys.store}
      </button>

      {result && <VerificationNote verification={result} />}
      {error !== null && <Failure cause={error} otherwise={m.keys.storeFailed} />}
    </form>
  )
}

/**
 * Seven outcomes, and only one of them means "the key is wrong".
 *
 * Collapsing these into a tick and a cross is what makes a user spend an hour
 * debugging a perfectly good key because the provider had not finished verifying
 * their organization.
 */
function VerificationNote({ verification }: { verification: Verification }) {
  const { m } = useI18n()
  return (
    <p
      role="status"
      aria-live="polite"
      className={`text-sm ${VERIFICATION_TONE[verification.status]}`}
    >
      {m.keys.verification[verification.status]}
    </p>
  )
}

const VERIFICATION_TONE: Record<Verification['status'], string> = {
  valid: 'text-(--color-pronto-fg)',
  invalid: 'text-(--color-falha-fg)',
  no_credit: 'text-(--color-teto-fg)',
  unverified_account: 'text-(--color-teto-fg)',
  rate_limited: 'text-(--color-espera-fg)',
  unavailable: 'text-(--color-espera-fg)',
  no_probe: 'text-(--color-espera-fg)',
}

/** What the database says about a provider. It keeps these in English. */
function Notice({ text }: { text: string }) {
  const { locale } = useI18n()
  const notice = translate(text, locale)
  return <span lang={notice.lang}>{notice.text}</span>
}

function StoredKey({ credential, notice }: { credential: Credential; notice: string | null }) {
  const { m } = useI18n()
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)

  const verify = useMutation({
    retry: false,
    mutationFn: () => api.credential.verify({ id: credential.id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: credentialKeys.credentials }),
  })

  const revoke = useMutation({
    retry: false,
    mutationFn: () => api.credential.revoke({ commandId: newCommandId(), id: credential.id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: credentialKeys.credentials }),
  })

  const status =
    credential.status === 'invalid'
      ? { label: m.keys.status.invalid, tone: 'text-(--color-falha-fg)' }
      : credential.verifiedAt
        ? { label: m.keys.status.checked, tone: 'text-(--color-pronto-fg)' }
        : { label: m.keys.status.unchecked, tone: 'text-(--color-espera-fg)' }

  return (
    <li className="flex flex-col gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm">
            {credential.provider}
            {credential.label ? ` · ${credential.label}` : ''}
          </p>
          <p className="font-mono text-xs text-muted-foreground">
            ····{credential.lastFour} · <span className={status.tone}>{status.label}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => verify.mutate()}
            disabled={verify.isPending}
            className="min-h-10 rounded-lg border border-input px-3 text-sm disabled:opacity-60"
          >
            {verify.isPending ? m.keys.checking : m.keys.check}
          </button>
          <button
            onClick={() => (confirming ? revoke.mutate() : setConfirming(true))}
            disabled={revoke.isPending}
            className="min-h-10 rounded-lg border border-input px-3 text-sm text-(--color-falha-fg) disabled:opacity-60"
          >
            {confirming ? m.keys.confirmRemove : m.keys.remove}
          </button>
        </div>
      </div>

      {confirming && (
        <p role="status" aria-live="polite" className="text-xs text-(--color-teto-fg)">
          <Rich text={m.keys.removeText} parts={{ not: <strong>{m.keys.not}</strong> }} />
        </p>
      )}

      {notice && (
        <p className="text-xs text-muted-foreground">
          <Notice text={notice} />
        </p>
      )}

      {verify.data && <VerificationNote verification={verify.data.verification} />}
    </li>
  )
}

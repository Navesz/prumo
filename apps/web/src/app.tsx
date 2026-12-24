import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api.js'
import { apiData } from './api-catalog.js'
import { newCommandId } from './command-id.js'
import { Credentials } from './credentials.js'
import { Failure } from './failure.js'
import { Rich, useI18n } from './i18n/index.js'
import { Masthead } from './masthead.js'
import { ModelPage } from './price-index/model-page.js'
import { money } from './price-index/money.js'
import { PriceIndex } from './price-index/price-index.js'
import { slugIn } from './price-index/slug.js'

/**
 * A self-hosted instance: the price index, and behind a sign-in the keys and the caps.
 *
 * Prices come first, with no account and no key. They are what tells somebody which
 * provider is worth an account, and keys and caps are what comes after that decision.
 */

const keys = {
  me: ['me'] as const,
  budgets: ['budgets'] as const,
  catalog: ['catalog'] as const,
}

type Screen = 'index' | 'settings'

/** Once per visit. The page is not open for thirty days. */
const NOW = new Date()

export function App() {
  const { m } = useI18n()
  const [screen, setScreen] = useState<Screen>('index')

  const session = useQuery({
    queryKey: keys.me,
    queryFn: () => api.auth.me(),
    refetchOnWindowFocus: true,
  })

  const user = session.data?.user ?? null

  return (
    <div className="page">
      <Masthead home="/">
        <nav className="flex items-center gap-1 text-sm">
          <Tab active={screen === 'index'} onClick={() => setScreen('index')}>
            {m.app.prices}
          </Tab>
          <Tab active={screen === 'settings'} onClick={() => setScreen('settings')}>
            {m.app.settings}
          </Tab>
        </nav>
      </Masthead>

      <main>
        {screen === 'index' ? (
          <Prices />
        ) : (
          <div className="mx-auto max-w-3xl py-8">
            {user ? (
              <Settings user={user} />
            ) : session.data?.httpsRequired ? (
              <HttpsRequired />
            ) : (
              <SignedOut registrationOpen={session.data?.registrationOpen ?? false} />
            )}
          </div>
        )}
      </main>
    </div>
  )
}

function Prices() {
  const { m } = useI18n()
  const catalog = useQuery({ queryKey: keys.catalog, queryFn: apiData, staleTime: 5 * 60_000 })
  const slug = slugIn(window.location.pathname.slice(1))
  const { search } = window.location

  if (catalog.isPending) {
    return (
      <p className="empty" role="status">
        {m.states.loading}
      </p>
    )
  }
  if (catalog.isError) {
    return (
      <div className="empty" role="alert">
        <p>
          <strong>{m.states.failed}</strong>
        </p>
        <p>{m.states.failedHint}</p>
        <button type="button" className="link" onClick={() => void catalog.refetch()}>
          {m.states.retry}
        </button>
      </div>
    )
  }
  return slug === null ? (
    <PriceIndex data={catalog.data} now={NOW} search={search} />
  ) : (
    <ModelPage data={catalog.data} slug={slug} now={NOW} search={search} />
  )
}

function Panel({ children }: { children: React.ReactNode }) {
  return <section className="rounded-lg border border-border bg-card p-5">{children}</section>
}

function Settings({ user }: { user: { email: string; role: string; timezone: string } }) {
  const { m } = useI18n()
  const queryClient = useQueryClient()

  const budgets = useQuery({ queryKey: keys.budgets, queryFn: () => api.budget.list() })

  const signOut = useMutation({
    retry: false,
    mutationFn: () => api.auth.signOut(),
    onSuccess: () => queryClient.invalidateQueries(),
  })

  return (
    <div className="flex flex-col gap-5">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm">{user.email}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {user.role} · {user.timezone}
            </p>
          </div>
          <button
            onClick={() => signOut.mutate()}
            className="min-h-10 rounded-lg border border-input px-3 text-sm"
          >
            {m.app.signOut}
          </button>
        </div>
      </Panel>

      <Credentials />

      <Panel>
        <h2 className="mb-1 text-sm font-medium">{m.app.caps}</h2>
        <p className="mb-4 text-xs text-muted-foreground">{m.app.capsText}</p>

        {budgets.isPending ? (
          <p className="text-sm text-muted-foreground">{m.app.loading}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {budgets.data?.budgets.map((budget) => (
              <BudgetRow key={budget.period} budget={budget} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}

/**
 * In place of the form, not next to it. The server would refuse the sign-in anyway;
 * by then the password would already have crossed the network in the clear.
 */
function HttpsRequired() {
  const { m } = useI18n()
  return (
    <Panel>
      <h2 className="mb-1 text-sm font-medium">{m.app.httpsTitle}</h2>
      <p className="max-w-prose text-sm text-muted-foreground">
        <Rich
          text={m.app.httpsText}
          parts={{ scheme: <code className="font-mono">https://</code> }}
        />
      </p>
      <p className="mt-3 max-w-prose text-xs text-muted-foreground">
        <Rich
          text={m.app.httpsOperator}
          parts={{ variable: <code className="font-mono">PRUMO_URL_PUBLICA</code> }}
        />
      </p>
    </Panel>
  )
}

function SignedOut({ registrationOpen }: { registrationOpen: boolean }) {
  const { m } = useI18n()
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<'sign-in' | 'register'>(
    registrationOpen ? 'register' : 'sign-in',
  )
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)

  const submit = useMutation({
    retry: false,
    mutationFn: async () => {
      if (mode === 'register') {
        return api.auth.register({
          commandId: newCommandId(),
          email,
          password,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        })
      }
      return api.auth.signIn({ email, password })
    },
    onSuccess: async () => {
      setError(null)
      await queryClient.invalidateQueries()
    },
    onError: setError,
  })

  return (
    <Panel>
      <p className="mb-4 text-xs text-muted-foreground">{m.app.accountText}</p>

      <div className="mb-4 flex gap-2 text-sm">
        {registrationOpen && (
          <Tab active={mode === 'register'} onClick={() => setMode('register')}>
            {m.app.register}
          </Tab>
        )}
        <Tab active={mode === 'sign-in'} onClick={() => setMode('sign-in')}>
          {m.app.signIn}
        </Tab>
      </div>

      <form
        className="flex max-w-sm flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          submit.mutate()
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">{m.app.email}</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">{m.app.passwordLabel}</span>
          <input
            type="password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            required
            minLength={12}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
          />
          <span className="text-xs text-muted-foreground">{m.app.passwordHint}</span>
        </label>

        <button
          type="submit"
          disabled={submit.isPending}
          className="mt-1 rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
        >
          {submit.isPending ? m.app.sending : mode === 'register' ? m.app.register : m.app.signIn}
        </button>

        {error !== null && <Failure cause={error} />}
      </form>
    </Panel>
  )
}

function BudgetRow({
  budget,
}: {
  budget: {
    period: 'month' | 'day'
    capNanoUsd: string
    spentNanoUsd: string
    reservedNanoUsd: string
  }
}) {
  const { m, locale } = useI18n()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState('')
  const usd = (nano: string) => money(BigInt(nano), 2, locale)

  const save = useMutation({
    retry: false,
    mutationFn: (usd: string) =>
      api.budget.setCap({
        commandId: newCommandId(),
        period: budget.period,
        capNanoUsd: usdToNano(usd),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.budgets }),
  })

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <div>
        <p className="text-sm">{m.app[budget.period]}</p>
        <p className="font-mono text-xs text-muted-foreground">
          {m.app.capLine(
            usd(budget.spentNanoUsd),
            usd(budget.reservedNanoUsd),
            usd(budget.capNanoUsd),
          )}
        </p>
      </div>

      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (draft.trim() !== '') save.mutate(draft.trim())
        }}
      >
        <input
          inputMode="decimal"
          placeholder="10.00"
          aria-label={m.app.newCap[budget.period]}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="w-24 min-h-10 rounded-lg border border-input bg-background px-2 text-right font-mono text-sm tabular-nums"
        />
        <button
          type="submit"
          disabled={save.isPending}
          className="min-h-10 rounded-lg border border-input px-3 text-sm disabled:opacity-60"
        >
          {m.app.save}
        </button>
      </form>
      {save.isError && <Failure cause={save.error} otherwise={m.app.capFormat} />}
    </li>
  )
}

function Tab({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={
        // Never by colour alone: the active tab also gains weight and a brass rule.
        active
          ? 'min-h-10 border-b-2 border-primary px-3 font-medium text-foreground'
          : 'min-h-10 border-b-2 border-transparent px-3 text-muted-foreground hover:text-foreground'
      }
    >
      {children}
    </button>
  )
}

/** "10.50" → "10500000000". No float ever enters the pipeline. */
function usdToNano(usd: string): string {
  const match = /^(\d+)(?:[.,](\d{1,9}))?$/.exec(usd)
  if (!match) throw new Error('Not an amount in dollars')

  const whole = BigInt(match[1] ?? '0')
  const fraction = BigInt((match[2] ?? '').padEnd(9, '0'))

  return (whole * 1_000_000_000n + fraction).toString(10)
}

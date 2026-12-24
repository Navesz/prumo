import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, formatUsd } from './api.js'
import { newCommandId } from './command-id.js'
import { Credentials } from './credentials.js'
import { Indice } from './features/precos/indice.js'

/**
 * The shape of the product, in the order a person actually needs it.
 *
 * First the prices, with no account and no key: that is what tells you which
 * providers are worth opening an account with. Keys and spending caps live under
 * Settings, behind a sign-in, because they are what you do AFTER deciding.
 *
 * The previous version had this backwards — the first thing on screen was a form
 * asking for an API key, before giving anybody a reason to hand one over.
 */

const keys = {
  me: ['me'] as const,
  budgets: ['budgets'] as const,
}

type Screen = 'index' | 'settings'

export function App() {
  const [screen, setScreen] = useState<Screen>('index')

  const session = useQuery({
    queryKey: keys.me,
    queryFn: () => api.auth.me(),
    refetchOnWindowFocus: true,
  })

  const user = session.data?.user ?? null

  return (
    <div className="min-h-dvh px-5 py-8 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline gap-3">
              <h1 className="text-3xl font-semibold tracking-tight">Prumo</h1>
              <span className="font-mono text-xs text-primary">M3</span>
            </div>
            <p className="max-w-xl text-sm text-muted-foreground">
              O preço real de gerar imagem com IA. Nenhuma geração existe ainda — é o próximo marco.
            </p>
          </div>

          <nav className="flex items-center gap-2 text-sm">
            <Tab active={screen === 'index'} onClick={() => setScreen('index')}>
              Preços
            </Tab>
            <Tab active={screen === 'settings'} onClick={() => setScreen('settings')}>
              Configurações
            </Tab>
          </nav>
        </header>

        {screen === 'index' ? (
          <Indice />
        ) : user ? (
          <Settings user={user} />
        ) : session.data?.httpsRequired ? (
          <HttpsRequired />
        ) : (
          <SignedOut registrationOpen={session.data?.registrationOpen ?? false} />
        )}
      </div>
    </div>
  )
}

function Panel({ children }: { children: React.ReactNode }) {
  return <section className="rounded-lg border border-border bg-card p-5">{children}</section>
}

function Settings({ user }: { user: { email: string; role: string; timezone: string } }) {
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
            Sair
          </button>
        </div>
      </Panel>

      <Credentials />

      <Panel>
        <h2 className="mb-1 text-sm font-medium">Tetos de gasto</h2>
        <p className="mb-4 text-xs text-muted-foreground">
          Uma conta nova começa com teto zero. Nada é gasto até alguém escrever um número — o
          contrário seria um sistema que gasta dinheiro que ninguém autorizou.
        </p>

        {budgets.isPending ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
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
  return (
    <Panel>
      <h2 className="mb-1 text-sm font-medium">Para entrar, abra por HTTPS</h2>
      <p className="max-w-prose text-sm text-muted-foreground">
        Esta página veio por HTTP comum, e a senha passaria pela rede sem cifra. Entre por um
        endereço <code className="font-mono">https://</code> ou na própria máquina onde o Prumo
        roda. O índice de preços continua aberto.
      </p>
      <p className="mt-3 max-w-prose text-xs text-muted-foreground">
        Quem cuida desta instância define o endereço em{' '}
        <code className="font-mono">PRUMO_URL_PUBLICA</code>.
      </p>
    </Panel>
  )
}

function SignedOut({ registrationOpen }: { registrationOpen: boolean }) {
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<'sign-in' | 'register'>(
    registrationOpen ? 'register' : 'sign-in',
  )
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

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
    onError: (cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'Algo falhou. Tente de novo.')
    },
  })

  return (
    <Panel>
      <p className="mb-4 text-xs text-muted-foreground">
        A conta serve para guardar chave e teto de gasto. O índice de preços continua aberto sem
        ela.
      </p>

      <div className="mb-4 flex gap-2 text-sm">
        {registrationOpen && (
          <Tab active={mode === 'register'} onClick={() => setMode('register')}>
            Criar conta
          </Tab>
        )}
        <Tab active={mode === 'sign-in'} onClick={() => setMode('sign-in')}>
          Entrar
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
          <span className="text-xs text-muted-foreground">E-mail</span>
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
          <span className="text-xs text-muted-foreground">Senha</span>
          <input
            type="password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            required
            minLength={12}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
          />
          <span className="text-xs text-muted-foreground">Mínimo de 12 caracteres.</span>
        </label>

        <button
          type="submit"
          disabled={submit.isPending}
          className="mt-1 rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
        >
          {submit.isPending ? 'Enviando…' : mode === 'register' ? 'Criar conta' : 'Entrar'}
        </button>

        {error && (
          <p role="status" aria-live="polite" className="text-sm text-(--color-falha-fg)">
            {error}
          </p>
        )}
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
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState('')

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
        <p className="text-sm">{budget.period === 'month' ? 'Mês' : 'Dia'}</p>
        <p className="font-mono text-xs text-muted-foreground">
          gasto {formatUsd(budget.spentNanoUsd)} · reservado {formatUsd(budget.reservedNanoUsd)} ·
          teto {formatUsd(budget.capNanoUsd)}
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
          aria-label={`Novo teto em dólares para ${budget.period === 'month' ? 'o mês' : 'o dia'}`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="w-24 min-h-10 rounded-lg border border-input bg-background px-2 text-right font-mono text-sm tabular-nums"
        />
        <button
          type="submit"
          disabled={save.isPending}
          className="min-h-10 rounded-lg border border-input px-3 text-sm disabled:opacity-60"
        >
          Salvar
        </button>
      </form>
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
        // Estado por COR SOZINHA a 1,42:1 não identifica nada (WCAG 1.4.11 pede
        // 3:1). A aba ativa ganha peso, cor de tinta cheia e uma régua de latão
        // embaixo — três canais, nenhum deles só matiz.
        active
          ? 'min-h-10 rounded-lg border-b-2 border-primary px-3 font-medium text-foreground'
          : 'min-h-10 rounded-lg border-b-2 border-transparent px-3 text-muted-foreground hover:text-foreground'
      }
    >
      {children}
    </button>
  )
}

/** "10.50" → "10500000000". No float ever enters the pipeline. */
function usdToNano(usd: string): string {
  const match = /^(\d+)(?:[.,](\d{1,9}))?$/.exec(usd)
  if (!match) throw new Error('Escreva um valor como 10.50')

  const whole = BigInt(match[1] ?? '0')
  const fraction = BigInt((match[2] ?? '').padEnd(9, '0'))

  return (whole * 1_000_000_000n + fraction).toString(10)
}

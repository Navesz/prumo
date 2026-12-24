/**
 * Every word on the screen, in English. This file is the original: its shape is the type
 * the other languages have to match, so a key that one of them misses does not compile.
 *
 * `{name}` marks where a value goes. In a plain sentence the function fills it; where the
 * value is styled on its own, `Rich` puts an element there.
 */
export const en = {
  site: {
    tagline: 'price index of AI image models',
    description: (models: number, providers: string, compared: number) =>
      `What one image costs in ${models} AI image models, read once a day from ${providers}. ${compared} of them are sold by more than one, side by side. Every price with its formula, source and date.`,
    home: 'Prumo, all prices',
    readOn: (day: string) => `Read on ${day}`,
    language: 'Language',
    skip: 'Skip to the prices',
    noScript: 'This page is complete without JavaScript, except for the controls.',
  },

  title: (images: string, size: string, one: boolean) =>
    one ? `What one image costs at ${size}` : `What ${images} images cost at ${size}`,
  answer: '{model} costs {low} at {cheap} and {high} at {dear}. Same model, {factor} the price.',
  answerSame: 'No model here costs more at one provider than at another at this size.',
  answerNone: (providers: number) =>
    `None of these is sold by more than one of the ${providers} providers read, so there is nothing to compare yet.`,
  coverage: (models: number, providers: number) =>
    `${models} ${models === 1 ? 'model is' : 'models are'} sold by two or more of the ${providers} providers read.`,

  conditions: {
    legend: 'Conditions',
    change: 'Change',
    size: 'Size',
    steps: 'Steps',
    images: 'Images',
    job: 'Job',
    ownSteps: "Each model's own",
    ownStepsShort: 'own steps',
    stepsValue: (n: number) => (n === 1 ? '1 step' : `${n} steps`),
    imagesValue: (n: string, one: boolean) => (one ? '1 image' : `${n} images`),
    other: 'Other',
    width: 'Width in pixels',
    height: 'Height in pixels',
    stepsInput: 'Number of steps',
    imagesInput: 'Number of images',
    stepsHint: 'Changes only the models billed by step.',
    reset: 'Back to the default',
    jobs: { generate: 'Generate', edit: 'Edit', tool: 'Tools' },
  },

  filters: {
    label: 'Filter the table',
    search: 'Search a model',
    searchPlaceholder: 'flux, seedream, nano banana',
    provider: 'Provider',
    allProviders: 'All providers',
    unpriced: (n: string, one: boolean) =>
      one ? '1 more has no price to rank.' : `${n} more have no price to rank.`,
    show: 'Show them',
    hide: 'Hide them',
    clear: 'Clear',
    found: (n: string, one: boolean) => (one ? '1 model' : `${n} models`),
    none: 'No model matches.',
    noneHint: 'Search, provider and job apply together.',
  },

  table: {
    caption: (images: string, size: string) =>
      `Image models with the lowest and the highest price for ${images} images at ${size}, by provider.`,
    model: 'Model',
    lowest: 'Lowest',
    highest: 'Highest',
    gap: 'Gap',
    scale: 'US$, logarithmic',
    same: 'same',
    sortBy: { gap: 'Sort by gap', price: 'Sort by price', name: 'Sort by name' },
    sortMenu: { gap: 'By gap', price: 'By price', name: 'By name' },
    alone: (n: string) => `Read at one provider only (${n})`,
    showAll: (n: string) => `Show all ${n}`,
    details: (model: string) => `Prices and sources of ${model}`,
    spread: (low: string, high: string) => `from ${low} to ${high}`,
    until: (day: string) => `until ${day}`,
  },

  missing: {
    not_published: 'not published',
    published_not_parsed: 'not billed per image',
    billed_per_token: 'billed per token',
    billed_by_time: 'billed by time',
    not_verified: 'not verified',
    size_not_offered: 'size not offered',
    out_of_date: 'out of date',
  },
  missingLong: {
    not_published: 'have no published price',
    published_not_parsed: 'are billed by something else: a layer, a batch, a block of megapixels',
    billed_per_token: 'are billed per token, and the provider does not say how many an image takes',
    billed_by_time: 'are billed per second of computing',
    not_verified: 'have a price that its own page puts in doubt',
    size_not_offered: 'have no price for this size',
    out_of_date: 'have a price read more than 30 days ago',
  },

  offer: {
    howItIsBilled: 'How it is billed',
    source: 'Source',
    route: 'Route',
    price: 'Price',
    readOn: (day: string) => `read on ${day}`,
    methods: {
      api: 'price list',
      doc: 'price page',
      measured: 'measured',
      estimated: 'estimated',
    },
    since: (day: string) => `Same price since ${day}`,
    retires: (provider: string, day: string) => `${provider} stops serving this on ${day}.`,
    stale: 'Read more than 30 days ago, so it is not ranked.',
    watermark: 'Every picture carries SynthID, a watermark you cannot see or remove.',
    correct: 'Report a wrong price',
    allSizes: 'All sizes and the price history',
    opensProvider: "opens the provider's page",
  },

  formula: {
    perImage: 'per image',
    megapixels: (n: string) => `${n} MP`,
    stepsOf: (steps: number, reference: number) => `(${steps} ÷ ${reference} steps)`,
    steps: (n: number) => (n === 1 ? '1 step' : `${n} steps`),
    firstMegapixel: 'for the first MP',
    roundedUp: 'rounded up',
    upTo: (size: string) => `up to ${size}`,
    anySize: 'any size',
    above: (size: string) => `above ${size}`,
    tokens: (n: string) => `${n} tokens`,
    inputPicture: 'for the picture you send',
    mode: (mode: string) => `${mode} mode, the cheapest one`,
    images: (n: string) => `${n} images`,
  },

  model: {
    back: 'All prices',
    answer: '{images}: {low} at {cheap}, {high} at {dear}. That is {factor} the price.',
    answerOne: '{images}: {low} at {providers}.',
    title: (model: string) => `${model}: price per image by provider`,
    description: (model: string, low: string, provider: string) =>
      `One 1024 × 1024 image of ${model} costs ${low} at ${provider}. Every price with its formula, source and date.`,
    descriptionNoPrice: (model: string) =>
      `Where ${model} is sold, how each provider bills it, with source and date.`,
    offers: 'Where it is sold',
    bySize: 'The same prices at other sizes',
    bySizeHint: 'US$ for the number of images above. The lowest of each column is marked.',
    history: 'Price history',
    historyHint: 'US$ under the conditions above, for the routes whose price has moved.',
    allStill: (day: string) =>
      `None of these prices has changed since the first reading, on ${day}.`,
    othersStill: (n: string, day: string, one: boolean) =>
      one
        ? `The other route has not changed since the first reading, on ${day}.`
        : `The other ${n} routes have not changed since the first reading, on ${day}.`,
    changedOn: (day: string) => `Last change on ${day}`,
    gone: (day: string) => `No price since ${day}`,
    noHistory: 'The history did not load.',
    jobs: { generate: 'Generate', edit: 'Edit a picture', tool: 'Tool' },
    unknown: 'No model at this address.',
    unknownHint: 'It may have been withdrawn by the provider, or renamed.',
    chart: (route: string, from: string, to: string) =>
      `${route}: ${from} on the first day, ${to} today`,
  },

  about: {
    outside: 'What is not here',
    outsideCount: (n: string) => `${n} models were read and have no price for one image:`,
    unread: (names: string) => `Not read here yet: ${names}.`,
    how: 'How to read this',
    howText:
      'Prices are read once a day from what each provider publishes. Nothing is measured: no image was bought to check one. A price older than 30 days leaves the ranking.',
    comparable:
      'Two prices are compared only when the model, the job and the mode are the same. Not every model makes every size: the number is what the rule of the provider gives, and the page behind it says which sizes it takes.',
    readings: 'Last reading',
    never: 'not read yet',
    refused: (day: string) => `The reading of ${day} failed, so this is the last good one.`,
    pricedOf: (priced: string, models: string) => `${priced} of ${models} with a price per image`,
    data: 'Take the data',
    dataText:
      'All of it is in {file}: formula, source, date and method of each price, under CC BY 4.0. {history} has every change.',
    format: 'Format',
    contribute: 'Found a wrong price? {report} with the page that says otherwise.',
    report: 'Report it',
    code: 'Source code',
  },

  states: {
    loading: 'Loading the prices',
    failed: 'The prices did not load.',
    failedHint: 'Check the connection and try again.',
    retry: 'Try again',
    empty: 'The index is empty.',
    emptyHint: 'Run {command} to read the prices.',
    readingStopped: 'The daily reading has stopped. The old prices are below, with their dates.',
    allStale: 'No price is less than 30 days old.',
  },

  app: {
    prices: 'Prices',
    settings: 'Settings',
    loading: 'Loading…',
    signOut: 'Sign out',
    caps: 'Spending caps',
    capsText:
      'A new account starts with a cap of zero. Nothing is spent until somebody writes a number.',
    month: 'Month',
    day: 'Day',
    capLine: (spent: string, reserved: string, cap: string) =>
      `spent ${spent} · reserved ${reserved} · cap ${cap}`,
    newCap: { month: 'New monthly cap in dollars', day: 'New daily cap in dollars' },
    capFormat: 'Write an amount like 10.50',
    save: 'Save',
    httpsTitle: 'To sign in, open this page over HTTPS',
    httpsText:
      'It came over plain HTTP, and the password would cross the network unencrypted. Sign in from an {scheme} address, or on the machine Prumo runs on. The price index stays open.',
    httpsOperator: 'Whoever runs this instance sets the address in {variable}.',
    accountText:
      'The account holds your keys and your spending caps. The price index is open without one.',
    register: 'Create an account',
    signIn: 'Sign in',
    email: 'E-mail',
    passwordLabel: 'Password',
    passwordHint: 'At least 12 characters.',
    sending: 'Sending…',
    failed: 'Something failed. Try again.',
  },

  keys: {
    title: 'Your API keys',
    warning: 'Whoever hosts this instance can read your keys.',
    warningText:
      'They are encrypted in the database, which protects them from a dump, a leaked backup or a restored copy. It does {not} protect them from the server itself, because the key that opens them lives on the same machine. If you do not trust who runs this instance, do not paste a key here: run your own.',
    not: 'not',
    dedicated:
      'Create a key {only}, with a spending limit in the provider’s dashboard. Prumo’s cap is worth nothing if the key leaks: it is used directly on the provider’s API.',
    only: 'just for Prumo',
    none: 'No key stored. Without one there is no way to generate an image.',
    provider: 'Provider',
    choose: 'Choose…',
    disabled: 'switched off',
    key: 'Key',
    paste: 'paste it here',
    keyHint:
      'It is stored encrypted and never comes back to the screen, not even masked. After you save it, only the last four characters are shown.',
    label: 'Nickname (optional)',
    store: 'Store the key',
    storing: 'Storing and checking…',
    storeFailed: 'The key could not be stored.',
    check: 'Check',
    checking: 'Checking…',
    remove: 'Remove',
    confirmRemove: 'Confirm removal',
    removeText:
      'This removes the key from Prumo and does {not} revoke it at the provider. If it leaked, rotate it in the provider’s dashboard: that is the only real fix.',
    status: { invalid: 'refused by the provider', checked: 'checked', unchecked: 'not checked' },
    verification: {
      valid: 'Checked: the provider accepted the key.',
      invalid: 'The provider refused this key.',
      no_credit: 'The key works, and the provider account is out of credit.',
      unverified_account:
        'The key is valid, and the provider has not verified your account yet. The key is not the problem.',
      rate_limited:
        'The provider is limiting requests right now. The key was stored; check it later.',
      unavailable: 'The provider did not answer. The key was stored and is still to be checked.',
      no_probe:
        'Stored. This provider has no cheap way to check a key, so it stays unchecked until the first image.',
    },
  },

  /** By the code of the API's answer. The text the server sends is English only. */
  errors: {
    NOT_AUTHENTICATED: 'Sign in to continue.',
    REGISTRATION_CLOSED: 'This instance runs in personal mode and already has its owner.',
    EMAIL_TAKEN: 'That e-mail already has an account.',
    INVALID_CREDENTIALS: 'E-mail or password is wrong.',
    HTTPS_REQUIRED: 'Signing in needs an https:// address.',
    TOO_MANY_ATTEMPTS: 'Too many attempts. Wait a few minutes and try again.',
    UNKNOWN_PROVIDER: 'There is no provider by that name.',
    PROVIDER_DISABLED: 'This provider is switched off in this instance.',
    CREDENTIAL_DUPLICATE: 'That key is already stored for this provider.',
    CREDENTIAL_NOT_FOUND: 'There is no such key any more.',
  },
}

type Widened<T> = T extends string
  ? string
  : T extends (...args: infer Args) => string
    ? (...args: Args) => string
    : { readonly [Key in keyof T]: Widened<T[Key]> }

export type Messages = Widened<typeof en>

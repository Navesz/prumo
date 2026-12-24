import type { Messages } from './en.js'

/** The same words in Portuguese. A key missing here is a compile error. */
export const ptBR: Messages = {
  site: {
    tagline: 'índice de preço dos modelos de imagem com IA',
    description: (models, providers, compared) =>
      `Quanto custa uma imagem em ${models} modelos de IA, lido uma vez por dia de ${providers}. ${compared} deles estão em mais de um, lado a lado. Cada preço com fórmula, fonte e data.`,
    home: 'Prumo, todos os preços',
    readOn: (day) => `Lido em ${day}`,
    language: 'Idioma',
    skip: 'Pular para os preços',
    noScript: 'A página está completa sem JavaScript, menos os controles.',
  },

  title: (images, size, one) =>
    one ? `Quanto custa uma imagem de ${size}` : `Quanto custam ${images} imagens de ${size}`,
  answer:
    '{model} custa {low} na {cheap} e {high} na {dear}. O mesmo modelo, por {factor} o preço.',
  answerSame: 'Neste tamanho, nenhum modelo custa mais em um provedor do que em outro.',
  answerNone: (providers) =>
    `Nenhum destes está à venda em mais de um dos ${providers} provedores lidos, então ainda não há o que comparar.`,
  coverage: (models, providers) =>
    models === 1
      ? `1 modelo está à venda em dois ou mais dos ${providers} provedores lidos.`
      : `${models} modelos estão à venda em dois ou mais dos ${providers} provedores lidos.`,

  conditions: {
    legend: 'Condições',
    change: 'Mudar',
    size: 'Tamanho',
    steps: 'Passos',
    images: 'Imagens',
    job: 'Tarefa',
    ownSteps: 'Os de cada modelo',
    ownStepsShort: 'passos próprios',
    stepsValue: (n) => (n === 1 ? '1 passo' : `${n} passos`),
    imagesValue: (n, one) => (one ? '1 imagem' : `${n} imagens`),
    other: 'Outro',
    width: 'Largura em pixels',
    height: 'Altura em pixels',
    stepsInput: 'Número de passos',
    imagesInput: 'Número de imagens',
    stepsHint: 'Só muda os modelos cobrados por passo.',
    reset: 'Voltar ao padrão',
    jobs: { generate: 'Gerar', edit: 'Editar', tool: 'Ferramentas' },
  },

  filters: {
    label: 'Filtrar a tabela',
    search: 'Buscar um modelo',
    searchPlaceholder: 'flux, seedream, nano banana',
    provider: 'Provedor',
    allProviders: 'Todos os provedores',
    unpriced: (n, one) =>
      one ? 'Mais 1 não tem preço para o ranking.' : `Mais ${n} não têm preço para o ranking.`,
    show: 'Mostrar',
    hide: 'Esconder',
    clear: 'Limpar',
    found: (n, one) => (one ? '1 modelo' : `${n} modelos`),
    none: 'Nenhum modelo encontrado.',
    noneHint: 'Busca, provedor e tarefa valem ao mesmo tempo.',
  },

  table: {
    caption: (images, size) =>
      `Modelos de imagem com o menor e o maior preço de ${images} imagens de ${size}, por provedor.`,
    model: 'Modelo',
    lowest: 'Menor',
    highest: 'Maior',
    gap: 'Diferença',
    scale: 'US$, escala logarítmica',
    same: 'igual',
    sortBy: {
      gap: 'Ordenar por diferença',
      price: 'Ordenar por preço',
      name: 'Ordenar por nome',
    },
    sortMenu: { gap: 'Por diferença', price: 'Por preço', name: 'Por nome' },
    alone: (n) => `Lidos em um provedor só (${n})`,
    showAll: (n) => `Mostrar todos os ${n}`,
    details: (model) => `Preços e fontes de ${model}`,
    spread: (low, high) => `de ${low} a ${high}`,
    until: (day) => `até ${day}`,
  },

  missing: {
    not_published: 'não publicado',
    published_not_parsed: 'não cobra por imagem',
    billed_per_token: 'cobra por token',
    billed_by_time: 'cobra por tempo',
    not_verified: 'não verificado',
    size_not_offered: 'não faz este tamanho',
    out_of_date: 'vencido',
  },
  missingLong: {
    not_published: 'não têm preço publicado',
    published_not_parsed: 'cobram por outra coisa: camada, lote, bloco de megapixels',
    billed_per_token: 'cobram por token, e o provedor não diz quantos uma imagem gasta',
    billed_by_time: 'cobram por segundo de processamento',
    not_verified: 'têm um preço que a própria página põe em dúvida',
    size_not_offered: 'não têm preço para este tamanho',
    out_of_date: 'têm um preço lido há mais de 30 dias',
  },

  offer: {
    howItIsBilled: 'Como é cobrado',
    source: 'Fonte',
    route: 'Rota',
    price: 'Preço',
    readOn: (day) => `lido em ${day}`,
    methods: {
      api: 'lista de preços',
      doc: 'página de preço',
      measured: 'medido',
      estimated: 'estimado',
    },
    since: (day) => `Mesmo preço desde ${day}`,
    retires: (provider, day) => `A ${provider} desliga esta rota em ${day}.`,
    stale: 'Lido há mais de 30 dias, por isso está fora do ranking.',
    watermark: 'Toda imagem sai com SynthID, uma marca que não se vê nem se remove.',
    correct: 'Avisar de um preço errado',
    allSizes: 'Todos os tamanhos e o histórico',
    opensProvider: 'abre a página do provedor',
  },

  formula: {
    perImage: 'por imagem',
    megapixels: (n) => `${n} MP`,
    stepsOf: (steps, reference) => `(${steps} ÷ ${reference} passos)`,
    steps: (n) => (n === 1 ? '1 passo' : `${n} passos`),
    firstMegapixel: 'pelo primeiro MP',
    roundedUp: 'arredondado para cima',
    upTo: (size) => `até ${size}`,
    anySize: 'qualquer tamanho',
    above: (size) => `acima de ${size}`,
    tokens: (n) => `${n} tokens`,
    inputPicture: 'pela imagem que você envia',
    mode: (mode) => `modo ${mode}, o mais barato`,
    images: (n) => `${n} imagens`,
  },

  model: {
    back: 'Todos os preços',
    answer: '{images}: {low} na {cheap}, {high} na {dear}. É {factor} o preço.',
    answerOne: '{images}: {low} na {providers}.',
    title: (model) => `${model}: preço por imagem em cada provedor`,
    description: (model, low, provider) =>
      `Uma imagem de 1024 × 1024 do ${model} custa ${low} na ${provider}. Cada preço com fórmula, fonte e data.`,
    descriptionNoPrice: (model) =>
      `Onde o ${model} é vendido e como cada provedor cobra, com fonte e data.`,
    offers: 'Onde é vendido',
    bySize: 'Os mesmos preços em outros tamanhos',
    bySizeHint: 'US$ pelo número de imagens acima. O menor de cada coluna está marcado.',
    history: 'Histórico de preço',
    historyHint: 'US$ nas condições acima, das rotas cujo preço mudou.',
    allStill: (day) => `Nenhum destes preços mudou desde a primeira leitura, em ${day}.`,
    othersStill: (n, day, one) =>
      one
        ? `A outra rota não mudou desde a primeira leitura, em ${day}.`
        : `As outras ${n} rotas não mudaram desde a primeira leitura, em ${day}.`,
    changedOn: (day) => `Última mudança em ${day}`,
    gone: (day) => `Sem preço desde ${day}`,
    noHistory: 'O histórico não carregou.',
    jobs: { generate: 'Gerar', edit: 'Editar uma imagem', tool: 'Ferramenta' },
    unknown: 'Nenhum modelo neste endereço.',
    unknownHint: 'O provedor pode ter retirado ou mudado o nome dele.',
    chart: (route, from, to) => `${route}: ${from} no primeiro dia, ${to} hoje`,
  },

  about: {
    outside: 'O que não está aqui',
    outsideCount: (n) => `${n} modelos foram lidos e não têm preço para uma imagem:`,
    unread: (names) => `Ainda não lidos aqui: ${names}.`,
    how: 'Como ler esta página',
    howText:
      'Os preços são lidos uma vez por dia do que cada provedor publica. Nada é medido: nenhuma imagem foi comprada para conferir. Um preço com mais de 30 dias sai do ranking.',
    comparable:
      'Dois preços só são comparados quando o modelo, a tarefa e o modo são os mesmos. Nem todo modelo faz todo tamanho: o número é o que a regra do provedor dá, e a página dele diz quais tamanhos aceita.',
    readings: 'Última leitura',
    never: 'ainda não lido',
    refused: (day) => `A leitura de ${day} falhou, então esta é a última que deu certo.`,
    pricedOf: (priced, models) => `${priced} de ${models} com preço por imagem`,
    data: 'Leve os dados',
    dataText:
      'Está tudo em {file}: fórmula, fonte, data e método de cada preço, sob CC BY 4.0. O {history} tem cada mudança.',
    format: 'Formato',
    contribute: 'Achou um preço errado? {report} com a página que diz outra coisa.',
    report: 'Avise',
    code: 'Código-fonte',
  },

  states: {
    loading: 'Carregando os preços',
    failed: 'Os preços não carregaram.',
    failedHint: 'Confira a conexão e tente de novo.',
    retry: 'Tentar de novo',
    empty: 'O índice está vazio.',
    emptyHint: 'Rode {command} para ler os preços.',
    readingStopped: 'A leitura diária parou. Os preços antigos estão abaixo, com as datas.',
    allStale: 'Nenhum preço tem menos de 30 dias.',
  },

  app: {
    prices: 'Preços',
    settings: 'Configurações',
    loading: 'Carregando…',
    signOut: 'Sair',
    caps: 'Tetos de gasto',
    capsText: 'Uma conta nova começa com teto zero. Nada é gasto até alguém escrever um número.',
    month: 'Mês',
    day: 'Dia',
    capLine: (spent, reserved, cap) => `gasto ${spent} · reservado ${reserved} · teto ${cap}`,
    newCap: { month: 'Novo teto mensal em dólares', day: 'Novo teto diário em dólares' },
    capFormat: 'Escreva um valor como 10.50',
    save: 'Salvar',
    httpsTitle: 'Para entrar, abra por HTTPS',
    httpsText:
      'Esta página veio por HTTP comum, e a senha passaria pela rede sem cifra. Entre por um endereço {scheme} ou na própria máquina onde o Prumo roda. O índice de preços continua aberto.',
    httpsOperator: 'Quem cuida desta instância define o endereço em {variable}.',
    accountText:
      'A conta guarda as suas chaves e os tetos de gasto. O índice de preços é aberto sem ela.',
    register: 'Criar conta',
    signIn: 'Entrar',
    email: 'E-mail',
    passwordLabel: 'Senha',
    passwordHint: 'Mínimo de 12 caracteres.',
    sending: 'Enviando…',
    failed: 'Algo falhou. Tente de novo.',
  },

  keys: {
    title: 'Suas chaves de API',
    warning: 'Quem hospeda esta instância consegue ler as suas chaves.',
    warningText:
      'Elas são cifradas no banco, o que protege contra dump, backup vazado e cópia restaurada. Isso {not} protege contra o próprio servidor, porque a chave que abre tudo vive na mesma máquina. Se você não confia em quem opera esta instância, não cole uma chave aqui: suba a sua.',
    not: 'não',
    dedicated:
      'Crie uma chave {only}, com limite de gasto no painel do provedor. O teto do Prumo não vale nada se a chave vazar: ela é usada direto na API do provedor.',
    only: 'só para o Prumo',
    none: 'Nenhuma chave guardada. Sem pelo menos uma, não há como gerar imagem.',
    provider: 'Provedor',
    choose: 'Escolha…',
    disabled: 'desativado',
    key: 'Chave',
    paste: 'cole aqui',
    keyHint:
      'Ela é guardada cifrada e nunca volta para a tela, nem mascarada. Depois de salvar, só os quatro últimos caracteres aparecem.',
    label: 'Apelido (opcional)',
    store: 'Guardar chave',
    storing: 'Guardando e conferindo…',
    storeFailed: 'Não deu para guardar a chave.',
    check: 'Conferir',
    checking: 'Conferindo…',
    remove: 'Remover',
    confirmRemove: 'Confirmar remoção',
    removeText:
      'Isto remove a chave do Prumo e {not} a revoga no provedor. Se ela vazou, troque no painel do provedor: é o único conserto de verdade.',
    status: { invalid: 'recusada pelo provedor', checked: 'conferida', unchecked: 'por conferir' },
    verification: {
      valid: 'Chave conferida: o provedor aceitou.',
      invalid: 'O provedor recusou esta chave.',
      no_credit: 'A chave funciona, mas a conta está sem crédito no provedor.',
      unverified_account:
        'A chave é válida, mas o provedor ainda não verificou a sua conta. O problema não é a chave.',
      rate_limited:
        'O provedor está limitando os pedidos agora. A chave foi guardada; dá para conferir depois.',
      unavailable: 'O provedor não respondeu. A chave foi guardada e continua por conferir.',
      no_probe:
        'Guardada. Este provedor não tem um jeito barato de conferir uma chave, então ela fica por conferir até a primeira imagem.',
    },
  },

  errors: {
    NOT_AUTHENTICATED: 'Entre para continuar.',
    REGISTRATION_CLOSED: 'Esta instância está em modo pessoal e já tem dono.',
    EMAIL_TAKEN: 'Esse e-mail já tem conta.',
    INVALID_CREDENTIALS: 'E-mail ou senha errados.',
    HTTPS_REQUIRED: 'Para entrar é preciso um endereço https://.',
    TOO_MANY_ATTEMPTS: 'Tentativas demais. Espere alguns minutos e tente de novo.',
    UNKNOWN_PROVIDER: 'Não existe provedor com esse nome.',
    PROVIDER_DISABLED: 'Este provedor está desativado nesta instância.',
    CREDENTIAL_DUPLICATE: 'Essa chave já está guardada para este provedor.',
    CREDENTIAL_NOT_FOUND: 'Essa chave não existe mais.',
  },
}

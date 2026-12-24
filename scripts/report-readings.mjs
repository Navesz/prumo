#!/usr/bin/env node
// Opens an issue when a provider could not be read, and closes it when it can again.
//
//   node scripts/report-readings.mjs data/report.json
//
// The page keeps working on the last good prices, which is the reason somebody has to be
// told: nothing looks broken, and in thirty days the prices leave the ranking. One issue
// per provider, however many days it lasts. Uses `gh`, so it needs GH_TOKEN and GH_REPO.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const titleFor = (provider) => `[Collector]: ${provider} could not be read`

/** What to do, from today's reports and the issues that are open. */
export function decide(reports, openIssues, runUrl) {
  return reports.flatMap(({ provider, refusedBecause, errors }) => {
    const title = titleFor(provider)
    const issue = openIssues.find((open) => open.title === title)

    if (refusedBecause === null) return issue ? [{ do: 'close', number: issue.number }] : []
    if (issue) return []
    return [
      {
        do: 'open',
        title,
        body: [
          `Today's reading of \`${provider}\` was thrown away: ${refusedBecause}.`,
          '',
          'The public index still shows the last good prices of this provider, with their own dates. They leave the ranking thirty days after they were read.',
          '',
          `The collector is \`apps/server/src/collectors/${provider}.ts\`. Its rules are in ADR 0015. [The run that failed](${runUrl}).`,
          ...(errors.length > 0
            ? ['', '```text', ...errors.slice(0, 20).map((e) => e.replaceAll('```', "'''")), '```']
            : []),
          '',
          'This issue closes by itself when the provider is read again.',
        ].join('\n'),
      },
    ]
  })
}

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' })

function main([file]) {
  const reports = JSON.parse(readFileSync(file, 'utf8'))
  const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: run } = process.env
  const open = JSON.parse(
    gh('issue', 'list', '--state', 'open', '--limit', '500', '--json', 'number,title'),
  )

  const actions = decide(reports, open, `${server}/${repo}/actions/runs/${run}`)
  for (const action of actions) {
    if (action.do === 'open') {
      process.stdout.write(gh('issue', 'create', '--title', action.title, '--body', action.body))
    } else {
      const comment = `Read again on ${new Date().toISOString().slice(0, 10)}.`
      gh('issue', 'close', String(action.number), '--comment', comment)
      process.stdout.write(`closed #${action.number}\n`)
    }
  }
  if (actions.length === 0) process.stdout.write('Nothing to report.\n')
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2))

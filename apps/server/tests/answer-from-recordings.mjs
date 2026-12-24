// Gives a whole process the recorded answers of the providers, for a command that has no
// option for it:
//
//   node --import ./apps/server/tests/answer-from-recordings.mjs scripts/coletar.mjs
import { recorded } from './recorded-providers.ts'

globalThis.fetch = recorded

# Security policy

Prumo is a custodian of paid third-party API keys. A user pastes a fal.ai, Replicate, OpenAI, BFL, Runware, WaveSpeed, KIE.ai, Google, Together, Novita, DeepInfra or Segmind key, and from that moment the server holds a credential that spends that person's money. That single fact is why this document is longer and blunter than the security policy of a normal pre-1.0 project.

> **Whoever operates a Prumo instance can read the provider API keys of every user on that instance.**

That sentence is not softened anywhere. The screen where a key is pasted says it too, before the field, and shipping that screen without it is a release blocker, not a copy decision. Prumo is a vault whose security property is _trust in the operator_, not secrecy from the operator. If you cannot accept that about an instance, do not paste a key into it; run your own.

## What exists, so you know what this policy is describing

Three things run today:

- **The public price index**, <https://navesz.github.io/prumo/>. Files on GitHub Pages: no server of ours, no account, no key.
- **The workflow that feeds it.** It reads three providers' public pages once a day, without a key, and writes to the `catalog-data` branch.
- **A self-hosted instance**: the same index, accounts and sessions, the key vault, and the spending caps.

**Nothing generates an image yet**, so a stored key is used for one thing: a call to the provider that asks whether the key works. The generation code will be the first to spend with it, and the rules it has to follow are here already, marked as not built.

- ✅ proven: a test or a CI job fails when it is violated
- 🧪 decided, and not built or not measured
- 🔴 an open question that stops the code that depends on it

## Supported versions

There is no stable release. Fixes land on `main` and, once one exists, on the most recent tagged pre-release. Older pre-releases are asked to upgrade rather than backported. This table becomes version-specific at 1.0.

| Version                   | Supported           |
| ------------------------- | ------------------- |
| `main`                    | Best effort         |
| Latest tagged pre-release | Yes, once published |
| Older pre-releases        | No                  |

## Report a vulnerability privately

Do not open a public issue for an exploitable vulnerability.

Use [GitHub private vulnerability reporting](https://github.com/Navesz/prumo/security/advisories/new). Include, when possible:

- affected commit or tag, and `PRUMO_PAPEL` / `PRUMO_MODO` of the affected deployment;
- impact and a realistic attack scenario, naming the trust boundary crossed;
- minimal reproduction or proof of concept;
- whether the issue can reach the `provider_credential` table, `PRUMO_KEK`, the fingerprint pepper, the session table, or the outbound request path — these are ranked above everything else;
- suggested mitigation;
- whether and where the issue has already been disclosed.

### Never put a real API key in a report

Not in a curl command, not in a log excerpt, not in a screenshot, not in a HAR file, not in a database dump attached "for context". A vulnerability report is read by more people than you think and lives in an advisory thread forever.

If a reproduction genuinely needs a credential:

- use a key you revoke in the provider's dashboard **before** sending the report, and say so;
- or use a syntactically valid fake with the same shape and length as the real one — the parsing bug you found does not care about the entropy;
- or describe the shape (`prefix`, length, header style) instead of pasting the value.

If you have already sent a live key, say so in the same thread immediately and revoke it at the provider. Deleting the message is not enough.

If GitHub private reporting is unavailable, contact the repository owner through a private channel listed on the [Navesz GitHub profile](https://github.com/Navesz). Never send a secret over a public channel.

## Response targets and coordinated disclosure

Prumo is maintained by one person. These are targets, not a service-level guarantee, and there is no bug bounty.

| Report class                                                                       | Acknowledgement | Initial assessment |
| ---------------------------------------------------------------------------------- | --------------- | ------------------ |
| Anything touching stored credentials, the KEK, sessions, or the outbound allowlist | 3 calendar days | 7 calendar days    |
| Everything else                                                                    | 7 calendar days | 14 calendar days   |

Validated reports are handled through a private GitHub advisory, a minimal fix, a regression test that fails without the fix, dependency and release review, and coordinated publication with the reporter. Credit is offered unless the reporter prefers anonymity.

Good-faith research is not pursued when it respects other people's data, avoids service disruption, and gives the project a reasonable window to fix the issue. Test against your own `docker compose up` instance. Do not test against an instance holding other people's provider keys — a successful test there is a real theft of a real credential that spends real money.

## Threat model

### What encryption at rest protects against

Credentials are stored with envelope encryption written against `node:crypto`, zero dependencies: AES-256-GCM, a 32-byte DEK per credential, the DEK wrapped by a 32-byte KEK. Each row carries its own nonces, the wrapped DEK, the ciphertext with the GCM tag, and `algorithm` pinned by a one-item CHECK that never dispatches the decryptor.

That construction defends against the four things most likely to happen to a personal-scale project:

- a database dump handed to the wrong person;
- a leaked backup file;
- a restored read replica sitting on a host you forgot about;
- SQL injection that reads rows it should not — it gets ciphertext.

It also defends against a narrower and nastier case: an attacker with **write** access to the database moving a credential row from user A to user B's account. The additional authenticated data is `v1|id|user_id|provider|kind` and is **recalculated from the row, never stored**. Rewrite `user_id` and the GCM tag stops verifying. Had the AAD been a column, the attacker would move the row and the old AAD with it, and A's key would generate images billed to A inside B's account, silently.

### What it does not protect against

**A compromised host.** With remote code execution in the Prumo process, the attacker reads `process.env.PRUMO_KEK`, and every credential in the database decrypts. There is no partial mitigation to advertise here. The same is true of anyone who can run `docker inspect` on the container, read `/proc/<pid>/environ`, or open a crash dump.

It also does not protect against the operator, who has the KEK by definition. See the sentence at the top.

### Why the KEK is in an environment variable anyway

OWASP's [Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html) advises against holding secrets in environment variables, for exactly the reasons listed above: environment blocks are inherited by child processes, visible to container inspection, and captured by crash dumps and process listings. Prumo does it anyway, deliberately, and the trade is stated rather than hidden.

A managed KMS as the _only_ option kills `docker compose up`. Prumo's core promise is that a person can self-host in three commands and stop sending money to an intermediary; requiring an AWS or GCP account to boot converts that promise into a cloud signup funnel. Between "runs on a VPS in three commands, with a documented weakness against RCE" and "no weakness against RCE, and nobody self-hosts", the first was chosen.

The escape hatch is in the schema: `provider_credential.kek_provider` takes `env`, `awskms` or `gcpkms`, and `kek_id` carries the key version (`env:v1`). The partial index on `(kek_id) WHERE status = 'active'` is the list of rows still to be rewrapped. 🧪 Only `env` is written, and so is the function that rewraps one row. There is no command that does it for an instance: see Known limitations.

### Losing the KEK is not recoverable

`PRUMO_KEK` is not a password that can be reset. Lose it and every stored credential is permanently undecryptable; every user re-pastes every key. Back it up offline, and see the next section for where not to put that backup.

## If you are the person pasting a key

**Create a key dedicated to Prumo.** Never paste the key you also use in a notebook, a CI job, or another product. A dedicated key can be revoked the moment something looks wrong, and revoking it breaks exactly one thing.

**Set a spend cap in the provider's own dashboard.** Prumo's cap governs what _Prumo_ will spend with that key, and today it spends nothing. It has no authority over what anyone else does with the same key once it leaves the database. The provider-side cap is the only limit that survives a leak.

🔴 **Not verified:** which of the thirteen mapped providers offer a per-key spend limit as of 2026-08. `docs/PROVEDORES.md` was compiled by reading official documentation, not by opening thirteen paid accounts and testing. Where a provider offers only an account-level cap, or none, the damage from a leaked key is bounded by your payment method, not by anything Prumo can do. Verifying this per provider is a documented open item, and until it is closed, treat every key you paste as unlimited.

**Saving a key uses it once**, in a call that asks the provider about the account or its models, and not for an image. Seven providers have one: Replicate, OpenAI, Google, Together, DeepInfra, WaveSpeed and KIE.ai. For fal, BFL, Runware, Novita and Segmind there is no such call that proves anything, so the key is stored and the screen says it was not checked.

## Operator checklist

For anyone self-hosting. Every item exists because skipping it silently removes a defense.

**1. Generate `PRUMO_KEK` with a CSPRNG.** 32 bytes, base64:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Not a passphrase, not a UUID, not the output of a password generator with a length limit you did not read.

**2. Store the KEK offline, in a different place from the database backup.** Encrypted backup stored next to the key that decrypts it is a plaintext backup with extra steps, and it is the single most likely way a Prumo instance leaks every key at once. Different medium, different provider, different physical location.

**3. `npm run backup` never includes `.env`.** It writes one file, a dump of the database, and prints a reminder that the KEK is not in it. The omission is the point: a backup script that helpfully sweeps up the whole directory undoes item 2 automatically, on a schedule, forever.

**4. Rehearse the restore, and prove the keys decrypt afterwards.** On an instance that has already started once:

```bash
docker compose stop prumo
docker compose exec -T postgres pg_restore --username=prumo --dbname=prumo --clean --if-exists --single-transaction < backups/prumo-<date>.dump
docker compose up -d --wait
```

✅ CI does this on every pull request, onto an empty instance, and signs in with the restored account. 🧪 It does not decrypt a stored key afterwards, so that half is yours to rehearse: a restore that brings the rows back but not the KEK version that wrapped them is a restore that produced a database of unreadable ciphertext. The rehearsal is a gate for M9 (public), not a suggestion: no external user before it passes.

**5. Leave the restricted role alone.** Row-level security is the second door behind `user_id` in every repository query, and Postgres opens it to a superuser and to any role with `BYPASSRLS`, whatever the policies say. In the default compose file the connecting user is a superuser, so every connection of the running server becomes `prumo_app` before it is used, and one that cannot is thrown away ([ADR 0013](adr/0013-application-runs-as-a-restricted-role.md)). ✅ A test asks the database who it is, and another tries to read somebody else's rows.

```sql
SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'prumo_app';
```

Both flags must be `f`. A role you create by hand with the same name has to keep them that way.

**6. HTTPS only.** The session cookie is host-only and carries an opaque token; the database stores only its SHA-256. Serve over plaintext HTTP and the token is readable in transit, which is a full account takeover including the ability to dispatch generations that spend the victim's provider balance. So ✅ the server refuses to sign anybody in over plain HTTP, except on localhost, and the page says so before it asks for a password. The price index stays open.

Put a proxy with a certificate in front (Caddy, nginx, a tunnel you already trust) and tell the server about it in `.env`:

```bash
PRUMO_URL_PUBLICA=https://prumo.example.com
PRUMO_TRUSTED_PROXIES=172.18.0.1   # the address your proxy connects from
PRUMO_PORTA=127.0.0.1:3000         # so that nobody goes around the proxy
```

The certificate lives in the proxy, so the server cannot see HTTPS by itself: the `https://` address is what turns on `Secure` cookies, HSTS and `upgrade-insecure-requests`. The proxy address is what lets each visitor count as themselves in item 9. If it is missing, the log names it.

There is no automatic "local network is safe" exception, because the thing behind the cookie is money. There is a deliberate one: an operator can write a plain `http://` address in `PRUMO_URL_PUBLICA`, for a network that something else encrypts, such as WireGuard. Signing in then works at that address, and the server prints a warning at every boot.

**7. Do not expose the fingerprint pepper.** `provider_credential.fingerprint` is `HMAC-SHA256(pepper, plaintext key)`, used to stop the same key being registered twice. The pepper must live with the KEK, not in the database. Leaked alongside a dump, it lets an attacker _confirm_ a guessed key; it never reveals one.

**8. Workflows triggered by a fork receive no secrets.** This is a mandatory clause for the public repository. A pull request from a stranger with access to repository secrets is exfiltration in one commit.

**9. Know the sign-in limit.** ✅ In 15 minutes, 10 wrong passwords from one address, or 30 on one e-mail from any number of addresses, and the next attempts get a 429 with the time to wait. Creating accounts has the same limit, counted apart. A correct password does not count. `PRUMO_MODO=pessoal`, the default, also closes registration after the first account.

## What is enforced by machine, not by promise

Listed so a reader does not have to trust a paragraph. ✅ means that something fails today when the rule is broken, and the row says what.

| Rule                                                                                  | What enforces it                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No route returns a stored key, not even masked                                        | ✅ `credentials.test.ts` lists the fields a screen gets about a key: the last four characters, and no key. That no other route gives one out is kept by review, and by a contract the server checks every answer against                              |
| A key moved to another user, provider or row does not open                            | ✅ `vault.test.ts`. The identity of the row is part of the encryption and is worked out again each time                                                                                                                                               |
| A user reaches nothing of another user                                                | ✅ `database.test.ts`, against a real Postgres, with the role the server uses                                                                                                                                                                         |
| The spending cap cannot be raced                                                      | ✅ `database.test.ts`: two reservations for the last cent at the same time, one winner. Nothing calls the reservation yet                                                                                                                             |
| A key in a known header or field never reaches the log                                | ✅ `no-secret-in-log.test.ts`. The same file states two gaps: a field nested more than two levels down, and a provider that repeats the key inside a sentence. The second one has to be closed in the adapter, before the error reaches the logger 🧪 |
| `PRUMO_KEK`, the pepper and the password never reach the log                          | ✅ The `compose-smoke` job searches the container's log for the three                                                                                                                                                                                 |
| Use cases and domain cannot import an HTTP client, a database driver or a file system | ✅ `dependency-cruiser`, with violations planted on purpose in the `portao` job. It reads imports, so it does not see the global `fetch`                                                                                                              |
| `axios` stays out                                                                     | ✅ `dependency-review` refuses it in a pull request, at any depth. `dependency-cruiser` has the same rule. Its error object carries `config.headers`, and one `console.error(err)` publishes a key                                                    |
| No credential in the repository                                                       | ✅ A scan of everything Git tracks, in `npm run verificar`, with a planted one in the `portao` job                                                                                                                                                    |
| `.env` stays out of the Docker image                                                  | ✅ `compose-smoke` looks for it in the build stage                                                                                                                                                                                                    |
| Where a key can be sent is a closed list in code                                      | There is no `base_url` column, and the addresses are constants in `providers/verify.ts`. Kept by review: no test would notice a new one                                                                                                               |
| The job that installs npm packages cannot write to the repository                     | The permissions in `index.yml`. The job that can push installs nothing                                                                                                                                                                                |
| A read timeout is not retried when it could bill twice                                | 🧪 Comes with the adapters. The generation becomes `billing doubt`, and a person looks                                                                                                                                                                |

## What is not a vulnerability

These are documented design consequences. Reporting them is fine, and they will be closed with a link to this file rather than treated as findings:

- the operator of an instance can read stored keys;
- `PRUMO_KEK` in an environment variable, absent a new attack that reads it without code execution on the host;
- the last four digits of a key being visible in the UI;
- Prumo's budget ceiling not limiting what the provider bills through the same key outside Prumo;
- a price in the index that is wrong or old. It matters, and it has [its own form](https://github.com/Navesz/prumo/issues/new?template=price_correction.yml).

## Known limitations

Stated with the repository's marks, unretouched.

🔴 **Per-key spend caps are unverified across all thirteen providers** (as of 2026-08). Where a provider has none, a leaked key's blast radius is your payment method. This blocks the copy on the key-registration screen from making any promise about containment.

🔴 **Accounting for a generation that failed after the provider billed is undecided.** Until it is, no spend screen gets written — a spend screen built on an undecided rule is a screen that will lie.

🧪 **Images will be kept until their owner deletes them** ([ADR 0010](adr/0010-assumed-scale-and-retention.md)). Prompts and pictures can be personal, and the deletion that removes everything of one person is not written. Nothing is stored today.

🔴 **There is no command to change the KEK.** Rewrapping one row works and is tested, and running it over an instance is not written. If `PRUMO_KEK` leaks, changing it in `.env` only makes the stored keys unreadable. Revoke the keys at the providers, which is the only thing that stops the spending, and store new ones.

🧪 **Nothing was measured under load.** The cap and the isolation between users have tests with a real database. How the server behaves with many users is not known.

🧪 **The AWS KMS and GCP KMS plugs are not written.** The only place a KEK can live today is `PRUMO_KEK`.

🧪 **There is no webhook endpoint, and no signature check.** Providers sign in different ways or not at all, so the check comes together with the endpoint or not at all.

🧪 **Live updates through a real proxy are unproven.** The studio will tell the page that an image is ready with server-sent events, and a proxy that buffers them stops them without an error. It is about reliability and not security, but a message that never arrives while the image's address expires, ten minutes at BFL, loses an image somebody already paid for.

🧪 **Rate limiting lives in process memory.** Correct today because Prumo deploys as one process. It becomes wrong the day a second process is added, and it becomes wrong quietly. A restart also clears it.

✅ **The sign-in limit by e-mail can be used against the owner of that e-mail.** Three or more machines that keep failing on it keep new sign-ins to that account closed for as long as they go on. Sessions already open keep working. Without that limit the same machines would have unlimited guesses, which is worse.

🧪 **A single process is a single point of failure.** A deploy takes the whole instance down for a moment. The fix is redundancy, which this project declined on purpose ([ADR 0006](adr/0006-single-process-topology.md)).

---

Nothing in this document replaces human review. Any figure, provider behavior, or licensing claim in this repository produced with AI assistance must be verified by a person before it is displayed to a user as fact.

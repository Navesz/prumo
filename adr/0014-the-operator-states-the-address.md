# 0014 — The operator states the address and the proxy; the server guesses neither

**Status:** Accepted, 2026-12-24.

## Context

Three things in the HTTP layer depend on facts the process cannot observe.

- **Whether the visitor came over HTTPS.** The certificate lives in the proxy. What
  reaches Node is plain HTTP either way.
- **Who the visitor is.** Behind a proxy every connection comes from the proxy. The
  real address arrives in `X-Forwarded-For`, which is text that any client can write.
- **Whether the instance can serve a request.** The process being up says nothing
  about the database.

`NODE_ENV=production` used to stand in for the first one, and it is not the same fact.
The Docker image always sets it, including on a laptop with no certificate, where the
page then asked the browser to load its own script over an `https://` address that did
not exist, and stayed blank.

## Decision

**The address comes from `PRUMO_URL_PUBLICA`.** With an `https://` one: `Secure`
cookies, HSTS and `upgrade-insecure-requests`, all three or none. Without one, the
price index opens anywhere, and signing in works on localhost only. Anywhere else the
answer is `HTTPS_REQUIRED` (403), before the password is checked, and `auth.me` says so
in `httpsRequired` so that the page never shows the form.

An operator may write a plain `http://` address. Signing in is then allowed at that one
address, and the server prints a warning at every boot. Somebody whose network is
already encrypted, by WireGuard for example, has a way to say so. Nobody gets there by
leaving a variable empty.

**The proxy comes from `PRUMO_TRUSTED_PROXIES`**, a list of addresses and ranges. Empty
means that no header is believed. A number of hops is refused at boot: Fastify trusts
nobody when given one, because a count does not say who is on the other end of the
connection. `0.0.0.0/0` is refused for the same reason. When a proxy that is not on the
list sends the header, the log says so once, with its address.

**Sign-in and registration have limits of their own**, 10 attempts per address and 30
per e-mail in 15 minutes. An attempt refused by address is not counted against the
e-mail, so one machine cannot use up somebody else's attempts.

**Readiness is the status code.** `/saude/pronto` answers 200 or 503, with a three
second limit on the database. It lives next to `/saude/vivo`, outside `/api`, and is no
longer part of the typed contract: probes read it, the client never did.

## Consequences

A fresh install works on the machine it runs on with nothing configured, and every step
past that is one somebody took on purpose. `http.test.ts` covers each combination.

The contract goes to 0.2.0: two new error codes, `httpsRequired` in `auth.me`, and no
`health` routes.

### What we give up

- **Two more variables between a self-hoster and a phone on the same network.** The
  price index works there right away; an account does not, until there is a certificate.
  It is the most annoying consequence, and the one this record exists to defend.
- **An instance behind a proxy that does not set `PRUMO_TRUSTED_PROXIES` treats all its
  visitors as one.** Ten wrong passwords by anybody close sign-in to everybody for 15
  minutes. The log line is the mitigation.
- **Several machines working together can keep sign-in closed for one e-mail** for as
  long as they keep trying. Open sessions are not affected.
- The `Host` header decides what counts as localhost. A proxy on the same machine that
  rewrites it to `localhost` looks like a visitor on localhost, until
  `PRUMO_URL_PUBLICA` is set.

## Reconsider if

- More than **3 issues in 90 days** report not being able to sign in from the local
  network, counted by the `HTTPS_REQUIRED` code in the issue text. Then ship a
  certificate with the compose file instead of loosening the rule.
- A deployment runs **more than one HTTP process**. The counters live in memory, and
  each process would allow the full number again (ADR 0006 has the same trigger).

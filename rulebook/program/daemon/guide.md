# Daemons

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the daemon part. It sums up what the rules of this part ask of a program that stays running or is started on demand. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

A daemon runs when nobody watches. This guide covers its units, its life, its health and logs, who may reach it, the work it takes on, what it sends out, and deployment and backups.

## 1. Units and identity

Service-manager files must be well formed and come from a template. A daemon must run with the least identity that can reach what it serves, with a sandbox where the manager offers one and a stated trust line. The unit must restart it on failure only, with a backoff and a limit, and an idle exit must never be restarted. Each state file must have one writer, and a privileged process must write only files it alone owns.

## 2. Life

A daemon must be asleep by default: started on its socket where the manager can, with a stated idle exit, or resident for a recorded reason with its measured cost. Every start must reconcile what an earlier run left and reclaim what nothing owns. A program that replaces a running one must keep the previous binary and put it back when the new one is not healthy in time. A daemon that serves a page must version the page against the server, and one that embeds a page must not be silent when the page is missing. A reader of a provider that answers only an API must check the provider's API number at setup and draw nothing on a mismatch.

## 3. Health and logs

A daemon must serve one health document from one shared handler; liveness never calls a dependency and readiness does. It must signal readiness by the manager's own mechanism, after it can serve. A probe of another machine must change nothing there. Logs must have a level and a time and hold no secret, and journal lines must carry a priority prefix only under the journal. An audit record must be an append-only file the program owns.

## 4. Access

Only expected callers may reach a daemon, and being local must never count as identity: every request must be checked and every route must declare who may call it. A local HTTP server must listen on loopback by default and check the Host and Origin of requests, it must refuse to listen wider without TLS and a login, and a state change must be accepted only from its own origin. A peer's identity must be believed only from the gate's own connection. A setting that decides whom a daemon believes must have no default. A route the machine cannot serve must answer 404, and a GET must write no state beyond one declared cache.

Servers and clients must have timeouts and body caps and be built by the shared web package. A page's security headers must be set in one place. A daemon that holds another program's key must expose a named list of fixed requests and never a proxy.

## 5. Bounded work

A daemon must bound its work with a body cap, a concurrency cap and bounded queues. A retried path must be safe twice. A daemon must read the machine only on a request or during a run it already pays for, and a watcher must wait on its source's events and never poll. A timer, poll or resident sampler for a value nobody is reading must have a measured idle cost and a recorded reason. A recurring run must state a processor and memory budget, measured on the real machine.

## 6. What it sends out

A client that carries a credential must follow no redirect. A record about an outbound channel must never hold its address or token. Outward events must be one closed, versioned list, documented per event. A notification must be sent only on a change, with limits and quiet hours.

## 7. Deployment and backups

A deployed stack must name its image by tag, compare the running digest, and bind every port to loopback. Data that cannot be fetched again must have a scheduled backup behind an interface, with a record of the last good copy and a restored sample that is compared.

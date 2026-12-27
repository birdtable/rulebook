# Daemons

Type: guide. Status: current. As of 2026-12-23.

A daemon runs when nobody watches. We design it to be idle when it has nothing to do, to recover on its own, and to trust very little.

It starts on demand where the service manager allows, and a daemon that stays resident records why and what that costs. Work is bounded and event-driven, because an unbounded queue or a forgotten poll is paid for on someone's machine all day. Units come from templates, run with the least identity that will do, and restart failures with a limit. Each start cleans up what the last run left behind, and a replacement that is not healthy gives way to the previous version.

Since nobody is looking, the daemon says how it is: one health document, an honest readiness signal, and logs without secrets. Outgoing notifications report changes, within limits and quiet hours.

Being on the same machine is not proof of who is calling, since a web page or another account can be local too. Every request is checked, every route says who may use it, and a setting about whom to believe has no default. A daemon that holds someone else's key offers a few fixed operations instead of a proxy. Credentials do not follow redirects.

Deployment stays private to the machine and its private network, and data that cannot be fetched again is backed up, with a restore that is actually tried.

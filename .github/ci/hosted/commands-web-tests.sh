gragas rule edit tests.isolation.6 --statement 'A test does not sleep to wait for an event; it waits on the event or uses a fake clock; a sleep that moves the fake clock is exempted with its reason.' --apply
gragas rule edit web.parts.22 --statement 'Import each icon of an icon package by its own name, or by its own path where the package offers no names, never the package whole.' --apply
gragas rule promote tests.isolation.6 --decision decide-trial-tests-isolation-6 --apply
gragas rule promote web.tokens.3 --decision decide-trial-web-tokens-3 --apply
gragas rule promote web.parts.22 --decision decide-active-web-parts-22 --apply
gragas rule promote tests.generated.3 --decision decide-active-tests-generated-3 --apply
gragas rule promote web.speed.4 --decision decide-active-web-speed-4 --apply
gragas rule promote docs.glossary.1 --decision decide-active-docs-glossary-1 --apply

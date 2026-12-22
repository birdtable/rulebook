# React programs

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the react part. It sums up what the rules of this part ask of a program written with React. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

This guide covers routing, server and client state, components, lint, tests, configuration and the test cycle.

## 1. Routing

The generated route tree must be committed, never edited by hand, and fail the gate when stale. Destinations and parameters must be typed, and every route must declare a schema for its search parameters. The router must be built by one factory, and a loader must delegate to the query cache. Every route must have error and not-found views, a deep link must survive sign-in, unsaved input must block navigation, and a route change must move focus and change the title. A route file must hold configuration and one page import. Full-stack router features may be used only by a recorded decision.

## 2. State

Server state must live in one query cache with freshness from one policy file, and an effect must not fetch. A fan-out read may use the gated multi-query hook, and an infinite query may de-duplicate by id. Changing client state may live in one store. Forms must use the one form library, and a derived value must be computed during render.

## 3. Components

A component that fetches must be an orchestrator or a marked container. Interactive parts must come from one accessible primitive library. HTML from data must render only through a sanitiser, and a component must not pass a `style` prop to a DOM element.

## 4. Lint, tests and configuration

The hooks, React and strict accessibility lint sets must run. Specs and stories must render through one harness, and the network must be mocked only by the request-handler mock fed by server samples. A variable a page reads must be declared in a typed schema module, and only the public prefix may reach the bundle.

## 5. The test cycle

The production build may be the push tier's build member, with a bundle budget after it. Heavy page mounts may be spread across test files, large documents parsed once, repository scans left to the gate, dependencies pre-bundled, and a request budget checked in the same run as the render.

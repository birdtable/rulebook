# Web interfaces

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the web part. It sums up what the rules of this part ask of a page or a site that people use. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

A page is read by people on many screens and draws what a server says. This guide covers structure, tokens, states, layout and access, words, proof and the test cycle.

## 1. Structure

Exactly one module must touch the network or write a URL, and pure layers must touch no document, window or storage. A fetch that follows a user-supplied address must resolve and check it first. A shape shared with a server must have one source, with the fields the page reads checked against it. A page may be one orchestrator of route, data and catalogued parts that draws what the server computed.

## 2. Tokens and parts

A project must style through tokens as CSS custom properties, with one declared scoping mechanism. Every text pair must reach 4.5 to 1, or 3 to 1 for large text and parts, in both modes, and control borders and state graphics must reach 3 to 1. The design's named parts must exist as `data-` attributes in the shipped page.

## 3. States

A value nobody read must show as a dash with its reason. A response must be checked against a schema where it enters. A failed refresh must keep the last good data marked stale, and a disconnected page must say so.

## 4. Layout and access

Pointer targets must be at least 24 by 24 CSS pixels, and 44 by 44 on touch. Viewport height must use `dvh` and honour safe areas. Under reduced motion non-essential things must not move, and text must grow without clipping.

## 5. Words

A component must hold no sentence: every word comes from a message module, a data file or the server. A screen must read words, formats and brand through a few interfaces and never from config. A program with no identity may have no sign-in surface at all.

## 6. Proof

Rendered UI must be judged by numbers measured on named parts, and a picture must never decide a test. Component tests must run in a real browser engine with no DOM shim. A person should look at changed pixels before approving them. Taste may be judged against a written rubric, and the operator must sign a sample of surfaces and every new one.

## 7. The test cycle

Stories may render in a real browser with the accessibility engine, at push for a design system and at landing for an application. Token contrast and a small browser smoke set may run at push, and the full suite at release, sharded across workers. A journey may wait on conditions and never sleep, and may remove the route handlers it added.

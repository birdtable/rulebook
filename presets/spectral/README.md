# Spectral

`spectral.yaml` is the contract lint ruleset for a program that publishes an OpenAPI description. Extend it from your
own ruleset.

It holds every rule `spectral:oas` recommends at `error`, `info-contact` off, and four rules of the book's own: a
camelCase operation identifier, a summary, a declared error response, and a body schema on every 4xx and 5xx response
(OpenAPI 3). After a Spectral upgrade, add any newly recommended rule here.

## What your own ruleset adds

The shared set cannot hold these, because each needs a value or a shape of yours:

- the casing of path segments, and of JSON fields, query parameters and machine values (`service.contract.3`, `.10`);
- security on every operation, where you declare it on each operation and not once for the document;
- paging on every list operation, and the revision a changing operation carries (`service.contract.7`);
- the enum of error codes every error response refers to (`service.errors.4`).

The ruleset has not been run against a description with a planted break.

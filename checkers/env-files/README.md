# env-files

Checks on the environment files of a repository: `.env`, `.env.<anything>` and `<name>.env`.

| entry | red when |
|---|---|
| `public-env-names` | a key named like a secret (`SECRET`, `PASSWORD`, `TOKEN`, `PRIVATE_KEY`, `ACCESS_KEY`, `API_KEY`, `CREDENTIALS`) carries a prefix that puts it in the browser's bundle (`VITE_`, `NEXT_PUBLIC_`, `PUBLIC_` and the like), or sits in a file whose name says public |

The value is not read. The built bundle is not read either. A key public by design but named like a secret (a Firebase or maps API key, a map token) is red too.

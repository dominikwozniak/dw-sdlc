# acme/api — agent rules

- Strict TypeScript; no `any`.
- No inline `if` statements: always curly braces.
- Machine output (`--json`) is compact: one line, no indentation, so `jq` and logs read it as it is.
- A bug fix carries a regression test.

# Security Policy

## Supported versions

Security fixes go to the latest code on `main` and the live deployment at https://jhando95.github.io/got-motion/.

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Report vulnerabilities privately through GitHub's [private vulnerability reporting](https://github.com/jhando95/got-motion/security/advisories/new) (**Security → Report a vulnerability**). Include:

- a description of the issue and its impact
- steps to reproduce, or a proof of concept
- any suggested fix

You can expect an acknowledgement within 7 days. Once a fix is ready, we'll coordinate disclosure with you and credit you if you'd like.

## Scope

The parts of the project most relevant to security are:

- the Community backend schema and row-level security policies in `supabase/migrations/`
- authentication and publishing flows in `src/community/`
- parsing of imported `.level.json` files (`src/game/content/serialized/schema.ts`)

The Supabase **anon** key is designed to be public, and access is enforced by RLS policies. If you find a way to read or write data that those policies should block, please report it.

# Resort AI Voice Agent

## Project rules

- Use Next.js App Router with strict TypeScript.
- Keep all secrets in environment variables; never commit `.env` files.
- The LLM must never access the database directly. It may select a validated backend tool.
- Availability, booking state, pricing, cancellation, and guest data must come from backend business logic.
- Keep each agent turn stateless at the request boundary; persist call state in the database.
- Store prompts in `prompts/` and version meaningful prompt changes.
- Write tests for pricing, availability overlap, confirmation guards, and tool inputs before expanding the flow.
- Review SQL, pricing calculations, and tool guards carefully before merging.

## Definition of done

- The change has a focused implementation and a test or verification step.
- `pnpm typecheck`, `pnpm lint`, and `pnpm build` pass.
- The change is described in the pull request or task handoff.
- Production deployment is verified when the change affects the deployed application.

## Planned structure

The project will grow into the structure described in the build plan:

```text
app/             Next.js pages and route handlers
lib/             Agent, tools, RAG, database, and notification logic
content/         Resort-owned policies and amenities
scripts/         Seed and embedding builders
prompts/         Versioned system prompts and rules
evals/           Simulated callers and evaluation scenarios
demo/            Demo script and rehearsal assets
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Resort AI Voice Agent

Voice-first resort receptionist with room availability, booking tools, resort
policy retrieval, human handoff, and an owner dashboard.

## Local setup

Requires Node.js 20 or newer and pnpm.

```bash
pnpm install
Copy-Item .env.example .env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

Open [http://localhost:3000/dashboard](http://localhost:3000/dashboard) for the
owner dashboard. It polls live booking and handoff data every 10 seconds. This
demo dashboard has no authentication yet and must not be exposed publicly until
access control is added.

## Database setup

Create a Neon or Supabase PostgreSQL database, then put its connection string
in `.env.local`:

```text
DATABASE_URL=postgresql://...
DATABASE_SSL=true
```

Seed Ramanji's four room types and 365 days of inventory:

```bash
pnpm db:seed
```

The current catalog is stored in `content/resort-info.md` and the seed script.
Run the seed only when you intentionally want to synchronize the configured
database with that catalog.

## Agent provider setup

The turn API accepts any provider with an OpenAI-compatible
`/chat/completions` endpoint:

```text
LLM_API_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=your-groq-key
LLM_MODEL=openai/gpt-oss-120b
```

## Booking confirmation email

Successful bookings can send a confirmation through Resend. Add these variables
to `.env.local` or the production hosting dashboard:

```text
RESEND_API_KEY=your-resend-api-key
RESORT_FROM_EMAIL=Ramanji Reservations <a verified sender address>
```

The booking remains successful if email is not configured or the provider is
temporarily unavailable. The tool result reports `sent`, `not_configured`,
`skipped_no_email`, or `failed` so the receptionist does not falsely claim an
email was delivered.

## Resort knowledge index

Add verified Markdown documents to `content/`, then build the local retrieval
index:

```bash
pnpm rag:build
```

The agent exposes the resulting chunks through `searchResortInfo`. Rebuild the
index whenever resort content changes.

## Verification

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm eval
pnpm build
```

`pnpm eval` runs 12 offline scenarios covering availability, confirmation,
pricing, policy retrieval, language routing, and escalation expectations. It
does not spend LLM quota or create bookings. The final STT, LLM, TTS, and
production booking rehearsal must be performed manually on the deployed URL.

The booking flow is the first delivery gate. Verify a voice booking, a policy
answer, and a persisted booking row together.

Handoff requests are automatically detected for clear complaint, refund,
manager, emergency, and large-group language and persisted in the `handoffs`
table. The dashboard displays unresolved handoffs.

The dashboard is protected by `DASHBOARD_PASSWORD`. Set a long private value in
`.env.local` before opening `/dashboard`; the API uses a signed HTTP-only session
cookie and returns 401 without a valid login.

## Demo rehearsal

Follow [demo/README.md](demo/README.md) for the timed three-minute rehearsal,
preflight checks, approved test prompts, and recording checklist.

## Deployment

This is a Node.js Next.js application. Vercel is the simplest deployment target
and automatically detects the Next.js build. Configure these production
environment variables in the hosting dashboard; never commit `.env.local`:

```text
DATABASE_URL
DATABASE_SSL=true
LLM_API_BASE_URL
LLM_API_KEY
LLM_MODEL
```

Use `pnpm install --frozen-lockfile` for installation and `pnpm build` for the
production build. After deployment, check `/api/health`; it must return HTTP
200 with all three checks true. The browser voice controls work best in Chrome
or Edge. Temporary speech-service failures can be retried, and the typed input
remains available as a reliable fallback. A dedicated speech-to-text provider
can be added later if browser recognition is not sufficient for production.

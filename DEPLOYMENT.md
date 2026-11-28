# Deployment checklist

## Before deployment

- Confirm the approved resort content in `content/resort-info.md`.
- Run `pnpm rag:build` after any content change.
- Confirm the Supabase database contains Ramanji's four room types and inventory.
- Keep `.env.local` out of source control.
- Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

## Vercel setup

1. Import this repository into Vercel.
2. Set the install command to `pnpm install --frozen-lockfile`.
3. Set the build command to `pnpm build`.
4. Add the production environment variables listed in `README.md`.
5. Deploy and open `/api/health`.
6. Continue only when the health response is HTTP 200 and all checks are true.

## Post-deployment smoke test

1. Open the deployed home page.
2. Test a policy question such as “What time is check-in?”
3. Test room availability for a future date.
4. Verify the quoted total includes GST and the applicable pricing rules.
5. Complete a test booking only in a test/staging database.
6. Verify the booking row and total in Supabase.
7. Confirm cancellation requires explicit confirmation.

Do not perform a production booking during smoke testing unless the resort has
explicitly authorized it.

# Deploying Kivilo

Check-in, check-out, maintenance, supporting documents, Marketing Studio, and CDD.

## What you need

- **PlanetScale Postgres** in the Singapore (`ap-southeast-1`) region. Condition captures and NRIC/FIN records live in Singapore, so data residency is an explicit architectural decision.
- **Cloudflare R2** private bucket (`captures`, or configured via `S3_BUCKET`) for photos, videos, floor plans, logos, and supporting documents. Every read and write uses short-lived server-minted S3 SigV4 presigned URLs ($0 egress).
- **Vercel** (`vercel.json` pins serverless functions to `sin1` next to PlanetScale Postgres in Singapore).
- **Resend** verified sender domain for 6-digit email sign-in OTPs and tenancy/signing emails.

## First deploy

1. **Database.** Point `DATABASE_URL` at your pooled PlanetScale Postgres connection string and `DIRECT_URL` at the direct non-pooled connection string (`prisma.config.ts` reads `DIRECT_URL ?? DATABASE_URL` for migrations). On a brand new PlanetScale Postgres database, run:
   ```bash
   pnpm db:bootstrap:planetscale
   ```
   (This applies all historical migrations cleanly without Supabase-specific roles and marks them applied for future `pnpm exec prisma migrate deploy` runs.) On subsequent releases, run `pnpm exec prisma migrate deploy`. Do not run `migrate dev` against production.
2. **Storage (Cloudflare R2).** Create a private R2 bucket (disable public `r2.dev` access), create an API token with Object Read & Write permissions on that bucket, and set `S3_ENDPOINT`, `S3_REGION=auto`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_FORCE_PATH_STYLE=false`. Then run:
   ```bash
   pnpm setup:storage
   ```
   This verifies bucket connectivity and configures browser CORS for presigned `PUT` uploads.
3. **Auth.** Set `AUTH_SECRET` to a random 48+ byte secret (`openssl rand -base64 48`). Sign-in uses self-hosted 6-digit email OTP codes stored hashed in Postgres (`AuthOtpCode`), delivered through Resend via `src/lib/email.ts`, with HS256 JWT access tokens (`1h`) and rotating Postgres refresh sessions (`90d`). App Review accounts use scrypt passwords provisioned via `scripts/provision-store-reviewer.ts`.
4. **Environment.** Set every required variable in `.env.example` in Vercel Production. Never expose `AUTH_SECRET`, `S3_SECRET_ACCESS_KEY`, `DATABASE_URL`, or `RESEND_API_KEY` to client bundles.
5. **Deploy**, then sign in once via `/login` and confirm you land on `/properties` cleanly.

## Production topology

- App: **https://my.kivilo.app** (Vercel `sin1`)
- Public marketing landing site: **https://kivilo.app** (`marketing/` static export on Cloudflare)
- Public listing pages: `https://my.kivilo.app/l/<slug>`
- Legal pages: `https://my.kivilo.app/privacy` and `https://my.kivilo.app/terms`

## Operations & retention

- **Retention and deletion.** Account deletion requests create an `AccountDeletionRequest`, alert the owner, and await operator review and fulfillment via `scripts/fulfill-account-deletion.ts` within 30 days. Deleted rooms, captures, and marketing assets schedule durable `StoragePurge` tombstones processed by `/api/internal/property-trash` / `scripts/purge-storage.ts`.
- **Report links.** Shared report URLs (`/reports/[token]`) carry a 32-byte unguessable bearer token and mint per-render presigned R2 URLs while remaining revocable by the agent.
- **Rolling back.** Migrations are additive, so redeploying an older app build is generally safe. Never run `prisma migrate reset` against a deployed database.

# UNO Role — Social & Admin Setup

## Supabase SQL
Run `supabase/schema.sql` first on a new project, then `supabase/migration-v3-features.sql`. The migration adds friend requests, player presence, custom role metadata, role Elo, admin-configurable Ranked/Classic rules, and the database trigger that enforces room settings.

## Make an account an admin
1. Create the admin account normally through the website.
2. In Supabase Dashboard → Authentication → Users, open that account.
3. Set **App Metadata** to `{ "role": "admin" }` and save.
4. Sign out and sign in again so the browser receives the updated access token.

Do not use User Metadata for authorization; users can edit their own User Metadata. The Admin tab is hidden unless the signed-in token contains the trusted App Metadata claim.

## Deploy the admin Edge Function
Install and log in to the Supabase CLI, then run:

```bash
supabase functions deploy uno-admin
```

The function validates the caller's JWT and `app_metadata.role` before using the service-role client. Configure the standard Supabase function secrets, especially `SUPABASE_SERVICE_ROLE_KEY`. Never put that key in frontend code, Vercel environment variables exposed to the browser, or GitHub.

## Role ZIP format
A ZIP must contain a root `role.json` (or `manifest.json`). Example:

```json
{
  "id": "frost_mage",
  "name": "Frost Mage",
  "short": "Menghambat lawan",
  "description": "Role custom dengan kemampuan menghambat lawan.",
  "effect": "skip_next",
  "image": "frost_mage.png"
}
```

Include `frost_mage.png` at the ZIP root. The importer does not execute scripts from ZIP files. Available built-in safe effects are `draw_one`, `skip_next`, `reverse`, `shield_once`, and `none`.

## What the Admin Panel can manage
- List accounts with email, username, level, and current admin/player role.
- Promote/demote admin claims and temporarily ban/unban accounts.
- Configure starting card count and turn timer separately for Ranked and Classic.
- Create custom role metadata and import a role ZIP with artwork.

The panel never reads or displays player passwords. Supabase Auth does not expose plaintext passwords.

## Ranked fairness note
The current game simulation and multiplayer synchronization still run in browser clients. Elo updates are restricted to `pvp_ranked` result records and per-role Elo does not change in Classic or bot games, but browser-submitted match outcomes are not yet cheat-proof. A fully competitive Ranked ladder needs authoritative server-side turn and match validation before it should be treated as anti-cheat secure.

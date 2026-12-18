# UNO Role — Orange Liquid Glass update

## Changes in this package
- Warm orange/ivory liquid-glass theme replacing the blue accent treatment.
- Oval wooden tabletop treatment with a warm wood-grain texture and inset rim.
- Compact in-game settings sheet for music, sound effects, and independent volume controls.
- Activity feed positioned at lower-left; multiplayer chat remains at lower-right.
- Landscape-only play prompt on mobile, with responsive compact controls.
- Main-menu quick tutorial for basic cards, role skills, and Ranked rules.
- Supabase migration draft for friend requests, online presence, per-role Elo, and public Ranked/Classic configuration records.

## Supabase migration
Run `supabase/migration-v3-features.sql` in Supabase SQL Editor after the existing `schema.sql`.

## Important: secure features still need server-side work
This is a static HTML/CSS/JavaScript Vercel project. Friend request actions, live presence heartbeats, admin role import, ranked match validation, and Elo writes must be connected to trusted Supabase Edge Functions/RPCs before they are production-ready. The migration provides data structures and RLS starting points; it does not magically implement those server endpoints.

Never put a Supabase `service_role` key or an admin password in frontend JavaScript or GitHub. Configure an admin user's `app_metadata.role = "admin"` using a trusted server-side process, then make Edge Functions verify that claim. Admin interfaces may list account email/username and status, but must never retrieve or display passwords. Supabase Auth stores password hashes and does not provide plaintext passwords.

## Deploy
1. Upload the project files to GitHub.
2. Import the repository in Vercel.
3. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` as Vercel environment variables (or use the existing public anon-key config flow).
4. Run both SQL files in order.
5. Test on desktop and a phone rotated to landscape.

No admin credential was added to this ZIP.

## v4 — Social & admin implementation
- Added player search, friend requests, friend list, and live/away/offline presence (30-second heartbeat; stale status expires).
- Added per-role Elo display. The database trigger increments role Elo only for `pvp_ranked` match-history rows; Classic and solo/bot matches do not update role Elo.
- Added an admin-only Edge Function (`supabase/functions/uno-admin`) for account listing, role promotion/demotion, temporary ban/unban, Ranked/Classic settings, role creation, and role ZIP import.
- Added a database trigger that overwrites multiplayer room card/timer settings from the admin-controlled mode settings. Users cannot set multiplayer timer/cards through the room UI.
- Custom role ZIP format: root `role.json` (or `manifest.json`) with `id`, `name`, `description`, optional `short`, `effect`, and optional `image` filename. Include the image at that path. Supported safe effects: `draw_one`, `skip_next`, `reverse`, `shield_once`, `none`. The importer does not execute JavaScript from ZIP files.

## Required Supabase setup for v4
1. Run `supabase/schema.sql` if this is a new project, then run `supabase/migration-v3-features.sql`.
2. In Supabase Authentication → Users, open the intended admin account and set **App Metadata** to `{ "role": "admin" }`. Do not put this in User Metadata.
3. Deploy the Edge Function: `supabase functions deploy uno-admin`.
4. Ensure the Edge Function has `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` secrets configured. Never put the service-role key in Vercel frontend environment variables or the GitHub repository.
5. Ensure email confirmation / password reset settings are configured in Supabase Auth.

Admin account listing shows email, username, role and account status only. Passwords are never readable or displayed; Supabase Auth stores password hashes.

## Important ranked integrity limitation
The existing multiplayer game engine synchronizes game state from browser clients. The SQL result RPC and per-role Elo trigger update only when a `pvp_ranked` result is submitted, but a fully cheat-resistant Ranked ladder requires server-authoritative turn validation and match completion. Do not treat client-reported match outcomes as anti-cheat proof until that game-state authority is moved server-side. The migration enforces admin-only mode settings at the database boundary, but it cannot by itself make the current client-hosted game authoritative.

### Disconnect & spectator update (2026-12-18)
- Lobby and match sessions now exchange heartbeat messages; stale players are removed/forfeited and host loss cancels the room.
- A player who is knocked out or has already won can spectate the remaining match and use the on-screen **Keluar** control to return to the lobby.
- Multiple players can be recorded as winners in the same match; the remaining players continue until the match ends.
- Applies to UNO Role, UNO No Mercy, bot games and multiplayer. Supabase schema remains unchanged.

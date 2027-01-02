# Deployment Guide — SSV Intern Hub

## 1. Environments
Maintain separate Supabase projects for **staging/development** and **production**. Never copy test records into production.

## 2. Production Environment Variables
Configure on your HTTPS host (Vercel / Netlify / Cloudflare Pages):
```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_<key>
```
**Security:** Never expose `service_role` or `sb_secret_...` in frontend env vars.

## 3. Supabase Project Setup
1. Apply migrations in order (`supabase/migrations/20261226000001_*.sql` through `000006_*.sql`).
2. Verify Edge Functions `provision-user` and `delete-user` (`supabase/functions/delete-user/index.ts`) are deployed with `verify_jwt: true`.
3. Confirm all 9 storage buckets remain `public = false`.
4. **Supabase Auth Settings:**
   - Configure **Site URL** and **Redirect URLs** for your production HTTPS domain.
   - Enable **Leaked Password Protection** (Authentication → Settings → Password Security) to clear the Supabase security advisor warning.
   - Configure custom SMTP if sending confirmation/reset emails to external addresses.
5. Enable daily automated **Database Backups** in Supabase Dashboard (Settings → Backups / PITR if on Pro plan).

## 4. Build & Verify
```bash
npm ci
npm run build
```
Serve `dist/` with SPA fallback (`/*` → `/index.html`).

## 5. Post-Deployment Smoke Test
- Verify HTTPS redirect & unauthenticated `/admin` redirects to `/login`.
- Provision Admin, Developer, and Tester accounts; confirm role routing, task submission/approval, bug closure restriction, daily report lock, notification realtime delivery, and CSV/PDF export.

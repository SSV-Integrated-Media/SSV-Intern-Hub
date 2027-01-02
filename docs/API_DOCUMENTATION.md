# API & Edge Function Documentation — SSV Intern Hub

## Client Data API (PostgREST via `@supabase/supabase-js`)
All frontend database operations go through `src/lib/supabase.ts` using only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, bounded by PostgreSQL RLS.

## RPC Functions
| Function | Auth | Returns | Purpose |
| --- | --- | --- | --- |
| `public.get_my_role()` | `authenticated` | `app_role \| null` | Returns calling user's role from `user_roles` |
| `public.get_team_directory()` | `authenticated` | `{ id, full_name, intern_code, role, status, department_id }[]` | Non-PII directory for assignee/team dropdowns (no email, phone, or personal data exposed) |

## Edge Function: `provision-user`
- **Path:** `POST /functions/v1/provision-user`
- **Auth:** `verify_jwt: true` + server-side check requiring caller `role = 'admin'` in `public.user_roles`
- **Body:**
  ```json
  {
    "full_name": "Dev One",
    "email": "dev1@company.com",
    "password": "TempPassword123",
    "role": "developer",
    "intern_code": "SSV-DEV-001",
    "department_id": "uuid-optional",
    "phone": "+91...",
    "joined_at": "2026-12-26",
    "internship_end_date": "2027-06-26",
    "institution": "University",
    "degree": "B.Tech CS",
    "skills": ["React", "TypeScript"]
  }
  ```
- **Responses:** `201 Created` `{ user: { id, email, full_name, role } }`, `400` validation error, `401` missing/invalid token, `403` non-admin caller.
- **Side Effects:** Creates confirmed Auth user, updates `profiles`, sets `user_roles`, logs `account.created` to `audit_logs`.

## Edge Function: `delete-user`
- **Path:** `POST /functions/v1/delete-user`
- **Source:** `supabase/functions/delete-user/index.ts`
- **Auth:** `verify_jwt: true` + server-side check requiring caller `role = 'admin'` in `public.user_roles`
- **Body:**
  ```json
  {
    "user_id": "uuid"
  }
  ```
- **Responses:** `200 OK` `{ deleted: true, user_id, email, full_name }`, `400` validation error / self-delete / last remaining admin, `401` missing/invalid token, `403` non-admin caller, `404` member not found, `409` linked `ON DELETE RESTRICT` records exist (deactivate instead).
- **Side Effects:** Deletes Auth user (cascading to `profiles`, `user_roles`, assignments, attendance, and logs) and logs `account.deleted` to `audit_logs`.

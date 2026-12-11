# Login system plan

Status: phases 1, 2, 2b and 3 implemented, 2026-12-11; phase 4 remains planned. Covers every actor that touches the system: MOSiR staff, school administrators, residents and clubs.

## 1. Where we are today

| Piece | Current state | Problem |
| --- | --- | --- |
| Staff login (prod) | `POST /api/v1/panel/login` compares the password with a JSON map in the `STAFF_ACCESS_KEYS` env var (`app/api/v1/panel/login/route.ts`) | Passwords live in a Vercel variable, as plain text. Adding or resetting an account means a redeploy. No per-user hashing. |
| Staff login (demo) | Account picker under `DEV_MODULES=1` (`components/panel/login.tsx`, `POST /panel/session`) | Fine for demo, keep it. |
| Session | Stateless HMAC cookie `session` with `userId`, `role`, `schoolId`, `exp` (12 h) (`src/server/session.ts`) | Cannot be revoked. Disabling an account or changing its role or school has no effect until the cookie expires. Logout only clears the cookie in one browser. |
| Authorization | `route({ auth: "public" \| "staff" \| "operator" \| "manage-token" \| "dev" })` plus `staffFacility()` school check in `src/server/panel.ts` | Works, and every staff route with a facility goes through `staffFacility`. Rules are spread across files and there is no test that checks every role against every endpoint. |
| Brute force | In-memory limiter, 15 attempts/min per IP | Per process. On Vercel each instance has its own counter, so the limit is weak. No per-account lockout. |
| Residents | No account. E-mail per booking, `/r/<token>` manage link (SHA-256 + `TOKEN_PEPPER`) | Matches the RODO decision. |
| "Moje rezerwacje" | `RecoveryForm` shows a message and sends nothing | Resend now works (`ae092ae`), so this can be real. |
| Account management | None. Accounts come from the seed | The spec says the MOSiR superadmin creates school admin accounts. |
| Proxy | `proxy.ts` checks only that a `session` cookie exists | Fine as an optimistic redirect. Routes verify. |

## 2. Decisions

1. **Residents and clubs get no accounts.** E-mail per booking plus the manage link stays the only path. "Moje rezerwacje" sends an e-mail with links to active reservations. This keeps the RODO answer the team already gives (`docs/plan-pracy.md`, jury Q&A). The `mosir-domain` skill still says "OAuth (Google/Apple)"; update it to match.
2. **Staff log in with e-mail + password**, hashed with `scrypt` from `node:crypto` (no new dependency). Password setup and reset go through one-time e-mail links. No passwords in env vars.
3. **The cookie stays stateless, but every staff request checks the account in the database.** Add `session_version` to `staff_user` and to the cookie. `requireStaff` loads `role`, `school_id`, `session_version`, `disabled_at` by primary key and takes role and school from the row, not the cookie. One indexed query per staff request buys instant revocation, role changes and "log out everywhere".
4. **Lockout per account, in Postgres.** 5 failed attempts lock the account for 15 min (`failed_logins`, `locked_until` on `staff_user`). It works across Vercel instances and mirrors the "5 failed attempts on a lock" rule, which is easy to explain to the jury. The in-memory per-IP limit stays as a first filter.
5. **One authorization module.** `src/server/authz.ts` owns the map from roles to permissions and facility scoping. Routes declare a permission instead of a role.
6. **Demo picker stays**, only under `DEV_MODULES=1`, with the password form below it so both flows are visible.
7. **One school role.** The director and the facility administrator are the same account, `school_admin`. No separate director role.
8. **MOSiR admits facilities, the school runs them.** The MOSiR operator decides which schools and facilities join the system and creates the school admin accounts. Everything else about a facility is set only by the school admin: the plan (written and published), ticket prices, availability, maintenance breaks, payment time, PIN length. The operator sees these settings and cannot edit them.
9. **First production operator comes from a CLI script.** `npm run staff:create -- --email … --role operator` creates the account and prints a set-password link. No passwords in env vars, not even for bootstrap.

## 3. Roles and permissions

Roles in code stay `operator` and `school_admin`. A `service` role is phase 4.

| Permission | operator (MOSiR) | school_admin (dyrektor = admin obiektu) | service (phase 4) |
| --- | --- | --- | --- |
| `facility.onboard` (add school, add or deactivate facility) | yes | no | no |
| `staff.manage` (invite, disable, reset school admins) | yes | no | no |
| `facility.read` | all | own school | all, read-only |
| `facility.settings.write` (prices, hours, breaks, payment time, PIN length) | no | own school | no |
| `plan.validate`, `plan.publish` | no | own school | no |
| `plan.read` | all | own school | no |
| `reservation.read` | all | own school | no |
| `reservation.cancel` | no | own school | no |
| `report.read` | all schools | own school | no |
| `dispatch.*` (feed, alerts, unlock, service codes) | yes | no | tasks only |
| `incident.read` | all | own school | all |

Today's code does the opposite for settings and plans, so decision 8 needs these changes besides login:

- `src/modules/plans/bridge.ts:15-29`: `godziny_operatora`, `przerwy_serwisowe`, `cennik`, `czas_na_platnosc`, `dlugosc_pinu` change `owner: "operator"` to `owner: "school"`. Rename `godziny_operatora` to a neutral key (for example `godziny_dostepnosci`) with a data migration of existing `setting_version` rows.
- `src/modules/dsl/catalog.ts:136-137`: the built-in `opening_hours` and `maintenance` schedules get `owner: "school"`.
- `src/modules/settings/validation.ts` `canEdit`: the operator edits nothing. Keep the `owner` field only if plans still need operator-owned extra fields (for example `ratownicy` in `plans/demo/basen-rury.yaml`). Otherwise drop it.
- `app/api/v1/panel/facilities/[id]/plan/publish/route.ts`: `auth: "operator"` becomes the `plan.publish` permission, scoped to the admin's school.
- The panel's settings form shows operator view as read-only.
- Update `docs/Tab_1.md`, `docs/Specyfikacja_architektury.md` §12, README "Konta testowe" and the `mosir-domain` skill to match.

`authz.ts` API:

```ts
type Permission = "facility.read" | "facility.settings.write" | "plan.publish" | /* … */ "staff.manage";
can(actor: StaffActor, permission: Permission): boolean
requireFacility(ctx, actor, facilityId, permission): Promise<FacilityRecord> // replaces staffFacility
facilityScope(actor): { schoolId?: string } // for list queries and reports
```

`route()` gains `auth: { permission: Permission }`. The existing `"staff"` / `"operator"` strings map onto permissions during migration, so routes can move one by one.

## 4. Data model

Migration `0008_staff_auth.sql`:

```sql
ALTER TABLE staff_user
  ADD COLUMN password_hash text,               -- scrypt$N$r$p$salt$hash; NULL = invited, no password yet
  ADD COLUMN session_version integer NOT NULL DEFAULT 1,
  ADD COLUMN disabled_at timestamptz,
  ADD COLUMN failed_logins integer NOT NULL DEFAULT 0,
  ADD COLUMN locked_until timestamptz,
  ADD COLUMN last_login_at timestamptz;

CREATE TABLE staff_token (
  id uuid PRIMARY KEY,
  staff_user_id uuid NOT NULL REFERENCES staff_user(id),
  purpose text NOT NULL CHECK (purpose IN ('invite', 'reset')),
  token_hash bytea NOT NULL UNIQUE,            -- SHA-256(token + TOKEN_PEPPER), same scheme as manage links
  expires_at timestamptz NOT NULL,             -- invite 72 h, reset 1 h
  used_at timestamptz,
  created_by uuid REFERENCES staff_user(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX staff_token_user ON staff_token (staff_user_id);
```

RLS stays locked down as in `0006_rls_lockdown`; the new table gets the same treatment.

Cookie payload becomes `{ userId, sv, exp }`. Role and school come from the database, so a forged or stale role in the cookie is impossible by construction.

## 5. Flows

### 5.1 Staff login

1. `POST /api/v1/panel/login { email, password }`. Rate limit per IP (in memory) and per e-mail.
2. Load the account by e-mail (lowercased). If missing, run `scrypt` against a fixed dummy hash so timing does not reveal whether the e-mail exists.
3. Disabled, locked, no password yet, or wrong password return `401 unauthorized` with one message: "Nieprawidłowy e-mail lub hasło." A wrong password increments `failed_logins`; the 5th sets `locked_until = now + 15 min` and writes `staff.login_locked`.
4. Success: reset `failed_logins`, set `last_login_at`, write `staff.logged_in`, set the cookie, redirect to `next` (same-origin path only) or `/panel`.

### 5.2 Every staff request

`requireStaff` becomes async: decode the cookie, run `SELECT role, school_id, session_version, disabled_at FROM staff_user WHERE id = $1`, and reject if missing, disabled, or `sv` differs. `route()` and `dal.ts` (`requireSessionUser`) both call it. `withRequestCtx` keeps setting `actor = { kind: "staff", id }`.

### 5.3 Logout

- `DELETE /panel/session` clears the cookie (exists).
- "Wyloguj na wszystkich urządzeniach" calls `POST /panel/session/revoke-all` bumps `session_version`.

### 5.4 Invite (operator creates an account)

1. Operator at `/panel/konta` fills e-mail, name, role, school (required for `school_admin`, empty for `operator`; DB check constraint).
2. Server creates `staff_user` without a password, issues an `invite` token, sends a mail through the existing notify transport: "Ustaw hasło do panelu Sport po dzwonku" with `/panel/haslo/<token>`.
3. `/panel/haslo/<token>`: form with new password (min 12 chars, checked against a short list of common passwords). `POST /panel/password { token, password }` consumes the token in one transaction (`used_at IS NULL AND expires_at > now()`), sets the hash, bumps `session_version`, logs the user in.

### 5.5 Password reset

`POST /panel/password/reset-request { email }` always returns 200 with the same body. If the account exists and is active, issue a `reset` token (1 h) and send the mail. Rate limit 3/h per e-mail. Consumption is the same endpoint as 5.4. Every older unused token for that user is invalidated.

### 5.6 Disable / change role

Operator action on `/panel/konta`. Sets `disabled_at` or changes `role`/`school_id`, bumps `session_version`. The change takes effect on the user's next request. An operator cannot disable themselves or remove the last active operator.

### 5.7 Residents: "Moje rezerwacje"

`POST /api/v1/my-reservations { email }`:

- Always `202` with the same body, so nobody can check whether an e-mail has bookings.
- Limits from the spec: 5 per e-mail per hour, plus per IP.
- If reservations exist with an end in the future (or within 30 days back), issue fresh manage tokens and send one mail listing the links. No session, no cookie.
- `RecoveryForm` calls the endpoint; the "wersja demonstracyjna" note goes away. In demo the mail shows up in the dev mailbox.

### 5.8 Clubs (S4)

Same as residents: series booking with e-mail, one manage link for the whole series. Club accounts with invoices remain on the "what we left out" list.

## 6. Security checklist

- Cookie: `HttpOnly`, `SameSite=Lax`, `Secure` outside localhost (exists). Rename to `__Host-session` in production.
- Mutations: keep the `Origin` check in `route()`. Reject a missing `Origin` on cookie-authenticated mutations outside tests.
- `next` redirect parameter: only paths starting with `/panel` or `/dyspozytor`, no `//`, no scheme.
- Tokens: 32 random bytes, only the peppered SHA-256 stored, single use, short expiry.
- Passwords: scrypt with N=2^15, r=8, p=1, 16-byte salt, parameters stored in the hash string for later upgrades. Compare with `timingSafeEqual`.
- No e-mails, passwords or tokens in logs or `event_log` payloads. Events carry `staff_user.id`; failed logins for unknown e-mails are counted, not recorded by address.
- `SESSION_SECRET` rotation: accept an optional `SESSION_SECRET_PREVIOUS` for verification only.
- Remove `STAFF_ACCESS_KEYS` from code and Vercel once production accounts have passwords.

## 7. Code changes

| File | Change |
| --- | --- |
| `src/db/schema/core.ts`, `src/db/schema/auth.ts` (new) | New columns, `staffToken` table |
| `src/db/migrations/0008_staff_auth.sql` | Generated with `npm run db:generate`, plus RLS lines |
| `src/server/password.ts` (new) | `hashPassword`, `verifyPassword`, `DUMMY_HASH`, password policy |
| `src/server/staff-tokens.ts` (new) | `issueStaffToken`, `consumeStaffToken` |
| `src/server/session.ts` | Payload `{ userId, sv, exp }`; async `requireStaff` with DB lookup |
| `src/server/authz.ts` (new) | Permission map, `can`, `requireFacility`, `facilityScope` |
| `src/server/accounts.ts` | `login`, `invite`, `disable`, `changeRole`, `revokeAll`, lockout |
| `src/server/http.ts` | `auth: { permission }`, await `requireStaff` |
| `src/server/dal.ts` | Same DB check for server components |
| `src/server/panel.ts`, `incidents.ts`, `reports.ts`, `panel-plan.ts` | Replace `staffFacility` with `requireFacility(…, permission)` |
| `app/api/v1/panel/login/route.ts` | DB-backed login, drop `STAFF_ACCESS_KEYS` |
| `app/api/v1/panel/password/route.ts`, `…/reset-request/route.ts` (new) | Set and reset password |
| `app/api/v1/panel/staff/…` (new) | List, invite, update, disable (operator only) |
| `app/api/v1/my-reservations/route.ts` (new) | Resident link recovery |
| `app/panel/konta/page.tsx`, `app/panel/haslo/[token]/page.tsx`, `app/panel/logowanie/reset/page.tsx` (new) | Account management, set password, reset request |
| `components/panel/staff-login.tsx`, `login.tsx` | shadcn inputs, error states, "Nie pamiętasz hasła?", picker + form in dev |
| `components/portal/reservation/RecoveryForm.tsx` | Call the real endpoint |
| `src/modules/notify` | Templates: `staff_invite`, `staff_password_reset`, `reservation_links` |
| `src/db/seed` | Demo accounts get a hash of `DEMO_STAFF_PASSWORD` (default printed in README) |
| `proxy.ts` | Redirect a logged-in user away from `/panel/logowanie`; pass `next` |
| `README.md`, `docs/Specyfikacja_architektury.md` §12, `.agents/skills/mosir-domain` | Update login and RODO sections |

## 8. Tests

Unit (vitest):
- `password`: hash/verify round trip, wrong password, tampered hash, parameters parsed from the string.
- `session`: encode/decode with `sv`, expiry, bad MAC, oversize value (extend `session.test.ts`).
- `authz`: the full table of roles and permissions as a single table-driven test, so the matrix in §3 and the code cannot drift.
- `next` redirect sanitizer.

Integration (`npm run test:int`, real Postgres):
- Login: success, wrong password, unknown e-mail, disabled, invited without password. Same status and body for all failures.
- Lockout: 5 failures lock the account, the 6th attempt with the right password still fails, unlock after 15 min (engine clock advance).
- Revocation: cookie stops working after disable, role change, `revoke-all`.
- `school_admin` of SP 31 gets `403` on every facility route for an IX LO facility. Generate the cases from the route list so a new route without scoping fails the test.
- Tokens: single use, expired, wrong purpose, older tokens invalidated by a new reset.
- `my-reservations`: identical response for known and unknown e-mail; mail sent only for the known one; rate limit.

E2E (Playwright, `tests/e2e`):
- Log in with a password, open the panel, log out, and check that `/panel` redirects to the login page.
- The operator invites a user, the mail lands in the dev mailbox, the user sets a password and sees only their school.
- A resident submits "Moje rezerwacje", gets the mail, and the manage link opens the reservation.

## 9. Phases

| Phase | Scope | Estimate | Why this order |
| --- | --- | --- | --- |
| **1. Make prod login real** | Migration, `password.ts`, DB login, `session_version` check, lockout, seed hashes, remove `STAFF_ACCESS_KEYS`, authz matrix test, school-isolation integration test | 3–4 h | Removes plain-text passwords from env, adds revocation. Gives a solid answer to "how is the panel secured?" |
| **2. Resident link recovery** | `my-reservations` endpoint, mail template, `RecoveryForm` | 1–1.5 h | Visible in the portal, small, reuses Resend and manage tokens |
| **2b. Settings ownership** | Move prices, hours, breaks, payment time, PIN length and plan publishing to `school_admin` (decision 8, list in §3), migrate setting keys, read-only operator view, update docs | 2–3 h | Changes the demo script: S3 and price edits happen as the school admin |
| **3. Account lifecycle** | Tokens, invite, set/reset password, `/panel/konta`, disable, `staff:create` script, operator onboarding of schools and facilities | 4–5 h | Matches decision 8: MOSiR admits facilities and creates school admin accounts |
| **4. Hardening and later** | `authz.ts` migration of every route to permissions, `__Host-` cookie, secret rotation, TOTP 2FA for operators (`input-otp` is already installed), `service` role, shared rate limiter | open | Nice to have |

The original proposal deferred implementation until after submission. Phases 1–3 are now implemented; README "Co dalej" retains phase 4. Phase 3 includes creating disabled facilities from published plan templates, followed by school review and operator activation.

## 10. Resolved questions (2026-12-11)

1. Director and facility administrator are one role, `school_admin`.
2. The MOSiR operator only decides which schools and facilities join the system. The school admin sets everything else, including prices, availability and plan publishing.
3. The first production operator is created with the `staff:create` CLI script.

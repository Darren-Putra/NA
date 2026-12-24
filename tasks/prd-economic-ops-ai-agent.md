# PRD: Economic Operations AI Agent (MVP)

## 1. Introduction / Overview

Small businesses (stalls, shops, small distributors) track supplier prices and daily income by hand: pricelists arrive as WhatsApp text or photos, and income is written in paper notebooks. This data is hard to compare, audit, or analyze.

This MVP is a Next.js web app with an **AI Agent** (Google Gemini) that:

1. Extracts supplier pricelists (pasted text or photos) into structured data, matches them to master stores/products, and flags price anomalies.
2. Extracts income notebook photos into structured transactions, matching each line item to master products (exact / alias / fuzzy).
3. Keeps a **human-in-the-loop** flow: AI output is always shown as an editable preview and is saved only after the user confirms.
4. Gives Admins a global review queue, master data tools (merge duplicates, alias editor), and AI monitoring and configuration.

The UI language is **Bahasa Indonesia**. The PRD itself is written in English.

## 2. Goals

- Users can turn a pricelist (text or image) into saved `price_entries` in under 2 minutes, including review.
- Users can turn an income notebook photo into a saved `income_logs` + `income_items` record in under 3 minutes, including review.
- Unknown products are resolved in place (new product or alias) without leaving the scan page.
- Price anomalies above the configured percentage are flagged automatically.
- Every AI call is logged (`ai_logs`) with latency, status, items extracted, and items edited manually.
- Admins can change AI prompts and thresholds without redeploying.
- `npm run build` passes with zero TypeScript/ESLint errors, and the build does not crash when env vars are missing.

## 3. User Roles

| Role | Capabilities |
|------|--------------|
| `user` | Self-register, log in, upload/extract pricelists and income photos, confirm and save, quick-resolve unknown products, manage basic master data, **edit and delete their own** `price_entries` and `income_logs` at any time. |
| `admin` | Everything a user can do, plus the global review queue, approve/verify any entry, merge duplicate stores/products, edit aliases, view AI logs and stats, and edit `ai_settings`. |

Accounts with `is_active = false` cannot use the app (they are signed out and shown a message).

## 4. User Stories

### Phase 1 — Setup

#### US-001: Install dependencies and env template
**Description:** As a developer, I need the required packages and an env template so the project can connect to Supabase and Gemini.

**Acceptance Criteria:**
- [ ] Installed: `@supabase/supabase-js`, `@supabase/ssr`, `@google/genai`, `zod`, `lucide-react`
- [ ] `.env.example` exists with exactly: `NEXT_PUBLIC_SUPABASE_URL=`, `NEXT_PUBLIC_SUPABASE_ANON_KEY=`, `SUPABASE_SERVICE_ROLE_KEY=`, `GEMINI_API_KEY=`, `GEMINI_MODEL=gemini-2.5-flash`
- [ ] `.env.local` is gitignored (already true; verify)
- [ ] Typecheck passes

### Phase 2 — Database

#### US-002: Database schema file
**Description:** As a developer, I need a single SQL file to paste into the Supabase SQL Editor that creates every table.

**Acceptance Criteria:**
- [ ] `supabase/schema.sql` creates the 8 tables in section 7 (Data Model) with the listed columns, types, defaults, FKs, and CHECK constraints for enum-like fields
- [ ] `income_items.income_log_id` uses `ON DELETE CASCADE`
- [ ] Indexes on `price_entries(product_id)`, `price_entries(store_id)`, `income_items(income_log_id)`, `income_logs(date)`, and a GIN index on `products.aliases`
- [ ] Script is idempotent where practical (`create table if not exists`, `create or replace function`, `drop policy if exists`)
- [ ] `ai_settings` has a seed row with `id = 1`, default prompts, `fuzzy_threshold = 0.7`, and `price_anomaly_percent = 35` (`on conflict do nothing`)

#### US-003: Auto-create profile on signup
**Description:** As a new user, I want a profile created automatically when I register, so I can use the app right away.

**Acceptance Criteria:**
- [ ] Function `handle_new_user()` (`security definer`) inserts into `profiles` (`id`, `full_name` from `raw_user_meta_data->>'full_name'`) with `role = 'user'` and `is_active = true`
- [ ] Trigger `on_auth_user_created` runs after insert on `auth.users`
- [ ] Helper SQL function `is_admin()` (`security definer`, `stable`) returns true when the current user's profile has `role = 'admin'`

#### US-004: Row Level Security and storage bucket
**Description:** As the system owner, I want basic RLS so users only change what they are allowed to change.

**Acceptance Criteria:**
- [ ] RLS enabled on all 8 tables
- [ ] `profiles`: users can select/update their own row but **cannot change** their own `role` or `is_active`; admins can select/update all rows
- [ ] `stores`, `products`: any authenticated user can select/insert/update; only admins can delete
- [ ] `price_entries`, `income_logs`: authenticated users can select all; insert requires `created_by = auth.uid()`; update/delete allowed when `created_by = auth.uid()` OR `is_admin()`
- [ ] `income_items`: access follows the parent `income_logs` row (same rules through an `exists` subquery)
- [ ] `ai_logs`: users can insert and select their own rows; admins can select all
- [ ] `ai_settings`: authenticated users can select; only admins can update
- [ ] Creates storage bucket `uploads` (`insert into storage.buckets ... on conflict do nothing`) with policies: authenticated users can upload and read objects in `uploads`

### Phase 3 — Library and AI Backend

#### US-005: Supabase helpers with lazy initialization
**Description:** As a developer, I need Supabase clients for browser, server, and proxy that never crash at build time.

**Acceptance Criteria:**
- [ ] `lib/supabase/client.ts` (browser), `lib/supabase/server.ts` (server components / route handlers via `cookies()`), `lib/supabase/middleware.ts` (session refresh helper used by `proxy.ts`), `lib/supabase/admin.ts` (service role, server-only)
- [ ] Clients are created inside functions, never at module top level
- [ ] Missing env vars throw a clear error only when called at runtime, not during `next build`
- [ ] Helper `getCurrentProfile()` returns `{ user, profile }` or `null`
- [ ] Helper `requireAdmin()` returns 401 if not logged in, 403 if `role !== 'admin'` or `is_active = false`
- [ ] Typecheck passes

#### US-006: Gemini helper
**Description:** As a developer, I need one wrapper for Gemini structured-output calls.

**Acceptance Criteria:**
- [ ] `lib/gemini.ts` exports a lazy `getGemini()` and `generateStructured({ prompt, schema, image? })` built on `@google/genai`
- [ ] Uses `responseMimeType: 'application/json'` and a JSON schema (`responseSchema` / `responseJsonSchema`)
- [ ] Model is read from `GEMINI_MODEL`, falling back to `gemini-2.5-flash`
- [ ] Images are sent as inline base64 parts with the correct MIME type
- [ ] Returns parsed JSON plus `latency_ms`; the caller validates it with Zod
- [ ] Typecheck passes

#### US-007: Product/store matcher
**Description:** As a developer, I need lightweight string matching so raw AI names map to master data without heavy libraries.

**Acceptance Criteria:**
- [ ] `lib/matcher.ts` exports `normalize(str)`: lowercase, trim, collapse whitespace, strip punctuation, normalize common units (e.g. `kg`, `gr`, `ltr`)
- [ ] Exports `diceSimilarity(a, b)` (bigram) and/or `levenshteinRatio(a, b)`, both returning 0–1
- [ ] Exports `matchProduct(raw, products, threshold)` → `{ product_id, product_name, match_type: 'exact' | 'alias' | 'fuzzy' | 'none', score }`
- [ ] Match order: exact name → exact alias → best fuzzy score across name and aliases ≥ threshold → `none`
- [ ] Exports `matchStore(raw, stores, threshold)` with the same contract
- [ ] Pure functions with no I/O
- [ ] Typecheck passes

#### US-008: Extract pricelist endpoint
**Description:** As a user, I want to send pricelist text or a photo and get a structured, matched, anomaly-checked preview.

**Acceptance Criteria:**
- [ ] `POST /api/agent/extract-pricelist` accepts `multipart/form-data` with `text` and/or `file` (image/jpeg, png, webp; max 8 MB); returns 400 if neither is sent
- [ ] Requires an authenticated, active user (401 otherwise)
- [ ] Reads `pricelist_prompt`, `fuzzy_threshold`, and `price_anomaly_percent` from `ai_settings` (id = 1), falling back to hardcoded defaults if the row is missing
- [ ] Gemini schema: `{ store_name, location, contact, items: [{ product_name, price, unit }] }`; response validated with Zod
- [ ] Matches the store to `stores` and each item to `products` (name + aliases)
- [ ] For matched products, computes the average historical `price_entries.price`. If `|new − avg| / avg × 100 > price_anomaly_percent`, sets `is_price_anomaly = true` and `anomaly_note`, e.g. `"Harga 45% lebih tinggi dari rata-rata (Rp 12.000)"`
- [ ] Inserts one row into `ai_logs` (`endpoint = 'extract_pricelist'`, model, status, `items_extracted`, `latency_ms`, `error_message` on failure)
- [ ] Returns `{ ai_log_id, store: { name, location, contact, matched_store_id, match_type }, items: [{ raw_product_name, price, unit, product_id, matched_product_name, match_type, score, is_price_anomaly, anomaly_note, avg_price }] }`
- [ ] Does **not** write to `stores` or `price_entries`
- [ ] On AI or validation failure: logs the error and returns 502 with an Indonesian error message
- [ ] Typecheck passes

#### US-009: Extract income endpoint
**Description:** As a user, I want to upload a notebook photo and get structured income data with product matching.

**Acceptance Criteria:**
- [ ] `POST /api/agent/extract-income` accepts `multipart/form-data` with `file` (image, max 8 MB)
- [ ] Uploads the image to bucket `uploads` at `income/{user_id}/{timestamp}-{filename}` and returns its URL (public URL or signed URL)
- [ ] If the upload fails (e.g. bucket missing), continues with a `data:` base64 URL as `image_url` and returns `storage_warning: "Bucket 'uploads' belum tersedia. Foto tidak tersimpan permanen."`
- [ ] Gemini Vision schema: `{ date (YYYY-MM-DD | null), raw_text, total_amount, items: [{ raw_item_name, qty, unit_price, subtotal }] }`; validated with Zod
- [ ] Matches each item to products using `fuzzy_threshold`. No match → `is_unknown_product = true`, `product_id = null`
- [ ] Logs to `ai_logs` (`endpoint = 'extract_income'`)
- [ ] Returns `{ ai_log_id, image_url, storage_warning?, date, raw_text, total_amount, items: [...with product_id, matched_product_name, match_type, score, is_unknown_product] }`
- [ ] Does not write to `income_logs`
- [ ] Typecheck passes

#### US-010: Commit pricelist endpoint
**Description:** As a user, I want to save my verified pricelist.

**Acceptance Criteria:**
- [ ] `POST /api/pricelist/commit` takes the JSON body `{ ai_log_id?, store: { id?, name, location, contact }, items: [{ product_id?, raw_product_name, price, unit, is_price_anomaly, anomaly_note }] }`, validated with Zod
- [ ] If `store.id` is missing, inserts a new store (or reuses one whose normalized name matches exactly)
- [ ] Inserts `price_entries` with `created_by = auth.uid()` and `recorded_at = now()`. `status = 'needs_review'` if the item has an anomaly or no `product_id`; otherwise `'verified'`
- [ ] If `ai_log_id` is given, updates `ai_logs.items_edited` with the count the client sends (`edited_count`)
- [ ] Returns `{ store_id, inserted: n }`
- [ ] Typecheck passes

#### US-011: Commit income endpoint
**Description:** As a user, I want to save my verified income record with an audit trail.

**Acceptance Criteria:**
- [ ] `POST /api/income/commit` takes `{ ai_log_id?, image_url, date, raw_text, total_amount, ai_original_json, items: [...] }`, validated with Zod
- [ ] Inserts `income_logs` with `created_by = auth.uid()`, the `ai_original_json` exactly as the AI returned it, and `status = 'needs_review'` if any item has `is_unknown_product` or `|sum(subtotal) − total_amount| > 0`; otherwise `'verified'`
- [ ] Inserts all `income_items`. If that fails, deletes the parent log (manual rollback)
- [ ] Computes `items_edited` server-side by comparing each submitted item with the same index in `ai_original_json.items` (any change to name/qty/unit_price/subtotal counts, plus added or removed rows) and updates `ai_logs.items_edited`
- [ ] Returns `{ income_log_id, status, items_edited }`
- [ ] Typecheck passes

#### US-012: Quick-resolve unknown product
**Description:** As a user, I want to fix an unknown product right from the preview table.

**Acceptance Criteria:**
- [ ] `POST /api/products/quick-resolve` takes `{ mode: 'create', name, unit, default_price? , raw_item_name }` or `{ mode: 'alias', product_id, raw_item_name }` (Zod discriminated union)
- [ ] `create`: inserts a product; `aliases` includes `raw_item_name` if it differs from `name` after normalization
- [ ] `alias`: appends `raw_item_name` to `aliases` with no duplicates (compared after normalization)
- [ ] Returns `{ product: { id, name, unit, aliases } }` so the client can update the row (`product_id` set, `is_unknown_product = false`)
- [ ] Typecheck passes

#### US-013: Own-entry edit and delete endpoints
**Description:** As a user, I want to edit or delete my own saved entries at any time.

**Acceptance Criteria:**
- [ ] `PATCH` and `DELETE` on `/api/price-entries/[id]` and `/api/income/[id]`
- [ ] Allowed only if `created_by = auth.uid()` or the caller is admin (403 otherwise; RLS enforces this too)
- [ ] Income `PATCH` can replace its items (delete + reinsert) and sets `edited_by = auth.uid()`
- [ ] Typecheck passes

#### US-014: Admin endpoints
**Description:** As an admin, I want APIs for settings, merging, and review.

**Acceptance Criteria:**
- [ ] Every admin route calls `requireAdmin()` and returns 401 or 403 when it fails
- [ ] `PATCH /api/admin/settings`: updates `pricelist_prompt`, `income_prompt`, `fuzzy_threshold` (0–1), `price_anomaly_percent` (1–500), and `updated_at`
- [ ] `POST /api/admin/merge` with `{ type: 'store' | 'product', source_id, target_id }` (must differ):
  - store: moves `price_entries.store_id` from source to target, then deletes the source
  - product: moves `price_entries.product_id` and `income_items.product_id`, merges the source name + aliases into the target's aliases (deduplicated), then deletes the source
  - Returns the count of moved rows
- [ ] `PATCH /api/admin/review/[id]` with `{ type: 'income' | 'price', status: 'verified' | 'needs_review', updates? }`: sets the status and optional field edits, and sets `edited_by` for income
- [ ] Typecheck passes

### Phase 4 — UI

#### US-015: Auth pages and proxy protection
**Description:** As a visitor, I want to register and log in with email and password.

**Acceptance Criteria:**
- [ ] `/login` has tabs "Masuk" and "Daftar" (Daftar has full name, email, and password with at least 6 characters)
- [ ] Registration calls `supabase.auth.signUp` with `full_name` metadata and shows a message if email confirmation is required
- [ ] Indonesian error messages (e.g. "Email atau kata sandi salah")
- [ ] `proxy.ts` refreshes the session, redirects unauthenticated users to `/login` (except `/login` and static assets), and redirects non-admins away from `/admin/*` to `/`
- [ ] Inactive users (`is_active = false`) are signed out and see "Akun Anda dinonaktifkan"
- [ ] A logout button is in the navigation
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

#### US-016: App layout and navigation
**Description:** As a user, I want clear navigation that shows admin menus only when I'm an admin.

**Acceptance Criteria:**
- [ ] Sidebar on desktop; collapsible drawer/hamburger on mobile (< 768px)
- [ ] User menu: Dasbor (`/`), Unggah Pricelist (`/pricelist/upload`), Pindai Pemasukan (`/income/scan`), Data Master (`/master`)
- [ ] Admin section (only when `role = 'admin'`): Antrean Review, Master Admin, Log AI
- [ ] Shows the user's name and role badge, and highlights the active route
- [ ] Icons from `lucide-react`
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

#### US-017: Dashboard
**Description:** As a user, I want a summary of income and the best prices.

**Acceptance Criteria:**
- [ ] Cards: "Pemasukan Hari Ini", "Pemasukan Bulan Ini" (sum of `income_logs.total_amount`, formatted as `Rp 1.250.000`), "Perlu Review" (count of `needs_review` income logs + price entries)
- [ ] Table "Harga Termurah per Produk": product, cheapest store, cheapest price, unit, highest price, number of stores, last updated. Only entries with `product_id`
- [ ] Empty states with links to upload pages
- [ ] A "Data Saya" list of the user's recent entries with Edit/Hapus actions (from US-013); delete asks for confirmation
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

#### US-018: Pricelist upload page
**Description:** As a user, I want to extract a pricelist with AI and review it before saving.

**Acceptance Criteria:**
- [ ] Input tabs "Tempel Teks" (textarea) and "Unggah Gambar" (file input with image preview)
- [ ] "Ekstrak dengan AI" button shows a loading state and is disabled while running
- [ ] Editable store fields: nama toko, lokasi, kontak, plus a badge showing "Toko cocok: X" or "Toko baru"
- [ ] Editable table: product (select from master products or keep raw name), price, unit, match badge (exact/alias/fuzzy/tidak dikenal), and a red "Anomali harga" badge with tooltip `anomaly_note`
- [ ] Rows can be added and removed
- [ ] "Simpan ke Database" calls commit, shows a success toast/message, and resets the form
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

#### US-019: Income scan page (split view)
**Description:** As a user, I want to see the original photo next to the AI result so I can verify quickly.

**Acceptance Criteria:**
- [ ] Photo upload → "Ekstrak dengan AI"
- [ ] Split view on desktop (photo left, table right); stacked on mobile
- [ ] Photo panel has zoom in/out/reset buttons (CSS `transform: scale`) with panning via scroll
- [ ] Shows a yellow warning banner if `storage_warning` is present
- [ ] Editable date, total amount, and items table (name, qty, unit price, subtotal auto-calculated as qty × price but still editable)
- [ ] Rows with `is_unknown_product = true` show a yellow/red badge "Produk tidak dikenal" plus buttons **"Tambah Produk Baru"** (modal: name, unit, default price) and **"Sambungkan sebagai Alias"** (modal: searchable product select). On success the row updates instantly
- [ ] Footer shows total items vs `total_amount` with a warning when they differ
- [ ] "Konfirmasi & Simpan" calls commit and shows the resulting status
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

#### US-020: Master data page (user)
**Description:** As a user, I want to view and maintain products and stores.

**Acceptance Criteria:**
- [ ] Tabs "Produk" and "Toko"
- [ ] Products table: name, aliases (chips), unit, default price; Stores table: name, location, contact
- [ ] Add/edit form (modal or inline); client-side search filter
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

#### US-021: Admin review queue
**Description:** As an admin, I want one queue of everything that needs attention.

**Acceptance Criteria:**
- [ ] Tabs "Pemasukan" and "Harga"
- [ ] Income queue: logs with `status = 'needs_review'` OR any item with `is_unknown_product`
- [ ] Price queue: entries with `status = 'needs_review'` OR `is_price_anomaly` OR `product_id IS NULL`
- [ ] Income detail shows a side-by-side audit view: `ai_original_json` vs current data, with changed fields highlighted, plus the photo
- [ ] "Setujui / Verifikasi" button calls `PATCH /api/admin/review/[id]` and removes the item from the queue
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

#### US-022: Admin master (merge and aliases)
**Description:** As an admin, I want to merge duplicates and edit aliases.

**Acceptance Criteria:**
- [ ] Merge form: type (Toko/Produk), "Sumber (akan dihapus)", "Target (dipertahankan)", and a confirmation dialog that states the effect
- [ ] Shows the result (number of rows moved)
- [ ] Alias editor per product: chip list with remove (×) and an add input (Enter to add), then save
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

#### US-023: Admin AI logs and settings
**Description:** As an admin, I want to monitor AI quality and tune its configuration.

**Acceptance Criteria:**
- [ ] Stat cards: total requests, success rate (%), average latency (ms), manual edit ratio (`sum(items_edited) / sum(items_extracted)`, %)
- [ ] Table of the last 100 `ai_logs`: time, user, endpoint, model, status badge, items, edited, latency, error
- [ ] Settings form: pricelist prompt (textarea), income prompt (textarea), fuzzy threshold (0–1, step 0.05), anomaly percent; Save calls `PATCH /api/admin/settings`
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### Phase 5 — Verification

#### US-024: Production build passes
**Description:** As a developer, I need a clean build.

**Acceptance Criteria:**
- [ ] `npm run build` succeeds with no TypeScript or ESLint errors
- [ ] Build succeeds with an empty `.env.local` (lazy init verified)
- [ ] Pages that read Supabase data are dynamic (no build-time data fetching)
- [ ] The final response gives the manual setup steps (see section 10)

## 5. Functional Requirements

- FR-1: All AI output must be validated with Zod before use; invalid output returns an error and is logged.
- FR-2: AI extraction endpoints must never persist business data; only `ai_logs` (and the uploaded image) are written.
- FR-3: Product matching order is exact name → exact alias → fuzzy (≥ `fuzzy_threshold`) → none.
- FR-4: Price anomaly = `|price − avg_historical| / avg_historical × 100 > price_anomaly_percent`; skip the check when there is no history.
- FR-5: `ai_settings` falls back to hardcoded defaults when the row is missing.
- FR-6: Every AI call writes exactly one `ai_logs` row, on success or error.
- FR-7: `income_logs.ai_original_json` stores the unmodified AI response for audit.
- FR-8: Users may edit/delete only their own `price_entries` and `income_logs`; admins may edit any.
- FR-9: Admin APIs and `/admin/*` pages require `role = 'admin'` and `is_active = true`.
- FR-10: Self-registration is open; new accounts are `role = 'user'`, `is_active = true`.
- FR-11: If storage upload fails, the income flow continues with a base64 preview and a visible warning.
- FR-12: Currency is displayed as IDR (`Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' })`); dates in `id-ID` format.
- FR-13: Upload limit is 8 MB per image; accepted types are JPEG, PNG, WEBP.
- FR-14: All user-facing text is in Bahasa Indonesia.

## 6. Non-Goals (Out of Scope)

- No multi-tenant / organization separation; all authenticated users share the same stores and products.
- No PDF/Excel pricelist import (text and images only).
- No offline mode, PWA, or native mobile app.
- No charts or trend analytics beyond the dashboard summary.
- No user management UI (admin role is set manually in Supabase for the MVP).
- No automated tests beyond typecheck/lint/build.
- No email notifications, WhatsApp integration, or payment features.
- No batch upload of multiple photos at once.

## 7. Data Model (summary)

| Table | Key columns |
|-------|-------------|
| `profiles` | `id` (PK, FK `auth.users` on delete cascade), `full_name`, `role` ('user' \| 'admin', default 'user'), `is_active` (default true), `created_at` |
| `stores` | `id` uuid, `name`, `location`, `contact`, `created_at` |
| `products` | `id` uuid, `name`, `aliases text[] default '{}'`, `unit`, `default_price numeric`, `created_at` |
| `price_entries` | `id`, `store_id` FK, `product_id` FK nullable, `raw_product_name`, `price`, `unit`, `is_price_anomaly` (default false), `anomaly_note`, `recorded_at`, `created_by` FK profiles, `status` ('verified' \| 'needs_review') |
| `income_logs` | `id`, `date`, `image_url`, `raw_text`, `total_amount`, `status`, `created_by`, `edited_by` nullable, `ai_original_json jsonb`, `created_at` |
| `income_items` | `id`, `income_log_id` FK cascade, `product_id` FK nullable, `raw_item_name`, `qty`, `unit_price`, `subtotal`, `is_unknown_product` (default false) |
| `ai_logs` | `id`, `user_id` nullable, `endpoint` ('extract_pricelist' \| 'extract_income'), `model`, `status` ('success' \| 'error'), `error_message`, `items_extracted`, `items_edited` (default 0), `latency_ms`, `created_at` |
| `ai_settings` | `id int default 1` (PK, check `id = 1`), `pricelist_prompt`, `income_prompt`, `fuzzy_threshold` (default 0.7), `price_anomaly_percent` (default 35), `updated_at` |

On product merge, the product FKs in `price_entries` and `income_items` should use `on delete set null` so a missed relation never blocks deletion. The merge endpoint moves them explicitly first.

## 8. Design Considerations

- Tailwind CSS v4 (already installed) with a clean, modern look: neutral background, one accent color, cards with soft borders.
- Responsive from 360px up to desktop; tables scroll horizontally on mobile.
- Badge colors: green = verified/exact, blue = alias, amber = fuzzy/unknown/needs review, red = price anomaly/error.
- Reusable components: `Button`, `Badge`, `Card`, `Modal`, `DataTable`, `StatCard`, `ProductPicker`.
- Loading, empty, and error states on every data view.

## 9. Technical Considerations

- **Next.js 16.5.3 / React 19.3** with App Router under `src/app`. Per `AGENTS.md`, read `node_modules/next/dist/docs/` before coding. In this version **`middleware.ts` is deprecated in favor of `proxy.ts`** (see `docs/messages/middleware-to-proxy.md` and `docs/app/api-reference/file-conventions/proxy.md`). Implement route protection in `src/proxy.ts`, with the session helper in `lib/supabase/middleware.ts` as requested.
- `cookies()` / `headers()` are async; route handler `params` is a Promise.
- Use `@supabase/ssr` `createServerClient` / `createBrowserClient` with the `getAll`/`setAll` cookie API.
- Use the service role client only on the server, and only where RLS would block legitimate admin operations (e.g. merge).
- Gemini: `@google/genai` `ai.models.generateContent` with `config.responseMimeType = 'application/json'` and a JSON schema. Check the current SDK docs for the exact field name.
- Fuzzy matching runs in memory over all products (fine at MVP scale, < 5k products).
- Mark data pages as dynamic (`export const dynamic = 'force-dynamic'` or rely on `cookies()` usage) so the build never queries Supabase.
- Path alias `@/*` → `src/*` (verify in `tsconfig.json`); place `lib/` at `src/lib/`.

## 10. Manual Setup Steps (to include in the final handoff)

1. Copy `.env.example` → `.env.local` and fill in the Supabase URL, anon key, service role key, and Gemini API key.
2. Open the Supabase SQL Editor, paste `supabase/schema.sql`, and run it.
3. Confirm bucket `uploads` exists under Storage (create it manually if the SQL insert was not allowed).
4. Register your first account at `/login`, then run: `update profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');`
5. (Optional) Turn off "Confirm email" in Supabase Auth for faster local testing.
6. `npm run dev` → http://localhost:3000

## 11. Success Metrics

- `npm run build` passes with zero errors.
- End-to-end pricelist flow (paste → extract → save) completes with no manual DB work.
- End-to-end income flow (photo → extract → resolve unknown → save) completes in under 3 minutes.
- AI success rate ≥ 90% on clear images/text (visible in `/admin/ai-logs`).
- Manual edit ratio is measurable and shown on the AI logs page.

## 12. Open Questions

- Should the bucket `uploads` be public (simple URLs) or private (signed URLs that expire)? Default for the MVP: **private + signed URLs (1 hour)**, regenerated when the review page loads.
- Should `price_entries` capture the pricelist's own date (if present), or always use the upload time?
- Should a total-amount mismatch alone mark an income log `needs_review`? (Currently yes.)
- Should admins be able to deactivate users from the UI in a later iteration?

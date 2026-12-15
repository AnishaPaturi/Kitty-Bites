# 🎀 Kitty Bites

**Your little food journal ♡** A pastel pink, kawaii-inspired, diet-only web application to record meals, review past days, plan what to eat, and get simple food suggestions.

**Live website:** https://kitty-bites.vercel.app/  
**Source code:** https://github.com/AnishaPaturi/Kitty-Bites  
**Current package version:** 1.1.0

> Kitty Bites is a **diet and nutrition planner**, not a general health or fitness app. It does not track weight, exercise, sleep, or body measurements.

## What you can do

| Area | Current functionality |
| --- | --- |
| Authentication | Email/password sign-up, login, password reset via Supabase Auth, when configured |
| First-time setup | Save your name, dietary preferences, food exclusions, allergies, and optional nutrition goals |
| Home | See the selected day's logged nutrition, planned meals, and recent protein history |
| Food diary | Log breakfast, lunch, snack, and dinner; enter amounts in grams; edit or delete entries |
| Dated food history | Choose any date, move to the previous/next day, or jump to a date with recorded meals |
| Food library | Use the starter food list, add custom foods with per-100g nutrition, or log an unlisted food with nutrition marked unknown |
| Meal planner | Generate or manually assemble daily meals, plan seven days, swap meals, and mark planned meals as eaten |
| Kitty helper | Rule-based suggestions from preferred foods, with basic exclusions; **not a conversational AI** |
| Preferences | Change favorites, exclusions, allergies, available ingredients, work routine, and optional protein/calorie goals |
| Data | Browser-local preview without Supabase; Supabase-backed account storage with the configuration below |
| PWA | Installable application shell on supported browsers after a production visit |

**Visual design:** Strawberry-pink theme, original kawaii cat illustration, rounded cards, responsive mobile/desktop layouts. The illustration is not official Hello Kitty artwork.

## Open the app

Visit **https://kitty-bites.vercel.app/**. The public deployment URL is supplied here for convenience; successful end-to-end authentication, database operations, and device-specific PWA installation have not been independently verified by this documentation update.

### Local development

Requires **Node.js 20 or later** and npm.

```bash
git clone https://github.com/AnishaPaturi/Kitty-Bites.git
cd Kitty-Bites
npm ci
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5173).

Without Supabase environment variables, you can choose **Explore local preview** on the login screen. This stores demo/preview records in your current browser's `localStorage` only. It is **not a real account**, is not synchronized with other devices, and does not automatically migrate into Supabase. Avoid saving sensitive information in preview on shared devices.

## Connect Supabase

1. Create a project at https://supabase.com/dashboard.
2. In **SQL Editor**, run the included `supabase/schema.sql` to create the `diet_state` table and owner-scoped Row Level Security policies. Check existing objects before rerunning migrations.
3. Duplicate `.env.example` as `.env.local` for local use:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
   ```
4. In **Authentication**, enable email/password access and configure the Site URL and redirect allowlist for both the deployed URL and localhost as needed for email confirmation and password recovery.
5. Restart `npm run dev` after changing environment variables.

Use **only the public anon key** (or a supported equivalent explicitly wired into the frontend). **Never** use a Supabase service-role/secret key in a `VITE_` variable or commit secrets. Supabase public frontend keys are designed to be exposed, but Row Level Security must remain enabled and correct.

## Deploy on Vercel

This repository's frontend is a **Vite / React** project.

| Vercel setting | Value |
| --- | --- |
| Framework | Vite |
| Root directory | Project root |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment variables | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |

Add the two variables in **Vercel → Project → Settings → Environment Variables**, then redeploy. Add your live domain to the Supabase Auth URL configuration. Vercel environment variables are separate from your local `.env.local`.

**Do not commit `node_modules/`, `dist/`, `.vercel/`, or local `.env` files.** The tracked `.gitignore` excludes these. If dependencies were committed previously, run `git rm -r --cached node_modules` and commit the removal; it will not delete the local folder.

## Commands

```bash
npm run dev       # Start development server
npm run build     # Build static production assets to dist/
npm run preview   # Preview a built production bundle locally
```

No automated test or lint command is currently defined in `package.json`.

## Data and privacy

- When Supabase is configured, each authenticated account stores its diet data in a row in `public.diet_state`, with Row Level Security scoped to `auth.uid()`.
- When Supabase is not configured, preview data stays in that browser's local storage.
- The **Export diary** action downloads a JSON snapshot.
- **Clear diary** clears application data but does **not** delete a Supabase authentication account.
- The PWA service worker caches the application shell; cloud records are not guaranteed to be available offline.
- The current database model is a **single JSON document per account**. Simultaneous writes from multiple devices can overwrite other changes; conflict-safe synchronization is not implemented.

## Nutrition and recommendation limitations

- Nutrition data for starter foods is illustrative, not independently validated against a food-composition reference.
- Some foods, such as pesarattu, intentionally have missing nutrition information; totals can therefore be incomplete.
- Food quantities are entered in **grams only**. Recipes, cooked/raw status, and preparation methods are not fully modeled.
- Kitty uses a **basic rule-based suggestion engine**, not an AI chat service. Preferences for work routine and ingredients are saved but are not currently used to rank suggestions.
- Allergy and exclusion checks use food names, **not complete ingredient lists**. **Never rely on Kitty Bites as an allergy-safety checker.**
- Do not treat the application's calorie or protein estimates as medical advice.

## Customize the design

- `style.css` — global pastel theme, typography, cards, responsiveness, and layout.
- `src.jsx` — current React app, screens, starter foods, and business logic.
- `public/kitty.svg` — original cat artwork; replace with artwork you own or are authorized to use.
- `public/` — PWA assets and service worker.
- `supabase/schema.sql` — database schema and Row Level Security policies.

Keep copyrighted Hello Kitty character art out of redistributed builds unless appropriately licensed.

## Version history

**1.1.0** — First-time preference onboarding, visible login/sign-up in preview, logging foods outside the starter database, and a dated diary with previous/next navigation and recorded-date shortcuts.

## Possible next improvements (not implemented)

The project intentionally stays diet-only. Small, high-value ideas include:

1. **Saved meal combinations** — one-tap logging for frequently eaten combinations such as brown rice + rajma.
2. **Better portion entry** — cups, bowls, pieces, and cooked/raw distinctions, with accurate conversions.
3. **Ingredient-aware meal ideas** — use available ingredients, cooking time, and workday preferences when making suggestions.
4. **Nutrition reference improvements** — documented sources and editable per-recipe estimates.
5. **Food calendar and summary** — an easier month view and per-day details without introducing a separate wellness module.
6. **Safer cloud writes** — structured food-log records or version-aware updates to reduce cross-device overwrite risk.

These are suggestions only; the app currently remains within its original food diary, diet planner, preferences, and assistant scope.

## Known verification gaps

The source code and README have been inspected, but this documentation update does not by itself establish that the Vercel site, Supabase authentication, production build, mobile installation, or cloud sync pass end-to-end tests. Verify these on the deployed environment before treating the app as production-ready.

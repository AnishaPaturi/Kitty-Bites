# Kitty Bites V2.0 🎀

Personal pastel nutrition, meal planning, and wellness Progressive Web App built with **React + Vite**, **Supabase** (Auth, PostgreSQL + RLS, Edge Functions), and **Vercel** hosting.

## Highlights
- **Hello Kitty-inspired Pastel Design**: Strawberry pink (`#F8C8DC`), Vanilla cream (`#FFF8F2`), Cherry pink (`#E87598`), Lavender (`#E8DDF5`), Sage green (`#D8E8D3`), and Cocoa text (`#654B50`), with reduced-motion and iOS safe-area support.
- **Shared Indian & South Indian Nutrition Catalogue**: 70 legally sourced food entries (USDA FoodData Central public domain SR Legacy, IFCT 2017/NIN references, and clearly labeled recipe estimates) with Telugu/English aliases, raw vs. cooked states, food-specific household serving conversions, and honest `null` handling for unknown nutrients.
- **Comprehensive & Intelligent Food Logging**: Manual search, arbitrary unlisted food logging (e.g. chocolate brownie with sauce and sprinkles), multi-food meals, natural-language multi-meal parsing, compressed ephemeral photo recognition, and Web Speech / audio fallback voice logging.
- **Adaptive & Office-Aware Meal Planning**: Daily & 7-day schedules, Home Day vs. Office Day lunchbox modes (fridge/reheat/working days), Kitchen Ingredients matching, Grocery Lists, Restaurant Discovery (Swiggy/Zomato external search links), and non-shaming adaptive remaining-meal updates.
- **Saved Usual Meals, Recipes & Historical Calendar**: Monthly calendar with subtle pink heart (`♥`) indicators, daily/weekly/monthly/yearly nutrition reports (macros + micronutrients + coverage tracking), recipe yield/retention calculations.
- **Kitty AI + Offline Kitty Intelligence**: Server-side Cloud AI via Supabase Edge Function (`supabase/functions/kitty-ai`) or Vercel serverless (`/api/kitty-ai`) with explicit consent, plus transparent rule-based Offline Kitty Intelligence when offline or unconfigured.
- **Wellness Hub**: Water tracking, Exercise tracking (without subtracting exercise calories from food), Sleep tracking, Gentle Habits, optional Weight & BMI (with limitations note & toggle-off), Coaching request infrastructure (honest empty state until verified coaches connect), and Wearable/Health export import (Apple Health XML, Health Connect JSON, Samsung Health CSV) with duplicate detection.
- **Offline-First & Conflict-Safe Sync**: Account-scoped IndexedDB caches, idempotent mutation outbox, optimistic concurrency version checks, and zero cross-account cache leakage.
- **Native Android & iOS Apps + 8 Home-Screen Widgets**: Capacitor 7 native shells (`android/`, `ios/`) bundling `dist/` offline-first, paired with 8 native Android widgets and 8 native iOS WidgetKit widgets (`KittyBitesWidgets`).

## Local Development
```bash
npm install
npm test
npm run dev
```

## Native Apps & 8 Home-Screen Widgets
Kitty Bites preserves the Vercel web app & PWA while adding Capacitor Android and iOS builds with eight native home-screen widgets:
- **W01** Daily Nutrition · **W02** Protein Tracker · **W03** Today's Meal Checklist · **W04** Quick Food Logging
- **W05** Next Planned Meal · **W06** Weekly Nutrition History · **W07** Kitty Companion · **W08** Weekly Meal Planner

See [docs/NATIVE_WIDGETS_BUILD_GUIDE.md](docs/NATIVE_WIDGETS_BUILD_GUIDE.md) for complete Capacitor, Android APK, iOS Xcode / App Group entitlements, signing, and widget installation instructions.

```bash
npm run cap:sync          # Build dist/ and sync Capacitor Android & iOS assets
npm run android:test      # Run Android native unit tests
npm run android:assemble  # Build installable Android debug APK
```

## Supabase Setup & Safe Migration
1. Copy `.env.example` to `.env` (or `.env.local`) and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. In the Supabase SQL Editor, run the migrations in order:
   - `supabase/migrations/001_v2_schema.sql` (creates V2 normalized tables, RLS policies, private `temp-meal-media` bucket, and storage stats RPC; preserves `public.diet_state`)
   - `supabase/migrations/002_seed_food_catalogue.sql` (populates the shared `food_catalogue` table)
   - `supabase/migrations/003_migrate_diet_state.sql` (idempotent migration of existing `diet_state` records into V2 tables; `diet_state` is kept intact until verified)
   - `supabase/migrations/004_rollback_v2.sql` (rollback script if needed before cutover)
3. Deploy the Edge Function for Cloud AI (optional — Offline Kitty Intelligence works without it):
   ```bash
   supabase secrets set GEMINI_API_KEY=your_key_here
   supabase functions deploy kitty-ai
   ```
4. Never expose `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY` in `VITE_*` variables.

## Storage Optimization Report
- **Single Shared Catalogue**: `food_catalogue` is stored once (~70 compact rows, < 40 KB) instead of duplicating per user.
- **No Base64 Media in DB**: Meal photos are compressed client-side (< 450 KB JPEG) and processed ephemerally; voice recordings are discarded after transcription.
- **Bounded AI History**: `assistant_messages` auto-trims to the most recent 60 messages per user via database trigger.
- **On-Demand Reports & Calculations**: Daily/weekly/monthly/yearly summaries are computed dynamically from `food_logs` without duplicate report tables.
- **Expected Growth**: ~10–15 KB/month per active daily user (< 0.2 MB/year), leaving > 99.9% headroom on Supabase Free Tier (500 MB DB). A live storage monitor is built into **Preferences**.

## PWA Installation
- **iPhone / iPad (Safari)**: Tap **Share** → **Add to Home Screen**.
- **Android (Chrome)**: Tap **⋮** → **Install app** / **Add to Home Screen**.
- **Desktop (Chrome / Edge)**: Click the **Install** icon in the address bar.

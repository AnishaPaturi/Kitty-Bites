# Kitty Bites
Personal diet PWA. Requires Node 20+.

## Preview
Run `npm install` then `npm run dev`. Open the URL printed by Vite. Without environment credentials the app uses browser-local preview data; the login and signup screens are visible, with an Explore local preview button that does not create an account. Do not use preview for sensitive data on shared devices.

## Supabase
Create a project, run `supabase/schema.sql` once in SQL Editor, copy `.env.example` to `.env.local`, and fill in the project URL and public anon key. Configure authentication site URL and allowed redirect URLs in Supabase. Restart Vite. Login/signup then use real Supabase Auth. Never use the service-role key. Preview data does not migrate automatically.

## Deploy
Run `npm run build` and deploy `dist` to a static HTTPS host, or import the project into Vercel with Vite settings and the two environment variables. PWA service worker runs in production only. On iPhone use Safari Share > Add to Home Screen.

## Customize
`style.css` contains the theme variables and layout. `public/kitty.svg` is an original cat illustration; replace with artwork you have permission to use. `src.jsx` contains the screens and starter food list.

## Limitations
This is an initial implementation, not a verified production release. Dependency installation was blocked in the build environment; runtime and Supabase tests remain necessary. The assistant uses simple rule-based favorite-food suggestions and explicit exclusions, not an AI API. Work routine, ingredients and cuisine are saved but not used in recommendation scoring. Allergy filtering is name-based, not ingredient-level; verify meals yourself. Generic nutrition estimates are illustrative and not independently source-verified; mixed dishes need user-entered values. Grams only. Cloud storage uses one owner-scoped JSON record per account; simultaneous edits may overwrite each other. No offline cloud write queue, full account deletion, or automated tests are included. The PWA caches the application shell after successful visits; offline cloud access is not supported. Clear diary removes records but not the authentication account.

## Version 1.1
First-time preference setup, visible login/signup preview, direct entry of unlisted foods (unknown nutrition), and dated diary history with previous/next day and recorded-date shortcuts. Existing preview data is retained in the same browser; existing accounts retain their diary and are prompted to confirm preferences once. No schema changes required. Real authentication requires Supabase. 
"# Kitty-Bites" 

# CashierHub

CashierHub is a desktop point-of-sale app for cafes, candy shops, bars, and snack shops.

## Run the desktop app

```sh
npm install
npm run electron:dev
```

Create a Windows installer with:

```sh
npm run dist
```

## First use

- Sign in with the initial administrator account. CashierHub asks you to change its starter password the first time you sign in.
- Cashiers can request accounts from the sign-in screen. An administrator approves or rejects requests under **Team**.
- Manage menu items, sections, separate USD and LB prices, inventory, and product images under **Products**. Adding a product no longer asks for a stock quantity; new products are not stock tracked, while existing inventory tracking continues as before. Admins can add, rename, and delete sections; deleted sections stay deleted after restart, and their products become uncategorized. Product images use a consistent square frame, with fill-frame or fit-entire-photo options. Images are copied into CashierHub's app-data folder and must be 10 MB or smaller.
- Choose USD or LB from the top bar. A product needs a price in the selected currency before it can be sold in that currency.
- The **Settings** page lets each account adjust image, font, and toolbar sizes from 0% to 100%; 50% is the default size. These size choices are saved separately for each account.
- Administrators can use **Printer** to select a Windows printer, optionally enable automatic receipt printing, choose 58 mm or 80 mm paper, and customize the company name, receipt fields, and closing messages. Receipts show USD and LB totals using each item's configured prices; an unset price is identified rather than converted using an assumed exchange rate.
- The light theme uses purple, white, and orange accents; the dark theme uses purple accents as well.
- **Orders** lets staff archive completed orders instead of removing them. Archived orders are excluded from sales reports; administrators can permanently delete archived orders. Permanent deletion does not change stock already sold.
- **Reports** includes daily, weekly, and monthly sales charts, a selectable calendar day, order and item counts, and a per-product sales summary for both USD and LB.
- Checkout charges only the total of the items; no tax or separate subtotal is added.
- Orders, inventory, pending drafts, accounts, and app preferences are stored locally in SQLite. They remain available after closing and reopening the app.

The SQLite database and product images are stored in Electron's per-user application data folder, not in the project directory.

## Supabase cloud migration

The proposed PostgreSQL/Supabase schema is in [supabase/migrations/001_cashierhub_cloud.sql](supabase/migrations/001_cashierhub_cloud.sql).
It includes organizations, users/profiles, account requests, categories, products, orders, order items, settings, drafts, preferences, audit logs, row-level security, and realtime publication.

Important:
- Supabase uses PostgreSQL; the desktop application's SQLite remains local/offline until an explicit sync layer is added.
- Google sign-in is configured in Supabase Auth, not directly in this SQL migration. The Google OAuth client ID and secret will be added after you provide/create them.
- Email/password sign-in and admin-provisioned accounts are also handled by Supabase Auth.
- The Electron app will need the Supabase URL and public anon/publishable key, plus a deliberate online/offline sync and conflict policy. The service-role key must never be placed in Electron or the renderer.

## Local Supabase setup

The project now contains:
- `supabase/CashierHub_Supabase.sql`, one copy-paste SQL file for the Supabase SQL Editor.
- `supabase/config.toml` for the Supabase CLI.
- `supabase/migrations/001_cashierhub_cloud.sql` for the CashierHub tables and RLS.
- `supabase/migrations/002_cashierhub_auth.sql` for automatic profile/organization creation and realtime.
- `.env.example` and a local ignored `.env.local` for the public project URL/publishable key.
- `src/supabaseClient.js`, initialized by `src/main.jsx`.

Run the migrations in Supabase Dashboard → SQL Editor (paste both migration files in numeric order), or with the Supabase CLI:

For the quickest setup, open `supabase/CashierHub_Supabase.sql`, copy its full contents, paste it into Supabase Dashboard → SQL Editor, and run it once. If either migration has already been partially applied, review and resolve the SQL Editor error instead of blindly rerunning schema code.

```sh
npx supabase login
npx supabase link --project-ref pudegjujbiifaatvpdju
npx supabase db push
npm run build
```

Configure Google in Supabase Dashboard → Authentication → Providers, and add the Electron redirect URL(s) in Authentication → URL Configuration. Google OAuth credentials and redirect configuration are not stored in the SQL migration.

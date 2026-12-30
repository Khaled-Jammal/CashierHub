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

## Desktop app updates

Packaged desktop apps check the CashierHub GitHub Releases feed on startup and every five minutes. When a release is published, open CashierHub shows an update notice, downloads it in the background, and offers **Restart and update**. Cashiers can also use **Check for update** at any time. **Refresh page** reloads the current app screen.

To make a new desktop version available, increment the `version` in `package.json`, commit the change, and push a matching version tag such as `v1.0.2`. The GitHub Actions release workflow builds the Windows installer and publishes the generated `.exe`, `.blockmap`, and `latest.yml` files to a GitHub Release. The updater needs these files attached to the release. Configure the `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` GitHub Actions secrets so the installed app can connect to Supabase. Pushing source code without a version tag does not publish an app update. Development builds do not check the release feed.

## First use

- Sign in with an approved Supabase Auth account. New company accounts wait for the super admin's approval; workers can register and then be linked by a company invitation.
- Accounts and sign-in are managed by Supabase Auth and the CashierHub `profiles` table.
- Manage menu items, sections, separate USD and LB prices, inventory, and product images under **Products**. Adding a product no longer asks for a stock quantity; new products are not stock tracked, while existing inventory tracking continues as before. Admins can add, rename, and delete sections; deleted sections stay deleted after restart, and their products become uncategorized. Product images use a consistent square frame, with fill-frame or fit-entire-photo options. Cloud product images are uploaded to Supabase and must be 10 MB or smaller.
- Choose USD or LB from the top bar. A product needs a price in the selected currency before it can be sold in that currency.
- The **Settings** page lets each account adjust image, font, and toolbar sizes from 0% to 100%; 50% is the default size. Company account choices are saved in Supabase separately for each user.
- Administrators can use **Printer** to select a Windows printer, optionally enable automatic receipt printing, choose 58 mm or 80 mm paper, and customize the company name, receipt fields, and closing messages. Receipts show USD and LB totals using each item's configured prices; an unset price is identified rather than converted using an assumed exchange rate.
- The light theme uses purple, white, and orange accents; the dark theme uses purple accents as well.
- **Orders** lets staff archive completed orders instead of removing them. Archived orders are excluded from sales reports; administrators can permanently delete archived orders. Permanent deletion does not change stock already sold.
- **Reports** includes daily, weekly, and monthly sales charts, a selectable calendar day, order and item counts, and a per-product sales summary for both USD and LB.
- Checkout charges only the total of the items; no tax or separate subtotal is added.
- Cloud accounts, products, inventory, orders, drafts, company settings, and account preferences are stored in Supabase and load after signing in on another computer.
- Printer selection and automatic printing are device-specific. Receipt layout settings are stored in Supabase; each computer uses its own installed printer.

Product images for cloud accounts are stored in the Supabase `product-images` bucket.

## Supabase cloud database

The initial PostgreSQL/Supabase schema is in [supabase/CashierHub_Supabase.sql](supabase/CashierHub_Supabase.sql).
The follow-up patches [supabase/003_cashierhub_account_deletion_and_checkout.sql](supabase/003_cashierhub_account_deletion_and_checkout.sql) and [supabase/004_cashierhub_online_data.sql](supabase/004_cashierhub_online_data.sql) add account management, currency-aware checkout, online reports, order actions, and product image storage.
The [supabase/006_temporary_password_reset.sql](supabase/006_temporary_password_reset.sql) patch adds super-admin temporary password resets and the secure password-change completion RPC.

Important:
- Supabase uses PostgreSQL and Supabase Auth. CashierHub checks email/password accounts online.
- Email confirmation and password policies are configured in Supabase Auth settings.
- CashierHub uses the public publishable key in the renderer. Never put a service-role key in Electron or the renderer.
- Super-admin temporary password resets run through an authenticated, super-admin-only database function. The password is hashed in Supabase and the generated temporary password is returned only once to the super-admin.

## Local Supabase setup

The project contains:
- `supabase/CashierHub_Supabase.sql`, the initial copy-paste schema for the Supabase SQL Editor.
- `supabase/003_cashierhub_account_deletion_and_checkout.sql`, a follow-up SQL patch to run after the initial schema.
- `supabase/004_cashierhub_online_data.sql`, the online data permissions and storage patch to run after 003.
- `supabase/006_temporary_password_reset.sql`, the password reset completion RPC.
- `supabase/007_preserve_orders_on_account_delete.sql`, which keeps old orders when an account is deleted.
- `supabase/008_preserve_invitations_on_account_delete.sql`, which keeps invitation records when their inviter is deleted.
- `supabase/config.toml` for the Supabase CLI.
- `.env.example` and a local ignored `.env.local` for the public project URL/publishable key.
- `src/supabaseClient.js`, initialized by `src/main.jsx`.

Run these files in Supabase Dashboard → SQL Editor in order: `CashierHub_Supabase.sql`, `003_cashierhub_account_deletion_and_checkout.sql`, then `004_cashierhub_online_data.sql`. If the initial schema is already installed, run 003 and 004; both patches use `create or replace` for their functions.
For an existing project with the earlier schema patches installed, run migrations 006, 007, and 008. For a new project, run the initial schema followed by patches 003, 004, 006, 007, and 008. Patch 005 is a destructive account reset and is not part of setup. For each computer, install the current CashierHub build and configure the same Supabase URL and publishable key. Each user signs in with their Supabase Auth email and password.

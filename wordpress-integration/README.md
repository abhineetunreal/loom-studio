# WordPress + Supabase Auth Unified Login

Replaces WordPress's native login with Supabase Auth so the website
(carpetsbazaar.com) and the design studio (studio.carpetsbazaar.com)
share ONE account, ONE database, same sign-in options.

## How it works

1. Customer clicks "sign in" on the website
2. Instead of WordPress's email/password form, they see: Google + Email/Password + Magic Link (same as the studio)
3. Auth happens against Supabase (client-side JS SDK)
4. On success, JS calls a WordPress REST endpoint with the Supabase access token
5. WordPress verifies the token with Supabase, creates/syncs a WP user, sets the WP cookie
6. Customer is now logged into both Supabase AND WordPress

The interactive design studio iframe picks up the Supabase session automatically.

## Setup

### Prerequisites
- Supabase project URL and anon key (same ones Loom Studio uses)
- WordPress Code Snippets plugin installed

### Step 1: Add the PHP snippet
In WordPress admin → Code Snippets → Add New:
- Title: "Supabase Auth Integration"
- Paste the contents of `supabase-auth-integration.php`
- Change the two constants at the top to your real values
- Activate

### Step 2: Add the login page snippet  
In WordPress admin → Code Snippets → Add New:
- Title: "Supabase Login Page"
- Paste the contents of `supabase-login-page.php`
- Set it to run on **Frontend only**
- Activate

### Step 3: Make the interactive design studio page public
In WordPress admin → Pages → Interactive Design Studio:
- Remove any membership/login restriction
- The page should be accessible to everyone (Loom Studio handles its own auth in the iframe)

## What stays the same
- Loom Studio SSO from WordPress (the `[loom_studio]` shortcode) still works
- If a customer is logged into WP, the SSO token is generated for the iframe
- All existing WooCommerce/order functionality keeps working
- PlatformUser and TenantUser roles are unaffected

## Embed mode (one sign-in button)

When the studio runs inside the `[loom_studio]` iframe it is in **embed mode**:
the host page owns identity, so the studio hides its own header and sign-in
link and never shows Supabase's auth screens. Any "sign in" action inside the
iframe posts `{ type: "loom-studio:sign-in" }` to the parent page.

- `/api/auth/sso` sets the `ls_embed` cookie on every visit (with or without a
  token). Point the iframe there for logged-out visitors too, with no token —
  it renders the demo catalogue in embed mode.
- `embed-signin-bridge.php` — Code Snippet for WordPress that listens for the
  message and sends the visitor to the WordPress login, returning to the studio
  page, where the shortcode issues a fresh SSO token.

<?php
/**
 * Supabase Login Page for WordPress
 *
 * Replaces WordPress's native /login/ page with Supabase Auth UI:
 * Google sign-in, email+password, and magic link — same as the studio.
 *
 * Add as a Code Snippet (run on Frontend only).
 */

// ── Override WordPress login page ───────────────────────────────────────────

add_action('template_redirect', function () {
    // Intercept the WP login page and our custom /login/ page
    if (!is_page('login') && !isset($_GET['loom_login'])) {
        return;
    }

    // Already logged in? Redirect to where they came from
    if (is_user_logged_in()) {
        $redirect = $_GET['redirect_to'] ?? home_url('/');
        wp_safe_redirect($redirect);
        exit;
    }

    $redirect_to = esc_attr($_GET['redirect_to'] ?? '/interactive-design-studio/');
    $supabase_url = esc_js(SUPABASE_URL);
    $supabase_key = esc_js(SUPABASE_ANON_KEY);
    $site_url = esc_js(home_url());
    $studio_domain = esc_js('https://studio.carpetsbazaar.com');

    // Output the full custom login page
    ?>
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Sign In — Carpets Bazaar</title>
        <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                background: #f5f0eb;
                min-height: 100vh;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 24px 16px;
            }
            .login-container { width: 100%; max-width: 400px; }
            .login-header { text-align: center; margin-bottom: 32px; }
            .login-header img { max-height: 48px; margin-bottom: 12px; }
            .login-header h1 { font-size: 22px; font-weight: 600; color: #1a1612; }
            .login-header p { font-size: 14px; color: #78716c; margin-top: 6px; }
            .login-card {
                background: white;
                border: 1px solid #e7e5e4;
                border-radius: 12px;
                padding: 28px;
                box-shadow: 0 1px 3px rgba(0,0,0,0.04);
            }
            .google-btn {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 12px;
                width: 100%;
                padding: 12px;
                border: 1px solid #d6d3d1;
                border-radius: 8px;
                background: white;
                font-size: 15px;
                font-weight: 500;
                color: #44403c;
                cursor: pointer;
                transition: background 0.15s;
            }
            .google-btn:hover { background: #fafaf9; }
            .google-btn svg { width: 18px; height: 18px; flex-shrink: 0; }
            .divider {
                display: flex;
                align-items: center;
                gap: 12px;
                margin: 20px 0;
            }
            .divider hr { flex: 1; border: none; border-top: 1px solid #e7e5e4; }
            .divider span { font-size: 12px; color: #a8a29e; }
            label { display: block; font-size: 13px; font-weight: 500; color: #57534e; margin-bottom: 6px; }
            input[type="email"], input[type="password"], input[type="text"] {
                width: 100%;
                padding: 10px 14px;
                border: 1px solid #d6d3d1;
                border-radius: 8px;
                font-size: 15px;
                color: #1a1612;
                background: white;
                outline: none;
                transition: border-color 0.15s, box-shadow 0.15s;
            }
            input:focus { border-color: #a8a29e; box-shadow: 0 0 0 3px rgba(168,162,158,0.15); }
            .field { margin-bottom: 14px; }
            .primary-btn {
                width: 100%;
                padding: 12px;
                background: #1a1612;
                color: white;
                font-size: 15px;
                font-weight: 500;
                border: none;
                border-radius: 8px;
                cursor: pointer;
                transition: background 0.15s;
            }
            .primary-btn:hover { background: #292524; }
            .primary-btn:disabled { opacity: 0.5; cursor: not-allowed; }
            .link-btn {
                background: none;
                border: none;
                color: #57534e;
                font-size: 13px;
                cursor: pointer;
                text-decoration: underline;
                text-underline-offset: 2px;
                padding: 0;
            }
            .link-btn:hover { color: #1a1612; }
            .error-msg { font-size: 13px; color: #dc2626; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 10px 14px; margin-bottom: 14px; }
            .success-msg { font-size: 13px; color: #15803d; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 10px 14px; text-align: center; }
            .footer-links { text-align: center; margin-top: 20px; font-size: 13px; color: #a8a29e; }
            .footer-links a { color: #57534e; text-decoration: underline; text-underline-offset: 2px; }
            .footer-links a:hover { color: #1a1612; }
            .tabs { display: flex; gap: 0; margin-bottom: 20px; border-bottom: 1px solid #e7e5e4; }
            .tab {
                flex: 1;
                padding: 10px;
                font-size: 14px;
                font-weight: 500;
                text-align: center;
                cursor: pointer;
                color: #a8a29e;
                border-bottom: 2px solid transparent;
                background: none;
                border-top: none; border-left: none; border-right: none;
                transition: color 0.15s;
            }
            .tab.active { color: #1a1612; border-bottom-color: #1a1612; }
            .tab:hover { color: #57534e; }
            .hidden { display: none; }
        </style>
    </head>
    <body>
        <div class="login-container">
            <div class="login-header">
                <h1>Carpets Bazaar</h1>
                <p>Sign in to your account and saved designs</p>
            </div>

            <div class="login-card">
                <!-- Google sign-in -->
                <button class="google-btn" id="google-btn" type="button">
                    <svg viewBox="0 0 18 18"><path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/><path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/><path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z"/></svg>
                    Continue with Google
                </button>

                <div class="divider"><hr><span>or</span><hr></div>

                <!-- Tabs: Password / Magic Link -->
                <div class="tabs">
                    <button class="tab active" data-tab="password">Email &amp; Password</button>
                    <button class="tab" data-tab="magic">Magic Link</button>
                </div>

                <div id="error-box" class="error-msg hidden"></div>
                <div id="success-box" class="success-msg hidden"></div>

                <!-- Password form -->
                <form id="password-form">
                    <div class="field">
                        <input type="email" id="pw-email" placeholder="Email" required>
                    </div>
                    <div class="field">
                        <input type="password" id="pw-password" placeholder="Password" required>
                    </div>
                    <button type="submit" class="primary-btn" id="pw-submit">Sign in</button>
                </form>

                <!-- Magic link form -->
                <form id="magic-form" class="hidden">
                    <div class="field">
                        <input type="email" id="ml-email" placeholder="Email" required>
                    </div>
                    <button type="submit" class="primary-btn" id="ml-submit">Send magic link</button>
                </form>

                <div class="footer-links" style="margin-top: 16px;">
                    <span>No account?</span>
                    <a href="#" id="toggle-signup">Create one</a>
                </div>

                <!-- Sign-up form (hidden by default) -->
                <form id="signup-form" class="hidden" style="margin-top: 16px;">
                    <div class="field">
                        <input type="text" id="su-name" placeholder="Full name" required>
                    </div>
                    <div class="field">
                        <input type="email" id="su-email" placeholder="Email" required>
                    </div>
                    <div class="field">
                        <input type="password" id="su-password" placeholder="Password (min. 8 chars)" required minlength="8">
                    </div>
                    <button type="submit" class="primary-btn" id="su-submit">Create account</button>
                </form>
            </div>

            <div class="footer-links" style="margin-top: 24px;">
                <a href="<?php echo home_url(); ?>">Back to Carpets Bazaar</a>
            </div>
        </div>

        <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"></script>
        <script>
        (function() {
            const sb = supabase.createClient('<?php echo $supabase_url; ?>', '<?php echo $supabase_key; ?>');
            const redirectTo = '<?php echo $redirect_to; ?>';
            const siteUrl = '<?php echo $site_url; ?>';
            const studioDomain = '<?php echo $studio_domain; ?>';

            const $ = (sel) => document.querySelector(sel);
            const show = (el) => el.classList.remove('hidden');
            const hide = (el) => el.classList.add('hidden');

            function showError(msg) {
                const box = $('#error-box');
                box.textContent = msg;
                show(box);
                hide($('#success-box'));
            }
            function showSuccess(msg) {
                const box = $('#success-box');
                box.textContent = msg;
                show(box);
                hide($('#error-box'));
            }
            function clearMessages() {
                hide($('#error-box'));
                hide($('#success-box'));
            }

            // After Supabase auth succeeds, create WP session
            async function createWpSession(accessToken) {
                const res = await fetch(siteUrl + '/wp-json/loom/v1/auth', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ access_token: accessToken }),
                    credentials: 'same-origin',
                });
                if (!res.ok) {
                    const data = await res.json().catch(() => ({}));
                    throw new Error(data.error || 'WordPress session creation failed');
                }
                return res.json();
            }

            // Redirect after successful auth
            function onSuccess() {
                window.location.href = redirectTo.startsWith('/') ? redirectTo : '/' + redirectTo;
            }

            // ── Tab switching ───────────────────────────────────────
            document.querySelectorAll('.tab').forEach(tab => {
                tab.addEventListener('click', () => {
                    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
                    tab.classList.add('active');
                    clearMessages();

                    const target = tab.dataset.tab;
                    if (target === 'password') {
                        show($('#password-form'));
                        hide($('#magic-form'));
                    } else {
                        hide($('#password-form'));
                        show($('#magic-form'));
                    }
                });
            });

            // ── Toggle signup ───────────────────────────────────────
            let showingSignup = false;
            $('#toggle-signup').addEventListener('click', (e) => {
                e.preventDefault();
                showingSignup = !showingSignup;
                clearMessages();
                if (showingSignup) {
                    show($('#signup-form'));
                    hide($('#password-form'));
                    hide($('#magic-form'));
                    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
                    $('#toggle-signup').textContent = 'Back to sign in';
                } else {
                    hide($('#signup-form'));
                    show($('#password-form'));
                    document.querySelector('.tab[data-tab="password"]').classList.add('active');
                    $('#toggle-signup').textContent = 'Create one';
                }
            });

            // ── Google sign-in ──────────────────────────────────────
            $('#google-btn').addEventListener('click', async () => {
                clearMessages();
                // Use studio domain as redirect so the Supabase session is established there too
                const { data, error } = await sb.auth.signInWithOAuth({
                    provider: 'google',
                    options: {
                        redirectTo: studioDomain + '/auth/callback?next=' + encodeURIComponent(siteUrl + '/wp-json/loom/v1/google-callback?redirect_to=' + encodeURIComponent(redirectTo)),
                    },
                });
                if (error) showError(error.message);
            });

            // ── Password sign-in ────────────────────────────────────
            $('#password-form').addEventListener('submit', async (e) => {
                e.preventDefault();
                clearMessages();
                const btn = $('#pw-submit');
                btn.disabled = true;
                btn.textContent = 'Signing in...';

                try {
                    const { data, error } = await sb.auth.signInWithPassword({
                        email: $('#pw-email').value.trim(),
                        password: $('#pw-password').value,
                    });
                    if (error) throw error;
                    await createWpSession(data.session.access_token);
                    onSuccess();
                } catch (err) {
                    showError(err.message || 'Invalid email or password.');
                } finally {
                    btn.disabled = false;
                    btn.textContent = 'Sign in';
                }
            });

            // ── Magic link ──────────────────────────────────────────
            $('#magic-form').addEventListener('submit', async (e) => {
                e.preventDefault();
                clearMessages();
                const btn = $('#ml-submit');
                btn.disabled = true;
                btn.textContent = 'Sending...';

                try {
                    const { error } = await sb.auth.signInWithOtp({
                        email: $('#ml-email').value.trim(),
                        options: {
                            emailRedirectTo: studioDomain + '/auth/callback?next=' + encodeURIComponent(siteUrl + '/wp-json/loom/v1/google-callback?redirect_to=' + encodeURIComponent(redirectTo)),
                        },
                    });
                    if (error) throw error;
                    showSuccess('Check your inbox — we sent a sign-in link to your email.');
                    btn.textContent = 'Sent!';
                } catch (err) {
                    showError(err.message || 'Something went wrong.');
                    btn.disabled = false;
                    btn.textContent = 'Send magic link';
                }
            });

            // ── Sign up ─────────────────────────────────────────────
            $('#signup-form').addEventListener('submit', async (e) => {
                e.preventDefault();
                clearMessages();
                const btn = $('#su-submit');
                btn.disabled = true;
                btn.textContent = 'Creating account...';

                try {
                    const { data, error } = await sb.auth.signUp({
                        email: $('#su-email').value.trim(),
                        password: $('#su-password').value,
                        options: { data: { full_name: $('#su-name').value.trim() } },
                    });
                    if (error) throw error;
                    if (data.session) {
                        // Auto-confirmed (email already in Supabase)
                        await createWpSession(data.session.access_token);
                        onSuccess();
                    } else {
                        showSuccess('Account created! Check your email to confirm, then sign in.');
                    }
                } catch (err) {
                    showError(err.message || 'Something went wrong.');
                } finally {
                    btn.disabled = false;
                    btn.textContent = 'Create account';
                }
            });

            // ── Check if already has Supabase session ───────────────
            sb.auth.getSession().then(({ data }) => {
                if (data.session) {
                    createWpSession(data.session.access_token).then(onSuccess).catch(() => {});
                }
            });
        })();
        </script>
    </body>
    </html>
    <?php
    exit; // Don't render the normal WordPress page
});

// ── Google/Magic-Link callback: create WP session after redirect ────────────
// When Google or magic link redirects back through the studio's /auth/callback,
// we need a WP endpoint to finalize the WordPress session.

add_action('rest_api_init', function () {
    register_rest_route('loom/v1', '/google-callback', [
        'methods'  => 'GET',
        'callback' => 'loom_google_callback',
        'permission_callback' => '__return_true',
    ]);
});

function loom_google_callback(WP_REST_Request $request) {
    $redirect_to = sanitize_text_field($request->get_param('redirect_to') ?: '/');

    // The Supabase session was established on the studio domain by /auth/callback.
    // We can't read that cookie here (different domain), so redirect to the login
    // page which will check for a Supabase session via the JS SDK and auto-login.
    $login_url = home_url('/login/?redirect_to=' . urlencode($redirect_to) . '&loom_login=1');
    wp_redirect($login_url);
    exit;
}

// ── Redirect wp-login.php to our custom login page ──────────────────────────

add_action('login_init', function () {
    // Only redirect the login form, not logout/registration/password-reset actions
    $action = $_GET['action'] ?? $_POST['action'] ?? '';
    if (in_array($action, ['logout', 'postpass', 'lostpassword', 'rp', 'resetpass'])) {
        return;
    }

    $redirect_to = $_GET['redirect_to'] ?? '/interactive-design-studio/';
    wp_redirect(home_url('/login/?redirect_to=' . urlencode($redirect_to) . '&loom_login=1'));
    exit;
});

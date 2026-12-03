<?php
/**
 * Supabase Auth Integration for WordPress
 *
 * Bridges Supabase Auth into WordPress: verifies Supabase tokens,
 * creates/syncs WP users, and handles sign-in/sign-out.
 *
 * Add as a Code Snippet (run everywhere).
 */

// ── Your Supabase credentials (same as Loom Studio's .env) ──────────────────
define('SUPABASE_URL', 'https://uwlukzcyobewtvtwahzs.supabase.co');  // CHANGE THIS
define('SUPABASE_ANON_KEY', 'YOUR_ANON_KEY_HERE');                     // CHANGE THIS

// ── REST API endpoint: verify Supabase token + create WP session ────────────

add_action('rest_api_init', function () {
    register_rest_route('loom/v1', '/auth', [
        'methods'  => 'POST',
        'callback' => 'loom_supabase_auth_callback',
        'permission_callback' => '__return_true',
    ]);
});

function loom_supabase_auth_callback(WP_REST_Request $request) {
    $access_token = sanitize_text_field($request->get_param('access_token'));

    if (empty($access_token)) {
        return new WP_REST_Response(['error' => 'Missing access_token'], 400);
    }

    // Verify the token with Supabase by calling /auth/v1/user
    $response = wp_remote_get(SUPABASE_URL . '/auth/v1/user', [
        'headers' => [
            'Authorization' => 'Bearer ' . $access_token,
            'apikey'        => SUPABASE_ANON_KEY,
        ],
        'timeout' => 10,
    ]);

    if (is_wp_error($response)) {
        return new WP_REST_Response(['error' => 'Failed to verify token'], 500);
    }

    $status = wp_remote_retrieve_response_code($response);
    if ($status !== 200) {
        return new WP_REST_Response(['error' => 'Invalid token'], 401);
    }

    $user_data = json_decode(wp_remote_retrieve_body($response), true);
    $email = sanitize_email($user_data['email'] ?? '');
    $name  = sanitize_text_field($user_data['user_metadata']['full_name'] ?? '');

    if (empty($email)) {
        return new WP_REST_Response(['error' => 'No email in token'], 400);
    }

    // Find or create matching WordPress user
    $wp_user = get_user_by('email', $email);

    if (!$wp_user) {
        // Create a new WP user synced from Supabase
        $username = sanitize_user(strtolower(explode('@', $email)[0]));

        // Ensure unique username
        $base_username = $username;
        $counter = 1;
        while (username_exists($username)) {
            $username = $base_username . $counter;
            $counter++;
        }

        $user_id = wp_insert_user([
            'user_login'   => $username,
            'user_email'   => $email,
            'display_name' => $name ?: $username,
            'first_name'   => explode(' ', $name)[0] ?? '',
            'last_name'    => implode(' ', array_slice(explode(' ', $name), 1)) ?: '',
            'user_pass'    => wp_generate_password(32, true, true), // random, unused
            'role'         => 'customer', // WooCommerce customer role
        ]);

        if (is_wp_error($user_id)) {
            return new WP_REST_Response(['error' => 'Failed to create user'], 500);
        }

        // Mark as Supabase-managed so we know not to use WP passwords
        update_user_meta($user_id, '_supabase_auth', true);
        update_user_meta($user_id, '_supabase_id', $user_data['id'] ?? '');

        $wp_user = get_user_by('id', $user_id);
    } else {
        // Sync name if changed
        if ($name && $wp_user->display_name !== $name) {
            wp_update_user([
                'ID'           => $wp_user->ID,
                'display_name' => $name,
            ]);
        }
        // Ensure Supabase meta is set
        update_user_meta($wp_user->ID, '_supabase_auth', true);
        if (!empty($user_data['id'])) {
            update_user_meta($wp_user->ID, '_supabase_id', $user_data['id']);
        }
    }

    // Log the user into WordPress
    wp_clear_auth_cookie();
    wp_set_current_user($wp_user->ID);
    wp_set_auth_cookie($wp_user->ID, true);

    return new WP_REST_Response([
        'ok'       => true,
        'user_id'  => $wp_user->ID,
        'email'    => $email,
        'name'     => $wp_user->display_name,
    ]);
}

// ── Sign out: clear both WP and Supabase sessions ──────────────────────────

add_action('wp_logout', function () {
    // Inject JS to clear Supabase session on the logout confirmation page
    add_action('login_footer', function () {
        ?>
        <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"></script>
        <script>
            const sb = supabase.createClient('<?php echo esc_js(SUPABASE_URL); ?>', '<?php echo esc_js(SUPABASE_ANON_KEY); ?>');
            sb.auth.signOut();
        </script>
        <?php
    });
});

// ── Prevent WP password resets for Supabase-managed users ───────────────────

add_filter('allow_password_reset', function ($allow, $user_id) {
    if (get_user_meta($user_id, '_supabase_auth', true)) {
        return false; // Password is managed by Supabase, not WP
    }
    return $allow;
}, 10, 2);

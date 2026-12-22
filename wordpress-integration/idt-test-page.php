<?php
/**
 * /idt-test/ — live test page for Loom Studio changes before they go to main
 *
 * Mirrors what the [loom_studio] shortcode does on /interactive-design-studio/,
 * but points the iframe at a TEST build of the studio (a Vercel preview /
 * branch domain) and includes the sign-in bridge. Lets you try a branch with
 * the real site header, real WooCommerce login and real SSO, without touching
 * the live page.
 *
 * Setup (Code Snippets → Add New → paste → Frontend only → Activate):
 *   1. LOOM_TEST_HOST  — the test studio host. Either the Vercel branch URL
 *      (loom-studio-git-<branch>-abhineetunreals-projects.vercel.app) with
 *      Deployment Protection turned off for previews, or a branch domain such
 *      as studio-test.carpetsbazaar.com assigned to the branch in Vercel.
 *   2. LOOM_TEST_SSO_SECRET — same value as the live [loom_studio] snippet uses
 *      (the tenant's ssoSecret). Leave empty to reuse a constant the live
 *      snippet already defines, if it defines one of the names tried below.
 *   3. In WordPress: Pages → duplicate "Interactive Design Studio", slug
 *      `idt-test`, keep the [loom_studio] shortcode in its content. This snippet
 *      swaps that shortcode's output on the idt-test page only.
 *
 * Remove the snippet (or the page) when the branch is merged.
 */

if ( ! defined( 'LOOM_TEST_HOST' ) ) {
	define( 'LOOM_TEST_HOST', 'studio-test.carpetsbazaar.com' );
}
if ( ! defined( 'LOOM_TEST_SSO_SECRET' ) ) {
	define( 'LOOM_TEST_SSO_SECRET', '' ); // paste the live snippet's secret here
}
if ( ! defined( 'LOOM_TEST_TENANT' ) ) {
	define( 'LOOM_TEST_TENANT', 'carpetsbazaar' );
}

function cb_idt_test_is_page() {
	return is_page( 'idt-test' );
}

function cb_idt_test_secret() {
	if ( LOOM_TEST_SSO_SECRET !== '' ) {
		return LOOM_TEST_SSO_SECRET;
	}
	foreach ( array( 'LOOM_STUDIO_SSO_SECRET', 'LOOM_SSO_SECRET', 'CB_LOOM_SSO_SECRET', 'SSO_SECRET' ) as $c ) {
		if ( defined( $c ) && constant( $c ) ) {
			return constant( $c );
		}
	}
	return '';
}

function cb_idt_test_b64url( $bin ) {
	return rtrim( strtr( base64_encode( $bin ), '+/', '-_' ), '=' );
}

/** Same token format lib/sso.ts verifies: base64url(json).base64url(hmac_sha256) */
function cb_idt_test_token( $user ) {
	$secret = cb_idt_test_secret();
	if ( ! $secret ) {
		return '';
	}
	$now     = time();
	$payload = cb_idt_test_b64url( wp_json_encode( array(
		'email'  => $user->user_email,
		'name'   => $user->display_name ?: $user->user_login,
		'tenant' => LOOM_TEST_TENANT,
		'iat'    => $now,
		'exp'    => $now + 300, // 5 minutes — it is exchanged immediately
	) ) );
	$sig = cb_idt_test_b64url( hash_hmac( 'sha256', $payload, $secret, true ) );
	return $payload . '.' . $sig;
}

/** On /idt-test/ only, replace the [loom_studio] shortcode's output with the test embed. */
add_filter( 'do_shortcode_tag', function ( $output, $tag ) {
	if ( $tag !== 'loom_studio' || ! cb_idt_test_is_page() ) {
		return $output;
	}
	$base = 'https://' . LOOM_TEST_HOST . '/api/auth/sso?tenant=' . rawurlencode( LOOM_TEST_TENANT );
	if ( is_user_logged_in() ) {
		$token = cb_idt_test_token( wp_get_current_user() );
		if ( $token ) {
			$base .= '&token=' . rawurlencode( $token );
		}
	}
	// No token for logged-out visitors: the endpoint shows the demo catalogue in embed mode.
	return '<div class="ds-wrap ds-wrap--test"><iframe src="' . esc_url( $base ) . '" allowfullscreen></iframe></div>';
}, 10, 2 );

/** Sign-in bridge + a small "TEST" ribbon so nobody mistakes it for the live page. */
add_action( 'wp_footer', function () {
	if ( ! cb_idt_test_is_page() ) {
		return;
	}
	$login_url = wp_login_url( get_permalink() );
	?>
	<style>
	.cb-idt-ribbon{position:fixed;left:12px;bottom:12px;z-index:9999;background:#111;color:#fff;font:600 11px/1 system-ui,sans-serif;letter-spacing:.08em;padding:8px 10px;border-radius:6px;opacity:.85}
	</style>
	<div class="cb-idt-ribbon">TEST · <?php echo esc_html( LOOM_TEST_HOST ); ?></div>
	<script>
	(function () {
		var STUDIO_ORIGIN = 'https://<?php echo esc_js( LOOM_TEST_HOST ); ?>';
		var LOGIN_URL = <?php echo wp_json_encode( $login_url ); ?>;
		window.addEventListener('message', function (e) {
			if (e.origin !== STUDIO_ORIGIN) return;
			if (!e.data || e.data.type !== 'loom-studio:sign-in') return;
			window.location.href = LOGIN_URL;
		});
	})();
	</script>
	<?php
}, 99 );

/** Keep the test page out of search engines. */
add_action( 'wp_head', function () {
	if ( cb_idt_test_is_page() ) {
		echo '<meta name="robots" content="noindex,nofollow">' . "\n";
	}
}, 1 );

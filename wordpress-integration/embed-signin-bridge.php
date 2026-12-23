<?php
/**
 * Loom Studio embed ↔ WordPress sign-in bridge
 *
 * Add as a Code Snippet (Frontend only). Makes the WordPress header's
 * "sign in" the ONLY sign-in for the embedded studio:
 *
 *  - Inside the iframe, Loom Studio hides its own header/sign-in when embedded
 *    and, when it needs a login (demo banner, "Sign in to request"), posts
 *    { type: "loom-studio:sign-in" } to this page instead of opening its own
 *    Supabase auth screens.
 *  - This snippet listens for that message and sends the visitor to the
 *    WooCommerce account login, returning to this page afterwards. The
 *    [loom_studio] shortcode then renders the iframe with a fresh SSO token
 *    and the studio opens signed in.
 *
 * Also make sure the shortcode points the iframe at
 *   https://studio.carpetsbazaar.com/api/auth/sso?tenant=carpetsbazaar
 * for logged-OUT visitors too (no token). That endpoint now shows the demo
 * catalogue and sets the embed cookie, so the studio never shows its own
 * header. (Client-side iframe detection covers the case where it is pointed
 * at "/" directly, with a brief flash of the studio header.)
 */

add_action( 'wp_footer', function () {
	if ( ! is_page( 'interactive-design-studio' ) ) {
		return;
	}
	$login_url = wp_login_url( get_permalink() ); // or wc_get_page_permalink( 'myaccount' ) . '?redirect_to=' . rawurlencode( get_permalink() )
	?>
	<script>
	(function () {
		var STUDIO_ORIGIN = 'https://studio.carpetsbazaar.com';
		var LOGIN_URL = <?php echo wp_json_encode( $login_url ); ?>;
		window.addEventListener('message', function (e) {
			if (e.origin !== STUDIO_ORIGIN) return;
			if (!e.data) return;

			// Sign-in bridge
			if (e.data.type === 'loom-studio:sign-in') {
				window.location.href = LOGIN_URL;
				return;
			}

			// Chat widget bridge — open the host page's chat widget
			if (e.data.type === 'loom-studio:open-chat') {
				if (typeof window.Tawk_API === 'object' && window.Tawk_API) {
					window.Tawk_API.maximize();
				} else if (typeof window.$crisp === 'object') {
					window.$crisp.push(['do', 'chat:open']);
				} else if (typeof window.zE === 'function') {
					window.zE('messenger', 'open');
				}
				return;
			}
		});
	})();
	</script>
	<?php
}, 99 );

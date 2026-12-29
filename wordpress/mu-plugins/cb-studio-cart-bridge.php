<?php
/**
 * Plugin Name: CB Studio Cart Bridge
 * Description: Lets the Design Studio iframe (studio.carpetsbazaar.com) add to and read the real WooCommerce cart of the page it is embedded in. The parent page forwards postMessage requests to a small REST API on this site, so the cart, coupons and checkout stay WooCommerce's.
 * Version: 1.1.2
 *
 * Install: copy to wp-content/mu-plugins/ (same step as cb-colourway-cart.php).
 *
 * Protocol (window.postMessage between the studio iframe and this page):
 *   studio → page   { type: "loom-studio:cart", id, action, payload }
 *   page   → studio { type: "loom-studio:cart:result", id, ok, cart | error }
 * Actions: get · add · qty · remove · note · coupon · uncoupon
 *
 * add payload: { product_id, variation_id?, quantity?, cb_custom_w?, cb_custom_l?,
 *                cb_edge?, cb_edge_note?, cb_addon? ("antiskid"), cb_colourway?, cb_colourway_name?, note? }
 */

if (!defined('ABSPATH')) exit;

define('CB_STUDIO_CART_ORIGINS', [
    'https://studio.carpetsbazaar.com',
    'https://studio-test.carpetsbazaar.com',
    'https://loom-studio-xi.vercel.app',
]);
define('CB_STUDIO_CART_PAGES', [5657, 17456]); // live IDT page + test page
define('CB_ANTI_SKID_PRICE', 30);

// ── 1. REST API the parent page calls (same origin, so the shopper's cookies travel) ──
add_action('rest_api_init', function () {
    $args = ['methods' => 'POST', 'permission_callback' => '__return_true'];
    foreach (['get', 'add', 'qty', 'remove', 'note', 'coupon', 'uncoupon'] as $a) {
        register_rest_route('cb/v1', '/studio-cart/' . $a, $args + ['callback' => function ($req) use ($a) { return cb_studio_cart_handle($a, $req); }]);
    }
});

function cb_studio_cart_handle($action, WP_REST_Request $req) {
    if (!function_exists('WC')) return new WP_Error('no_wc', 'WooCommerce not loaded', ['status' => 500]);
    if (function_exists('wc_load_cart')) wc_load_cart();
    if (WC()->session && !WC()->session->has_session()) WC()->session->set_customer_session_cookie(true);
    $p = $req->get_json_params() ?: [];
    $cart = WC()->cart;
    $cart->get_cart(); // REST runs after wp_loaded: load the cart from the session before touching it
    try {
        switch ($action) {
            case 'add':
                $pid = (int) ($p['product_id'] ?? 0);
                $vid = (int) ($p['variation_id'] ?? 0);
                $qty = max(1, (int) ($p['quantity'] ?? 1));
                if (!$pid) return new WP_Error('bad_request', 'product_id required', ['status' => 400]);
                // The theme's and cb-colourway-cart's add_cart_item_data hooks read $_REQUEST.
                foreach (['cb_custom_w', 'cb_custom_l', 'cb_colourway', 'cb_colourway_name'] as $k) {
                    if (isset($p[$k]) && $p[$k] !== '') { $_REQUEST[$k] = $_POST[$k] = $_GET[$k] = $p[$k]; }
                    else { unset($_REQUEST[$k], $_POST[$k], $_GET[$k]); }
                }
                $data = [];
                if (!empty($p['cb_edge']))      $data['cb_edge'] = sanitize_text_field($p['cb_edge']);
                if (!empty($p['cb_edge_note'])) $data['cb_edge_note'] = sanitize_textarea_field($p['cb_edge_note']);
                if (!empty($p['cb_addon']))     $data['cb_addon'] = sanitize_text_field($p['cb_addon']);
                if (!empty($p['note']))         $data['cb_note'] = sanitize_textarea_field($p['note']);
                $variation = [];
                if ($vid) {
                    $vp = wc_get_product($vid);
                    if ($vp) $variation = $vp->get_variation_attributes();
                }
                $key = $cart->add_to_cart($pid, $qty, $vid, $variation, $data);
                if (!$key) {
                    $notices = wc_get_notices('error'); wc_clear_notices();
                    $msg = $notices ? html_entity_decode(wp_strip_all_tags($notices[0]['notice']), ENT_QUOTES) : 'Could not add to cart';
                    return new WP_Error('add_failed', $msg, ['status' => 400]);
                }
                break;
            case 'qty':
                $cart->set_quantity(sanitize_text_field($p['key'] ?? ''), max(0, (int) ($p['quantity'] ?? 1)), true);
                break;
            case 'remove':
                $cart->remove_cart_item(sanitize_text_field($p['key'] ?? ''));
                break;
            case 'note':
                $key = sanitize_text_field($p['key'] ?? '');
                if (isset($cart->cart_contents[$key])) $cart->cart_contents[$key]['cb_note'] = sanitize_textarea_field($p['note'] ?? '');
                $cart->set_session();
                break;
            case 'coupon':
                if (!$cart->apply_coupon(wc_format_coupon_code($p['code'] ?? ''))) {
                    $notices = wc_get_notices('error'); wc_clear_notices();
                    return new WP_Error('coupon', $notices ? html_entity_decode(wp_strip_all_tags($notices[0]['notice']), ENT_QUOTES) : 'Coupon not valid', ['status' => 400]);
                }
                wc_clear_notices();
                break;
            case 'uncoupon':
                $cart->remove_coupon(wc_format_coupon_code($p['code'] ?? ''));
                break;
        }
        $cart->calculate_totals();
        return rest_ensure_response(cb_studio_cart_snapshot($cart));
    } catch (Throwable $e) {
        return new WP_Error('cart_error', $e->getMessage(), ['status' => 500]);
    }
}

function cb_studio_cart_snapshot($cart) {
    $items = [];
    foreach ($cart->get_cart() as $key => $ci) {
        $prod = $ci['data'];
        $size = '';
        if (!empty($ci['variation']) && is_array($ci['variation'])) {
            foreach ($ci['variation'] as $k => $v) { if (stripos($k, 'size') !== false) { $size = $v; break; } }
            if (!$size) $size = implode(', ', array_values($ci['variation']));
        }
        // The theme attaches a custom size as its own item-data row ("size: 9 × 12 ft (custom)");
        // read it from there so we don't depend on the theme's cart-item keys.
        foreach ((array) apply_filters('woocommerce_get_item_data', [], $ci) as $row) {
            if (!empty($row['key']) && stripos((string) $row['key'], 'size') !== false && !empty($row['value'])) {
                $size = wp_strip_all_tags((string) $row['value']);
                break;
            }
        }
        // Parent product name: the variation's own name carries the base size ("… - 2'x3'"),
        // which is wrong for custom-size lines.
        $parent = wc_get_product((int) $ci['product_id']);
        $items[] = [
            'key'            => $key,
            'product_id'     => (int) $ci['product_id'],
            'variation_id'   => (int) $ci['variation_id'],
            'name'           => wp_strip_all_tags($parent ? $parent->get_name() : ($prod ? $prod->get_name() : '')),
            'qty'            => (int) $ci['quantity'],
            'size'           => html_entity_decode($size, ENT_QUOTES),
            'unit'           => (float) ($ci['quantity'] ? $ci['line_total'] / $ci['quantity'] : 0),
            'line_total'     => (float) $ci['line_total'],
            'colourway_name' => (string) ($ci['cb_colourway_name'] ?? ''),
            'colourway_url'  => (string) ($ci['cb_colourway'] ?? ''),
            'edge'           => (string) ($ci['cb_edge'] ?? ''),
            'addon'          => (string) ($ci['cb_addon'] ?? ''),
            'note'           => (string) ($ci['cb_note'] ?? ''),
            'image'          => $prod ? wp_get_attachment_image_url($prod->get_image_id(), 'woocommerce_thumbnail') : '',
        ];
    }
    $coupons = [];
    foreach ($cart->get_coupons() as $code => $c) $coupons[] = ['code' => $code, 'amount' => (float) $cart->get_coupon_discount_amount($code)];
    return [
        'count'        => (int) $cart->get_cart_contents_count(),
        'items'        => $items,
        'subtotal'     => (float) $cart->get_subtotal(),
        'discount'     => (float) $cart->get_discount_total(),
        'total'        => (float) $cart->get_total('edit'),
        'coupons'      => $coupons,
        'currency'     => ['symbol' => html_entity_decode(get_woocommerce_currency_symbol(), ENT_QUOTES), 'code' => get_woocommerce_currency()],
        'cart_url'     => wc_get_cart_url(),
        'checkout_url' => wc_get_checkout_url(),
    ];
}

// ── 2. Edge finish / add-on / note on the cart line: price, display, order meta ──
// Runs last: the theme reprices custom-size lines on this same hook, and that must come first.
// Re-applies whenever something else has reset the price, never twice on the same price.
add_action('woocommerce_before_calculate_totals', function ($cart) {
    foreach ($cart->get_cart() as $ci) {
        if (($ci['cb_addon'] ?? '') !== 'antiskid' || empty($ci['data'])) continue;
        $p = $ci['data'];
        $cur = (float) $p->get_price();
        if (isset($p->cb_addon_final) && abs((float) $p->cb_addon_final - $cur) < 0.005) continue;
        $p->set_price($cur + CB_ANTI_SKID_PRICE);
        $p->cb_addon_final = $cur + CB_ANTI_SKID_PRICE;
        $p->cb_price_fixed = true; // tells cb-sale-manager not to discount this line again
    }
}, PHP_INT_MAX);
add_filter('woocommerce_get_item_data', function ($item_data, $ci) {
    if (!empty($ci['cb_edge']))      $item_data[] = ['key' => 'Edge finish', 'value' => wc_clean($ci['cb_edge']) . (!empty($ci['cb_edge_note']) ? ' — ' . wc_clean($ci['cb_edge_note']) : '')];
    if (($ci['cb_addon'] ?? '') === 'antiskid') $item_data[] = ['key' => 'Add-on', 'value' => 'Anti-skid mat (+' . wc_price(CB_ANTI_SKID_PRICE) . ')'];
    if (!empty($ci['cb_note']))      $item_data[] = ['key' => 'Instructions', 'value' => wc_clean($ci['cb_note'])];
    return $item_data;
}, 10, 2);
add_action('woocommerce_checkout_create_order_line_item', function ($item, $key, $values) {
    if (!empty($values['cb_edge']))  $item->add_meta_data('Edge finish', $values['cb_edge'] . (!empty($values['cb_edge_note']) ? ' — ' . $values['cb_edge_note'] : ''));
    if (($values['cb_addon'] ?? '') === 'antiskid') $item->add_meta_data('Add-on', 'Anti-skid mat');
    if (!empty($values['cb_note']))  $item->add_meta_data('Instructions', $values['cb_note']);
}, 10, 3);
// Distinct cart lines for distinct finishes.
add_filter('woocommerce_add_cart_item_data', function ($data) {
    $bits = array_filter([$data['cb_edge'] ?? '', $data['cb_edge_note'] ?? '', $data['cb_addon'] ?? '']);
    if ($bits) $data['cb_finish_key'] = md5(implode('|', $bits));
    return $data;
}, 20);

// ── 3. The listener on the page that embeds the studio ──
add_action('wp_footer', function () {
    if (!is_page(CB_STUDIO_CART_PAGES)) return;
    ?>
    <script>
    (function(){
      var origins = <?php echo wp_json_encode(CB_STUDIO_CART_ORIGINS); ?>;
      var base = <?php echo wp_json_encode(esc_url_raw(rest_url('cb/v1/studio-cart/'))); ?>;
      var nonce = <?php echo wp_json_encode(wp_create_nonce('wp_rest')); ?>;
      window.addEventListener('message', function (e) {
        if (origins.indexOf(e.origin) < 0) return;
        var m = e.data; if (!m || m.type !== 'loom-studio:cart' || !m.id) return;
        var src = e.source, origin = e.origin;
        var reply = function (body) { try { src.postMessage(Object.assign({ type: 'loom-studio:cart:result', id: m.id }, body), origin); } catch (_) {} };
        fetch(base + encodeURIComponent(m.action || 'get'), {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
          body: JSON.stringify(m.payload || {})
        }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (x) { x.ok ? reply({ ok: true, cart: x.j }) : reply({ ok: false, error: (x.j && x.j.message) || 'Cart error' }); })
          .catch(function () { reply({ ok: false, error: 'Could not reach the cart' }); });
      });
    })();
    </script>
    <?php
});

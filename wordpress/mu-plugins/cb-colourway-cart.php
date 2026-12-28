<?php
/**
 * Plugin Name: CB Colourway → Cart
 * Description: Carries a Loom Studio colourway through add-to-cart, cart, checkout and the order, so the studio's "Place Order" lands in WooCommerce with the customer's colours attached.
 * Version: 1.3.0
 *
 * Install: copy to wp-content/mu-plugins/cb-colourway-cart.php (no activation needed).
 *
 * The studio sends the customer to the product page:
 *   /product/<slug>/?cb_colourway=<studio link>&cb_colourway_name=<design · mood>&attribute_size=<size>
 *   …or for a custom size: &cb_custom_w=<ft>&cb_custom_l=<ft>; plus &cb_edge=<with fringe|without fringe|custom edge>
 *   [&cb_edge_note=<text>] [&cb_addon=antiskid] — all preselected on the page by the footer script.
 * This file remembers the colourway in the WooCommerce session, tells the
 * customer it will be attached, and adds it to the line item when they add
 * the rug to the cart from the product page (edge finish, add-ons and custom
 * sizes work as normal). A direct add-to-cart request with cb_colourway in it
 * is handled too.
 */

if (!defined('ABSPATH')) exit;

const CB_COLOURWAY_HOSTS = ['studio.carpetsbazaar.com', 'loom-studio-xi.vercel.app'];

function cb_colourway_clean_url($raw) {
    $url = esc_url_raw(wp_unslash((string) $raw));
    if (!$url) return '';
    $host = wp_parse_url($url, PHP_URL_HOST);
    return in_array($host, CB_COLOURWAY_HOSTS, true) ? $url : '';
}

// 0. Arriving on a product page from the studio: remember the colourway for this visit.
add_action('template_redirect', function () {
    if (empty($_GET['cb_colourway']) || !function_exists('WC') || !WC()->session) return;
    $url = cb_colourway_clean_url($_GET['cb_colourway']);
    if (!$url) return;
    $name = isset($_GET['cb_colourway_name']) ? sanitize_text_field(wp_unslash($_GET['cb_colourway_name'])) : '';
    if (!WC()->session->has_session()) WC()->session->set_customer_session_cookie(true);
    WC()->session->set('cb_colourway', ['url' => $url, 'name' => $name, 'product' => get_queried_object_id()]);
});

// 0b. On that product page: a banner under the header (the theme prints no WC
//     notices here) and the size tile preselected from ?attribute_size=.
add_action('wp_footer', function () {
    if (!function_exists('is_product') || !is_product() || !function_exists('WC') || !WC()->session) return;
    $s = WC()->session->get('cb_colourway');
    if (empty($s['url']) || (!empty($s['product']) && (int) $s['product'] !== get_queried_object_id())) return;
    $name = $s['name'] ?: 'from the studio';
    $size = isset($_GET['attribute_size']) ? sanitize_text_field(wp_unslash($_GET['attribute_size'])) : '';
    // Size & finish from the studio (frame 3a): custom dims, edge finish, add-on.
    $pre = [
        'w'     => isset($_GET['cb_custom_w']) ? (float) $_GET['cb_custom_w'] : 0,
        'l'     => isset($_GET['cb_custom_l']) ? (float) $_GET['cb_custom_l'] : 0,
        'edge'  => isset($_GET['cb_edge']) ? sanitize_text_field(wp_unslash($_GET['cb_edge'])) : '',
        'note'  => isset($_GET['cb_edge_note']) ? sanitize_textarea_field(wp_unslash($_GET['cb_edge_note'])) : '',
        'addon' => isset($_GET['cb_addon']) ? sanitize_text_field(wp_unslash($_GET['cb_addon'])) : '',
    ];
    ?>
    <div id="cb-colourway-bar" style="position:fixed;left:0;right:0;bottom:60px;z-index:60;box-shadow:0 -4px 12px rgba(0,0,0,.15);background:#301b1f;color:#fff;font:500 14px/20px Figtree,system-ui,sans-serif;padding:12px 24px;display:flex;gap:16px;align-items:center;justify-content:center;flex-wrap:wrap">
      <span>Your colourway <strong><?php echo esc_html($name); ?></strong> from the Design Studio will be attached when you add this rug to the cart.</span>
      <a href="<?php echo esc_url($s['url']); ?>" target="_blank" rel="noopener" style="color:#e8c9a8;text-decoration:underline">View it</a>
      <button type="button" onclick="this.parentNode.remove()" aria-label="Dismiss" style="background:none;border:0;color:#fff;font-size:18px;cursor:pointer;line-height:1">&times;</button>
    </div>
    <?php if ($size) : ?>
    <script>
    (function(){
      var want = <?php echo wp_json_encode(preg_replace('/\s+/', '', str_replace(["\u2032", "\u2019"], "'", $size))); ?>;
      var tries = 0, t = setInterval(function(){
        tries++;
        var btns = document.querySelectorAll('button'), hit = null;
        for (var i = 0; i < btns.length; i++) {
          var txt = (btns[i].textContent || '').replace(/\s+/g, '').replace(/[\u2032\u2019]/g, "'");
          if (txt.indexOf(want) === 0) { hit = btns[i]; break; }
        }
        if (hit) {
          if (hit.getAttribute('aria-pressed') === 'true' || hit.classList.contains('is-active') || hit.classList.contains('active')) { clearInterval(t); return; }
          hit.click(); // keep trying until the theme marks it selected (its handlers may attach late)
        }
        if (tries > 30) clearInterval(t);
      }, 200);
    })();
    </script>
    <?php endif; ?>
    <?php if ($pre['w'] || $pre['edge'] || $pre['addon']) : ?>
    <script>
    (function(){
      var pre = <?php echo wp_json_encode($pre); ?>;
      var fire = function(el, type){ el.dispatchEvent(new Event(type, { bubbles: true })); };
      var tries = 0, t = setInterval(function(){
        tries++;
        var done = true;
        if (pre.w && pre.l) {
          var cb = document.getElementById('customBtn'), cw = document.getElementById('cw'), cl = document.getElementById('cl');
          if (cb && cw && cl) {
            if (cb.getAttribute('aria-pressed') !== 'true') { cb.click(); done = false; }
            else if (String(cw.value) !== String(pre.w) || String(cl.value) !== String(pre.l)) {
              cw.value = pre.w; fire(cw, 'input'); cl.value = pre.l; fire(cl, 'input'); done = false;
            }
          } else done = false;
        }
        if (pre.edge) {
          var es = document.getElementById('edgeSelect');
          if (es) { if (es.value !== pre.edge) { es.value = pre.edge; fire(es, 'change'); done = false; } }
          else done = false;
          var et = document.getElementById('edgeText');
          if (et && pre.note && et.value !== pre.note) { et.value = pre.note; fire(et, 'input'); }
        }
        if (pre.addon === 'antiskid') {
          var ak = document.getElementById('antiskid');
          if (ak) { if (!ak.checked) { ak.checked = true; fire(ak, 'change'); done = false; } }
          else done = false;
        }
        if (done || tries > 30) clearInterval(t);
      }, 200);
    })();
    </script>
    <?php endif;
});

// 1. Attach the colourway to the cart item when it is added — from the request,
//    or from the session set by the studio hand-off (product page add-to-cart).
add_filter('woocommerce_add_cart_item_data', function ($cart_item_data, $product_id, $variation_id) {
    $url = ''; $name = '';
    if (!empty($_REQUEST['cb_colourway'])) {
        $url = cb_colourway_clean_url($_REQUEST['cb_colourway']);
        $name = isset($_REQUEST['cb_colourway_name']) ? sanitize_text_field(wp_unslash($_REQUEST['cb_colourway_name'])) : '';
    } elseif (function_exists('WC') && WC()->session && ($s = WC()->session->get('cb_colourway'))) {
        if (empty($s['product']) || (int) $s['product'] === (int) $product_id) {
            $url = cb_colourway_clean_url($s['url']); $name = (string) ($s['name'] ?? '');
            WC()->session->set('cb_colourway', null); // one rug per colourway hand-off
        }
    }
    if (!$url) return $cart_item_data;
    $cart_item_data['cb_colourway'] = $url;
    $cart_item_data['cb_colourway_name'] = $name;
    $cart_item_data['cb_colourway_key'] = md5($url); // distinct line per colourway
    return $cart_item_data;
}, 10, 3);

// 2. Show it in the cart and at checkout.
add_filter('woocommerce_get_item_data', function ($item_data, $cart_item) {
    if (empty($cart_item['cb_colourway'])) return $item_data;
    $label = $cart_item['cb_colourway_name'] ?: 'Your colourway';
    $item_data[] = [
        'key'     => 'Colourway',
        'value'   => esc_html($label),
        'display' => sprintf('<a href="%s" target="_blank" rel="noopener">%s</a>', esc_url($cart_item['cb_colourway']), esc_html($label)),
    ];
    return $item_data;
}, 10, 2);

// 3. Keep it on the order line (visible in the admin order, emails and the customer's account).
add_action('woocommerce_checkout_create_order_line_item', function ($item, $cart_item_key, $values) {
    if (empty($values['cb_colourway'])) return;
    $item->add_meta_data('Colourway', $values['cb_colourway_name'] ?: 'Your colourway', true);
    $item->add_meta_data('Colourway link', $values['cb_colourway'], true);
}, 10, 3);

// 4. After a GET add-to-cart with a colourway, stay on the cart (no "added" redirect loop).
add_filter('woocommerce_add_to_cart_redirect', function ($url) {
    return !empty($_REQUEST['cb_colourway']) ? wc_get_cart_url() : $url;
});

<?php
/**
 * Plugin Name: CB Colourway → Cart
 * Description: Carries a Loom Studio colourway through add-to-cart, cart, checkout and the order, so the studio's "Place Order" lands in WooCommerce with the customer's colours attached.
 * Version: 1.0.0
 *
 * Install: copy to wp-content/mu-plugins/cb-colourway-cart.php (no activation needed).
 *
 * The studio sends the customer to:
 *   /cart/?add-to-cart=<variation id>&quantity=1&cb_colourway=<studio link>&cb_colourway_name=<design · mood>
 * WooCommerce handles add-to-cart; this file keeps the two cb_ values with the line item.
 */

if (!defined('ABSPATH')) exit;

const CB_COLOURWAY_HOSTS = ['studio.carpetsbazaar.com', 'loom-studio-xi.vercel.app'];

function cb_colourway_clean_url($raw) {
    $url = esc_url_raw(wp_unslash((string) $raw));
    if (!$url) return '';
    $host = wp_parse_url($url, PHP_URL_HOST);
    return in_array($host, CB_COLOURWAY_HOSTS, true) ? $url : '';
}

// 1. Attach the colourway to the cart item when it is added (GET or POST add-to-cart).
add_filter('woocommerce_add_cart_item_data', function ($cart_item_data, $product_id, $variation_id) {
    if (empty($_REQUEST['cb_colourway'])) return $cart_item_data;
    $url = cb_colourway_clean_url($_REQUEST['cb_colourway']);
    if (!$url) return $cart_item_data;
    $cart_item_data['cb_colourway'] = $url;
    $cart_item_data['cb_colourway_name'] = isset($_REQUEST['cb_colourway_name'])
        ? sanitize_text_field(wp_unslash($_REQUEST['cb_colourway_name'])) : '';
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

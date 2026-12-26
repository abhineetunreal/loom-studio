<?php
/**
 * Plugin Name: CB Colourway → Cart
 * Description: Carries a Loom Studio colourway through add-to-cart, cart, checkout and the order, so the studio's "Place Order" lands in WooCommerce with the customer's colours attached.
 * Version: 1.1.0
 *
 * Install: copy to wp-content/mu-plugins/cb-colourway-cart.php (no activation needed).
 *
 * The studio sends the customer to the product page:
 *   /product/<slug>/?cb_colourway=<studio link>&cb_colourway_name=<design · mood>&attribute_size=<size>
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
    if (function_exists('is_product') && is_product() && !wc_has_notice('', 'notice')) {
        wc_add_notice(sprintf(
            'Your colourway <strong>%s</strong> from the Design Studio will be attached when you add this rug to the cart. <a href="%s" target="_blank" rel="noopener">View it</a>',
            esc_html($name ?: 'from the studio'), esc_url($url)
        ), 'notice');
    }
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

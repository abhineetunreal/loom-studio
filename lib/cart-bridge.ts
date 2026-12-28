// Talks to the website's cart from inside the embed. The page that holds the
// studio iframe (carpetsbazaar.com/interactive-design-studio/) runs
// cb-studio-cart-bridge.php, which forwards these postMessage requests to a
// small REST API on the site, so the real WooCommerce cart is used — coupons,
// shipping and checkout stay the website's.

export type CartItem = {
  key: string;
  product_id: number;
  variation_id: number;
  name: string;
  qty: number;
  size: string;
  unit: number;
  line_total: number;
  colourway_name: string;
  colourway_url: string;
  edge: string;
  addon: string;
  note: string;
  image: string;
};

export type Cart = {
  count: number;
  items: CartItem[];
  subtotal: number;
  discount: number;
  total: number;
  coupons: { code: string; amount: number }[];
  currency: { symbol: string; code: string };
  cart_url: string;
  checkout_url: string;
};

export type AddPayload = {
  product_id: number;
  variation_id?: number;
  quantity?: number;
  cb_custom_w?: number;
  cb_custom_l?: number;
  cb_edge?: string;
  cb_edge_note?: string;
  cb_addon?: string;
  cb_colourway?: string;
  cb_colourway_name?: string;
  note?: string;
};

type Action = "get" | "add" | "qty" | "remove" | "note" | "coupon" | "uncoupon";

export function isEmbedded() {
  return typeof window !== "undefined" && window.parent !== window;
}

let seq = 0;

/** Sends one request to the parent page and waits for its reply. Rejects when
 *  the page has no bridge (timeout) or the cart refused. */
export function cartCall(action: Action, payload: Record<string, unknown> = {}, timeoutMs = 20000): Promise<Cart> {
  return new Promise((resolve, reject) => {
    if (!isEmbedded()) { reject(new Error("not embedded")); return; }
    const id = `c${Date.now()}-${++seq}`;
    const timer = setTimeout(() => { window.removeEventListener("message", onMsg); reject(new Error("bridge timeout")); }, timeoutMs);
    const onMsg = (e: MessageEvent) => {
      const m = e.data;
      if (!m || m.type !== "loom-studio:cart:result" || m.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener("message", onMsg);
      if (m.ok) resolve(m.cart as Cart);
      else reject(new Error(typeof m.error === "string" ? m.error : "Cart error"));
    };
    window.addEventListener("message", onMsg);
    window.parent.postMessage({ type: "loom-studio:cart", id, action, payload }, "*");
  });
}

/** True when the embedding page answers cart requests (bridge installed). */
export async function cartAvailable(): Promise<boolean> {
  try { await cartCall("get", {}, 4000); return true; } catch { return false; }
}

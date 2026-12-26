// Prices for the "Pick a mood" screen come from the website's WooCommerce
// Store API (public, read-only), looked up by the design's externalSku.
// Server-side only; cached 10 minutes per SKU.

export type WooSize = { variationId: number; label: string; price: number; inStock: boolean };
export type WooProduct = {
  productId: number;
  permalink: string;
  currency: { symbol: string; minorUnit: number; code: string };
  sizes: WooSize[]; // sorted by price ascending
};

type StoreProduct = {
  id: number;
  permalink: string;
  type: string;
  is_purchasable: boolean;
  is_in_stock: boolean;
  variation?: string;
  prices: { price: string; currency_symbol: string; currency_minor_unit: number; currency_code: string };
};

function decodeEntities(s: string) {
  return s
    .replace(/&#8217;|&rsquo;|&#x27;/g, "′")
    .replace(/&#8242;/g, "′")
    .replace(/&#8243;/g, "″")
    .replace(/&#215;/g, "×")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

export async function getWooProductBySku(websiteUrl: string, sku: string): Promise<WooProduct | null> {
  const base = websiteUrl.replace(/\/$/, "");
  try {
    const r = await fetch(`${base}/wp-json/wc/store/v1/products?sku=${encodeURIComponent(sku)}&per_page=1`, {
      next: { revalidate: 600 },
      headers: { accept: "application/json" },
    });
    if (!r.ok) return null;
    const list = (await r.json()) as StoreProduct[];
    const p = list[0];
    if (!p) return null;
    const currency = { symbol: p.prices.currency_symbol, minorUnit: p.prices.currency_minor_unit, code: p.prices.currency_code };
    let sizes: WooSize[] = [];
    if (p.type === "variable") {
      const vr = await fetch(`${base}/wp-json/wc/store/v1/products?type=variation&parent=${p.id}&per_page=50`, {
        next: { revalidate: 600 },
        headers: { accept: "application/json" },
      });
      if (vr.ok) {
        const vars = (await vr.json()) as StoreProduct[];
        sizes = vars
          .filter((v) => v.is_purchasable)
          .map((v) => ({
            variationId: v.id,
            label: decodeEntities((v.variation ?? "").replace(/^Size:\s*/i, "")),
            price: Number(v.prices.price) / Math.pow(10, v.prices.currency_minor_unit),
            inStock: v.is_in_stock,
          }))
          .sort((a, b) => a.price - b.price);
      }
    } else if (p.is_purchasable) {
      sizes = [{ variationId: 0, label: "Standard", price: Number(p.prices.price) / Math.pow(10, currency.minorUnit), inStock: p.is_in_stock }];
    }
    if (sizes.length === 0) return null;
    return { productId: p.id, permalink: p.permalink, currency, sizes };
  } catch {
    return null;
  }
}

export function formatMoney(amount: number, symbol: string) {
  return `${symbol}${amount.toLocaleString("en-US", { maximumFractionDigits: amount % 1 ? 2 : 0 })}`;
}

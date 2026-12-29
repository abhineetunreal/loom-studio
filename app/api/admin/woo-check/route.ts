// Admin-only diagnostic: can this deployment reach the website's Store API?
// GET /api/admin/woo-check?sku=ARN_021
import { NextRequest, NextResponse } from "next/server";
import { getDefaultTierInfo } from "@/lib/tier";
import { getCurrentTenant } from "@/lib/tenant";
import { getWooProductBySku } from "@/lib/woo-product";

export async function GET(req: NextRequest) {
  const { tier } = await getDefaultTierInfo();
  if (tier !== "admin") return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  const tenant = await getCurrentTenant();
  const sku = req.nextUrl.searchParams.get("sku") ?? "";
  const base = (tenant?.websiteUrl ?? "").replace(/\/$/, "");
  let raw: { status: number; ct: string | null; cfRay: string | null; head: string } | null = null;
  if (base) {
    try {
      const r = await fetch(`${base}/wp-json/wc/store/v1/products?sku=${encodeURIComponent(sku)}&per_page=1`, { cache: "no-store", headers: { accept: "application/json" } });
      raw = { status: r.status, ct: r.headers.get("content-type"), cfRay: r.headers.get("cf-ray"), head: (await r.text()).slice(0, 300) };
    } catch (e) {
      raw = { status: -1, ct: null, cfRay: null, head: e instanceof Error ? e.message : String(e) };
    }
  }
  const product = base && sku ? await getWooProductBySku(base, sku) : null;
  return NextResponse.json({ websiteUrl: tenant?.websiteUrl ?? null, sku, raw, product });
}

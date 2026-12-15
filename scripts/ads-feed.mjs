import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

const origin = "https://coral-esim.com";
const markets = {
  jp: { country: "JP", locale: "ja", price: /^\d+ JPY$/ },
  us: { country: "US", locale: "en", price: /^\d+\.\d{2} USD$/ },
};

export function validateAdsArchive(archive, market) {
  const { country, locale, price } = markets[market];
  const jsonl = new TextDecoder("utf-8", { fatal: true }).decode(
    gunzipSync(archive, { maxOutputLength: 64 * 1024 * 1024 }),
  );
  if (!jsonl.trim()) throw new Error(`${market}: 商品フィードが空です`);
  const ids = new Set();
  for (const [index, line] of jsonl.trimEnd().split("\n").entries()) {
    const item = JSON.parse(line);
    const invalid = (field) => new Error(`${market}: ${field} が不正です (${index + 1}行目)`);
    if (typeof item.item_id !== "string" || !item.item_id.trim() || ids.has(item.item_id)) {
      throw invalid("商品ID");
    }
    if (typeof item.price !== "string" || !price.test(item.price) ||
        !(Number.parseFloat(item.price) > 0) || item.store_country !== country ||
        !Array.isArray(item.target_countries) || item.target_countries.length !== 1 ||
        item.target_countries[0] !== country) {
      throw invalid("価格・市場");
    }
    if (item.is_ads_eligible !== true || item.is_eligible_search !== false ||
        item.is_eligible_checkout !== false || item.is_digital !== true) {
      throw invalid("商品適格フラグ");
    }
    for (const field of ["title", "description", "brand", "seller_name", "image_url", "seller_url", "url"]) {
      if (typeof item[field] !== "string" || !item[field].trim()) throw invalid(field);
    }
    if (!["in_stock", "out_of_stock", "pre_order", "backorder", "unknown"].includes(item.availability)) {
      throw invalid("availability");
    }
    if (new URL(item.image_url).protocol !== "https:" || new URL(item.seller_url).origin !== origin) {
      throw invalid("商品画像・販売者URL");
    }
    const link = new URL(item.url);
    if (link.origin !== origin || !link.pathname.startsWith(`/${locale}/`) || !link.searchParams.get("plan") ||
        link.searchParams.get("utm_source") !== "chatgpt.com" || link.searchParams.get("utm_medium") !== "cpc" ||
        link.searchParams.get("utm_campaign") !== "chatgpt_product_feed") {
      throw invalid("商品リンク・UTM");
    }
    ids.add(item.item_id);
  }
  return ids.size;
}

export async function refreshAdsFeeds(outputDirectory, fetchImpl = fetch) {
  // Both sources must validate before any snapshot is written. Git publishes all four files in one commit.
  const snapshots = [];
  // Avoid concurrent full-catalog queries on the origin.
  for (const market of Object.keys(markets)) {
    const name = `chatgpt-ads-${market}`;
    const response = await fetchImpl(`${origin}/feeds/${name}.jsonl.gz`, {
      redirect: "error",
      signal: AbortSignal.timeout(65_000),
    });
    if (response.status !== 200) throw new Error(`${market}: 取得に失敗しました (HTTP ${response.status})`);
    const archive = Buffer.from(await response.arrayBuffer());
    const metadata = {
      generatedAt: new Date().toISOString(),
      products: validateAdsArchive(archive, market),
      sha256: createHash("sha256").update(archive).digest("hex"),
    };
    snapshots.push({ name, archive, metadata });
  }

  await mkdir(outputDirectory, { recursive: true });
  for (const { name, archive, metadata } of snapshots) {
    await writeFile(join(outputDirectory, `${name}.jsonl.gz`), archive);
    await writeFile(join(outputDirectory, `${name}.json`), JSON.stringify(metadata) + "\n");
    console.log(`${name}: ${metadata.products}件、SHA-256 ${metadata.sha256}`);
  }
}

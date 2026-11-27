import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

const origin = "https://coral-esim.com";
const gzipName = "chatgpt-us.jsonl.gz";
const sourceUrl = new URL(`/feeds/${gzipName}`, origin);
const outputDirectory = new URL("../feeds/", import.meta.url);

const response = await fetch(sourceUrl, {
  redirect: "error",
  signal: AbortSignal.timeout(65_000),
});
if (response.status !== 200) {
  throw new Error(`カタログを取得できませんでした (HTTP ${response.status})`);
}

const archive = Buffer.from(await response.arrayBuffer());
const jsonl = new TextDecoder("utf-8", { fatal: true }).decode(
  gunzipSync(archive, { maxOutputLength: 64 * 1024 * 1024 }),
);
const items = new Set();

for (const [index, line] of jsonl.trimEnd().split("\n").entries()) {
  const item = JSON.parse(line);
  const { item_id: id, price, target_countries: countries, store_country: store } = item;
  const link = new URL(item.url);

  if (typeof id !== "string" || !id.trim() || items.has(id)) {
    throw new Error(`商品IDが空欄または重複しています (${index + 1}行目)`);
  }
  if (typeof price !== "string" || !/^\d+\.\d{2} USD$/.test(price) ||
      store !== "US" || !Array.isArray(countries) || countries.length !== 1 || countries[0] !== "US") {
    throw new Error(`価格、通貨または販売市場が不正です (${index + 1}行目)`);
  }
  if (link.origin !== origin || !link.pathname.startsWith("/en/") || !link.searchParams.get("plan") ||
      link.searchParams.get("utm_source") !== "chatgpt.com" || link.searchParams.get("utm_medium") !== "referral" ||
      link.searchParams.get("utm_campaign") !== "business_hub") {
    throw new Error(`商品リンクまたは計測用UTMが不正です (${index + 1}行目)`);
  }

  items.add(id);
}

const metadata = {
  generatedAt: new Date().toISOString(),
  products: items.size,
  sha256: createHash("sha256").update(archive).digest("hex"),
};

await mkdir(outputDirectory, { recursive: true });
await writeFile(new URL(gzipName, outputDirectory), archive);
await writeFile(new URL("chatgpt-us.json", outputDirectory), JSON.stringify(metadata) + "\n");
console.log(`商品フィードを検証しました (${metadata.products}件、SHA-256 ${metadata.sha256})`);

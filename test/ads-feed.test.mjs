import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { refreshAdsFeeds, validateAdsArchive } from "../scripts/ads-feed.mjs";

const product = (changes = {}) => ({
  item_id: "jp-1gb-7days",
  title: "Japan eSIM 1GB 7 days",
  description: "eSIM",
  url: "https://coral-esim.com/en/jp-esim?plan=1gb-7days&utm_source=chatgpt.com&utm_medium=cpc&utm_campaign=chatgpt_product_feed",
  image_url: "https://coral-esim.com/en/image.png",
  price: "8.50 USD",
  availability: "in_stock",
  brand: "CORAL eSIM", seller_name: "CORAL eSIM",
  seller_url: "https://coral-esim.com/en",
  return_policy: "https://coral-esim.com/en/legal/refund-policy",
  target_countries: ["US"], store_country: "US",
  is_digital: true, is_eligible_search: false,
  is_eligible_checkout: false, is_ads_eligible: true,
  ...changes,
});
const gz = (...items) => gzipSync(items.map((item) => JSON.stringify(item)).join("\n") + "\n");
const jpOffer = product({ price: "1200 JPY", target_countries: ["JP"], store_country: "JP",
  url: product().url.replace("/en/", "/ja/") });

test("accepts US USD with advertising attributes, including Japan eSIM travel products", () => {
  assert.equal(validateAdsArchive(gz(product(), product({item_id: "kr-1gb-7days"}))), 2);
});
test("rejects invalid or empty gzip JSONL, duplicate IDs and incorrect eligibility", () => {
  for (const archive of [
    Buffer.from("not gzip"), gzipSync(""), gzipSync("not json\n"), gz(product(), product()),
    gz(product({is_ads_eligible: false})), gz(product({is_eligible_search: true})),
    gz(product({is_eligible_checkout: true})), gz(product({is_digital: false})),
    gz(product({item_id: ""})),
  ]) assert.throws(() => validateAdsArchive(archive));
});
test("rejects JP/JPY and other wrong market, locale, currency or tracking URL", () => {
  for (const item of [
    jpOffer, product({price: "1200 JPY"}), product({price: "0.00 USD"}),
    product({target_countries: ["US","JP"]}), product({store_country: "JP"}),
    product({url: jpOffer.url}),
    product({url: product().url.replace("utm_medium=cpc", "utm_medium=referral")}),
    product({url: product().url.replace("plan=1gb-7days&", "")}),
    product({url: product().url.replace("coral-esim.com", "example.com")}),
  ]) assert.throws(() => validateAdsArchive(gz(item)));
});
test("downloads only the US ads feed, writes metadata and leaves the discovery snapshot unchanged", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "ads-feed-test-"));
  t.after(() => rm(directory, {recursive: true, force: true}));
  await writeFile(join(directory, "chatgpt-us.jsonl.gz"), "existing search feed");
  const us = gz(product());
  const requests = [];
  await refreshAdsFeeds(directory, async (url) => {
    requests.push(url);
    if (url === "https://coral-esim.com/feeds/chatgpt-ads-us.jsonl.gz") return new Response(us);
    throw new Error("unexpected URL: " + url);
  });
  assert.deepEqual(requests, ["https://coral-esim.com/feeds/chatgpt-ads-us.jsonl.gz"]);
  assert.deepEqual(await readFile(join(directory, "chatgpt-ads-us.jsonl.gz")), us);
  assert.equal(await readFile(join(directory, "chatgpt-us.jsonl.gz"), "utf8"), "existing search feed");
  const metadata = JSON.parse(await readFile(join(directory, "chatgpt-ads-us.json")));
  assert.equal(metadata.products, 1);
  assert.equal(metadata.sha256, createHash("sha256").update(us).digest("hex"));
  assert.ok(Number.isFinite(Date.parse(metadata.generatedAt)));
  assert.deepEqual((await readdir(directory)).sort(), ["chatgpt-ads-us.json", "chatgpt-ads-us.jsonl.gz", "chatgpt-us.jsonl.gz"]);
});
test("does not replace the last good US snapshot when unavailable or invalid", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "ads-feed-test-"));
  t.after(() => rm(directory, {recursive: true, force: true}));
  await writeFile(join(directory, "chatgpt-ads-us.jsonl.gz"), "last good");
  await writeFile(join(directory, "chatgpt-ads-us.json"), "last good metadata");
  for (const badResponse of [() => new Response("fail", {status: 503}), () => new Response(gz(jpOffer))]) {
    await assert.rejects(() => refreshAdsFeeds(directory, badResponse));
    assert.equal(await readFile(join(directory, "chatgpt-ads-us.jsonl.gz"), "utf8"), "last good");
    assert.equal(await readFile(join(directory, "chatgpt-ads-us.json"), "utf8"), "last good metadata");
    assert.deepEqual((await readdir(directory)).sort(), ["chatgpt-ads-us.json", "chatgpt-ads-us.jsonl.gz"]);
  }
});
test("rejects incomplete or invalid required product data", () => {
  for (const item of [
    product({title: ""}), product({description: undefined}), product({image_url: undefined}),
    product({image_url: "http://coral-esim.com/image.png"}), product({availability: undefined}),
    product({brand: ""}), product({seller_name: ""}), product({seller_url: undefined}),
  ]) assert.throws(() => validateAdsArchive(gz(item)));
});

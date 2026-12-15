import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { refreshAdsFeeds, validateAdsArchive } from "../scripts/ads-feed.mjs";

const product = (market, changes = {}) => {
  const country = market === "jp" ? "JP" : "US";
  const locale = market === "jp" ? "ja" : "en";
  const url = `https://coral-esim.com/${locale}/jp-esim?plan=1gb-7days&utm_source=chatgpt.com&utm_medium=cpc&utm_campaign=chatgpt_product_feed`;
  return {
    item_id: "jp-1gb-7days",
    title: market === "jp" ? "日本 eSIM 1GB 7日間" : "Japan eSIM 1GB 7 days",
    description: "eSIM",
    url,
    image_url: `https://coral-esim.com/${locale}/image.png`,
    price: market === "jp" ? "1200 JPY" : "8.50 USD",
    availability: "in_stock",
    brand: "CORAL eSIM", seller_name: "CORAL eSIM",
    seller_url: `https://coral-esim.com/${locale}`,
    return_policy: `https://coral-esim.com/${locale}/legal/refund-policy`,
    target_countries: [country], store_country: country,
    is_digital: true, is_eligible_search: false,
    is_eligible_checkout: false, is_ads_eligible: true,
    ...changes,
  };
};
const gz = (...items) => gzipSync(items.map((item) => JSON.stringify(item)).join("\n") + "\n");

test("accepts Japanese JPY and US USD with distinct market and advertising attributes", () => {
  assert.equal(validateAdsArchive(gz(product("jp")), "jp"), 1);
  assert.equal(validateAdsArchive(gz(product("us"), product("us", {item_id: "kr-1gb-7days"})), "us"), 2);
});
test("rejects invalid or empty gzip JSONL, duplicate IDs and incorrect eligibility", () => {
  for (const archive of [
    Buffer.from("not gzip"), gzipSync(""), gzipSync("not json\n"), gz(product("jp"), product("jp")),
    gz(product("jp", {is_ads_eligible: false})), gz(product("jp", {is_eligible_search: true})),
    gz(product("jp", {is_eligible_checkout: true})), gz(product("jp", {is_digital: false})),
    gz(product("jp", {item_id: ""})),
  ]) assert.throws(() => validateAdsArchive(archive, "jp"));
});
test("rejects wrong market, locale, currency or tracking URL", () => {
  for (const item of [
    product("us"),
    product("jp", {price: "8.50 USD"}),
    product("jp", {price: "0 JPY"}),
    product("jp", {target_countries: ["JP","US"]}),
    product("jp", {store_country: "US"}),
    product("jp", {url: product("us").url}),
    product("jp", {url: product("jp").url.replace("utm_medium=cpc", "utm_medium=referral")}),
    product("jp", {url: product("jp").url.replace("plan=1gb-7days&", "")}),
    product("jp", {url: product("jp").url.replace("coral-esim.com", "example.com")}),
  ]) assert.throws(() => validateAdsArchive(gz(item), "jp"));
});
test("downloads separate daily files, writes metadata and keeps discovery snapshots unchanged", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "ads-feed-test-"));
  t.after(() => rm(directory, {recursive: true, force: true}));
  await writeFile(join(directory, "chatgpt-us.jsonl.gz"), "existing search feed");
  const jp = gz(product("jp")), us = gz(product("us"));
  await refreshAdsFeeds(directory, async (url) => {
    if (url === "https://coral-esim.com/feeds/chatgpt-ads-jp.jsonl.gz") return new Response(jp);
    if (url === "https://coral-esim.com/feeds/chatgpt-ads-us.jsonl.gz") return new Response(us);
    throw new Error("unexpected URL: " + url);
  });
  assert.deepEqual(await readFile(join(directory, "chatgpt-ads-jp.jsonl.gz")), jp);
  assert.deepEqual(await readFile(join(directory, "chatgpt-ads-us.jsonl.gz")), us);
  assert.equal(await readFile(join(directory, "chatgpt-us.jsonl.gz"), "utf8"), "existing search feed");
  for (const [market, bytes] of [["jp", jp], ["us", us]]) {
    const metadata = JSON.parse(await readFile(join(directory, `chatgpt-ads-${market}.json`)));
    assert.equal(metadata.products, 1);
    assert.equal(metadata.sha256, createHash("sha256").update(bytes).digest("hex"));
    assert.ok(Number.isFinite(Date.parse(metadata.generatedAt)));
  }
});
test("does not replace either last good snapshot when one market is unavailable or invalid", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "ads-feed-test-"));
  t.after(() => rm(directory, {recursive: true, force: true}));
  for (const market of ["jp", "us"]) await writeFile(join(directory, `chatgpt-ads-${market}.jsonl.gz`), "last good");
  for (const badResponse of [() => new Response("fail", {status: 503}), () => new Response(gz(product("jp")))]) {
    await assert.rejects(() => refreshAdsFeeds(directory, async (url) => url.includes("-jp.") ? new Response(gz(product("jp"))) : badResponse()));
    for (const market of ["jp", "us"]) assert.equal(await readFile(join(directory, `chatgpt-ads-${market}.jsonl.gz`), "utf8"), "last good");
    assert.deepEqual((await readdir(directory)).sort(), ["chatgpt-ads-jp.jsonl.gz", "chatgpt-ads-us.jsonl.gz"]);
  }
});
test("rejects incomplete or invalid required product data", () => {
  for (const item of [
    product("jp", {title: ""}),
    product("jp", {description: undefined}),
    product("jp", {image_url: undefined}),
    product("jp", {image_url: "http://coral-esim.com/image.png"}),
    product("jp", {availability: undefined}),
    product("jp", {brand: ""}),
    product("jp", {seller_name: ""}),
    product("jp", {seller_url: undefined}),
  ]) assert.throws(() => validateAdsArchive(gz(item), "jp"));
});
test("downloads the second catalog only after finishing the first to limit origin load", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "ads-feed-test-"));
  t.after(() => rm(directory, {recursive: true, force: true}));
  let jpRead = false;
  await refreshAdsFeeds(directory, async (url) => {
    if (url.includes("-jp.")) {
      return {status: 200, arrayBuffer: async () => {
        await Promise.resolve();
        jpRead = true;
        return gz(product("jp"));
      }};
    }
    assert.ok(jpRead, "US download started before JP download finished");
    return new Response(gz(product("us")));
  });
});

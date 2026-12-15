import { fileURLToPath } from "node:url";
import { refreshAdsFeeds } from "./ads-feed.mjs";

await refreshAdsFeeds(fileURLToPath(new URL("../feeds/", import.meta.url)));

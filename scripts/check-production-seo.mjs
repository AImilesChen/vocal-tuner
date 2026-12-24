import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

if (process.env.NEXT_PUBLIC_BUILD_ENV === "production") {
  const config = JSON.parse(await readFile("lib/site-config.json", "utf8"));
  const origin = new URL(config.productionOrigin).origin;
  const indexableRoutes = config.routes.filter(route => route.index !== false);
  const expectedUrls = indexableRoutes.map(route => new URL(route.path, origin).href);
  const readAsset = filename => readFile(resolve("dist", filename), "utf8");

  const robots = await readAsset("robots.txt");
  const sitemapDirectives = [...robots.matchAll(/^Sitemap:\s*(\S+)$/gim)].map(match => match[1]);
  assert.deepEqual(sitemapDirectives, [`${origin}/sitemap.xml`], "robots.txt must point to the production sitemap");

  const sitemap = await readAsset("sitemap.xml");
  const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(sitemapUrls.sort(), expectedUrls.sort(), "Sitemap must list the indexable production URLs");

  for (const route of indexableRoutes) {
    const html = await readAsset(`.${route.path}index.html`);
    const url = new URL(route.canonical || route.path, origin).href;
    assert.deepEqual([...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(match => match[1]), [url], `Canonical for ${route.path}`);
    assert.deepEqual([...html.matchAll(/<meta property="og:url" content="([^"]+)"/g)].map(match => match[1]), [url], `Open Graph URL for ${route.path}`);
    const robotsMeta = html.match(/<meta name="robots" content="([^"]+)"/)?.[1];
    assert.ok(robotsMeta && !/\b(?:noindex|none)\b/i.test(robotsMeta), `Indexing must be allowed for ${route.path}`);
    for (const [, schema] of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
      JSON.parse(schema);
      assert.ok(!schema.includes(".shipsite-preview.dev"), `Preview host in structured data for ${route.path}`);
    }
  }

  console.log(`check-production-seo: validated ${indexableRoutes.length} pages, robots.txt and sitemap.xml for ${origin}`);
}

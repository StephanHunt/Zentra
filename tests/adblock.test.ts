import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { FilterEngine } from '../src/main/services/FilterEngine.ts';

describe('FilterEngine', () => {
  it('parses Adblock domain, third-party, exception, hosts, and substring rules', () => {
    const engine = new FilterEngine();
    const count = engine.loadFilterText(`
      [Adblock Plus 2.0]
      ! Comment line
      # Hash comment
      example.com##.ad-banner
      ||ads.example.net^
      ||tracker.thirdparty.org^$third-party
      @@||safe.ads.example.net^
      0.0.0.0 telemetry.bad.test
      127.0.0.1 localhost
      /ads/banner/
    `);

    assert.equal(count, 5);
    const emptyAllowlist = new Set<string>();

    // Domain + subdomain blocking
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://ads.example.net/script.js',
        pageUrl: 'https://news.site/',
        resourceType: 'script',
        allowlist: emptyAllowlist,
      }),
      true,
    );
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://sub.ads.example.net/pixel.gif',
        pageUrl: 'https://news.site/',
        resourceType: 'image',
        allowlist: emptyAllowlist,
      }),
      true,
    );

    // Exception rule overrides block
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://safe.ads.example.net/ok.js',
        pageUrl: 'https://news.site/',
        resourceType: 'script',
        allowlist: emptyAllowlist,
      }),
      false,
    );

    // Third-party rule blocks on different site, allows same site
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://tracker.thirdparty.org/t.js',
        pageUrl: 'https://news.site/',
        resourceType: 'script',
        allowlist: emptyAllowlist,
      }),
      true,
    );
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://tracker.thirdparty.org/t.js',
        pageUrl: 'https://www.thirdparty.org/',
        resourceType: 'script',
        allowlist: emptyAllowlist,
      }),
      false,
    );

    // Hosts-file rule (ignoring localhost)
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://telemetry.bad.test/collect',
        pageUrl: 'https://example.com/',
        resourceType: 'xhr',
        allowlist: emptyAllowlist,
      }),
      true,
    );

    // Substring rule
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://cdn.site.com/ads/banner/top.png',
        pageUrl: 'https://site.com/',
        resourceType: 'image',
        allowlist: emptyAllowlist,
      }),
      true,
    );

    // Never blocks mainFrame navigations
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://ads.example.net/',
        pageUrl: 'https://ads.example.net/',
        resourceType: 'mainFrame',
        allowlist: emptyAllowlist,
      }),
      false,
    );

    // Per-site allowlist skips blocking on exact & subdomain page hosts
    const allowlist = new Set<string>(['news.site']);
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://ads.example.net/script.js',
        pageUrl: 'https://www.news.site/article',
        resourceType: 'script',
        allowlist,
      }),
      false,
    );
  });

  it('loads bundled resources/filters/default-filters.txt cleanly', () => {
    const filePath = path.resolve('resources/filters/default-filters.txt');
    const text = fs.readFileSync(filePath, 'utf8');
    const engine = new FilterEngine();
    const count = engine.loadFilterText(text);

    assert.ok(count >= 100, `expected >= 100 default rules, got ${count}`);
    const emptyAllowlist = new Set<string>();

    assert.equal(
      engine.shouldBlock({
        requestUrl:
          'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
        pageUrl: 'https://example.com/',
        resourceType: 'script',
        allowlist: emptyAllowlist,
      }),
      true,
    );
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://www.google-analytics.com/analytics.js',
        pageUrl: 'https://example.com/',
        resourceType: 'script',
        allowlist: emptyAllowlist,
      }),
      true,
    );
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://example.com/styles.css',
        pageUrl: 'https://example.com/',
        resourceType: 'stylesheet',
        allowlist: emptyAllowlist,
      }),
      false,
    );
    assert.equal(
      engine.shouldBlock({
        requestUrl: 'https://duckduckgo.com/?q=zentra',
        pageUrl: 'https://duckduckgo.com/',
        resourceType: 'xhr',
        allowlist: emptyAllowlist,
      }),
      false,
    );
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertAIAskRequest,
  assertAIConfigUpdate,
  assertBookmarkCreateInput,
  assertBookmarkUpdateInput,
  assertBoolean,
  assertBuiltInToolId,
  assertCustomCss,
  assertFindOptions,
  assertHistoryClearRange,
  assertHostname,
  assertNonEmptyString,
  assertOptionalLimit,
  assertOptionalString,
  assertPositiveInteger,
  assertSettingsUpdate,
  assertShortcutTarget,
  assertValidBounds,
  assertZoomAction,
} from '../src/main/ipc/validators.ts';

describe('assertNonEmptyString', () => {
  it('returns trimmed valid strings', () => {
    assert.equal(assertNonEmptyString('  abc-123  ', 'tabId'), 'abc-123');
  });

  it('throws on empty or non-string inputs', () => {
    assert.throws(() => assertNonEmptyString('', 'tabId'));
    assert.throws(() => assertNonEmptyString('   ', 'tabId'));
    assert.throws(() => assertNonEmptyString(42, 'tabId'));
    assert.throws(() => assertNonEmptyString(null, 'tabId'));
  });
});

describe('assertOptionalString', () => {
  it('accepts undefined, null, or strings', () => {
    assert.equal(assertOptionalString(undefined, 'initialInput'), undefined);
    assert.equal(assertOptionalString(null, 'initialInput'), undefined);
    assert.equal(
      assertOptionalString('https://example.com', 'initialInput'),
      'https://example.com',
    );
  });

  it('throws on non-string values', () => {
    assert.throws(() => assertOptionalString(123, 'initialInput'));
    assert.throws(() => assertOptionalString({}, 'initialInput'));
  });
});

describe('assertPositiveInteger & assertOptionalLimit', () => {
  it('validates positive integers', () => {
    assert.equal(assertPositiveInteger(1, 'id'), 1);
    assert.throws(() => assertPositiveInteger(0, 'id'));
    assert.throws(() => assertPositiveInteger(-5, 'id'));
    assert.throws(() => assertPositiveInteger(1.5, 'id'));
    assert.throws(() => assertPositiveInteger('1', 'id'));
  });

  it('caps optional limits and defaults safely', () => {
    assert.equal(assertOptionalLimit(undefined), 200);
    assert.equal(assertOptionalLimit(50), 50);
    assert.equal(assertOptionalLimit(5000, 200, 1000), 1000);
    assert.throws(() => assertOptionalLimit(0));
  });
});

describe('assertHistoryClearRange', () => {
  it('accepts valid ranges and rejects unknown values', () => {
    for (const range of ['hour', 'day', 'week', 'month', 'all']) {
      assert.equal(assertHistoryClearRange(range), range);
    }
    assert.throws(() => assertHistoryClearRange('decade'));
    assert.throws(() => assertHistoryClearRange(null));
  });
});

describe('assertValidBounds', () => {
  it('rounds finite numbers and clamps negatives to 0', () => {
    assert.deepEqual(
      assertValidBounds({ x: 48.4, y: -3, width: 900.7, height: 600.2 }),
      { x: 48, y: 0, width: 901, height: 600 },
    );
  });

  it('throws on invalid objects or non-finite numbers', () => {
    assert.throws(() => assertValidBounds(null));
    assert.throws(() => assertValidBounds([]));
    assert.throws(() =>
      assertValidBounds({ x: Number.NaN, y: 0, width: 100, height: 100 }),
    );
    assert.throws(() =>
      assertValidBounds({
        x: 0,
        y: Number.POSITIVE_INFINITY,
        width: 100,
        height: 100,
      }),
    );
    assert.throws(() =>
      assertValidBounds({ x: '0', y: 0, width: 100, height: 100 }),
    );
  });
});

describe('assertBoolean & assertHostname', () => {
  it('validates booleans strictly', () => {
    assert.equal(assertBoolean(true, 'enabled'), true);
    assert.equal(assertBoolean(false, 'enabled'), false);
    assert.throws(() => assertBoolean('true', 'enabled'));
    assert.throws(() => assertBoolean(1, 'enabled'));
  });

  it('extracts and validates normalized hostnames', () => {
    assert.equal(assertHostname('Example.COM'), 'example.com');
    assert.equal(
      assertHostname('https://Sub.Example.com/path?a=1'),
      'sub.example.com',
    );
    assert.equal(assertHostname('example.com:8080/page'), 'example.com');
    assert.throws(() => assertHostname(''));
    assert.throws(() => assertHostname('not a host'));
    assert.throws(() => assertHostname('javascript:alert(1)'));
  });
});

describe('assertSettingsUpdate', () => {
  it('accepts valid partial settings and rejects invalid enums', () => {
    assert.deepEqual(
      assertSettingsUpdate({
        theme: 'light',
        accent: 'cyan',
        density: 'compact',
        searchEngine: 'startpage',
        askBeforeDownload: true,
      }),
      {
        theme: 'light',
        accent: 'cyan',
        density: 'compact',
        searchEngine: 'startpage',
        askBeforeDownload: true,
      },
    );
    assert.throws(() => assertSettingsUpdate({ theme: 'sepia' }));
    assert.throws(() => assertSettingsUpdate({ accent: 'neon' }));
    assert.throws(() => assertSettingsUpdate({ density: 'tiny' }));
    assert.throws(() => assertSettingsUpdate({ searchEngine: 'bing' }));
  });
});

describe('AI validators', () => {
  it('validates config updates and ask requests', () => {
    assert.deepEqual(
      assertAIConfigUpdate({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        clearApiKey: false,
      }),
      {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        clearApiKey: false,
      },
    );
    assert.throws(() => assertAIConfigUpdate({ provider: 'unknown' }));

    const req = assertAIAskRequest({
      prompt: 'Summarize this',
      attachedContext: {
        mode: 'page',
        title: 'Title',
        url: 'https://example.com',
        text: 'Body',
      },
      history: [{ role: 'user', content: 'Hi' }],
    });
    assert.equal(req.prompt, 'Summarize this');
    assert.throws(() => assertAIAskRequest({ prompt: '   ' }));
  });
});

describe('UX & extension validators', () => {
  it('validates zoom actions, built-in tools, custom CSS, and find options', () => {
    assert.equal(assertZoomAction('in'), 'in');
    assert.equal(assertZoomAction('out'), 'out');
    assert.equal(assertZoomAction('reset'), 'reset');
    assert.throws(() => assertZoomAction('huge'));

    assert.equal(assertBuiltInToolId('force-dark'), 'force-dark');
    assert.equal(assertBuiltInToolId('custom-css'), 'custom-css');
    assert.throws(() => assertBuiltInToolId('unknown-tool'));

    assert.equal(
      assertCustomCss('body { color: #fff; }'),
      'body { color: #fff; }',
    );
    assert.throws(() => assertCustomCss('a'.repeat(50_001)));

    assert.deepEqual(assertFindOptions({ forward: false, findNext: true }), {
      forward: false,
      findNext: true,
    });
    assert.deepEqual(assertFindOptions(undefined), {});

    assert.equal(assertShortcutTarget('desktop'), 'desktop');
    assert.equal(assertShortcutTarget('start-menu'), 'start-menu');
    assert.throws(() => assertShortcutTarget('taskbar'));
  });
});

describe('bookmark validators', () => {
  it('validates create and update payloads', () => {
    assert.deepEqual(
      assertBookmarkCreateInput({
        title: 'Example',
        url: ' https://example.com ',
        folder: 'General',
        favicon: null,
      }),
      {
        title: 'Example',
        url: 'https://example.com',
        folder: 'General',
        favicon: null,
      },
    );
    assert.throws(() =>
      assertBookmarkCreateInput({ title: 'No URL', url: '   ' }),
    );
    assert.throws(() =>
      assertBookmarkCreateInput({ title: 123, url: 'https://example.com' }),
    );

    assert.deepEqual(assertBookmarkUpdateInput({ title: 'New Title' }), {
      title: 'New Title',
    });
    assert.throws(() => assertBookmarkUpdateInput('bad'));
  });
});

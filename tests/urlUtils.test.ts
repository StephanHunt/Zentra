import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEEP_ARCHIVE_URL,
  DEFAULT_SEARCH_URL,
  extractExternalUrlFromArgv,
  getDisplayHost,
  getInternalPageKind,
  HOME_URL,
  isAllowedFaviconUrl,
  isAllowedNavigationUrl,
  normalizeUserInput,
  ORBITAL_LAB_URL,
} from '../src/shared/urlUtils.ts';

describe('isAllowedNavigationUrl', () => {
  it('allows http and https URLs', () => {
    assert.equal(isAllowedNavigationUrl('https://example.com'), true);
    assert.equal(isAllowedNavigationUrl('http://localhost:3000/test'), true);
  });

  it('blocks unsafe or unsupported schemes', () => {
    assert.equal(isAllowedNavigationUrl('javascript:alert(1)'), false);
    assert.equal(isAllowedNavigationUrl('file:///C:/Windows/win.ini'), false);
    assert.equal(isAllowedNavigationUrl('data:text/html,<h1>hi</h1>'), false);
    assert.equal(isAllowedNavigationUrl('vbscript:msgbox(1)'), false);
    assert.equal(isAllowedNavigationUrl('not a url'), false);
  });
});

describe('isAllowedFaviconUrl', () => {
  it('allows http, https, and data:image favicons', () => {
    assert.equal(isAllowedFaviconUrl('https://example.com/favicon.ico'), true);
    assert.equal(isAllowedFaviconUrl('http://localhost:8080/icon.png'), true);
    assert.equal(
      isAllowedFaviconUrl('data:image/png;base64,iVBORw0KGgo='),
      true,
    );
  });

  it('blocks non-image data and dangerous schemes', () => {
    assert.equal(
      isAllowedFaviconUrl('data:text/html,<script>1</script>'),
      false,
    );
    assert.equal(isAllowedFaviconUrl('javascript:alert(1)'), false);
    assert.equal(isAllowedFaviconUrl('file:///etc/passwd'), false);
  });
});

describe('normalizeUserInput', () => {
  it('returns home or internal pages for zentra:// routes', () => {
    assert.deepEqual(normalizeUserInput(''), { kind: 'home' });
    assert.deepEqual(normalizeUserInput('   '), { kind: 'home' });
    assert.deepEqual(normalizeUserInput('zentra://home'), { kind: 'home' });
    assert.deepEqual(normalizeUserInput('ZENTRA://HOME'), { kind: 'home' });
    assert.deepEqual(normalizeUserInput('zentra://orbital-lab'), {
      kind: 'internal',
      page: 'orbital-lab',
      url: ORBITAL_LAB_URL,
    });
    assert.deepEqual(normalizeUserInput('zentra://deep-archive'), {
      kind: 'internal',
      page: 'deep-archive',
      url: DEEP_ARCHIVE_URL,
    });
    assert.equal(getInternalPageKind(ORBITAL_LAB_URL), 'orbital-lab');
    assert.equal(getInternalPageKind(DEEP_ARCHIVE_URL), 'deep-archive');
    assert.equal(getInternalPageKind('https://example.com'), null);
  });

  it('preserves explicit http and https URLs', () => {
    assert.deepEqual(normalizeUserInput('https://example.com/path?a=1'), {
      kind: 'url',
      url: 'https://example.com/path?a=1',
    });
    assert.deepEqual(normalizeUserInput('http://example.com'), {
      kind: 'url',
      url: 'http://example.com/',
    });
  });

  it('upgrades bare domains to https and localhost/IPv4 to http', () => {
    assert.deepEqual(normalizeUserInput('example.com'), {
      kind: 'url',
      url: 'https://example.com/',
    });
    assert.deepEqual(normalizeUserInput('docs.python.org/3/'), {
      kind: 'url',
      url: 'https://docs.python.org/3/',
    });
    assert.deepEqual(normalizeUserInput('localhost:5173/app'), {
      kind: 'url',
      url: 'http://localhost:5173/app',
    });
    assert.deepEqual(normalizeUserInput('127.0.0.1:8080'), {
      kind: 'url',
      url: 'http://127.0.0.1:8080/',
    });
  });

  it('sends search queries to DuckDuckGo by default', () => {
    assert.deepEqual(normalizeUserInput('electron webcontentsview'), {
      kind: 'url',
      url: `${DEFAULT_SEARCH_URL}electron%20webcontentsview`,
    });
  });

  it('blocks disallowed explicit schemes', () => {
    const blockedSchemes = [
      'javascript:alert(1)',
      'file:///C:/secret.txt',
      'data:text/html,hi',
      'vbscript:msgbox(1)',
      'chrome://settings',
      'edge://settings',
    ];
    for (const input of blockedSchemes) {
      const result = normalizeUserInput(input);
      assert.equal(result.kind, 'blocked', `expected ${input} to be blocked`);
    }
  });
});

describe('getDisplayHost', () => {
  it('returns readable hostnames', () => {
    assert.equal(getDisplayHost(HOME_URL), 'Zentra Home');
    assert.equal(getDisplayHost(ORBITAL_LAB_URL), 'Orbital Lab');
    assert.equal(getDisplayHost(DEEP_ARCHIVE_URL), 'Deep Archive');
    assert.equal(
      getDisplayHost('https://www.example.com/page'),
      'www.example.com',
    );
    assert.equal(getDisplayHost('invalid'), 'invalid');
  });
});

describe('extractExternalUrlFromArgv', () => {
  it('extracts http and https URLs including after --', () => {
    assert.equal(
      extractExternalUrlFromArgv([
        'C:\\Program Files\\Zentra\\Zentra.exe',
        'https://example.com/hello',
      ]),
      'https://example.com/hello',
    );
    assert.equal(
      extractExternalUrlFromArgv([
        'Zentra.exe',
        '--no-sandbox',
        '--',
        'http://localhost:3000/page?a=1',
      ]),
      'http://localhost:3000/page?a=1',
    );
  });

  it('skips flags and rejects unsafe or non-URL arguments', () => {
    assert.equal(
      extractExternalUrlFromArgv(['Zentra.exe', '--flag', '--other=1']),
      null,
    );
    assert.equal(
      extractExternalUrlFromArgv(['Zentra.exe', '--', 'javascript:alert(1)']),
      null,
    );
    assert.equal(
      extractExternalUrlFromArgv([
        'Zentra.exe',
        'file:///C:/Windows/System32/cmd.exe',
      ]),
      null,
    );
    assert.equal(
      extractExternalUrlFromArgv(['Zentra.exe', 'data:text/html,hi']),
      null,
    );
    assert.equal(extractExternalUrlFromArgv(['Zentra.exe', 'not-a-url']), null);
  });
});

import fs from 'node:fs';
import path from 'node:path';
import type {
  BuiltInToolId,
  BuiltInToolState,
  ServiceResult,
} from '../../shared/types.ts';

export interface ManifestMetadata {
  name: string;
  version: string;
  description: string;
}

export const BUILTIN_TOOL_DEFINITIONS: Array<
  Omit<BuiltInToolState, 'enabled'>
> = [
  {
    id: 'force-dark',
    name: 'Orbital Dark Mode',
    description:
      'Applies a soft dark inversion to bright websites while keeping images and videos natural.',
  },
  {
    id: 'reader-view',
    name: 'Focus Reader Mode',
    description:
      'Centers body text with comfortable reading width, spacing, and dimmed sidebars.',
  },
  {
    id: 'reduce-motion',
    name: 'Motion Calm',
    description:
      'Reduces distracting web animations, transitions, and smooth-scroll effects.',
  },
  {
    id: 'custom-css',
    name: 'Custom User CSS',
    description:
      'Inject your own personal CSS rules into every web page loaded in Zentra.',
  },
];

const BUILTIN_CSS_RULES: Record<
  Exclude<BuiltInToolId, 'custom-css'>,
  string
> = {
  'force-dark': `
    html {
      filter: invert(0.92) hue-rotate(180deg) !important;
      background-color: #111318 !important;
    }
    img, video, picture, canvas, iframe, [style*="background-image"] {
      filter: invert(1) hue-rotate(180deg) !important;
    }
  `,
  'reader-view': `
    body {
      max-width: 780px !important;
      margin: 0 auto !important;
      padding: 28px 24px !important;
      line-height: 1.75 !important;
      font-size: 18px !important;
    }
    aside, nav, footer, [role="banner"], [role="complementary"] {
      opacity: 0.32 !important;
    }
  `,
  'reduce-motion': `
    *, *::before, *::after {
      animation-duration: 0.001ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.001ms !important;
      scroll-behavior: auto !important;
    }
  `,
};

export function composeActiveCss(
  enabledMap: Record<BuiltInToolId, boolean>,
  customCss: string,
): string {
  const chunks: string[] = [];
  if (enabledMap['force-dark']) {
    chunks.push(BUILTIN_CSS_RULES['force-dark']);
  }
  if (enabledMap['reader-view']) {
    chunks.push(BUILTIN_CSS_RULES['reader-view']);
  }
  if (enabledMap['reduce-motion']) {
    chunks.push(BUILTIN_CSS_RULES['reduce-motion']);
  }
  if (enabledMap['custom-css'] && customCss.trim().length > 0) {
    chunks.push(customCss.trim());
  }
  return chunks.join('\n');
}

export function validateManifestDirectory(
  dirPath: string,
): ServiceResult<ManifestMetadata> {
  const trimmed = dirPath.trim();
  if (!trimmed) {
    return { ok: false, error: 'Extension folder path cannot be empty.' };
  }
  const manifestPath = path.join(trimmed, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return {
      ok: false,
      error: 'Selected folder does not contain a manifest.json file.',
    };
  }

  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const mv = parsed.manifest_version;
    if (mv !== 2 && mv !== 3) {
      return {
        ok: false,
        error: 'manifest.json must specify manifest_version 2 or 3.',
      };
    }
    if (typeof parsed.name !== 'string' || !parsed.name.trim()) {
      return {
        ok: false,
        error: 'manifest.json must include a non-empty "name" field.',
      };
    }
    return {
      ok: true,
      data: {
        name: parsed.name.trim().slice(0, 80),
        version:
          typeof parsed.version === 'string' && parsed.version.trim()
            ? parsed.version.trim().slice(0, 32)
            : '0.0.0',
        description:
          typeof parsed.description === 'string'
            ? parsed.description.trim().slice(0, 240)
            : '',
      },
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `Invalid manifest.json: ${error.message}`
          : 'Could not parse manifest.json.',
    };
  }
}

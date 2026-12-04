// Contrast test that parses the theme CSS files and checks WCAG 1.4.3 and 1.4.11 ratios for each theme and color mode.
import { describe, expect, it } from 'vitest';
import notebookCss from './notebook.css?raw';
import professionalCss from './professional.css?raw';

type Tokens = Record<string, string>;

const SURFACE_TOKENS = ['surface', 'paper'] as const;
const NON_TEXT_TOKENS = ['line-strong', 'primary', 'secondary'] as const;
const TEXT_TOKENS = ['ink', 'ink-muted'] as const;

const NON_TEXT_MIN = 3;
const TEXT_MIN = 4.5;

function parseBlocks(css: string): Array<{ selectors: string[]; body: string }> {
  const blocks: Array<{ selectors: string[]; body: string }> = [];
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of withoutComments.matchAll(pattern)) {
    const selectors = match[1].split(',').map((selector) => selector.trim());
    blocks.push({ selectors, body: match[2] });
  }
  return blocks;
}

function tokensFor(css: string, selector: string): Tokens {
  const tokens: Tokens = {};
  for (const block of parseBlocks(css)) {
    if (block.selectors.join(', ') !== selector) {
      continue;
    }
    for (const declaration of block.body.matchAll(/--([a-z-]+)\s*:\s*([^;]+);/g)) {
      tokens[declaration[1]] = declaration[2].trim();
    }
  }
  return tokens;
}

function requireHex(tokens: Tokens, name: string, context: string): string {
  const value = tokens[name];
  if (value === undefined) {
    throw new Error(`${context}: token --${name} is not defined`);
  }
  if (!/^#[0-9a-f]{6}$/i.test(value)) {
    throw new Error(`${context}: token --${name} is ${value}, expected a 6-digit hex color`);
  }
  return value;
}

function channel(hex: string, offset: number): number {
  const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

type Scenario = { label: string; css: string; selector: string; darkSelector?: string };

const scenarios: Scenario[] = [
  {
    label: 'notebook light',
    css: notebookCss,
    selector: ":root, [data-theme='notebook']",
  },
  {
    label: 'notebook dark',
    css: notebookCss,
    selector: ":root, [data-theme='notebook']",
    darkSelector: "[data-theme='notebook'][data-color-mode='dark']",
  },
  {
    label: 'professional light',
    css: professionalCss,
    selector: "[data-theme='professional']",
  },
  {
    label: 'professional dark',
    css: professionalCss,
    selector: "[data-theme='professional']",
    darkSelector: "[data-theme='professional'][data-color-mode='dark']",
  },
];

function resolveTokens(scenario: Scenario): Tokens {
  const base = tokensFor(scenario.css, scenario.selector);
  if (!scenario.darkSelector) {
    return base;
  }
  return { ...base, ...tokensFor(scenario.css, scenario.darkSelector) };
}

describe('theme contrast', () => {
  for (const scenario of scenarios) {
    const tokens = resolveTokens(scenario);

    describe(scenario.label, () => {
      for (const surface of SURFACE_TOKENS) {
        const background = requireHex(tokens, surface, scenario.label);

        for (const name of NON_TEXT_TOKENS) {
          it(`--${name} meets 3:1 on --${surface}`, () => {
            const foreground = requireHex(tokens, name, scenario.label);
            expect(contrast(foreground, background)).toBeGreaterThanOrEqual(NON_TEXT_MIN);
          });
        }

        for (const name of TEXT_TOKENS) {
          it(`--${name} meets 4.5:1 on --${surface}`, () => {
            const foreground = requireHex(tokens, name, scenario.label);
            expect(contrast(foreground, background)).toBeGreaterThanOrEqual(TEXT_MIN);
          });
        }
      }
    });
  }
});

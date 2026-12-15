import type {
  BannerItem,
  BannerPosition,
  NavigationItemConfig,
  StoreSettings,
  StoreView,
  ThemeColorsConfig,
  ThemeSettingsConfig,
} from '../types/store.ts';

export const DEFAULT_THEME_COLORS: ThemeColorsConfig = {
  primaryColor: '#57243F',
  secondaryColor: '#EDE9D0',
  backgroundColor: '#FFF9F5',
  headerColor: '#FFF9F5',
  footerColor: '#FFF9F5',
  buttonColor: '#CC0079',
  buttonTextColor: '#FFFFFF',
  headingColor: '#57243F',
  paragraphColor: '#754C62',
  cardColor: '#FFFFFF',
  priceColor: '#57243F',
  discountColor: '#CC0079',
  linkColor: '#CC0079',
  linkHoverColor: '#A60062',
  accentColor: '#CC0079',
};

export const STORE_VIEW_LIST: StoreView[] = [
  'home',
  'shop',
  'categories',
  'category-detail',
  'skin-types',
  'skin-type-detail',
  'skin-concerns',
  'skin-concern-detail',
  'brands',
  'brand-detail',
  'combos',
  'new-arrivals',
  'best-sellers',
  'search',
  'wishlist',
  'skin-guide',
  'track-order',
  'about',
  'contact',
  'faq',
  'privacy',
  'terms',
  'shipping',
  'returns',
  'admin',
];

const STORE_VIEW_SET = new Set<string>(STORE_VIEW_LIST);

export function isValidHexColor(value: string | undefined | null): value is string {
  if (typeof value !== 'string') return false;
  return /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function normalizeHexColor(value: string | undefined | null, fallback: string): string {
  if (isValidHexColor(value)) {
    return value.trim().toUpperCase();
  }
  return fallback.toUpperCase();
}

export function hexToRgba(hex: string, alpha: number): string {
  const safe = isValidHexColor(hex) ? hex.trim() : '#CC0079';
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function mixHexColors(hexA: string, hexB: string, weightA: number): string {
  const a = isValidHexColor(hexA) ? hexA.trim() : '#CC0079';
  const b = isValidHexColor(hexB) ? hexB.trim() : '#FFFFFF';
  const w = Math.max(0, Math.min(1, weightA));
  const r = Math.round(parseInt(a.slice(1, 3), 16) * w + parseInt(b.slice(1, 3), 16) * (1 - w));
  const g = Math.round(parseInt(a.slice(3, 5), 16) * w + parseInt(b.slice(3, 5), 16) * (1 - w));
  const bl = Math.round(parseInt(a.slice(5, 7), 16) * w + parseInt(b.slice(5, 7), 16) * (1 - w));
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

export function getPresetBaseColors(accentPreset?: StoreSettings['accentPreset']): ThemeColorsConfig {
  if (accentPreset === 'plum') {
    return {
      ...DEFAULT_THEME_COLORS,
      accentColor: '#7A2864',
      buttonColor: '#7A2864',
      discountColor: '#7A2864',
      linkColor: '#7A2864',
      linkHoverColor: '#5D1B4B',
    };
  }
  if (accentPreset === 'coral') {
    return {
      ...DEFAULT_THEME_COLORS,
      accentColor: '#C2385F',
      buttonColor: '#C2385F',
      discountColor: '#C2385F',
      linkColor: '#C2385F',
      linkHoverColor: '#9B2748',
    };
  }
  return { ...DEFAULT_THEME_COLORS };
}

export function normalizeThemeColors(
  colors?: Partial<ThemeColorsConfig> | null,
  fallbackBase: ThemeColorsConfig = DEFAULT_THEME_COLORS
): ThemeColorsConfig {
  return {
    primaryColor: normalizeHexColor(colors?.primaryColor, fallbackBase.primaryColor),
    secondaryColor: normalizeHexColor(colors?.secondaryColor, fallbackBase.secondaryColor),
    backgroundColor: normalizeHexColor(colors?.backgroundColor, fallbackBase.backgroundColor),
    headerColor: normalizeHexColor(colors?.headerColor, fallbackBase.headerColor),
    footerColor: normalizeHexColor(colors?.footerColor, fallbackBase.footerColor),
    buttonColor: normalizeHexColor(colors?.buttonColor, fallbackBase.buttonColor),
    buttonTextColor: normalizeHexColor(colors?.buttonTextColor, fallbackBase.buttonTextColor),
    headingColor: normalizeHexColor(colors?.headingColor, fallbackBase.headingColor),
    paragraphColor: normalizeHexColor(colors?.paragraphColor, fallbackBase.paragraphColor),
    cardColor: normalizeHexColor(colors?.cardColor, fallbackBase.cardColor),
    priceColor: normalizeHexColor(colors?.priceColor, fallbackBase.priceColor),
    discountColor: normalizeHexColor(colors?.discountColor, fallbackBase.discountColor),
    linkColor: normalizeHexColor(colors?.linkColor, fallbackBase.linkColor),
    linkHoverColor: normalizeHexColor(colors?.linkHoverColor, fallbackBase.linkHoverColor),
    accentColor: normalizeHexColor(colors?.accentColor, fallbackBase.accentColor),
  };
}

export function normalizeThemeSettings(
  settings: Partial<StoreSettings>
): ThemeSettingsConfig {
  const presetFallback = getPresetBaseColors(settings.accentPreset);
  const published = normalizeThemeColors(settings.themeSettings?.published, presetFallback);
  const draft = normalizeThemeColors(settings.themeSettings?.draft, published);
  return {
    published,
    draft,
    updatedAt: settings.themeSettings?.updatedAt,
  };
}

export function themeColorsToCssVars(colors: ThemeColorsConfig): Record<string, string> {
  const normalized = normalizeThemeColors(colors);
  const accentWash = mixHexColors(normalized.accentColor, '#FFFFFF', 0.14);
  const accentHover =
    normalized.linkHoverColor !== normalized.linkColor
      ? normalized.linkHoverColor
      : mixHexColors(normalized.accentColor, '#000000', 0.8);
  const buttonHover = mixHexColors(normalized.buttonColor, '#000000', 0.82);

  return {
    '--jc-primary': normalized.primaryColor,
    '--jc-secondary': normalized.secondaryColor,
    '--jc-bg': normalized.backgroundColor,
    '--jc-header-bg': normalized.headerColor,
    '--jc-footer-bg': normalized.footerColor,
    '--jc-btn-bg': normalized.buttonColor,
    '--jc-btn-hover': buttonHover,
    '--jc-btn-text': normalized.buttonTextColor,
    '--jc-heading': normalized.headingColor,
    '--jc-paragraph': normalized.paragraphColor,
    '--jc-card-bg': normalized.cardColor,
    '--jc-price': normalized.priceColor,
    '--jc-discount': normalized.discountColor,
    '--jc-link': normalized.linkColor,
    '--jc-link-hover': normalized.linkHoverColor,
    '--jc-accent': normalized.accentColor,
    '--jc-accent-hover': accentHover,
    '--jc-accent-wash': accentWash,
    '--jc-plum': normalized.headingColor,
    '--jc-plum-muted': normalized.paragraphColor,
    '--jc-cream': normalized.backgroundColor,
    '--jc-beige': normalized.secondaryColor,
  };
}

export function isValidStoreView(val: string | undefined | null): val is StoreView {
  return typeof val === 'string' && STORE_VIEW_SET.has(val.trim());
}

export function isSafeNavigationHref(rawHref: string | undefined | null): boolean {
  if (typeof rawHref !== 'string') return false;
  const trimmed = rawHref.trim();
  if (!trimmed) return false;
  // Reject control characters and whitespace tricks
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (isValidStoreView(trimmed)) return true;
  // Safe single-slash relative path (reject protocol-relative '//' or backslash '/\')
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return false;
    return /^\/[a-zA-Z0-9\-._~/?#=&%]*$/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeRichLinkHref(rawHref: string | undefined | null): boolean {
  if (typeof rawHref !== 'string') return false;
  const trimmed = rawHref.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.startsWith('/\\');
  }
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:' ||
      parsed.protocol === 'tel:'
    );
  } catch {
    return false;
  }
}

export function wouldCreateMenuCycle(
  items: NavigationItemConfig[],
  itemId: string,
  proposedParentId: string | null | undefined
): boolean {
  const parentId = proposedParentId?.trim() || null;
  if (!parentId) return false;
  if (parentId === itemId) return true;

  const parentMap = new Map<string, string | null>();
  for (const item of items) {
    parentMap.set(item.id, item.id === itemId ? parentId : item.parentId ?? null);
  }
  if (!parentMap.has(itemId)) {
    parentMap.set(itemId, parentId);
  }

  const visited = new Set<string>([itemId]);
  let cursor: string | null = parentId;
  let steps = 0;
  while (cursor && steps < items.length + 5) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = parentMap.get(cursor) ?? null;
    steps += 1;
  }
  return steps >= items.length + 5;
}

export function findMenuCycleItemIds(items: NavigationItemConfig[]): string[] {
  const parentMap = new Map<string, string | null>();
  for (const item of items) {
    parentMap.set(item.id, item.parentId ?? null);
  }
  const cyclic: string[] = [];
  for (const item of items) {
    if (item.parentId && !parentMap.has(item.parentId)) {
      continue;
    }
    const seen = new Set<string>();
    let cursor: string | null = item.id;
    let steps = 0;
    while (cursor && steps <= items.length + 2) {
      if (seen.has(cursor)) {
        cyclic.push(item.id);
        break;
      }
      seen.add(cursor);
      cursor = parentMap.get(cursor) ?? null;
      steps += 1;
    }
  }
  return cyclic;
}

export interface NavigationTreeNode {
  item: NavigationItemConfig;
  depth: number;
  children: NavigationTreeNode[];
}

export function buildMenuTree(
  items: NavigationItemConfig[],
  options?: { enabledOnly?: boolean }
): NavigationTreeNode[] {
  const filtered = options?.enabledOnly ? items.filter((i) => i.enabled) : [...items];
  const sorted = [...filtered].sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
  const idSet = new Set(sorted.map((i) => i.id));
  const childrenMap = new Map<string | null, NavigationItemConfig[]>();

  for (const item of sorted) {
    const pid = item.parentId && idSet.has(item.parentId) && item.parentId !== item.id
      ? item.parentId
      : null;
    const bucket = childrenMap.get(pid) ?? [];
    bucket.push(item);
    childrenMap.set(pid, bucket);
  }

  const visited = new Set<string>();
  const buildLevel = (parentId: string | null, depth: number): NavigationTreeNode[] => {
    const levelItems = childrenMap.get(parentId) ?? [];
    const nodes: NavigationTreeNode[] = [];
    for (const item of levelItems) {
      if (visited.has(item.id)) continue;
      visited.add(item.id);
      nodes.push({
        item,
        depth,
        children: depth < 3 ? buildLevel(item.id, depth + 1) : [],
      });
    }
    return nodes;
  };

  return buildLevel(null, 0);
}

export function flattenMenuTree(
  items: NavigationItemConfig[]
): { item: NavigationItemConfig; depth: number }[] {
  const tree = buildMenuTree(items);
  const out: { item: NavigationItemConfig; depth: number }[] = [];
  const walk = (nodes: NavigationTreeNode[]) => {
    for (const node of nodes) {
      out.push({ item: node.item, depth: node.depth });
      walk(node.children);
    }
  };
  walk(tree);
  return out;
}

export function isBannerActiveAt(banner: BannerItem, now: Date = new Date()): boolean {
  if (!banner.active) return false;
  const nowMs = now.getTime();
  if (banner.startsAt) {
    const startMs = Date.parse(banner.startsAt);
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }
  if (banner.expiresAt) {
    const expMs = Date.parse(banner.expiresAt);
    if (!Number.isNaN(expMs) && nowMs > expMs) return false;
  }
  return true;
}

export function getBannersForPosition(
  banners: BannerItem[] | undefined,
  position: BannerPosition,
  now: Date = new Date()
): BannerItem[] {
  if (!Array.isArray(banners)) return [];
  return banners
    .filter((b) => b.position === position && isBannerActiveAt(b, now))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function pickLocalized(
  enValue: string | undefined | null,
  bnValue: string | undefined | null,
  locale: 'en' | 'bn',
  banglaEnabled = true
): string {
  if (banglaEnabled && locale === 'bn' && typeof bnValue === 'string' && bnValue.trim()) {
    return bnValue.trim();
  }
  return typeof enValue === 'string' ? enValue.trim() : '';
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

const ALLOWED_RICH_TAGS = new Set([
  'p',
  'br',
  'h2',
  'h3',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'ul',
  'ol',
  'li',
  'blockquote',
  'a',
]);

/**
 * Sanitizes rich-text HTML using a strict tag & attribute allowlist.
 * Strips <script>, <style>, <iframe>, <svg>, <object>, event handlers, and unsafe URLs.
 * Converts plain text (without HTML tags) into clean <p> blocks.
 */
export function sanitizeRichTextHtml(rawInput: string | undefined | null): string {
  if (typeof rawInput !== 'string') return '';
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  // Remove dangerous block elements and HTML comments completely
  let cleaned = trimmed
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|textarea|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|input|button|meta|link)\b[^>]*\/?>/gi, '');

  const hasTags = /<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(cleaned);
  if (!hasTags) {
    return cleaned
      .split(/\n{2,}/)
      .map((para) => para.trim())
      .filter(Boolean)
      .map((para) => `<p>${escapeHtmlText(para).replace(/\n/g, '<br />')}</p>`)
      .join('\n');
  }

  const tokens: string[] = [];
  const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(escapeHtmlText(decodeBasicEntities(cleaned.slice(lastIndex, match.index))));
    }
    const fullTag = match[0];
    const tagName = match[1].toLowerCase();
    const attrsRaw = match[2] ?? '';
    const isClosing = fullTag.startsWith('</');

    if (!ALLOWED_RICH_TAGS.has(tagName)) {
      lastIndex = tagRegex.lastIndex;
      continue;
    }

    if (tagName === 'br') {
      if (!isClosing) tokens.push('<br />');
      lastIndex = tagRegex.lastIndex;
      continue;
    }

    if (isClosing) {
      tokens.push(`</${tagName}>`);
      lastIndex = tagRegex.lastIndex;
      continue;
    }

    if (tagName === 'a') {
      const hrefMatch = attrsRaw.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
      const rawHref = hrefMatch ? decodeBasicEntities(hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '') : '';
      if (isSafeRichLinkHref(rawHref)) {
        const safeHref = rawHref.trim();
        const isExternal = /^https?:\/\//i.test(safeHref);
        tokens.push(
          isExternal
            ? `<a href="${escapeHtmlText(safeHref)}" target="_blank" rel="noopener noreferrer">`
            : `<a href="${escapeHtmlText(safeHref)}">`
        );
      } else {
        tokens.push('<a>');
      }
    } else {
      tokens.push(`<${tagName}>`);
    }

    lastIndex = tagRegex.lastIndex;
  }

  if (lastIndex < cleaned.length) {
    tokens.push(escapeHtmlText(decodeBasicEntities(cleaned.slice(lastIndex))));
  }

  return tokens.join('').trim();
}

export interface RichTextInlineSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  href?: string;
  lineBreak?: boolean;
}

export interface RichTextBlock {
  type: 'p' | 'h2' | 'h3' | 'blockquote' | 'ul' | 'ol';
  spans?: RichTextInlineSpan[];
  items?: RichTextInlineSpan[][];
}

function parseInlineSpans(fragment: string): RichTextInlineSpan[] {
  const spans: RichTextInlineSpan[] = [];
  const tokenRegex = /<\/?(strong|b|em|i|u|a|br)\b([^>]*)>/gi;
  let lastIndex = 0;
  let bold = false;
  let italic = false;
  let underline = false;
  let href: string | undefined;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(fragment)) !== null) {
    if (match.index > lastIndex) {
      const text = decodeBasicEntities(fragment.slice(lastIndex, match.index));
      if (text) {
        spans.push({ text, bold, italic, underline, href });
      }
    }
    const raw = match[0];
    const tag = match[1].toLowerCase();
    const attrs = match[2] ?? '';
    const isClose = raw.startsWith('</');

    if (tag === 'br') {
      spans.push({ text: '', lineBreak: true });
    } else if (tag === 'strong' || tag === 'b') {
      bold = !isClose;
    } else if (tag === 'em' || tag === 'i') {
      italic = !isClose;
    } else if (tag === 'u') {
      underline = !isClose;
    } else if (tag === 'a') {
      if (isClose) {
        href = undefined;
      } else {
        const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const candidate = hrefMatch ? decodeBasicEntities(hrefMatch[1] ?? hrefMatch[2] ?? '') : '';
        href = isSafeRichLinkHref(candidate) ? candidate.trim() : undefined;
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < fragment.length) {
    const tail = decodeBasicEntities(fragment.slice(lastIndex));
    if (tail) {
      spans.push({ text: tail, bold, italic, underline, href });
    }
  }
  return spans;
}

/**
 * Parses sanitized HTML into safe block/inline AST structures so UI renders
 * pure React JSX elements without dangerouslySetInnerHTML.
 */
export function parseSanitizedRichText(rawInput: string | undefined | null): RichTextBlock[] {
  const safeHtml = sanitizeRichTextHtml(rawInput);
  if (!safeHtml) return [];

  const blocks: RichTextBlock[] = [];
  const blockRegex = /<(h2|h3|p|blockquote|ul|ol)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(safeHtml)) !== null) {
    const gap = safeHtml.slice(lastIndex, match.index).trim();
    if (gap) {
      const gapSpans = parseInlineSpans(gap);
      if (gapSpans.length > 0) blocks.push({ type: 'p', spans: gapSpans });
    }

    const tag = match[1].toLowerCase() as RichTextBlock['type'];
    const inner = match[2] ?? '';

    if (tag === 'ul' || tag === 'ol') {
      const items: RichTextInlineSpan[][] = [];
      const liRegex = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRegex.exec(inner)) !== null) {
        const itemSpans = parseInlineSpans(liMatch[1] ?? '');
        if (itemSpans.length > 0) items.push(itemSpans);
      }
      if (items.length > 0) {
        blocks.push({ type: tag, items });
      }
    } else {
      const spans = parseInlineSpans(inner);
      if (spans.length > 0) {
        blocks.push({ type: tag, spans });
      }
    }

    lastIndex = blockRegex.lastIndex;
  }

  const remaining = safeHtml.slice(lastIndex).trim();
  if (remaining) {
    const spans = parseInlineSpans(remaining);
    if (spans.length > 0) {
      blocks.push({ type: 'p', spans });
    }
  }

  return blocks;
}

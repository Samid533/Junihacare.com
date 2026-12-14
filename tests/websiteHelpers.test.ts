import { describe, expect, it } from 'vitest';
import type { BannerItem, NavigationItemConfig } from '../src/types/store.ts';
import {
  DEFAULT_THEME_COLORS,
  buildMenuTree,
  findMenuCycleItemIds,
  flattenMenuTree,
  getBannersForPosition,
  isBannerActiveAt,
  isSafeNavigationHref,
  isSafeRichLinkHref,
  isValidHexColor,
  normalizeHexColor,
  parseSanitizedRichText,
  pickLocalized,
  sanitizeRichTextHtml,
  themeColorsToCssVars,
  wouldCreateMenuCycle,
} from '../src/utils/websiteHelpers.ts';

describe('websiteHelpers', () => {
  it('validates, normalizes HEX colors and derives full CSS custom property set', () => {
    expect(isValidHexColor('#cc0079')).toBe(true);
    expect(isValidHexColor('  #57243f  ')).toBe(true);
    expect(isValidHexColor('#12345')).toBe(false);
    expect(isValidHexColor('red')).toBe(false);
    expect(isValidHexColor('javascript:alert(1)')).toBe(false);

    expect(normalizeHexColor('#cc0079', '#000000')).toBe('#CC0079');
    expect(normalizeHexColor('invalid', '#57243f')).toBe('#57243F');

    const vars = themeColorsToCssVars({
      ...DEFAULT_THEME_COLORS,
      primaryColor: '#1a2b3c',
      buttonColor: '#aa1155',
      buttonTextColor: '#ffffff',
      linkColor: '#0066cc',
      linkHoverColor: '#004499',
      accentColor: '#aa1155',
    });

    expect(vars['--jc-primary']).toBe('#1A2B3C');
    expect(vars['--jc-btn-bg']).toBe('#AA1155');
    expect(vars['--jc-btn-text']).toBe('#FFFFFF');
    expect(vars['--jc-link']).toBe('#0066CC');
    expect(vars['--jc-link-hover']).toBe('#004499');
    expect(vars['--jc-accent']).toBe('#AA1155');
    expect(vars['--jc-accent-hover']).toBe('#004499');
    expect(vars['--jc-btn-hover']).toMatch(/^#[0-9A-F]{6}$/);
    expect(vars['--jc-accent-wash']).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('validates safe navigation and rich-text URLs while blocking dangerous schemes', () => {
    expect(isSafeNavigationHref('shop')).toBe(true);
    expect(isSafeNavigationHref('/categories/serums')).toBe(true);
    expect(isSafeNavigationHref('/brands/cosrx?sort=newest#top')).toBe(true);
    expect(isSafeNavigationHref('https://junihacare.com/lookbook')).toBe(true);
    expect(isSafeNavigationHref('http://localhost:3000/shop')).toBe(true);

    expect(isSafeNavigationHref('javascript:alert(1)')).toBe(false);
    expect(isSafeNavigationHref('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeNavigationHref('//evil.example/phish')).toBe(false);
    expect(isSafeNavigationHref('/\\evil.example')).toBe(false);
    expect(isSafeNavigationHref('/shop\nLocation:evil')).toBe(false);

    expect(isSafeRichLinkHref('mailto:care@junihacare.com')).toBe(true);
    expect(isSafeRichLinkHref('tel:+8801700000000')).toBe(true);
    expect(isSafeRichLinkHref('javascript:void(0)')).toBe(false);
  });

  it('builds hierarchical navigation trees and detects circular parent-child cycles', () => {
    const items: NavigationItemConfig[] = [
      {
        id: 'nav-root',
        parentId: null,
        target: 'shop',
        label: 'Shop',
        labelBn: 'শপ',
        enabled: true,
        pinnedInTopBar: true,
        sortOrder: 1,
      },
      {
        id: 'nav-child',
        parentId: 'nav-root',
        target: 'categories',
        label: 'Categories',
        labelBn: 'ক্যাটাগরি',
        enabled: true,
        pinnedInTopBar: false,
        sortOrder: 2,
      },
      {
        id: 'nav-grandchild',
        parentId: 'nav-child',
        target: 'skin-types',
        label: 'By Skin Type',
        labelBn: 'ত্বকের ধরন',
        enabled: true,
        pinnedInTopBar: false,
        sortOrder: 3,
      },
      {
        id: 'nav-disabled',
        parentId: 'nav-root',
        target: 'combos',
        label: 'Hidden Combo',
        labelBn: 'কম্বো',
        enabled: false,
        pinnedInTopBar: false,
        sortOrder: 4,
      },
    ];

    expect(wouldCreateMenuCycle(items, 'nav-root', 'nav-root')).toBe(true);
    expect(wouldCreateMenuCycle(items, 'nav-root', 'nav-grandchild')).toBe(true);
    expect(wouldCreateMenuCycle(items, 'nav-grandchild', 'nav-root')).toBe(false);
    expect(findMenuCycleItemIds(items)).toEqual([]);

    const cyclic: NavigationItemConfig[] = items.map((i) =>
      i.id === 'nav-root' ? { ...i, parentId: 'nav-grandchild' } : i
    );
    expect(findMenuCycleItemIds(cyclic).length).toBeGreaterThan(0);

    const enabledTree = buildMenuTree(items, { enabledOnly: true });
    expect(enabledTree).toHaveLength(1);
    expect(enabledTree[0]?.children).toHaveLength(1);
    expect(enabledTree[0]?.children[0]?.children).toHaveLength(1);
    expect(enabledTree[0]?.children[0]?.children[0]?.item.id).toBe('nav-grandchild');

    const flat = flattenMenuTree(items);
    expect(flat.map((n) => `${n.item.id}:${n.depth}`)).toEqual([
      'nav-root:0',
      'nav-child:1',
      'nav-grandchild:2',
      'nav-disabled:1',
    ]);
  });

  it('filters scheduled banners by active flag, start/expiry window, position, and sortOrder', () => {
    const now = new Date('2026-06-15T12:00:00.000Z');
    const banners: BannerItem[] = [
      {
        id: 'b-active-2',
        title: 'Second Hero',
        desktopImageUrl: 'https://example.com/2.jpg',
        position: 'hero',
        startsAt: '2026-06-01T00:00:00.000Z',
        expiresAt: '2026-06-30T23:59:59.000Z',
        active: true,
        sortOrder: 2,
      },
      {
        id: 'b-active-1',
        title: 'First Hero',
        desktopImageUrl: 'https://example.com/1.jpg',
        position: 'hero',
        active: true,
        sortOrder: 1,
      },
      {
        id: 'b-future',
        title: 'Upcoming Hero',
        desktopImageUrl: 'https://example.com/future.jpg',
        position: 'hero',
        startsAt: '2026-07-01T00:00:00.000Z',
        active: true,
        sortOrder: 0,
      },
      {
        id: 'b-expired',
        title: 'Old Hero',
        desktopImageUrl: 'https://example.com/old.jpg',
        position: 'hero',
        expiresAt: '2026-06-10T00:00:00.000Z',
        active: true,
        sortOrder: 0,
      },
      {
        id: 'b-inactive',
        title: 'Paused Hero',
        desktopImageUrl: 'https://example.com/paused.jpg',
        position: 'hero',
        active: false,
        sortOrder: 0,
      },
      {
        id: 'b-shop',
        title: 'Shop Top',
        desktopImageUrl: 'https://example.com/shop.jpg',
        position: 'shop-top',
        active: true,
        sortOrder: 1,
      },
    ];

    expect(isBannerActiveAt(banners[0]!, now)).toBe(true);
    expect(isBannerActiveAt(banners[2]!, now)).toBe(false);
    expect(isBannerActiveAt(banners[3]!, now)).toBe(false);
    expect(isBannerActiveAt(banners[4]!, now)).toBe(false);

    const heroBanners = getBannersForPosition(banners, 'hero', now);
    expect(heroBanners.map((b) => b.id)).toEqual(['b-active-1', 'b-active-2']);

    const shopTopBanners = getBannersForPosition(banners, 'shop-top', now);
    expect(shopTopBanners.map((b) => b.id)).toEqual(['b-shop']);
  });

  it('localizes fields with strict English fallback and respects banglaEnabled toggle', () => {
    expect(pickLocalized('Snail Essence', 'স্নেইল এসেন্স', 'bn', true)).toBe('স্নেইল এসেন্স');
    expect(pickLocalized('Snail Essence', 'স্নেইল এসেন্স', 'en', true)).toBe('Snail Essence');
    expect(pickLocalized('Snail Essence', '   ', 'bn', true)).toBe('Snail Essence');
    expect(pickLocalized('Snail Essence', 'স্নেইল এসেন্স', 'bn', false)).toBe('Snail Essence');
  });

  it('sanitizes unsafe HTML tags/events/links and builds safe JSX blocks without dangerouslySetInnerHTML', () => {
    const dirty =
      '<h2>About Us</h2><script>alert(1)</script><p onclick="evil()">Trusted <strong>K-Beauty</strong> <a href="javascript:alert(2)">bad link</a> and <a href="https://junihacare.com">safe link</a>.</p><iframe src="https://evil.test"></iframe><ul><li>100% Authentic</li></ul>';
    const sanitized = sanitizeRichTextHtml(dirty);
    expect(sanitized).not.toContain('<script');
    expect(sanitized).not.toContain('<iframe');
    expect(sanitized).not.toContain('onclick');
    expect(sanitized).not.toContain('javascript:');
    expect(sanitized).toContain('<h2>About Us</h2>');
    expect(sanitized).toContain('<strong>K-Beauty</strong>');
    expect(sanitized).toContain('href="https://junihacare.com"');

    const blocks = parseSanitizedRichText(dirty);
    expect(blocks.map((b) => b.type)).toEqual(['h2', 'p', 'ul']);
    expect(blocks[1]?.spans?.some((s) => s.href === 'https://junihacare.com')).toBe(true);
    expect(blocks[1]?.spans?.some((s) => s.href?.includes('javascript'))).toBe(false);

    const plainBlocks = parseSanitizedRichText('First paragraph.\n\nSecond line 1\nSecond line 2');
    expect(plainBlocks).toHaveLength(2);
    expect(plainBlocks[0]?.type).toBe('p');
    expect(plainBlocks[1]?.spans?.some((s) => s.lineBreak)).toBe(true);
  });
});

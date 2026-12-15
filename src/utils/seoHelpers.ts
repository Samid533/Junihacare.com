import type {
  BrandRecord,
  CategoryRecord,
  Product,
  ProductReview,
  SkinConcernRecord,
  SkinTypeRecord,
  StaticPageKey,
  StoreSettings,
  StoreSnapshot,
  StoreView,
} from '../types/store.ts';
import { getMainProductImage, getStartingPriceInfo, getTotalProductStock, isProductPubliclyVisible } from './productHelpers.ts';

export const NOINDEX_PATH_PREFIXES = [
  '/admin',
  '/cart',
  '/checkout',
  '/account',
  '/wishlist',
  '/track-order',
  '/search',
];

export const DUPLICATE_FILTER_QUERY_KEYS = new Set([
  'category',
  'brand',
  'skintype',
  'concern',
  'minprice',
  'maxprice',
  'availability',
  'sort',
  'page',
  'q',
  'saved',
]);

export interface SeoBreadcrumbItem {
  name: string;
  url: string;
}

export interface SeoSsrSummary {
  heading: string;
  subtitle: string;
  bodyText?: string;
  priceText?: string;
  availabilityText?: string;
  links: Array<{ label: string; href: string }>;
}

export interface PageSeoPayload {
  title: string;
  description: string;
  canonicalUrl: string;
  canonicalPath: string;
  robots: 'index, follow' | 'noindex, nofollow';
  ogType: 'website' | 'product';
  ogImage: string;
  ogSiteName: string;
  priceBdt?: number;
  currency: 'BDT';
  jsonLd: Array<Record<string, unknown>>;
  breadcrumbs: SeoBreadcrumbItem[];
  ssrSummary: SeoSsrSummary;
}

export function resolvePublicOrigin(
  appUrlEnv?: string,
  hostHeader?: string,
  protocolHeader?: string
): string {
  const fromEnv = appUrlEnv?.trim();
  if (fromEnv && /^https?:\/\//i.test(fromEnv) && !fromEnv.includes('MY_APP_URL')) {
    return fromEnv.replace(/\/+$/, '');
  }
  if (hostHeader?.trim()) {
    const cleanHost = hostHeader.trim();
    const proto =
      protocolHeader?.split(',')[0]?.trim() ||
      (cleanHost.startsWith('localhost') || cleanHost.startsWith('127.') ? 'http' : 'https');
    return `${proto}://${cleanHost}`.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function toAbsoluteAssetUrl(urlOrPath: string | undefined, origin: string): string {
  const clean = (urlOrPath ?? '').trim();
  if (!clean) {
    return `${origin}/src/assets/images/hero_juniha_editorial_1796322592484.jpg`;
  }
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('/')) return `${origin}${clean}`;
  return `${origin}/${clean}`;
}

export function isNoindexRoute(
  pathname: string,
  queryParams?: Record<string, unknown> | URLSearchParams
): boolean {
  const cleanPath = (pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
  if (NOINDEX_PATH_PREFIXES.some((prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`))) {
    return true;
  }

  if (queryParams) {
    const keys: string[] =
      queryParams instanceof URLSearchParams
        ? Array.from(queryParams.keys())
        : Object.keys(queryParams);
    for (const k of keys) {
      if (DUPLICATE_FILTER_QUERY_KEYS.has(k.toLowerCase())) {
        const val =
          queryParams instanceof URLSearchParams
            ? queryParams.get(k)
            : (queryParams as Record<string, unknown>)[k];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          return true;
        }
      }
    }
  }
  return false;
}

function buildOrganizationJsonLd(settings: StoreSettings, origin: string): Record<string, unknown> {
  const sameAs = [
    settings.socialLinks?.instagram,
    settings.socialLinks?.facebook,
    settings.socialLinks?.tiktok,
    settings.socialLinks?.whatsapp,
    settings.socialLinks?.youtube,
  ].filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u)));

  return {
    '@context': 'https://schema.org',
    '@type': ['Organization', 'Store'],
    name: settings.storeName || 'Juniha Care',
    url: origin,
    logo: toAbsoluteAssetUrl(settings.logoUrl || settings.footerLogoUrl, origin),
    slogan: settings.tagline || 'Authentic Global Beauty, Trusted Every Day',
    description:
      'Authentic Korean skincare, international cosmetics, and gentle daily beauty essentials curated for Bangladesh.',
    currenciesAccepted: 'BDT',
    paymentAccepted: 'Cash on Delivery, SSLCOMMERZ, bKash, Nagad',
    sameAs: sameAs.length > 0 ? sameAs : undefined,
    contactPoint: settings.supportPhone
      ? {
          '@type': 'ContactPoint',
          telephone: settings.supportPhone,
          email: settings.supportEmail || undefined,
          contactType: 'customer service',
          areaServed: 'BD',
        }
      : undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: settings.showroomAddress || 'House 24, Road 11, Banani, Dhaka',
      addressLocality: 'Dhaka',
      postalCode: '1213',
      addressCountry: 'BD',
    },
  };
}

function buildBreadcrumbJsonLd(items: SeoBreadcrumbItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

function resolveStaticPageSeo(
  key: StaticPageKey,
  settings: StoreSettings,
  origin: string,
  canonicalPath: string,
  fallbackTitle: string,
  fallbackDesc: string
): { title: string; description: string; breadcrumbs: SeoBreadcrumbItem[]; heading: string; bodyText?: string } {
  const page = settings.staticPages?.[key];
  const storeName = settings.storeName || 'Juniha Care';
  const heading = page?.title?.trim() || fallbackTitle;
  const title = page?.seoTitle?.trim() || `${heading} | ${storeName}`;
  const description = page?.seoDescription?.trim() || fallbackDesc;
  return {
    title,
    description,
    heading,
    bodyText: page?.body ? page.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260) : undefined,
    breadcrumbs: [
      { name: 'Home', url: origin },
      { name: heading, url: `${origin}${canonicalPath}` },
    ],
  };
}

export function buildPageSeoPayload(params: {
  state: Pick<
    StoreSnapshot,
    'products' | 'categories' | 'brands' | 'skinTypes' | 'skinConcerns' | 'reviews' | 'settings'
  >;
  pathname: string;
  queryParams?: Record<string, unknown> | URLSearchParams;
  origin: string;
  locale?: 'en' | 'bn';
  activeViewOverride?: StoreView;
}): PageSeoPayload {
  const { state, origin, locale = 'en' } = params;
  const settings = state.settings;
  const storeName = settings.storeName || 'Juniha Care';
  const rawPath = (params.pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const lowerPath = rawPath.toLowerCase();
  const bangla = locale === 'bn' && settings.languageSettings?.banglaEnabled !== false;

  const robots: 'index, follow' | 'noindex, nofollow' = isNoindexRoute(
    rawPath,
    params.queryParams
  )
    ? 'noindex, nofollow'
    : 'index, follow';

  const defaultOgImage = toAbsoluteAssetUrl(
    settings.banners?.find((b) => b.active && b.position === 'hero')?.desktopImageUrl ||
      settings.logoUrl,
    origin
  );

  const orgJsonLd = buildOrganizationJsonLd(settings, origin);
  const defaultLinks = [
    { label: 'Shop All', href: '/shop' },
    { label: 'Categories', href: '/categories' },
    { label: 'Brands', href: '/brands' },
    { label: 'Combo Offers', href: '/combos' },
    { label: 'About Us', href: '/about' },
  ];

  // 1. Product detail route: /products/:slug
  const prodMatch = /^\/products\/([^/]+)$/i.exec(rawPath);
  if (prodMatch) {
    const slug = decodeURIComponent(prodMatch[1]).toLowerCase();
    const product: Product | undefined = state.products.find(
      (p) => p.slug.toLowerCase() === slug && isProductPubliclyVisible(p)
    );

    if (product) {
      const canonicalPath = `/products/${encodeURIComponent(product.slug)}`;
      const canonicalUrl = `${origin}${canonicalPath}`;
      const priceInfo = getStartingPriceInfo(product);
      const totalStock = getTotalProductStock(product);
      const mainImg = getMainProductImage(product);
      const ogImage = toAbsoluteAssetUrl(mainImg?.url || product.imageUrl, origin);

      const title =
        (bangla ? product.seoTitleBn : product.seoTitle)?.trim() ||
        product.seoTitle?.trim() ||
        `${product.brand} ${product.name} | ${storeName}`;
      const description =
        (bangla ? product.seoDescriptionBn : product.seoDescription)?.trim() ||
        product.seoDescription?.trim() ||
        product.shortSummary ||
        product.description.slice(0, 155);

      const matchedCat: CategoryRecord | undefined = state.categories.find(
        (c) =>
          c.id === product.categoryId ||
          c.name.toLowerCase() === product.category.toLowerCase()
      );
      const breadcrumbs: SeoBreadcrumbItem[] = [
        { name: 'Home', url: origin },
        matchedCat
          ? { name: matchedCat.name, url: `${origin}/categories/${encodeURIComponent(matchedCat.slug)}` }
          : { name: 'Shop', url: `${origin}/shop` },
        { name: product.name, url: canonicalUrl },
      ];

      const productReviews: ProductReview[] = (state.reviews ?? []).filter(
        (r) => r.productId === product.id && r.active
      );
      const avgRating =
        productReviews.length > 0
          ? Math.round(
              (productReviews.reduce((sum, r) => sum + r.rating, 0) / productReviews.length) * 10
            ) / 10
          : null;

      const productJsonLd: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: `${product.brand} ${product.name}`,
        description,
        sku: product.sku || product.variants[0]?.sku || product.id,
        image: [ogImage],
        brand: {
          '@type': 'Brand',
          name: product.brand,
        },
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'BDT',
          price: String(priceInfo.effectivePriceBdt),
          availability:
            totalStock > 0
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
        },
        ...(avgRating !== null && productReviews.length > 0
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: String(avgRating),
                reviewCount: String(productReviews.length),
              },
            }
          : {}),
      };

      return {
        title,
        description,
        canonicalUrl,
        canonicalPath,
        robots,
        ogType: 'product',
        ogImage,
        ogSiteName: storeName,
        priceBdt: priceInfo.effectivePriceBdt,
        currency: 'BDT',
        breadcrumbs,
        jsonLd: [orgJsonLd, productJsonLd, buildBreadcrumbJsonLd(breadcrumbs)],
        ssrSummary: {
          heading: `${product.brand} — ${product.name}`,
          subtitle: product.shortSummary,
          bodyText: product.description,
          priceText: `৳${priceInfo.effectivePriceBdt.toLocaleString('en-US')}`,
          availabilityText: totalStock > 0 ? `In Stock (${totalStock} available)` : 'Out of Stock',
          links: defaultLinks,
        },
      };
    }
  }

  // 2. Category detail route: /categories/:slug
  const catMatch = /^\/categories\/([^/]+)$/i.exec(rawPath);
  if (catMatch) {
    const slug = decodeURIComponent(catMatch[1]).toLowerCase();
    const cat: CategoryRecord | undefined = state.categories.find(
      (c) => c.slug.toLowerCase() === slug && c.active
    );
    const canonicalPath = `/categories/${encodeURIComponent(cat?.slug || slug)}`;
    const canonicalUrl = `${origin}${canonicalPath}`;
    const name = cat?.name || slug.replace(/-/g, ' ');
    const title =
      (bangla ? cat?.seoTitleBn : cat?.seoTitle)?.trim() ||
      cat?.seoTitle?.trim() ||
      `${name} Skincare & Beauty | ${storeName}`;
    const description =
      (bangla ? cat?.seoDescriptionBn : cat?.seoDescription)?.trim() ||
      cat?.seoDescription?.trim() ||
      cat?.description ||
      `Explore authentic ${name} products at ${storeName} with fast delivery across Bangladesh.`;
    const breadcrumbs: SeoBreadcrumbItem[] = [
      { name: 'Home', url: origin },
      { name: 'Categories', url: `${origin}/categories` },
      { name, url: canonicalUrl },
    ];
    return {
      title,
      description,
      canonicalUrl,
      canonicalPath,
      robots,
      ogType: 'website',
      ogImage: cat?.imageUrl ? toAbsoluteAssetUrl(cat.imageUrl, origin) : defaultOgImage,
      ogSiteName: storeName,
      currency: 'BDT',
      breadcrumbs,
      jsonLd: [orgJsonLd, buildBreadcrumbJsonLd(breadcrumbs)],
      ssrSummary: {
        heading: name,
        subtitle: description,
        links: defaultLinks,
      },
    };
  }

  // 3. Brand detail route: /brands/:slug
  const brandMatch = /^\/brands\/([^/]+)$/i.exec(rawPath);
  if (brandMatch) {
    const slug = decodeURIComponent(brandMatch[1]).toLowerCase();
    const brand: BrandRecord | undefined = state.brands.find(
      (b) => b.slug.toLowerCase() === slug && b.active && !b.archived
    );
    const canonicalPath = `/brands/${encodeURIComponent(brand?.slug || slug)}`;
    const canonicalUrl = `${origin}${canonicalPath}`;
    const name = brand?.name || slug.replace(/-/g, ' ');
    const title =
      (bangla ? brand?.seoTitleBn : brand?.seoTitle)?.trim() ||
      brand?.seoTitle?.trim() ||
      `${name} Authentic Products in Bangladesh | ${storeName}`;
    const description =
      (bangla ? brand?.seoDescriptionBn : brand?.seoDescription)?.trim() ||
      brand?.seoDescription?.trim() ||
      brand?.description ||
      `Shop authentic ${name} cosmetics and skincare online in Bangladesh at ${storeName}.`;
    const breadcrumbs: SeoBreadcrumbItem[] = [
      { name: 'Home', url: origin },
      { name: 'Brands', url: `${origin}/brands` },
      { name, url: canonicalUrl },
    ];
    return {
      title,
      description,
      canonicalUrl,
      canonicalPath,
      robots,
      ogType: 'website',
      ogImage: brand?.bannerUrl
        ? toAbsoluteAssetUrl(brand.bannerUrl, origin)
        : brand?.logoUrl
        ? toAbsoluteAssetUrl(brand.logoUrl, origin)
        : defaultOgImage,
      ogSiteName: storeName,
      currency: 'BDT',
      breadcrumbs,
      jsonLd: [orgJsonLd, buildBreadcrumbJsonLd(breadcrumbs)],
      ssrSummary: {
        heading: name,
        subtitle: description,
        links: defaultLinks,
      },
    };
  }

  // 4. Skin type & skin concern routes
  const skinTypeMatch = /^\/skin-types\/([^/]+)$/i.exec(rawPath);
  if (skinTypeMatch) {
    const slug = decodeURIComponent(skinTypeMatch[1]).toLowerCase();
    const st: SkinTypeRecord | undefined = state.skinTypes.find(
      (s) => s.slug.toLowerCase() === slug && s.active
    );
    const canonicalPath = `/skin-types/${encodeURIComponent(st?.slug || slug)}`;
    const canonicalUrl = `${origin}${canonicalPath}`;
    const name = st?.name || slug.replace(/-/g, ' ');
    const breadcrumbs: SeoBreadcrumbItem[] = [
      { name: 'Home', url: origin },
      { name: 'Skin Types', url: `${origin}/skin-types` },
      { name, url: canonicalUrl },
    ];
    const description = st?.description || `Curated skincare essentials formulated for ${name}.`;
    return {
      title: `${name} Skincare | ${storeName}`,
      description,
      canonicalUrl,
      canonicalPath,
      robots,
      ogType: 'website',
      ogImage: st?.imageUrl ? toAbsoluteAssetUrl(st.imageUrl, origin) : defaultOgImage,
      ogSiteName: storeName,
      currency: 'BDT',
      breadcrumbs,
      jsonLd: [orgJsonLd, buildBreadcrumbJsonLd(breadcrumbs)],
      ssrSummary: { heading: name, subtitle: description, links: defaultLinks },
    };
  }

  const concernMatch = /^\/skin-concerns\/([^/]+)$/i.exec(rawPath);
  if (concernMatch) {
    const slug = decodeURIComponent(concernMatch[1]).toLowerCase();
    const sc: SkinConcernRecord | undefined = state.skinConcerns.find(
      (c) => c.slug.toLowerCase() === slug && c.active
    );
    const canonicalPath = `/skin-concerns/${encodeURIComponent(sc?.slug || slug)}`;
    const canonicalUrl = `${origin}${canonicalPath}`;
    const name = sc?.name || slug.replace(/-/g, ' ');
    const breadcrumbs: SeoBreadcrumbItem[] = [
      { name: 'Home', url: origin },
      { name: 'Skin Concerns', url: `${origin}/skin-concerns` },
      { name, url: canonicalUrl },
    ];
    const description = sc?.description || `Targeted treatments and serums for ${name}.`;
    return {
      title: `${name} Solutions | ${storeName}`,
      description,
      canonicalUrl,
      canonicalPath,
      robots,
      ogType: 'website',
      ogImage: sc?.imageUrl ? toAbsoluteAssetUrl(sc.imageUrl, origin) : defaultOgImage,
      ogSiteName: storeName,
      currency: 'BDT',
      breadcrumbs,
      jsonLd: [orgJsonLd, buildBreadcrumbJsonLd(breadcrumbs)],
      ssrSummary: { heading: name, subtitle: description, links: defaultLinks },
    };
  }

  // 5. CMS Static Pages & Collection Pages
  const staticRouteMap: Record<
    string,
    { key: StaticPageKey; fallbackTitle: string; fallbackDesc: string }
  > = {
    '/about': {
      key: 'about',
      fallbackTitle: 'About Us',
      fallbackDesc: `Learn how ${storeName} sources batch-verified Korean skincare and authentic global beauty across Bangladesh.`,
    },
    '/contact': {
      key: 'contact',
      fallbackTitle: 'Contact Us',
      fallbackDesc: `Get in touch with ${storeName} beauty advisors in Dhaka for order support and routine advice.`,
    },
    '/faq': {
      key: 'faq',
      fallbackTitle: 'Frequently Asked Questions',
      fallbackDesc: `Find answers on authenticity verification, Cash on Delivery, bKash, and delivery timelines at ${storeName}.`,
    },
    '/shipping': {
      key: 'shipping',
      fallbackTitle: 'Shipping Policy',
      fallbackDesc: `Same-day Dhaka dispatch and nationwide Bangladesh courier rates at ${storeName}.`,
    },
    '/returns': {
      key: 'returns',
      fallbackTitle: 'Return & Refund Policy',
      fallbackDesc: `Easy inspection and return policy for sealed beauty orders at ${storeName}.`,
    },
    '/privacy': {
      key: 'privacy',
      fallbackTitle: 'Privacy Policy',
      fallbackDesc: `How ${storeName} safeguards customer privacy, order data, and security.`,
    },
    '/terms': {
      key: 'terms',
      fallbackTitle: 'Terms & Conditions',
      fallbackDesc: `Customer terms of service for shopping authentic beauty at ${storeName}.`,
    },
  };

  if (staticRouteMap[lowerPath]) {
    const cfg = staticRouteMap[lowerPath];
    const resolved = resolveStaticPageSeo(
      cfg.key,
      settings,
      origin,
      lowerPath,
      cfg.fallbackTitle,
      cfg.fallbackDesc
    );
    return {
      title: resolved.title,
      description: resolved.description,
      canonicalUrl: `${origin}${lowerPath}`,
      canonicalPath: lowerPath,
      robots,
      ogType: 'website',
      ogImage: defaultOgImage,
      ogSiteName: storeName,
      currency: 'BDT',
      breadcrumbs: resolved.breadcrumbs,
      jsonLd: [orgJsonLd, buildBreadcrumbJsonLd(resolved.breadcrumbs)],
      ssrSummary: {
        heading: resolved.heading,
        subtitle: resolved.description,
        bodyText: resolved.bodyText,
        links: defaultLinks,
      },
    };
  }

  const namedPages: Record<string, { title: string; description: string; heading: string }> = {
    '/shop': {
      heading: 'Shop All Skincare & Cosmetics',
      title: `Shop Authentic Beauty & Skincare | ${storeName}`,
      description: `Browse our complete catalog of Korean skincare, serums, sunscreens, and lip tints with fast delivery in Bangladesh.`,
    },
    '/categories': {
      heading: 'Shop by Category',
      title: `Skincare & Cosmetic Categories | ${storeName}`,
      description: `Explore serums, cleansers, sunscreens, moisturizers, and lip care curated by category at ${storeName}.`,
    },
    '/brands': {
      heading: 'Featured International Brands',
      title: `Authentic Global Beauty Brands | ${storeName}`,
      description: `Shop COSRX, Anua, Beauty of Joseon, SKIN1004, The Ordinary, and more batch-verified brands in Bangladesh.`,
    },
    '/skin-types': {
      heading: 'Shop by Skin Type',
      title: `Skincare by Skin Type | ${storeName}`,
      description: `Find humid-climate formulas tailored for oily, dry, combination, acne-prone, and sensitive skin.`,
    },
    '/skin-concerns': {
      heading: 'Shop by Skin Concern',
      title: `Skincare by Concern | ${storeName}`,
      description: `Target hyperpigmentation, acne, dullness, dehydration, and barrier care with trusted actives.`,
    },
    '/combos': {
      heading: 'Curated Beauty Combo Offers',
      title: `Value Combo Sets & Bundles | ${storeName}`,
      description: `Save on curated Korean skincare and daily beauty routine bundles at ${storeName}.`,
    },
    '/new-arrivals': {
      heading: 'New Arrivals',
      title: `New Beauty Arrivals | ${storeName}`,
      description: `Discover newly restocked Korean skincare and trending global beauty essentials in Bangladesh.`,
    },
    '/best-sellers': {
      heading: 'Best Sellers',
      title: `Customer Best Sellers | ${storeName}`,
      description: `Explore the most-loved authentic serums, toners, sunscreens, and tints ordered across Bangladesh.`,
    },
    '/skin-guide': {
      heading: 'Climate-Smart Skincare Guide',
      title: `Bangladesh Skincare & Routine Guide | ${storeName}`,
      description: `Step-by-step skincare layering and UV protection guidance tailored for Bangladesh.`,
    },
    '/admin': {
      heading: 'Store Administration',
      title: `Admin Workspace | ${storeName}`,
      description: `${storeName} private administration workspace.`,
    },
    '/wishlist': {
      heading: 'Your Saved Wishlist',
      title: `Saved Wishlist | ${storeName}`,
      description: `Review your saved beauty favorites at ${storeName}.`,
    },
    '/track-order': {
      heading: 'Track Your Order',
      title: `Order Tracking | ${storeName}`,
      description: `Check live delivery status for your ${storeName} order.`,
    },
    '/search': {
      heading: 'Search Beauty Catalog',
      title: `Search Products | ${storeName}`,
      description: `Search skincare and beauty essentials at ${storeName}.`,
    },
  };

  const matchedNamed = namedPages[lowerPath];
  if (matchedNamed) {
    const canonicalUrl = `${origin}${lowerPath}`;
    const breadcrumbs: SeoBreadcrumbItem[] = [
      { name: 'Home', url: origin },
      { name: matchedNamed.heading, url: canonicalUrl },
    ];
    return {
      title: matchedNamed.title,
      description: matchedNamed.description,
      canonicalUrl,
      canonicalPath: lowerPath,
      robots,
      ogType: 'website',
      ogImage: defaultOgImage,
      ogSiteName: storeName,
      currency: 'BDT',
      breadcrumbs,
      jsonLd: [orgJsonLd, buildBreadcrumbJsonLd(breadcrumbs)],
      ssrSummary: {
        heading: matchedNamed.heading,
        subtitle: matchedNamed.description,
        links: defaultLinks,
      },
    };
  }

  // 6. Default Homepage
  const homeTitle = `${storeName} – ${settings.tagline || 'Authentic Global Beauty, Trusted Every Day'}`;
  const homeDesc =
    settings.heroSubtitle ||
    'Authentic Global Beauty, Trusted Every Day. Shop curated Korean skincare, international cosmetics, and gentle daily beauty essentials in Bangladesh.';
  return {
    title: homeTitle,
    description: homeDesc,
    canonicalUrl: origin,
    canonicalPath: '/',
    robots,
    ogType: 'website',
    ogImage: defaultOgImage,
    ogSiteName: storeName,
    currency: 'BDT',
    breadcrumbs: [{ name: 'Home', url: origin }],
    jsonLd: [orgJsonLd],
    ssrSummary: {
      heading: settings.heroHeadline || homeTitle,
      subtitle: homeDesc,
      links: defaultLinks,
    },
  };
}

export function buildSitemapXml(
  state: Pick<
    StoreSnapshot,
    'products' | 'categories' | 'brands' | 'skinTypes' | 'skinConcerns'
  >,
  origin: string
): string {
  const urls: Array<{ loc: string; lastmod?: string; changefreq: string; priority: string }> = [
    { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${origin}/shop`, changefreq: 'daily', priority: '0.9' },
    { loc: `${origin}/categories`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/brands`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/skin-types`, changefreq: 'weekly', priority: '0.7' },
    { loc: `${origin}/skin-concerns`, changefreq: 'weekly', priority: '0.7' },
    { loc: `${origin}/combos`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/new-arrivals`, changefreq: 'daily', priority: '0.8' },
    { loc: `${origin}/best-sellers`, changefreq: 'daily', priority: '0.8' },
    { loc: `${origin}/skin-guide`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${origin}/about`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${origin}/contact`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${origin}/faq`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${origin}/shipping`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${origin}/returns`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${origin}/privacy`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${origin}/terms`, changefreq: 'yearly', priority: '0.3' },
  ];

  for (const cat of state.categories) {
    if (!cat.active) continue;
    urls.push({
      loc: `${origin}/categories/${encodeURIComponent(cat.slug)}`,
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  for (const brand of state.brands) {
    if (!brand.active || brand.archived) continue;
    urls.push({
      loc: `${origin}/brands/${encodeURIComponent(brand.slug)}`,
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  for (const st of state.skinTypes) {
    if (!st.active) continue;
    urls.push({
      loc: `${origin}/skin-types/${encodeURIComponent(st.slug)}`,
      changefreq: 'weekly',
      priority: '0.6',
    });
  }

  for (const sc of state.skinConcerns) {
    if (!sc.active) continue;
    urls.push({
      loc: `${origin}/skin-concerns/${encodeURIComponent(sc.slug)}`,
      changefreq: 'weekly',
      priority: '0.6',
    });
  }

  for (const prod of state.products) {
    if (!isProductPubliclyVisible(prod)) continue;
    const lastmod = (prod.createdAt || '').slice(0, 10) || undefined;
    urls.push({
      loc: `${origin}/products/${encodeURIComponent(prod.slug)}`,
      lastmod,
      changefreq: 'daily',
      priority: '0.9',
    });
  }

  const itemsXml = urls
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>${
          entry.lastmod ? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>` : ''
        }\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${itemsXml}\n</urlset>\n`;
}

export function buildRobotsTxt(origin: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /cart',
    'Disallow: /checkout',
    'Disallow: /account',
    'Disallow: /wishlist',
    'Disallow: /track-order',
    'Disallow: /search',
    'Disallow: /api/',
    'Disallow: /*?*',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function injectSeoIntoHtmlTemplate(templateHtml: string, seo: PageSeoPayload): string {
  const safeTitle = escapeHtml(seo.title);
  const safeDesc = escapeHtml(seo.description);
  const safeCanonical = escapeHtml(seo.canonicalUrl);
  const safeImage = escapeHtml(seo.ogImage);
  const safeSiteName = escapeHtml(seo.ogSiteName);
  const safeJsonLd = seo.jsonLd
    .map(
      (schema) =>
        `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`
    )
    .join('\n    ');

  const headTags = [
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDesc}" />`,
    `<meta name="robots" content="${seo.robots}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta property="og:type" content="${seo.ogType}" />`,
    `<meta property="og:site_name" content="${safeSiteName}" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    `<meta property="og:image" content="${safeImage}" />`,
    ...(seo.ogType === 'product' && typeof seo.priceBdt === 'number'
      ? [
          `<meta property="product:price:amount" content="${seo.priceBdt}" />`,
          `<meta property="product:price:currency" content="BDT" />`,
        ]
      : []),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImage}" />`,
    safeJsonLd,
  ].join('\n    ');

  let html = templateHtml;
  // Remove existing static SEO block markers or standard meta/title/ld+json tags we replace
  html = html.replace(/<title>[\s\S]*?<\/title>/i, '');
  html = html.replace(/<meta[^>]+name=["']description["'][^>]*>/gi, '');
  html = html.replace(/<meta[^>]+name=["']robots["'][^>]*>/gi, '');
  html = html.replace(/<link[^>]+rel=["']canonical["'][^>]*>/gi, '');
  html = html.replace(/<meta[^>]+property=["']og:[^"']+["'][^>]*>/gi, '');
  html = html.replace(/<meta[^>]+property=["']product:[^"']+["'][^>]*>/gi, '');
  html = html.replace(/<meta[^>]+name=["']twitter:[^"']+["'][^>]*>/gi, '');
  html = html.replace(/<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');

  html = html.replace('</head>', `    ${headTags}\n  </head>`);

  // Semantic SSR content inside #root for search crawlers (cleanly replaced by React createRoot on client mount)
  if (seo.robots === 'index, follow') {
    const breadcrumbHtml =
      seo.breadcrumbs.length > 1
        ? `<nav aria-label="Breadcrumb">${seo.breadcrumbs
            .map((b) => `<a href="${escapeHtml(b.url)}">${escapeHtml(b.name)}</a>`)
            .join(' &rsaquo; ')}</nav>`
        : '';
    const linksHtml = seo.ssrSummary.links
      .map((l) => `<a href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a>`)
      .join(' · ');
    const ssrHtml = `<main id="ssr-seo-shell">${breadcrumbHtml}<h1>${escapeHtml(
      seo.ssrSummary.heading
    )}</h1><p>${escapeHtml(seo.ssrSummary.subtitle)}</p>${
      seo.ssrSummary.priceText
        ? `<p><strong>${escapeHtml(seo.ssrSummary.priceText)}</strong> — ${escapeHtml(
            seo.ssrSummary.availabilityText || ''
          )}</p>`
        : ''
    }${
      seo.ssrSummary.bodyText
        ? `<p>${escapeHtml(seo.ssrSummary.bodyText)}</p>`
        : ''
    }<nav aria-label="Store links">${linksHtml}</nav></main>`;
    html = html.replace('<div id="root"></div>', `<div id="root">${ssrHtml}</div>`);
  }

  return html;
}

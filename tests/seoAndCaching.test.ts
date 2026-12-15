import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../src/server/app.ts';
import { MemoryStoreRepository } from '../src/server/repositories/storeRepository.ts';

interface RunningServer {
  baseUrl: string;
  repo: MemoryStoreRepository;
  close: () => Promise<void>;
}

async function startSeoTestServer(): Promise<RunningServer> {
  const repo = new MemoryStoreRepository();
  const app = createApiApp(repo, { enableStandaloneSsr: true });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    repo,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe('Juniha Care SEO, SSR, Caching & Crawl Control', () => {
  const cleanups: (() => Promise<void>)[] = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it('serves dynamic robots.txt blocking admin, cart, account, search, and filtered query URLs', async () => {
    const srv = await startSeoTestServer();
    cleanups.push(srv.close);

    const res = await fetch(`${srv.baseUrl}/robots.txt`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    const body = await res.text();
    expect(body).toContain('Disallow: /admin');
    expect(body).toContain('Disallow: /cart');
    expect(body).toContain('Disallow: /checkout');
    expect(body).toContain('Disallow: /account');
    expect(body).toContain('Disallow: /wishlist');
    expect(body).toContain('Disallow: /search');
    expect(body).toContain('Disallow: /*?*');
    expect(body).toContain('/sitemap.xml');
  });

  it('serves dynamic sitemap.xml reflecting live catalog products and invalidates on catalog updates', async () => {
    const srv = await startSeoTestServer();
    cleanups.push(srv.close);

    const res1 = await fetch(`${srv.baseUrl}/sitemap.xml`);
    expect(res1.status).toBe(200);
    expect(res1.headers.get('content-type')).toContain('application/xml');
    const etag1 = res1.headers.get('etag');
    expect(etag1).toBeTruthy();

    const xml1 = await res1.text();
    expect(xml1).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml1).toContain('/products/');
    expect(xml1).toContain('/categories/');
    expect(xml1).toContain('/brands/');
    expect(xml1).not.toContain('/admin');
    expect(xml1).not.toContain('/cart');

    // Conditional 304 when unchanged
    const res304 = await fetch(`${srv.baseUrl}/sitemap.xml`, {
      headers: { 'if-none-match': etag1! },
    });
    expect(res304.status).toBe(304);

    // Simulate admin updating a product slug or adding a draft product
    const state = srv.repo.read();
    const firstProd = state.products[0]!;
    srv.repo.write({
      ...state,
      products: [
        {
          ...firstProd,
          id: 'prod-draft-hidden',
          name: 'Hidden Draft Essence',
          slug: 'hidden-draft-essence',
          status: 'draft',
          active: false,
        },
        ...state.products.map((p, idx) =>
          idx === 0 ? { ...p, slug: 'updated-signature-serum-slug' } : p
        ),
      ],
    });

    const res2 = await fetch(`${srv.baseUrl}/sitemap.xml`, {
      headers: { 'if-none-match': etag1! },
    });
    expect(res2.status).toBe(200);
    const etag2 = res2.headers.get('etag');
    expect(etag2).not.toBe(etag1);

    const xml2 = await res2.text();
    expect(xml2).toContain('/products/updated-signature-serum-slug');
    expect(xml2).not.toContain('hidden-draft-essence');
  });

  it('caches /api/v1/catalog with versioned ETags and never serves stale stock or checkout prices', async () => {
    const srv = await startSeoTestServer();
    cleanups.push(srv.close);

    const cat1 = await fetch(`${srv.baseUrl}/api/v1/catalog`);
    expect(cat1.status).toBe(200);
    const etag1 = cat1.headers.get('etag');
    expect(etag1).toBeTruthy();
    expect(cat1.headers.get('cache-control')).toContain('must-revalidate');

    const cat304 = await fetch(`${srv.baseUrl}/api/v1/catalog`, {
      headers: { 'if-none-match': etag1! },
    });
    expect(cat304.status).toBe(304);

    // Cart validation & orders must enforce no-store so stock/checkout prices are never stale-cached
    const state = srv.repo.read();
    const sampleProd = state.products[0]!;
    const sampleVar = sampleProd.variants[0]!;

    const cartValRes = await fetch(`${srv.baseUrl}/api/v1/cart/validate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: sampleProd.id, variantId: sampleVar.id, quantity: 1 }],
      }),
    });
    expect(cartValRes.status).toBe(200);
    expect(cartValRes.headers.get('cache-control')).toContain('no-store');

    // Place an order -> deducts stock -> MUST immediately invalidate catalog ETag
    const orderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: sampleProd.id, variantId: sampleVar.id, quantity: 1 }],
        customer: {
          fullName: 'Nadia Rahman',
          phone: '01711223344',
          deliveryZone: 'Inside Dhaka',
          district: 'Dhaka',
          areaOrUpazila: 'Banani',
          streetAddress: 'House 12, Road 6',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    });
    expect(orderRes.status).toBe(201);
    expect(orderRes.headers.get('cache-control')).toContain('no-store');

    const catAfterOrder = await fetch(`${srv.baseUrl}/api/v1/catalog`, {
      headers: { 'if-none-match': etag1! },
    });
    expect(catAfterOrder.status).toBe(200);
    expect(catAfterOrder.headers.get('etag')).not.toBe(etag1);
    const updatedBody = (await catAfterOrder.json()) as {
      products: Array<{ id: string; variants: Array<{ id: string; stock: number }> }>;
    };
    const updatedProd = updatedBody.products.find((p) => p.id === sampleProd.id)!;
    const updatedVar = updatedProd.variants.find((v) => v.id === sampleVar.id)!;
    expect(updatedVar.stock).toBe(sampleVar.stock - 1);
  });

  it('server-renders SEO metadata, Open Graph, canonical, and JSON-LD for product pages and marks private/filtered pages noindex', async () => {
    const srv = await startSeoTestServer();
    cleanups.push(srv.close);

    // Customize SEO fields on the first product and static about page
    const state = srv.repo.read();
    const prod = state.products[0]!;
    srv.repo.write({
      ...state,
      products: state.products.map((p) =>
        p.id === prod.id
          ? {
              ...p,
              seoTitle: 'Custom Product SEO Title | Juniha Care',
              seoDescription: 'Custom editable product meta description for Bangladesh skincare buyers.',
            }
          : p
      ),
    });

    // 1. SSR Product Page (/products/:slug)
    const prodHtmlRes = await fetch(`${srv.baseUrl}/products/${encodeURIComponent(prod.slug)}`);
    expect(prodHtmlRes.status).toBe(200);
    const prodHtml = await prodHtmlRes.text();
    expect(prodHtml).toContain('<title>Custom Product SEO Title | Juniha Care</title>');
    expect(prodHtml).toContain(
      '<meta name="description" content="Custom editable product meta description for Bangladesh skincare buyers." />'
    );
    expect(prodHtml).toContain('<meta name="robots" content="index, follow" />');
    expect(prodHtml).toContain('<meta property="og:type" content="product" />');
    expect(prodHtml).toContain(`/products/${encodeURIComponent(prod.slug)}" />`);
    expect(prodHtml).toContain('"@type":"Product"');
    expect(prodHtml).toContain('"@type":"BreadcrumbList"');
    expect(prodHtml).toContain('["Organization","Store"]');

    // 2. Private pages & filtered catalog URLs must not be indexed
    for (const noindexPath of ['/admin', '/cart', '/account', '/wishlist', '/shop?brand=COSRX&sort=price-asc']) {
      const res = await fetch(`${srv.baseUrl}${noindexPath}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(res.headers.get('cache-control')).toContain('no-store');
      const html = await res.text();
      expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
    }
  });
});

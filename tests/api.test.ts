import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../src/server/app.ts';
import { MemoryStoreRepository } from '../src/server/repositories/storeRepository.ts';
import {
  computeHmacSha256Hex,
  computeSslCommerzVerifySign,
} from '../src/server/services/paymentService.ts';

interface RunningServer {
  baseUrl: string;
  close: () => Promise<void>;
}

async function startTestServer(): Promise<RunningServer> {
  const repo = new MemoryStoreRepository();
  const app = createApiApp(repo);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe('Juniha Care /api/v1 Modular Monolith REST API', () => {
  const cleanups: (() => Promise<void>)[] = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it('serves health check and public catalog without exposing secrets or private orders', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const healthRes = await fetch(`${srv.baseUrl}/api/v1/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { ok: boolean; apiVersion: string };
    expect(health.ok).toBe(true);
    expect(health.apiVersion).toBe('v1');

    const catRes = await fetch(`${srv.baseUrl}/api/v1/catalog`);
    expect(catRes.status).toBe(200);
    const catalog = (await catRes.json()) as Record<string, unknown>;
    expect(Array.isArray(catalog.products)).toBe(true);
    expect(catalog.orders).toBeUndefined();
    expect(catalog.customers).toBeUndefined();
    const settings = catalog.settings as Record<string, unknown>;
    expect(settings.adminPasscode).toBeUndefined();
    expect(settings.adminPasswordHash).toBeUndefined();
  });

  it('validates checkout payloads with Zod and supports order creation + live tracking', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // Invalid phone number should return 400
    const badRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
        customer: {
          fullName: 'A',
          phone: '12345',
          deliveryZone: 'Inside Dhaka',
          areaOrDistrict: 'D',
          streetAddress: 'abc',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    });
    expect(badRes.status).toBe(400);

    // Valid guest COD order -> 201
    const goodRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
        customer: {
          fullName: 'Raisa Rahman',
          phone: '01798765432',
          deliveryZone: 'Inside Dhaka',
          areaOrDistrict: 'Banani',
          streetAddress: 'House 20, Road 11, Banani',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    });
    expect(goodRes.status).toBe(201);
    const created = (await goodRes.json()) as { order: { id: string; totalBdt: number } };
    expect(created.order.id).toMatch(/^JC-\d+/);
    expect(created.order.totalBdt).toBe(1820);

    // Track created order
    const trackRes = await fetch(`${srv.baseUrl}/api/v1/orders/track/${created.order.id}`);
    expect(trackRes.status).toBe(200);

    const missingRes = await fetch(`${srv.baseUrl}/api/v1/orders/track/JC-999999`);
    expect(missingRes.status).toBe(404);
  });

  it('enforces first-run admin bootstrap, Bearer token auth, and protected admin routes', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // Unauthenticated access to protected store endpoint returns 401
    const unauth = await fetch(`${srv.baseUrl}/api/v1/admin/store`);
    expect(unauth.status).toBe(401);

    // Initially unconfigured when ADMIN_PASSCODE env is not set
    const statusBefore = (await (await fetch(`${srv.baseUrl}/api/v1/admin/status`)).json()) as {
      configured: boolean;
    };
    expect(statusBefore.configured).toBe(false);

    // Bootstrap first-run owner passcode
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const bootJson = (await bootRes.json()) as { token: string };
    expect(bootJson.token.length).toBeGreaterThan(20);

    // Second bootstrap attempt is blocked (409)
    const secondBoot = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'AnotherPass123' }),
    });
    expect(secondBoot.status).toBe(409);

    // Wrong passcode -> 401
    const badLogin = await fetch(`${srv.baseUrl}/api/v1/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'wrongpass' }),
    });
    expect(badLogin.status).toBe(401);

    // Correct passcode -> 200 and grants access to /admin/store & /admin/reports
    const goodLogin = await fetch(`${srv.baseUrl}/api/v1/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
    });
    expect(goodLogin.status).toBe(200);
    const { token } = (await goodLogin.json()) as { token: string };

    const adminStoreRes = await fetch(`${srv.baseUrl}/api/v1/admin/store`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(adminStoreRes.status).toBe(200);
    const store = (await adminStoreRes.json()) as { orders: unknown[]; settings: Record<string, unknown> };
    expect(store.orders.length).toBeGreaterThanOrEqual(3);
    expect(store.settings.adminPasscode).toBeUndefined();

    const presignRes = await fetch(`${srv.baseUrl}/api/v1/admin/media/presign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fileName: 'rose_serum.jpg',
        contentType: 'image/jpeg',
        sizeBytes: 245000,
      }),
    });
    expect(presignRes.status).toBe(200);
    const presignJson = (await presignRes.json()) as {
      provider: string;
      objectKey: string;
      publicUrl: string;
      uploadInstructions: string;
    };
    expect(typeof presignJson.publicUrl).toBe('string');
    expect(typeof presignJson.uploadInstructions).toBe('string');

    // Update Main Navigation + Wishlist toggle via /api/v1/admin/settings
    const nextSettings = {
      ...store.settings,
      wishlistEnabled: false,
      navigationItems: [
        {
          id: 'nav-home',
          target: 'home',
          label: 'Home',
          labelBn: 'হোম',
          enabled: true,
          pinnedInTopBar: true,
          sortOrder: 1,
        },
        {
          id: 'nav-shop',
          target: 'shop',
          label: 'Shop Collection',
          labelBn: 'কালেকশন',
          enabled: true,
          pinnedInTopBar: true,
          sortOrder: 2,
        },
      ],
    };
    const settingsRes = await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(nextSettings),
    });
    expect(settingsRes.status).toBe(200);

    const updatedCatalogRes = await fetch(`${srv.baseUrl}/api/v1/catalog`);
    const updatedCatalog = (await updatedCatalogRes.json()) as {
      settings: {
        wishlistEnabled: boolean;
        navigationItems: { id: string; label: string }[];
      };
    };
    expect(updatedCatalog.settings.wishlistEnabled).toBe(false);
    expect(updatedCatalog.settings.navigationItems).toHaveLength(2);
    expect(updatedCatalog.settings.navigationItems[1]?.label).toBe('Shop Collection');
  });

  it('validates and logs public contact inquiries via /api/v1/contact', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const badInquiry = await fetch(`${srv.baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'A',
        phoneOrEmail: 'x',
        topic: 'General',
        message: 'short',
      }),
    });
    expect(badInquiry.status).toBe(400);

    const goodInquiry = await fetch(`${srv.baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Nusrat Jahan',
        phoneOrEmail: '01712345678',
        topic: 'Batch Verification',
        message: 'Could you verify the batch code for my COSRX snail mucin bottle?',
      }),
    });
    expect(goodInquiry.status).toBe(201);
    const json = (await goodInquiry.json()) as { ok: boolean; referenceId: string };
    expect(json.ok).toBe(true);
    expect(json.referenceId).toMatch(/^INQ-/);
  });

  it('supports nested categories, cycle prevention, product assignment, and safe removal', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // 1. Seeded public catalog exposes all 15 hierarchical categories
    const initialCatalogRes = await fetch(`${srv.baseUrl}/api/v1/catalog`);
    expect(initialCatalogRes.status).toBe(200);
    const initialCatalog = (await initialCatalogRes.json()) as {
      categories: { id: string; slug: string; name: string; parentId?: string | null; active: boolean }[];
      products: { id: string; categoryId?: string; categoryIds?: string[] }[];
    };
    expect(initialCatalog.categories).toHaveLength(15);
    const skincareCat = initialCatalog.categories.find((c) => c.slug === 'skincare');
    const serumCat = initialCatalog.categories.find((c) => c.slug === 'serum');
    expect(skincareCat?.parentId ?? null).toBeNull();
    expect(serumCat?.parentId).toBe(skincareCat?.id);

    // Authenticate as admin
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token } = (await bootRes.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // 2. Create deeply nested 3rd-level subcategory + verify bilingual fields & slug
    const createSubRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Vitamin C Serum',
        nameBn: 'ভিটামিন সি সিরাম',
        slug: 'vitamin-c-serum',
        description: 'Stabilized L-ascorbic brightening serums.',
        parentId: serumCat?.id,
        sortOrder: 1,
        active: true,
      }),
    });
    expect(createSubRes.status).toBe(200);
    const createdSub = (await createSubRes.json()) as {
      category: { id: string; slug: string; parentId: string | null };
    };
    expect(createdSub.category.slug).toBe('vitamin-c-serum');
    expect(createdSub.category.parentId).toBe(serumCat?.id);

    // 3. Duplicate slug rejected (400)
    const dupSlugRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Another Serum',
        nameBn: 'আরেকটি সিরাম',
        slug: 'vitamin-c-serum',
        sortOrder: 2,
        active: true,
      }),
    });
    expect(dupSlugRes.status).toBe(400);

    // 4. Circular parent-child relationships blocked (self and descendant)
    const selfParentRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        id: serumCat?.id,
        name: 'Serum',
        nameBn: 'সিরাম',
        slug: 'serum',
        parentId: serumCat?.id,
        sortOrder: 3,
        active: true,
      }),
    });
    expect(selfParentRes.status).toBe(400);

    const cycleParentRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        id: skincareCat?.id,
        name: 'Skincare',
        nameBn: 'স্কিনকেয়ার',
        slug: 'skincare',
        parentId: createdSub.category.id,
        sortOrder: 1,
        active: true,
      }),
    });
    expect(cycleParentRes.status).toBe(400);

    // 5. Assign and remove products in the new subcategory
    const targetProductId = initialCatalog.products[0]?.id;
    expect(targetProductId).toBeDefined();
    const assignRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories/${createdSub.category.id}/products`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ productIds: [targetProductId] }),
    });
    expect(assignRes.status).toBe(200);
    const assignJson = (await assignRes.json()) as {
      products: { id: string; categoryIds?: string[] }[];
    };
    const updatedTargetProd = assignJson.products.find((p) => p.id === targetProductId);
    expect(updatedTargetProd?.categoryIds).toContain(createdSub.category.id);

    // 6. Permanent DELETE is blocked (409 Conflict) while referenced by a product
    const blockedDeleteRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories/${createdSub.category.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(blockedDeleteRes.status).toBe(409);
    const blockedJson = (await blockedDeleteRes.json()) as {
      ok: boolean;
      references: { productCount: number; totalCount: number };
    };
    expect(blockedJson.ok).toBe(false);
    expect(blockedJson.references.productCount).toBe(1);

    // 7. Deleting a category referenced by historical seeded orders is also blocked (409 Conflict)
    const orderReferencedDelete = await fetch(`${srv.baseUrl}/api/v1/admin/categories/cat-serum`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(orderReferencedDelete.status).toBe(409);

    // Deactivating hides it from public catalog while preserving admin records
    const deactivateRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories/cat-serum/resolve`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ mode: 'deactivate' }),
    });
    expect(deactivateRes.status).toBe(200);
    const publicAfterDeactivate = (await (await fetch(`${srv.baseUrl}/api/v1/catalog`)).json()) as {
      categories: { id: string }[];
    };
    expect(publicAfterDeactivate.categories.some((c) => c.id === 'cat-serum')).toBe(false);

    // Reassigning vitamin-c-serum (contains historically ordered product) moves product refs & safely preserves deactivated record
    const reassignRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories/${createdSub.category.id}/resolve`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ mode: 'reassign', targetCategoryId: 'cat-cleanser' }),
    });
    expect(reassignRes.status).toBe(200);
    const reassignJson = (await reassignRes.json()) as {
      resolvedAction: string;
      categories: { id: string; active: boolean }[];
      products: { id: string; categoryIds?: string[] }[];
    };
    expect(reassignJson.resolvedAction).toBe('reassigned-and-deactivated');
    expect(reassignJson.categories.find((c) => c.id === createdSub.category.id)?.active).toBe(false);
    expect(
      reassignJson.products.find((p) => p.id === targetProductId)?.categoryIds
    ).toContain('cat-cleanser');

    // Creating a subcategory with a child subcategory (no orders) -> reassign moves child & deletes cleanly
    const parentTempRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'K-Beauty Tools',
        nameBn: 'বিউটি টুলস',
        slug: 'k-beauty-tools',
        sortOrder: 50,
        active: true,
      }),
    });
    expect(parentTempRes.status).toBe(200);
    const parentTemp = (await parentTempRes.json()) as { category: { id: string } };

    const childTempRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Jade Rollers',
        nameBn: 'জেড রোলার',
        slug: 'jade-rollers',
        parentId: parentTemp.category.id,
        sortOrder: 1,
        active: true,
      }),
    });
    expect(childTempRes.status).toBe(200);
    const childTemp = (await childTempRes.json()) as { category: { id: string } };

    // Blocked DELETE while parentTemp has child subcategory
    const blockedParentDel = await fetch(`${srv.baseUrl}/api/v1/admin/categories/${parentTemp.category.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(blockedParentDel.status).toBe(409);

    // Reassign parentTemp -> moves childTemp under cat-beauty-tools & deletes parentTemp permanently
    const reassignParentRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories/${parentTemp.category.id}/resolve`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ mode: 'reassign', targetCategoryId: 'cat-beauty-tools' }),
    });
    expect(reassignParentRes.status).toBe(200);
    const reassignParentJson = (await reassignParentRes.json()) as {
      resolvedAction: string;
      categories: { id: string; parentId?: string | null }[];
    };
    expect(reassignParentJson.resolvedAction).toBe('reassigned-and-deleted');
    expect(reassignParentJson.categories.some((c) => c.id === parentTemp.category.id)).toBe(false);
    expect(
      reassignParentJson.categories.find((c) => c.id === childTemp.category.id)?.parentId
    ).toBe('cat-beauty-tools');

    // Unreferenced empty category can be permanently deleted directly
    const emptyCreateRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Temporary Promo',
        nameBn: 'সাময়িক প্রোমো',
        slug: 'temporary-promo',
        sortOrder: 99,
        active: true,
      }),
    });
    expect(emptyCreateRes.status).toBe(200);
    const emptyCreated = (await emptyCreateRes.json()) as { category: { id: string } };
    const cleanDeleteRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories/${emptyCreated.category.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(cleanDeleteRes.status).toBe(200);
  });

  it('supports seeded international brands, bilingual CRUD, logo/banner validation, product assignments, and safe archive/delete', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // 1. Public catalog serves all 29 active seeded brands including the 26 core brands
    const initialCatalogRes = await fetch(`${srv.baseUrl}/api/v1/catalog`);
    expect(initialCatalogRes.status).toBe(200);
    const initialCatalog = (await initialCatalogRes.json()) as {
      brands: {
        id: string;
        slug: string;
        name: string;
        nameBn?: string;
        sortOrder: number;
        active: boolean;
        archived?: boolean;
      }[];
      products: { id: string; brand: string; brandId?: string }[];
    };
    expect(initialCatalog.brands).toHaveLength(29);
    const expected26 = [
      'COSRX',
      'Anua',
      'Beauty of Joseon',
      'SKIN1004',
      'Medicube',
      'Some By Mi',
      'Round Lab',
      'Torriden',
      'Isntree',
      'Dr. Althea',
      'Biodance',
      'Innisfree',
      'Laneige',
      'Etude',
      'Purito',
      'CeraVe',
      'Cetaphil',
      'La Roche-Posay',
      'The Ordinary',
      'Neutrogena',
      'Garnier',
      'NIVEA',
      'Dove',
      'Vaseline',
      "L'Oréal Paris",
      'Maybelline',
    ];
    for (const brandName of expected26) {
      expect(initialCatalog.brands.some((b) => b.name === brandName)).toBe(true);
    }
    const loreal = initialCatalog.brands.find((b) => b.name === "L'Oréal Paris");
    expect(loreal?.slug).toBe('loreal-paris');

    // Authenticate as admin
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token } = (await bootRes.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // 2. Presign upload supports folder='brands'
    const presignBrandRes = await fetch(`${srv.baseUrl}/api/v1/admin/media/presign`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        fileName: 'klairs_logo.png',
        contentType: 'image/png',
        sizeBytes: 32000,
        folder: 'brands',
      }),
    });
    expect(presignBrandRes.status).toBe(200);
    const presignBrandJson = (await presignBrandRes.json()) as { objectKey: string };
    expect(presignBrandJson.objectKey).toContain('brands/');

    // 3. Reject unsafe javascript: URL for brand websiteUrl
    const unsafeWebsiteRes = await fetch(`${srv.baseUrl}/api/v1/admin/brands`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Unsafe Brand',
        origin: 'South Korea',
        description: 'Should fail validation',
        logoMark: 'UB',
        websiteUrl: 'javascript:alert(1)',
        active: true,
      }),
    });
    expect(unsafeWebsiteRes.status).toBe(400);

    // 4. Create new brand with English + Bangla fields, logo data URI, banner, SEO meta, and sortOrder
    const createBrandRes = await fetch(`${srv.baseUrl}/api/v1/admin/brands`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Dear, Klairs',
        nameBn: 'ডিয়ার ক্লেয়ারস',
        slug: 'dear-klairs',
        origin: 'South Korea',
        description: 'Cruelty-free gentle hydrating skincare crafted for sensitive complexions.',
        descriptionBn: 'সংবেদনশীল ত্বকের জন্য কোমল ও হাইড্রেটিং কোরিয়ান স্কিনকেয়ার।',
        logoMark: 'DK',
        logoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
        bannerUrl: 'https://cdn.example.com/klairs-banner.jpg',
        websiteUrl: 'https://www.klairscosmetics.com',
        bannerTone: '#F8DDE9',
        sortOrder: 30,
        active: true,
        seoTitle: 'Dear, Klairs Skincare in Bangladesh | JUNIHA CARE',
        seoDescription: 'Shop 100% authentic Dear, Klairs toners & serums at JUNIHA CARE.',
      }),
    });
    expect(createBrandRes.status).toBe(200);
    const createdBrandJson = (await createBrandRes.json()) as {
      brand: { id: string; slug: string; nameBn?: string; seoTitle?: string };
    };
    expect(createdBrandJson.brand.slug).toBe('dear-klairs');
    expect(createdBrandJson.brand.nameBn).toBe('ডিয়ার ক্লেয়ারস');
    expect(createdBrandJson.brand.seoTitle).toContain('Dear, Klairs');

    // Duplicate slug rejected (400)
    const dupBrandRes = await fetch(`${srv.baseUrl}/api/v1/admin/brands`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Klairs Clone',
        slug: 'dear-klairs',
        origin: 'South Korea',
        description: 'Duplicate slug test',
        logoMark: 'KC',
        active: true,
      }),
    });
    expect(dupBrandRes.status).toBe(400);

    // 5. Assign products to Dear, Klairs and test rename propagation
    const sampleProductId = initialCatalog.products[1]?.id;
    expect(sampleProductId).toBeDefined();
    const assignBrandRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/brands/${createdBrandJson.brand.id}/products`,
      {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ productIds: [sampleProductId] }),
      }
    );
    expect(assignBrandRes.status).toBe(200);
    const assignBrandJson = (await assignBrandRes.json()) as {
      products: { id: string; brand: string; brandId?: string }[];
    };
    const reassignedProd = assignBrandJson.products.find((p) => p.id === sampleProductId);
    expect(reassignedProd?.brand).toBe('Dear, Klairs');
    expect(reassignedProd?.brandId).toBe(createdBrandJson.brand.id);

    // Rename Dear, Klairs -> Klairs Studio and verify linked product updates
    const renameRes = await fetch(`${srv.baseUrl}/api/v1/admin/brands`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        id: createdBrandJson.brand.id,
        name: 'Klairs Studio',
        slug: 'dear-klairs',
        origin: 'South Korea',
        description: 'Updated brand description',
        logoMark: 'KS',
        sortOrder: 30,
        active: true,
      }),
    });
    expect(renameRes.status).toBe(200);
    const renameJson = (await renameRes.json()) as {
      products: { id: string; brand: string; brandId?: string }[];
    };
    expect(renameJson.products.find((p) => p.id === sampleProductId)?.brand).toBe('Klairs Studio');

    // 6. Safe removal & archive workflows
    // Deleting brand referenced by product -> 409 Conflict
    const blockedBrandDelete = await fetch(
      `${srv.baseUrl}/api/v1/admin/brands/${createdBrandJson.brand.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    expect(blockedBrandDelete.status).toBe(409);

    // Deleting COSRX (referenced by seeded historical order & products) -> 409 Conflict
    const cosrxBlockedDelete = await fetch(`${srv.baseUrl}/api/v1/admin/brands/br-cosrx`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(cosrxBlockedDelete.status).toBe(409);

    // Archive & unarchive br-roundlab
    const archiveRes = await fetch(`${srv.baseUrl}/api/v1/admin/brands/br-roundlab/resolve`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ mode: 'archive' }),
    });
    expect(archiveRes.status).toBe(200);
    const catalogArchived = (await (await fetch(`${srv.baseUrl}/api/v1/catalog`)).json()) as {
      brands: { id: string }[];
    };
    expect(catalogArchived.brands.some((b) => b.id === 'br-roundlab')).toBe(false);

    const unarchiveRes = await fetch(`${srv.baseUrl}/api/v1/admin/brands/br-roundlab/resolve`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ mode: 'unarchive' }),
    });
    expect(unarchiveRes.status).toBe(200);
    const catalogRestored = (await (await fetch(`${srv.baseUrl}/api/v1/catalog`)).json()) as {
      brands: { id: string }[];
    };
    expect(catalogRestored.brands.some((b) => b.id === 'br-roundlab')).toBe(true);

    // Reassign Klairs Studio products to br-anua -> since sampleProductId wasn't in historical orders or check resolvedAction
    const resolveReassignBrand = await fetch(
      `${srv.baseUrl}/api/v1/admin/brands/${createdBrandJson.brand.id}/resolve`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ mode: 'reassign', targetBrandId: 'br-anua' }),
      }
    );
    expect(resolveReassignBrand.status).toBe(200);
    const resolveReassignJson = (await resolveReassignBrand.json()) as {
      resolvedAction: string;
      brands: { id: string }[];
      products: { id: string; brandId?: string; brand: string }[];
    };
    expect(resolveReassignJson.resolvedAction).toBe('reassigned-and-deleted');
    expect(resolveReassignJson.brands.some((b) => b.id === createdBrandJson.brand.id)).toBe(false);
    expect(resolveReassignJson.products.find((p) => p.id === sampleProductId)?.brandId).toBe(
      'br-anua'
    );

    // Create an unreferenced brand and permanently delete it directly (200)
    const tempBrandRes = await fetch(`${srv.baseUrl}/api/v1/admin/brands`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Temp Pop-up Brand',
        slug: 'temp-pop-up-brand',
        origin: 'Japan',
        description: 'Temporary test brand',
        logoMark: 'TP',
        active: true,
      }),
    });
    expect(tempBrandRes.status).toBe(200);
    const tempBrand = (await tempBrandRes.json()) as { brand: { id: string } };

    const deleteTempBrand = await fetch(`${srv.baseUrl}/api/v1/admin/brands/${tempBrand.brand.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(deleteTempBrand.status).toBe(200);
  });

  it('supports seeded skin types (6) & skin concerns (12), bilingual CRUD, multi-select product links, and deactivation', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // 1. Public catalog serves all 6 skin types & all 12 skin concerns in display order
    const catRes = await fetch(`${srv.baseUrl}/api/v1/catalog`);
    expect(catRes.status).toBe(200);
    const catalog = (await catRes.json()) as {
      skinTypes: { id: string; slug: string; name: string; sortOrder: number }[];
      skinConcerns: { id: string; slug: string; name: string; sortOrder: number }[];
      products: { id: string; skinTypes: string[]; skinTypeIds?: string[]; concerns: string[]; concernIds?: string[] }[];
    };

    expect(catalog.skinTypes).toHaveLength(6);
    expect(catalog.skinTypes.map((st) => st.name)).toEqual([
      'Oily Skin',
      'Dry Skin',
      'Combination Skin',
      'Sensitive Skin',
      'Normal Skin',
      'Acne-Prone Skin',
    ]);

    expect(catalog.skinConcerns).toHaveLength(12);
    expect(catalog.skinConcerns.map((sc) => sc.name)).toEqual([
      'Acne & Breakouts',
      'Dark Spots',
      'Hyperpigmentation',
      'Uneven Skin Tone',
      'Dryness',
      'Dehydrated Skin',
      'Dull Skin',
      'Fine Lines & Wrinkles',
      'Enlarged Pores',
      'Redness',
      'Skin Barrier Care',
      'Excess Oil',
    ]);

    // Authenticate admin
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token } = (await bootRes.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // 2. Presign folders support skin-types and skin-concerns
    const presignType = await fetch(`${srv.baseUrl}/api/v1/admin/media/presign`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        fileName: 'mature_skin.jpg',
        contentType: 'image/jpeg',
        sizeBytes: 42000,
        folder: 'skin-types',
      }),
    });
    expect(presignType.status).toBe(200);
    expect(((await presignType.json()) as { objectKey: string }).objectKey).toContain('skin-types/');

    const presignConcern = await fetch(`${srv.baseUrl}/api/v1/admin/media/presign`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        fileName: 'sun_care.png',
        contentType: 'image/png',
        sizeBytes: 31000,
        folder: 'skin-concerns',
      }),
    });
    expect(presignConcern.status).toBe(200);
    expect(((await presignConcern.json()) as { objectKey: string }).objectKey).toContain('skin-concerns/');

    // 3. Create new Skin Type & Skin Concern with Bangla labels, image/icon, and display order
    const createTypeRes = await fetch(`${srv.baseUrl}/api/v1/admin/skin-types`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Mature Skin',
        nameBn: 'পরিণত ত্বক',
        slug: 'mature-skin',
        description: 'Velvety peptide and lipid-rich formulas for nourished, comfortable skin.',
        descriptionBn: 'ত্বকের কোমলতা ও আর্দ্রতা বজায় রাখতে উপযোগী পেপটাইড ও লিপিড সমৃদ্ধ ফর্মুলা।',
        climateNote: 'Extra comfort for dry or AC-exposed routines',
        iconKey: 'feather',
        imageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
        sortOrder: 7,
        active: true,
      }),
    });
    expect(createTypeRes.status).toBe(200);
    const createdType = (await createTypeRes.json()) as {
      skinType: { id: string; slug: string; nameBn: string };
    };
    expect(createdType.skinType.slug).toBe('mature-skin');
    expect(createdType.skinType.nameBn).toBe('পরিণত ত্বক');

    // Duplicate slug rejected
    const dupTypeRes = await fetch(`${srv.baseUrl}/api/v1/admin/skin-types`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Mature Skin Copy',
        nameBn: 'নকল',
        slug: 'mature-skin',
        description: 'Duplicate slug',
        sortOrder: 8,
        active: true,
      }),
    });
    expect(dupTypeRes.status).toBe(400);

    const createConcernRes = await fetch(`${srv.baseUrl}/api/v1/admin/skin-concerns`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Rough Texture',
        nameBn: 'রুক্ষ ত্বক',
        slug: 'rough-texture',
        description: 'Gentle resurfacing toners and smoothing essences for soft-feeling skin.',
        descriptionBn: 'ত্বককে মসৃণ ও কোমল দেখাতে সহায়ক টোনার ও এসেন্স।',
        routineHint: 'Use gentle exfoliating acids 2–3 nights weekly',
        iconKey: 'layers',
        sortOrder: 13,
        active: true,
      }),
    });
    expect(createConcernRes.status).toBe(200);
    const createdConcern = (await createConcernRes.json()) as {
      skinConcern: { id: string; slug: string };
    };
    expect(createdConcern.skinConcern.slug).toBe('rough-texture');

    // 4. Assign multiple skin types & concerns to a single product
    const firstProd = catalog.products[0]!;
    const assignTypeRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/skin-types/${createdType.skinType.id}/products`,
      {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ productIds: [firstProd.id] }),
      }
    );
    expect(assignTypeRes.status).toBe(200);

    const assignConcernRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/skin-concerns/${createdConcern.skinConcern.id}/products`,
      {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ productIds: [firstProd.id] }),
      }
    );
    expect(assignConcernRes.status).toBe(200);
    const assignConcernJson = (await assignConcernRes.json()) as {
      products: { id: string; skinTypeIds?: string[]; concernIds?: string[]; concerns: string[] }[];
    };
    const multiAssignedProd = assignConcernJson.products.find((p) => p.id === firstProd.id);
    expect(multiAssignedProd?.skinTypeIds?.length).toBeGreaterThanOrEqual(2);
    expect(multiAssignedProd?.skinTypeIds).toContain(createdType.skinType.id);
    expect(multiAssignedProd?.concernIds?.length).toBeGreaterThanOrEqual(2);
    expect(multiAssignedProd?.concernIds).toContain(createdConcern.skinConcern.id);

    // 5. Referenced deletion is blocked (409 Conflict)
    const blockedTypeDel = await fetch(
      `${srv.baseUrl}/api/v1/admin/skin-types/${createdType.skinType.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
    );
    expect(blockedTypeDel.status).toBe(409);

    const blockedConcernDel = await fetch(
      `${srv.baseUrl}/api/v1/admin/skin-concerns/${createdConcern.skinConcern.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
    );
    expect(blockedConcernDel.status).toBe(409);

    // 6. Deactivate hides from public catalog while preserving assignment
    const deactivateType = await fetch(`${srv.baseUrl}/api/v1/admin/skin-types`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        id: createdType.skinType.id,
        name: 'Mature Skin',
        nameBn: 'পরিণত ত্বক',
        slug: 'mature-skin',
        description: 'Velvety peptide and lipid-rich formulas for nourished, comfortable skin.',
        sortOrder: 7,
        active: false,
      }),
    });
    expect(deactivateType.status).toBe(200);

    const publicAfterDeactivate = (await (await fetch(`${srv.baseUrl}/api/v1/catalog`)).json()) as {
      skinTypes: { id: string }[];
    };
    expect(publicAfterDeactivate.skinTypes.some((st) => st.id === createdType.skinType.id)).toBe(false);

    // 7. Unassign & cleanly delete
    const unassignTypeRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/skin-types/${createdType.skinType.id}/products`,
      {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ productIds: [] }),
      }
    );
    expect(unassignTypeRes.status).toBe(200);

    const cleanTypeDelete = await fetch(
      `${srv.baseUrl}/api/v1/admin/skin-types/${createdType.skinType.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
    );
    expect(cleanTypeDelete.status).toBe(200);
  });

  it('supports bilingual single-SKU & variant products, unique SKU/slug checks, draft privacy, staff-only cost, gallery ordering, and server-recalculated scheduled sales', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // 1. Public catalog strips staff-only costPriceBdt from all products & variants
    const publicRes = await fetch(`${srv.baseUrl}/api/v1/catalog`);
    expect(publicRes.status).toBe(200);
    const publicData = (await publicRes.json()) as {
      products: Array<{
        id: string;
        sku?: string;
        hasVariants?: boolean;
        stock?: number;
        costPriceBdt?: number;
        regularPriceBdt?: number;
        salePriceBdt?: number;
        variants: Array<{ id: string; costPriceBdt?: number; priceBdt: number }>;
      }>;
    };
    expect(publicData.products.length).toBeGreaterThanOrEqual(11);
    for (const prod of publicData.products) {
      expect(prod.costPriceBdt).toBeUndefined();
      for (const v of prod.variants) {
        expect(v.costPriceBdt).toBeUndefined();
      }
    }

    // Seeded single-SKU product (Purito Oat-In Gel) is present without forced variants
    const purito = publicData.products.find((p) => p.id === 'prod-purito-oat-gel');
    expect(purito).toBeDefined();
    expect(purito?.hasVariants).toBe(false);
    expect(purito?.variants).toHaveLength(0);
    expect(purito?.sku).toBe('JC-PUR-100');

    // Authenticate as admin
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token } = (await bootRes.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // 2. Admin store endpoint DOES include confidential costPriceBdt
    const adminStoreRes = await fetch(`${srv.baseUrl}/api/v1/admin/store`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(adminStoreRes.status).toBe(200);
    const adminStore = (await adminStoreRes.json()) as {
      products: Array<{ id: string; costPriceBdt?: number }>;
    };
    const adminPurito = adminStore.products.find((p) => p.id === 'prod-purito-oat-gel');
    expect(adminPurito?.costPriceBdt).toBe(1060);

    // 3. Reject duplicate product SKU or slug (400)
    const dupSkuRes = await fetch(`${srv.baseUrl}/api/v1/admin/products`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        sku: 'JC-PUR-100',
        slug: 'unique-slug-test',
        name: 'Duplicate SKU Product',
        brandId: 'br-purito',
        brand: 'Purito',
        originCountry: 'South Korea',
        category: 'Moisturizer',
        categoryId: 'cat-moisturizer',
        skinTypes: ['Sensitive Skin'],
        concerns: ['Redness'],
        shortSummary: 'Test duplicate SKU rejection.',
        description: 'Detailed cosmetic info.',
        keyIngredients: ['Oat'],
        howToUse: 'Apply daily.',
        status: 'active',
        active: true,
        currency: 'BDT',
        regularPriceBdt: 1500,
        stock: 10,
        hasVariants: false,
        variants: [],
      }),
    });
    expect(dupSkuRes.status).toBe(400);
    const dupSkuErr = (await dupSkuRes.json()) as { error?: string };
    expect(dupSkuErr.error).toContain('SKU');

    const dupSlugRes = await fetch(`${srv.baseUrl}/api/v1/admin/products`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        sku: 'JC-NEW-UNIQUE-99',
        slug: 'purito-oat-in-calming-gel-cream',
        name: 'Duplicate Slug Product',
        brandId: 'br-purito',
        brand: 'Purito',
        originCountry: 'South Korea',
        category: 'Moisturizer',
        categoryId: 'cat-moisturizer',
        skinTypes: ['Sensitive Skin'],
        concerns: ['Redness'],
        shortSummary: 'Test duplicate slug rejection.',
        description: 'Detailed cosmetic info.',
        keyIngredients: ['Oat'],
        howToUse: 'Apply daily.',
        status: 'active',
        active: true,
        currency: 'BDT',
        regularPriceBdt: 1500,
        stock: 10,
        hasVariants: false,
        variants: [],
      }),
    });
    expect(dupSlugRes.status).toBe(400);
    const dupSlugErr = (await dupSlugRes.json()) as { error?: string };
    expect(dupSlugErr.error).toContain('Slug');

    // 4. Create a DRAFT bilingual product with multi-image gallery & scheduled sale
    const now = Date.now();
    const draftCreateRes = await fetch(`${srv.baseUrl}/api/v1/admin/products`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        id: 'prod-draft-cica-balm',
        sku: 'JC-LRP-B5',
        slug: 'la-roche-posay-cicaplast-baume-b5',
        name: 'Cicaplast Baume B5+',
        nameBn: 'লা রোশ-পোসে সিকাপ্লাস্ট বাম বি৫+',
        brandId: 'br-laroche',
        brand: 'La Roche-Posay',
        originCountry: 'France',
        category: 'Moisturizer',
        categoryId: 'cat-moisturizer',
        categoryIds: ['cat-moisturizer', 'cat-skincare'],
        skinTypes: ['Dry Skin', 'Sensitive Skin'],
        concerns: ['Skin Barrier Care', 'Redness'],
        shortSummary: 'Multi-purpose soothing barrier balm with Madecassoside and Panthenol.',
        description: 'Rich comforting French balm crafted for stressed moisture barriers.',
        keyIngredients: ['5% Panthenol', 'Madecassoside', 'Tribioma'],
        benefits: ['Calms dry patches quickly', 'Locks in overnight moisture'],
        howToUse: 'Apply generously on clean dry skin once or twice daily.',
        authenticityNote: 'Imported from authorized French pharmacy distributor.',
        weightLabel: '100 ml',
        shelfLife: '36 months unopened',
        expiryInfo: 'Batch expires Dec 2027',
        storageInstructions: 'Store below 25C away from direct heat.',
        status: 'draft',
        active: false,
        currency: 'BDT',
        regularPriceBdt: 2400,
        salePriceBdt: 2050,
        costPriceBdt: 1380,
        saleStartsAt: new Date(now - 3600_000).toISOString(),
        saleEndsAt: new Date(now + 3600_000).toISOString(),
        stock: 7,
        hasVariants: false,
        variants: [],
        images: [
          {
            id: 'img-2',
            url: 'https://cdn.example.com/b5-texture.jpg',
            altText: 'Balm texture close-up',
            isMain: false,
            sortOrder: 1,
          },
          {
            id: 'img-1',
            url: 'https://cdn.example.com/b5-tube.jpg',
            altText: 'Cicaplast 100ml tube front',
            isMain: true,
            sortOrder: 0,
          },
        ],
        featured: true,
        newArrival: true,
        bestSeller: false,
        seoTitle: 'Cicaplast Baume B5+ Bangladesh | JUNIHA CARE',
        seoDescription: 'Authentic French pharmacy barrier balm in Dhaka.',
      }),
    });
    expect(draftCreateRes.status).toBe(200);
    const draftJson = (await draftCreateRes.json()) as {
      product: { imageUrl?: string; images?: Array<{ isMain: boolean; url: string }>; status: string };
    };
    expect(draftJson.product.status).toBe('draft');
    expect(draftJson.product.imageUrl).toBe('https://cdn.example.com/b5-tube.jpg');
    expect(draftJson.product.images?.[0]?.isMain).toBe(true);

    // Draft product must NOT appear in public catalog and must NOT be orderable
    const catalogWhileDraft = (await (await fetch(`${srv.baseUrl}/api/v1/catalog`)).json()) as {
      products: Array<{ id: string }>;
    };
    expect(catalogWhileDraft.products.some((p) => p.id === 'prod-draft-cica-balm')).toBe(false);

    const draftOrderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-draft-cica-balm', variantId: 'default', quantity: 1 }],
        customer: {
          fullName: 'Farhana Yasmin',
          phone: '01755001122',
          deliveryZone: 'Inside Dhaka',
          areaOrDistrict: 'Dhanmondi',
          streetAddress: 'Road 7A, Dhanmondi',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    });
    expect(draftOrderRes.status).toBe(400);

    // 5. Publish as active and verify single-SKU checkout uses active scheduled sale price (2050) & deducts stock
    const publishRes = await fetch(`${srv.baseUrl}/api/v1/admin/products`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        id: 'prod-draft-cica-balm',
        sku: 'JC-LRP-B5',
        slug: 'la-roche-posay-cicaplast-baume-b5',
        name: 'Cicaplast Baume B5+',
        nameBn: 'লা রোশ-পোসে সিকাপ্লাস্ট বাম বি৫+',
        brandId: 'br-laroche',
        brand: 'La Roche-Posay',
        originCountry: 'France',
        category: 'Moisturizer',
        categoryId: 'cat-moisturizer',
        skinTypes: ['Dry Skin', 'Sensitive Skin'],
        concerns: ['Skin Barrier Care', 'Redness'],
        shortSummary: 'Multi-purpose soothing barrier balm.',
        description: 'Rich comforting French balm.',
        keyIngredients: ['5% Panthenol'],
        howToUse: 'Apply daily.',
        status: 'active',
        active: true,
        currency: 'BDT',
        regularPriceBdt: 2400,
        salePriceBdt: 2050,
        costPriceBdt: 1380,
        saleStartsAt: new Date(now - 3600_000).toISOString(),
        saleEndsAt: new Date(now + 3600_000).toISOString(),
        stock: 7,
        hasVariants: false,
        variants: [],
      }),
    });
    expect(publishRes.status).toBe(200);

    // Place order for 2 units via synthetic 'default' variant
    const activeOrderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-draft-cica-balm', variantId: 'default', quantity: 2 }],
        customer: {
          fullName: 'Farhana Yasmin',
          phone: '01755001122',
          deliveryZone: 'Inside Dhaka',
          areaOrDistrict: 'Dhanmondi',
          streetAddress: 'Road 7A, Dhanmondi',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    });
    expect(activeOrderRes.status).toBe(201);
    const activeOrder = (await activeOrderRes.json()) as {
      order: {
        id: string;
        subtotalBdt: number;
        items: Array<{ sku: string; unitPriceBdt: number; quantity: number }>;
      };
    };
    expect(activeOrder.order.items[0]?.sku).toBe('JC-LRP-B5');
    expect(activeOrder.order.items[0]?.unitPriceBdt).toBe(2050);
    expect(activeOrder.order.subtotalBdt).toBe(4100);

    // Verify stock deducted 7 -> 5
    const afterOrderCatalog = (await (await fetch(`${srv.baseUrl}/api/v1/catalog`)).json()) as {
      products: Array<{ id: string; stock?: number; costPriceBdt?: number }>;
    };
    const orderedProd = afterOrderCatalog.products.find((p) => p.id === 'prod-draft-cica-balm');
    expect(orderedProd?.stock).toBe(5);
    expect(orderedProd?.costPriceBdt).toBeUndefined();

    // Cancel order -> restores single-SKU stock 5 -> 7
    const cancelRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/orders/${encodeURIComponent(activeOrder.order.id)}/status`,
      {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ status: 'Cancelled' }),
      }
    );
    expect(cancelRes.status).toBe(200);

    const afterCancelCatalog = (await (await fetch(`${srv.baseUrl}/api/v1/catalog`)).json()) as {
      products: Array<{ id: string; stock?: number }>;
    };
    expect(
      afterCancelCatalog.products.find((p) => p.id === 'prod-draft-cica-balm')?.stock
    ).toBe(7);

    // 6. Expired scheduled sale reverts to regularPriceBdt (2400) automatically on server
    const expireSaleRes = await fetch(`${srv.baseUrl}/api/v1/admin/products`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        id: 'prod-draft-cica-balm',
        sku: 'JC-LRP-B5',
        slug: 'la-roche-posay-cicaplast-baume-b5',
        name: 'Cicaplast Baume B5+',
        brandId: 'br-laroche',
        brand: 'La Roche-Posay',
        originCountry: 'France',
        category: 'Moisturizer',
        categoryId: 'cat-moisturizer',
        skinTypes: ['Dry Skin', 'Sensitive Skin'],
        concerns: ['Skin Barrier Care', 'Redness'],
        shortSummary: 'Multi-purpose soothing barrier balm.',
        description: 'Rich comforting French balm.',
        keyIngredients: ['5% Panthenol'],
        howToUse: 'Apply daily.',
        status: 'active',
        active: true,
        currency: 'BDT',
        regularPriceBdt: 2400,
        salePriceBdt: 2050,
        costPriceBdt: 1380,
        saleStartsAt: new Date(now - 7200_000).toISOString(),
        saleEndsAt: new Date(now - 3600_000).toISOString(),
        stock: 7,
        hasVariants: false,
        variants: [],
      }),
    });
    expect(expireSaleRes.status).toBe(200);

    const expiredOrderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-draft-cica-balm', variantId: 'default', quantity: 1 }],
        customer: {
          fullName: 'Farhana Yasmin',
          phone: '01755001122',
          deliveryZone: 'Inside Dhaka',
          areaOrDistrict: 'Dhanmondi',
          streetAddress: 'Road 7A, Dhanmondi',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    });
    expect(expiredOrderRes.status).toBe(201);
    const expiredOrder = (await expiredOrderRes.json()) as {
      order: { subtotalBdt: number; items: Array<{ unitPriceBdt: number }> };
    };
    expect(expiredOrder.order.items[0]?.unitPriceBdt).toBe(2400);
    expect(expiredOrder.order.subtotalBdt).toBe(2400);
  });

  it('protects inventory endpoints behind admin auth, records batch purchases, prevents negative stock, supports returns, and prevents concurrent overselling', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // 1. Admin inventory endpoint rejects unauthenticated calls
    const unauthInv = await fetch(`${srv.baseUrl}/api/v1/admin/inventory`);
    expect(unauthInv.status).toBe(401);

    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token } = (await bootRes.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    const invRes = await fetch(`${srv.baseUrl}/api/v1/admin/inventory`, { headers: authHeaders });
    expect(invRes.status).toBe(200);
    const invJson = (await invRes.json()) as {
      batches: Array<{ id: string; batchNumber: string; remainingQty: number }>;
      alerts: { lowStock: Array<{ sku: string }> };
      stockMovements: Array<{ id: string; type: string }>;
    };
    expect(invJson.batches.length).toBeGreaterThan(0);
    expect(invJson.stockMovements.length).toBeGreaterThan(0);

    // 2. Public catalog must never leak batches, purchases, supplier refs, or unit costs
    const publicCatRes = await fetch(`${srv.baseUrl}/api/v1/catalog`);
    const publicCat = (await publicCatRes.json()) as Record<string, unknown>;
    expect(publicCat.inventoryBatches).toBeUndefined();
    expect(publicCat.purchaseEntries).toBeUndefined();
    expect(publicCat.stockMovements).toBeUndefined();

    // 3. Record purchase batch for Ordinary Glycolic (starts at 2 -> +3 = 5)
    const purchaseRes = await fetch(`${srv.baseUrl}/api/v1/admin/inventory/purchases`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        productId: 'prod-ordinary-glycolic',
        variantId: 'var-ord-240ml',
        batchNumber: 'ORD-26-TEST',
        quantity: 3,
        purchaseDate: '2026-03-01',
        expiryDate: '2028-06-30',
        supplierRef: 'DECIEM-LOT-88',
        unitCostBdt: 1120,
        notes: 'Fresh shipment batch',
      }),
    });
    expect(purchaseRes.status).toBe(201);
    const purchaseBody = (await purchaseRes.json()) as {
      batch: { batchNumber: string; remainingQty: number };
      entry: { supplierRef?: string; unitCostBdt?: number };
      skuStock: number;
    };
    expect(purchaseBody.batch.batchNumber).toBe('ORD-26-TEST');
    expect(purchaseBody.skuStock).toBe(5);
    expect(purchaseBody.entry.supplierRef).toBe('DECIEM-LOT-88');

    // Mismatched expiry for same batchNumber should be rejected with 409
    const badExpiryPurchase = await fetch(`${srv.baseUrl}/api/v1/admin/inventory/purchases`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        productId: 'prod-ordinary-glycolic',
        variantId: 'var-ord-240ml',
        batchNumber: 'ORD-26-TEST',
        quantity: 2,
        purchaseDate: '2026-03-05',
        expiryDate: '2029-01-01',
      }),
    });
    expect(badExpiryPurchase.status).toBe(409);

    // 4. Stock adjustment blocks negative stock (409) and allows valid write-off
    const negAdjust = await fetch(`${srv.baseUrl}/api/v1/admin/inventory/adjustments`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        productId: 'prod-ordinary-glycolic',
        variantId: 'var-ord-240ml',
        delta: -20,
        adjustmentType: 'adjustment_out',
        reason: 'Attempt negative stock',
      }),
    });
    expect(negAdjust.status).toBe(409);

    const validAdjust = await fetch(`${srv.baseUrl}/api/v1/admin/inventory/adjustments`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        productId: 'prod-ordinary-glycolic',
        variantId: 'var-ord-240ml',
        delta: -3,
        adjustmentType: 'adjustment_out',
        reason: 'Damaged seal inspection write-off',
      }),
    });
    expect(validAdjust.status).toBe(201);
    const adjBody = (await validAdjust.json()) as { skuStock: number };
    expect(adjBody.skuStock).toBe(2);

    // 5. Update threshold and verify low-stock alert updates
    const threshRes = await fetch(`${srv.baseUrl}/api/v1/admin/inventory/threshold`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        scope: 'sku',
        productId: 'prod-ordinary-glycolic',
        variantId: 'var-ord-240ml',
        threshold: 12,
      }),
    });
    expect(threshRes.status).toBe(200);

    const updatedInv = (await (
      await fetch(`${srv.baseUrl}/api/v1/admin/inventory`, { headers: authHeaders })
    ).json()) as {
      alerts: { lowStock: Array<{ sku: string; lowStockThreshold: number }> };
    };
    const ordAlert = updatedInv.alerts.lowStock.find((a) => a.sku === 'JC-ORD-240');
    expect(ordAlert?.lowStockThreshold).toBe(12);

    // 6. Place order for 1 unit (2 -> 1 left), then process return (restock 1) and block over-return
    const orderForReturnRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 2 }],
        customer: {
          fullName: 'Sadia Afrin',
          phone: '01788990011',
          deliveryZone: 'Inside Dhaka',
          areaOrDistrict: 'Dhanmondi',
          streetAddress: 'Road 8A, Dhanmondi',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    });
    expect(orderForReturnRes.status).toBe(201);
    const { order: placedOrder } = (await orderForReturnRes.json()) as {
      order: { id: string; items: Array<{ variantId: string }> };
    };

    // Return 1 as 'restock' and 1 as 'discard' (damaged/opened cosmetic -> sellable stock increases by 1 only)
    const returnRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/orders/${encodeURIComponent(placedOrder.id)}/returns`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          reason: 'Customer returned 1 sealed bottle and 1 opened bottle',
          items: [
            {
              productId: 'prod-ordinary-glycolic',
              variantId: 'var-ord-240ml',
              quantity: 1,
              disposition: 'restock',
            },
            {
              productId: 'prod-ordinary-glycolic',
              variantId: 'var-ord-240ml',
              quantity: 1,
              disposition: 'discard',
            },
          ],
        }),
      }
    );
    expect(returnRes.status).toBe(201);

    // Trying to return 1 more unit exceeds purchased qty (2) -> 409
    const overReturnRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/orders/${encodeURIComponent(placedOrder.id)}/returns`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          reason: 'Duplicate return attempt',
          items: [
            {
              productId: 'prod-ordinary-glycolic',
              variantId: 'var-ord-240ml',
              quantity: 1,
              disposition: 'restock',
            },
          ],
        }),
      }
    );
    expect(overReturnRes.status).toBe(409);

    // 7. Only 1 sellable unit remains on var-ord-240ml. Concurrent HTTP checkouts must only let ONE succeed!
    const [raceRes1, raceRes2] = await Promise.all([
      fetch(`${srv.baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 }],
          customer: {
            fullName: 'Race Customer A',
            phone: '01711112222',
            deliveryZone: 'Inside Dhaka',
            areaOrDistrict: 'Banani',
            streetAddress: 'Road 1, Banani',
          },
          paymentMethod: 'Cash on Delivery',
        }),
      }),
      fetch(`${srv.baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 }],
          customer: {
            fullName: 'Race Customer B',
            phone: '01711113333',
            deliveryZone: 'Inside Dhaka',
            areaOrDistrict: 'Gulshan',
            streetAddress: 'Road 2, Gulshan',
          },
          paymentMethod: 'Cash on Delivery',
        }),
      }),
    ]);

    const raceStatuses = [raceRes1.status, raceRes2.status].sort();
    expect(raceStatuses).toEqual([201, 409]);

    const finalCat = (await (await fetch(`${srv.baseUrl}/api/v1/catalog`)).json()) as {
      products: Array<{ id: string; variants: Array<{ id: string; stock: number }> }>;
    };
    const finalOrdStock = finalCat.products
      .find((p) => p.id === 'prod-ordinary-glycolic')
      ?.variants.find((v) => v.id === 'var-ord-240ml')?.stock;
    expect(finalOrdStock).toBe(0);
  });

  it('supports customizable homepage sections, popularityScore calculation, and customer review submission & moderation', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // 1. Catalog exposes popularityScore & active reviews without order PII
    const catalogRes = await fetch(`${srv.baseUrl}/api/v1/catalog`);
    expect(catalogRes.status).toBe(200);
    const catalogJson = (await catalogRes.json()) as {
      products: Array<{ id: string; popularityScore?: number }>;
      reviews: Array<{ id: string; productId: string; active: boolean }>;
      settings: {
        footerEnabled?: boolean;
        homepageSections: Array<{ id: string; sortOrder: number; enabled: boolean }>;
      };
    };

    expect(catalogJson.products.every((p) => typeof p.popularityScore === 'number')).toBe(true);
    expect(catalogJson.reviews.length).toBeGreaterThan(0);
    expect(catalogJson.reviews.every((r) => r.active)).toBe(true);
    expect(catalogJson.settings.footerEnabled).toBe(true);
    expect(catalogJson.settings.homepageSections.length).toBeGreaterThanOrEqual(13);

    // 2. Submitting invalid review returns 400; nonexistent product returns 404
    const badReviewRes = await fetch(
      `${srv.baseUrl}/api/v1/products/prod-rose-niacinamide-serum/reviews`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: 'A',
          rating: 7,
          comment: 'Hi',
        }),
      }
    );
    expect(badReviewRes.status).toBe(400);

    const missingProdReview = await fetch(
      `${srv.baseUrl}/api/v1/products/prod-does-not-exist/reviews`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: 'Nusrat Jahan',
          rating: 5,
          comment: 'Wonderful lightweight hydration for humid weather.',
        }),
      }
    );
    expect(missingProdReview.status).toBe(404);

    // 3. Valid public review creation succeeds & verifies orderId when matching a non-cancelled order
    const validReviewRes = await fetch(
      `${srv.baseUrl}/api/v1/products/prod-rose-niacinamide-serum/reviews`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: 'Maliha Chowdhury',
          location: 'Chattogram',
          rating: 5,
          title: 'Zero stickiness',
          comment: 'Absorbs cleanly under daily sunscreen without pilling.',
          skinType: 'Combination Skin',
          orderId: 'JC-1041',
        }),
      }
    );
    expect(validReviewRes.status).toBe(201);
    const createdReview = (await validReviewRes.json()) as {
      review: { id: string; verifiedPurchase: boolean; active: boolean };
    };
    expect(createdReview.review.active).toBe(true);
    expect(createdReview.review.verifiedPurchase).toBe(true);

    // 4. Bootstrap admin & verify review moderation + homepage section customization
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token } = (await bootRes.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    const unauthMod = await fetch(
      `${srv.baseUrl}/api/v1/admin/reviews/${encodeURIComponent(createdReview.review.id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ featuredOnHome: true }),
      }
    );
    expect(unauthMod.status).toBe(401);

    const modRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/reviews/${encodeURIComponent(createdReview.review.id)}`,
      {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ featuredOnHome: true, active: false }),
      }
    );
    expect(modRes.status).toBe(200);
    const modJson = (await modRes.json()) as {
      review: { active: boolean; featuredOnHome: boolean };
    };
    expect(modJson.review.active).toBe(false);
    expect(modJson.review.featuredOnHome).toBe(true);

    // Hidden review disappears from public catalog
    const afterHideCatalog = (await (
      await fetch(`${srv.baseUrl}/api/v1/catalog`)
    ).json()) as { reviews: Array<{ id: string }> };
    expect(afterHideCatalog.reviews.some((r) => r.id === createdReview.review.id)).toBe(false);

    // Delete review
    const delRevRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/reviews/${encodeURIComponent(createdReview.review.id)}`,
      {
        method: 'DELETE',
        headers: authHeaders,
      }
    );
    expect(delRevRes.status).toBe(200);

    // 5. Reject unsafe javascript: bannerImageUrl or ctaTarget
    const adminStore = (await (
      await fetch(`${srv.baseUrl}/api/v1/admin/store`, { headers: authHeaders })
    ).json()) as {
      settings: Record<string, unknown> & {
        homepageSections: Array<Record<string, unknown>>;
      };
    };

    const unsafeSettings = {
      ...adminStore.settings,
      homepageSections: adminStore.settings.homepageSections.map((sec) =>
        sec.id === 'promo-banner'
          ? { ...sec, bannerImageUrl: 'javascript:alert(1)' }
          : sec
      ),
    };
    const unsafeRes = await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify(unsafeSettings),
    });
    expect(unsafeRes.status).toBe(400);

    // Valid homepage customization persists cleanly
    const validSettings = {
      ...adminStore.settings,
      footerEnabled: false,
      homepageSections: adminStore.settings.homepageSections.map((sec) =>
        sec.id === 'best-sellers'
          ? {
              ...sec,
              title: 'Dhaka Top Picks',
              ctaLabel: 'Browse All',
              ctaTarget: 'best-sellers',
              featuredIds: ['prod-cosrx-snail-essence'],
              maxItems: 4,
            }
          : sec
      ),
    };
    const saveSettingsRes = await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify(validSettings),
    });
    expect(saveSettingsRes.status).toBe(200);
    const savedCatalog = (await (
      await fetch(`${srv.baseUrl}/api/v1/catalog`)
    ).json()) as {
      settings: {
        footerEnabled: boolean;
        homepageSections: Array<{ id: string; title?: string; featuredIds?: string[] }>;
      };
    };
    expect(savedCatalog.settings.footerEnabled).toBe(false);
    const bestSellersSec = savedCatalog.settings.homepageSections.find(
      (s) => s.id === 'best-sellers'
    );
    expect(bestSellersSec?.title).toBe('Dhaka Top Picks');
    expect(bestSellersSec?.featuredIds).toEqual(['prod-cosrx-snail-essence']);
  });

  it('supports persistent guest & customer carts, login cart merge, idempotent checkout, dynamic delivery zones, and saved addresses', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // 1. Bootstrap admin & configure a custom active delivery zone + disable Outside Dhaka to verify rejection
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token } = (await bootRes.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    const adminStore = (await (
      await fetch(`${srv.baseUrl}/api/v1/admin/store`, { headers: authHeaders })
    ).json()) as {
      settings: Record<string, unknown> & {
        deliveryZones: Array<{ id: string; name: string; feeBdt: number; active: boolean; sortOrder: number }>;
      };
    };

    const updatedZones = [
      ...adminStore.settings.deliveryZones.map((z) =>
        z.id === 'outside-dhaka' ? { ...z, active: false } : z
      ),
      {
        id: 'chattogram-metro',
        name: 'Chattogram Metro',
        nameBn: 'চট্টগ্রাম মেট্রো',
        feeBdt: 110,
        freeDeliveryThresholdBdt: 2500,
        estimatedDelivery: '48 hours',
        instructions: 'Direct express courier to Chattogram city.',
        active: true,
        sortOrder: 3,
      },
    ];

    const saveZonesRes = await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        ...adminStore.settings,
        deliveryZones: updatedZones,
      }),
    });
    expect(saveZonesRes.status).toBe(200);

    // 2. Guest cart persistence & revalidation
    const guestSessionId = 'guest_session_alpha_9912';
    const saveGuestRes = await fetch(`${srv.baseUrl}/api/v1/cart`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestSessionId,
        deliveryZone: 'Chattogram Metro',
        items: [
          { productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 },
          { productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 5 },
        ],
      }),
    });
    expect(saveGuestRes.status).toBe(200);
    const savedGuestJson = (await saveGuestRes.json()) as {
      validation: {
        items: Array<{ productId: string; quantity: number }>;
        hasAdjustments: boolean;
        deliveryZone: string;
        deliveryFeeBdt: number;
      };
    };
    expect(savedGuestJson.validation.hasAdjustments).toBe(true);
    expect(
      savedGuestJson.validation.items.find((i) => i.productId === 'prod-ordinary-glycolic')
        ?.quantity
    ).toBe(2);
    expect(savedGuestJson.validation.deliveryZone).toBe('Chattogram Metro');

    // Load guest cart back from server
    const getGuestRes = await fetch(
      `${srv.baseUrl}/api/v1/cart?guestSessionId=${encodeURIComponent(guestSessionId)}`
    );
    expect(getGuestRes.status).toBe(200);
    const getGuestJson = (await getGuestRes.json()) as {
      validation: { items: Array<{ productId: string; quantity: number }> };
    };
    expect(getGuestJson.validation.items).toHaveLength(2);

    // 3. Register customer, save an address, verify phone ownership check, and merge guest cart
    const regRes = await fetch(`${srv.baseUrl}/api/v1/customers/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Nusrat Islam',
        phone: '01755001122',
        email: 'nusrat@example.com',
        savedZone: 'Inside Dhaka',
        savedDistrict: 'Dhaka',
        savedArea: 'Dhanmondi',
        savedAddress: 'House 8, Road 5, Dhanmondi',
      }),
    });
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as {
      customer: { id: string; phone: string; addresses?: Array<{ id: string }> };
    };
    expect(regJson.customer.addresses?.length).toBeGreaterThanOrEqual(1);

    // Phone ownership mismatch must be rejected (403) on merge & address endpoints
    const badPhoneMerge = await fetch(`${srv.baseUrl}/api/v1/cart/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestSessionId,
        customerId: regJson.customer.id,
        customerPhone: '01999887766',
      }),
    });
    expect(badPhoneMerge.status).toBe(403);

    const mergeRes = await fetch(`${srv.baseUrl}/api/v1/cart/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestSessionId,
        customerId: regJson.customer.id,
        customerPhone: regJson.customer.phone,
        deliveryZone: 'Chattogram Metro',
      }),
    });
    expect(mergeRes.status).toBe(200);
    const mergeJson = (await mergeRes.json()) as {
      validation: { items: Array<{ productId: string; quantity: number }> };
    };
    expect(mergeJson.validation.items).toHaveLength(2);

    // Guest cart was cleared after merge
    const guestAfterMerge = (await (
      await fetch(`${srv.baseUrl}/api/v1/cart?guestSessionId=${encodeURIComponent(guestSessionId)}`)
    ).json()) as { validation: { items: unknown[] } };
    expect(guestAfterMerge.validation.items).toHaveLength(0);

    // Add & delete a saved customer address
    const addAddrRes = await fetch(
      `${srv.baseUrl}/api/v1/customers/${encodeURIComponent(regJson.customer.id)}/addresses`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerPhone: regJson.customer.phone,
          address: {
            label: 'Chattogram Office',
            fullName: 'Nusrat Islam',
            phone: '01755001122',
            deliveryZone: 'Chattogram Metro',
            district: 'Chattogram',
            areaOrUpazila: 'Agrabad',
            streetAddress: 'Level 4, Commerce Tower, Agrabad',
            isDefault: false,
          },
        }),
      }
    );
    expect(addAddrRes.status).toBe(200);
    const addrJson = (await addAddrRes.json()) as {
      customer: { addresses: Array<{ id: string; label?: string }> };
    };
    const addedAddr = addrJson.customer.addresses.find((a) => a.label === 'Chattogram Office');
    expect(addedAddr).toBeDefined();

    // 4. Deactivated zone ('Outside Dhaka') is rejected at checkout with 400
    const inactiveZoneOrder = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
        customer: {
          fullName: 'Nusrat Islam',
          phone: '01755001122',
          deliveryZone: 'Outside Dhaka',
          district: 'Sylhet',
          areaOrUpazila: 'Zindabazar',
          streetAddress: 'Main Road, Sylhet',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    });
    expect(inactiveZoneOrder.status).toBe(400);

    // 5. Idempotent checkout to custom zone ('Chattogram Metro'), ignoring forged frontend totals & saving address
    const idempotencyKey = 'api_idem_ctg_order_001';
    const checkoutPayload = {
      items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
      customerId: regJson.customer.id,
      saveAddress: true,
      addressLabel: 'Parents Home',
      customer: {
        fullName: 'Nusrat Islam',
        phone: '01755001122',
        deliveryZone: 'Chattogram Metro',
        district: 'Chattogram',
        areaOrUpazila: 'Nasirabad',
        streetAddress: 'Road 3, Nasirabad Housing Society',
      },
      paymentMethod: 'Cash on Delivery',
      // Forged client totals must be ignored by server
      totalBdt: 1,
      deliveryFeeBdt: 0,
    };

    const firstOrderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(checkoutPayload),
    });
    expect(firstOrderRes.status).toBe(201);
    const firstOrderJson = (await firstOrderRes.json()) as {
      deduplicated: boolean;
      order: {
        id: string;
        deliveryFeeBdt: number;
        deliveryEstimate?: string;
        totalBdt: number;
        customer: { district?: string; areaOrUpazila?: string };
      };
    };
    expect(firstOrderJson.deduplicated).toBe(false);
    expect(firstOrderJson.order.deliveryFeeBdt).toBe(110);
    expect(firstOrderJson.order.deliveryEstimate).toBe('48 hours');
    expect(firstOrderJson.order.totalBdt).toBe(1860);
    expect(firstOrderJson.order.customer.district).toBe('Chattogram');
    expect(firstOrderJson.order.customer.areaOrUpazila).toBe('Nasirabad');

    // Duplicate retry returns 200 deduplicated: true with exact same order ID
    const retryOrderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(checkoutPayload),
    });
    expect(retryOrderRes.status).toBe(200);
    const retryOrderJson = (await retryOrderRes.json()) as {
      deduplicated: boolean;
      order: { id: string };
    };
    expect(retryOrderJson.deduplicated).toBe(true);
    expect(retryOrderJson.order.id).toBe(firstOrderJson.order.id);

    // Delete the earlier saved address
    if (addedAddr) {
      const delAddrRes = await fetch(
        `${srv.baseUrl}/api/v1/customers/${encodeURIComponent(
          regJson.customer.id
        )}/addresses/${encodeURIComponent(addedAddr.id)}?customerPhone=${encodeURIComponent(
          regJson.customer.phone
        )}`,
        { method: 'DELETE' }
      );
      expect(delAddrRes.status).toBe(200);
    }
  });

  it('enforces owner payment controls, server-verified Bangladesh gateway flows, signed IPN webhooks, refunds, private staff notes, and phone-verified guest tracking/cancellation', async () => {
    const prevSandboxSecret = process.env.PAYMENT_SANDBOX_SIGNING_SECRET;
    process.env.PAYMENT_SANDBOX_SIGNING_SECRET = 'test_sandbox_hmac_secret_2026';

    try {
      const srv = await startTestServer();
      cleanups.push(srv.close);

      // 1. Admin payment readiness requires auth and never exposes secrets
      const unauthPayCfg = await fetch(`${srv.baseUrl}/api/v1/admin/payments/config`);
      expect(unauthPayCfg.status).toBe(401);

      const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'SecureOwner#2026' }),
      });
      expect(bootRes.status).toBe(201);
      const { token } = (await bootRes.json()) as { token: string };
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const cfgRes = await fetch(`${srv.baseUrl}/api/v1/admin/payments/config`, {
        headers: authHeaders,
      });
      expect(cfgRes.status).toBe(200);
      const cfgJson = (await cfgRes.json()) as {
        readiness: {
          sslcommerzConfigured: boolean;
          bkashConfigured: boolean;
          nagadConfigured: boolean;
          activeMode: string;
        };
      };
      expect(cfgJson.readiness).toEqual({
        sslcommerzConfigured: false,
        bkashConfigured: false,
        nagadConfigured: false,
        activeMode: 'sandbox',
      });

      // 2. Owner hides COD and keeps SSLCOMMERZ, bKash, Nagad active -> COD rejected at checkout
      const adminStore = (await (
        await fetch(`${srv.baseUrl}/api/v1/admin/store`, { headers: authHeaders })
      ).json()) as {
        settings: Record<string, unknown> & {
          paymentSettings: {
            gatewayMode: string;
            methods: Record<string, Record<string, unknown>>;
          };
        };
      };

      const togglePayRes = await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          ...adminStore.settings,
          paymentSettings: {
            ...adminStore.settings.paymentSettings,
            gatewayMode: 'sandbox',
            methods: {
              ...adminStore.settings.paymentSettings.methods,
              cod: {
                ...adminStore.settings.paymentSettings.methods.cod,
                enabled: false,
                visible: false,
              },
            },
          },
        }),
      });
      expect(togglePayRes.status).toBe(200);

      const disabledCodOrder = await fetch(`${srv.baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
          customer: {
            fullName: 'Farzana Akter',
            phone: '01766112233',
            deliveryZone: 'Inside Dhaka',
            district: 'Dhaka',
            areaOrUpazila: 'Banani',
            streetAddress: 'Road 8, Banani, Dhaka',
          },
          paymentMethod: 'Cash on Delivery',
        }),
      });
      expect(disabledCodOrder.status).toBe(400);

      // Re-enable COD for later self-cancel test
      await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(adminStore.settings),
      });

      // 3. Create SSLCOMMERZ online order -> initiate sandbox -> reject forged verification -> fail -> retry & authorize Paid
      const sslOrderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
          customer: {
            fullName: 'Sabrina Chowdhury',
            phone: '01788112233',
            deliveryZone: 'Inside Dhaka',
            district: 'Dhaka',
            areaOrUpazila: 'Gulshan',
            streetAddress: 'Road 50, Gulshan 2',
          },
          paymentMethod: 'SSLCOMMERZ',
          paymentFlow: 'gateway',
          paymentProvider: 'sslcommerz',
        }),
      });
      expect(sslOrderRes.status).toBe(201);
      const { order: sslOrder } = (await sslOrderRes.json()) as {
        order: { id: string; totalBdt: number; paymentStatus: string; status: string };
      };
      expect(sslOrder.paymentStatus).toBe('Pending Payment');

      const initRes = await fetch(`${srv.baseUrl}/api/v1/payments/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: sslOrder.id, provider: 'sslcommerz' }),
      });
      expect(initRes.status).toBe(200);
      const initJson = (await initRes.json()) as {
        requiresSandboxAction: boolean;
        sandboxSession: {
          transactionId: string;
          orderId: string;
          provider: 'sslcommerz';
          amountBdt: number;
          initSignature: string;
        };
      };
      expect(initJson.requiresSandboxAction).toBe(true);
      expect(initJson.sandboxSession.amountBdt).toBe(sslOrder.totalBdt);

      // Client redirect claim without server verification must be rejected (403)
      const forgedVerifyRes = await fetch(`${srv.baseUrl}/api/v1/payments/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: sslOrder.id,
          provider: 'sslcommerz',
          valId: 'FORGED_VAL_123',
        }),
      });
      expect(forgedVerifyRes.status).toBe(403);

      // Tampered sandbox signature rejected (403)
      const tamperedAuthRes = await fetch(`${srv.baseUrl}/api/v1/payments/sandbox/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...initJson.sandboxSession,
          initSignature: '00'.repeat(32),
          outcome: 'Paid',
        }),
      });
      expect(tamperedAuthRes.status).toBe(403);

      // Valid sandbox Failed outcome
      const failAuthRes = await fetch(`${srv.baseUrl}/api/v1/payments/sandbox/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...initJson.sandboxSession,
          outcome: 'Failed',
        }),
      });
      expect(failAuthRes.status).toBe(200);
      const failJson = (await failAuthRes.json()) as {
        order: { paymentStatus: string };
      };
      expect(failJson.order.paymentStatus).toBe('Failed');

      // Retry initiation & authorize Paid
      const retryInitRes = await fetch(`${srv.baseUrl}/api/v1/payments/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: sslOrder.id, provider: 'sslcommerz' }),
      });
      expect(retryInitRes.status).toBe(200);
      const retryInit = (await retryInitRes.json()) as typeof initJson;

      const paidAuthRes = await fetch(`${srv.baseUrl}/api/v1/payments/sandbox/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...retryInit.sandboxSession,
          outcome: 'Paid',
        }),
      });
      expect(paidAuthRes.status).toBe(200);
      const paidAuthJson = (await paidAuthRes.json()) as {
        order: { status: string; paymentStatus: string; paymentReference?: string };
      };
      expect(paidAuthJson.order.paymentStatus).toBe('Paid');
      expect(paidAuthJson.order.status).toBe('Confirmed');
      expect(paidAuthJson.order.paymentReference).toBeTruthy();

      // 4. Signed IPN Webhook Tests (SSLCOMMERZ MD5 verify_sign + bKash HMAC)
      const prevSslPass = process.env.SSLCOMMERZ_STORE_PASSWD;
      process.env.SSLCOMMERZ_STORE_PASSWD = 'ssl_test_passwd_99';
      try {
        const ipnOrderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: [{ productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 }],
            customer: {
              fullName: 'Maliha Kabir',
              phone: '01899112233',
              deliveryZone: 'Inside Dhaka',
              district: 'Dhaka',
              areaOrUpazila: 'Uttara',
              streetAddress: 'Sector 11, Uttara',
            },
            paymentMethod: 'SSLCOMMERZ',
            paymentFlow: 'gateway',
            paymentProvider: 'sslcommerz',
          }),
        });
        const { order: ipnOrder } = (await ipnOrderRes.json()) as {
          order: { id: string; totalBdt: number };
        };

        // Invalid verify_sign -> 403
        const badSslIpn = await fetch(`${srv.baseUrl}/api/v1/payments/sslcommerz/ipn`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tran_id: ipnOrder.id,
            val_id: 'VAL_SSL_001',
            amount: String(ipnOrder.totalBdt),
            status: 'VALID',
            verify_key: 'amount,status,tran_id,val_id',
            verify_sign: 'deadbeef',
          }),
        });
        expect(badSslIpn.status).toBe(403);

        // Valid signature but tampered amount -> 400
        const mismatchPayload: Record<string, string> = {
          tran_id: ipnOrder.id,
          val_id: 'VAL_SSL_002',
          amount: '10',
          status: 'VALID',
          verify_key: 'amount,status,tran_id,val_id',
        };
        mismatchPayload.verify_sign =
          computeSslCommerzVerifySign(mismatchPayload, 'ssl_test_passwd_99') ?? '';
        const mismatchIpn = await fetch(`${srv.baseUrl}/api/v1/payments/sslcommerz/ipn`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mismatchPayload),
        });
        expect(mismatchIpn.status).toBe(400);

        // Valid SSLCOMMERZ IPN -> 200 Paid + idempotent replay
        const validSslPayload: Record<string, string> = {
          tran_id: ipnOrder.id,
          val_id: 'VAL_SSL_OK_003',
          bank_tran_id: 'BNK_SSL_003',
          amount: String(ipnOrder.totalBdt),
          status: 'VALID',
          verify_key: 'amount,status,tran_id,val_id',
        };
        validSslPayload.verify_sign =
          computeSslCommerzVerifySign(validSslPayload, 'ssl_test_passwd_99') ?? '';

        const okSslIpn = await fetch(`${srv.baseUrl}/api/v1/payments/sslcommerz/ipn`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validSslPayload),
        });
        expect(okSslIpn.status).toBe(200);
        const okSslJson = (await okSslIpn.json()) as {
          paymentStatus: string;
          idempotentReplay: boolean;
        };
        expect(okSslJson.paymentStatus).toBe('Paid');
        expect(okSslJson.idempotentReplay).toBe(false);

        const replaySslIpn = await fetch(`${srv.baseUrl}/api/v1/payments/sslcommerz/ipn`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validSslPayload),
        });
        expect(replaySslIpn.status).toBe(200);
        const replayJson = (await replaySslIpn.json()) as { idempotentReplay: boolean };
        expect(replayJson.idempotentReplay).toBe(true);
      } finally {
        if (prevSslPass === undefined) delete process.env.SSLCOMMERZ_STORE_PASSWD;
        else process.env.SSLCOMMERZ_STORE_PASSWD = prevSslPass;
      }

      // bKash HMAC webhook
      const bkashOrderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 }],
          customer: {
            fullName: 'Nabila Rahman',
            phone: '01911223344',
            deliveryZone: 'Inside Dhaka',
            district: 'Dhaka',
            areaOrUpazila: 'Mirpur',
            streetAddress: 'Mirpur DOHS, Dhaka',
          },
          paymentMethod: 'bKash',
          paymentFlow: 'gateway',
          paymentProvider: 'bkash',
        }),
      });
      const { order: bkashOrder } = (await bkashOrderRes.json()) as {
        order: { id: string; totalBdt: number };
      };
      const bkashSig = computeHmacSha256Hex(
        `${bkashOrder.id}|BK_PAY_1|BK_TRX_1|Completed|${bkashOrder.totalBdt}`,
        'test_sandbox_hmac_secret_2026'
      );
      const bkashIpnRes = await fetch(`${srv.baseUrl}/api/v1/payments/bkash/ipn`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-bkash-signature': bkashSig,
        },
        body: JSON.stringify({
          merchantInvoiceNumber: bkashOrder.id,
          paymentID: 'BK_PAY_1',
          trxID: 'BK_TRX_1',
          transactionStatus: 'Completed',
          amount: String(bkashOrder.totalBdt),
        }),
      });
      expect(bkashIpnRes.status).toBe(200);
      expect(((await bkashIpnRes.json()) as { paymentStatus: string }).paymentStatus).toBe('Paid');

      // 5. Private Admin Notes, Payment Status Override, Refunds & Redaction from Customer/Guest views
      const noteRes = await fetch(`${srv.baseUrl}/api/v1/admin/orders/${sslOrder.id}/notes`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ note: 'VIP fragile glass dropper packaging requested.' }),
      });
      expect(noteRes.status).toBe(201);

      const refundRes = await fetch(`${srv.baseUrl}/api/v1/admin/orders/${sslOrder.id}/refunds`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          amountBdt: 300,
          reason: 'Promo courtesy partial refund',
          method: 'SSLCOMMERZ',
        }),
      });
      expect(refundRes.status).toBe(201);
      const refundJson = (await refundRes.json()) as {
        order: { paymentStatus: string; refundedAmountBdt: number };
      };
      expect(refundJson.order.paymentStatus).toBe('Partially Refunded');
      expect(refundJson.order.refundedAmountBdt).toBe(300);

      // Admin store includes internalNotes
      const adminStoreAfter = (await (
        await fetch(`${srv.baseUrl}/api/v1/admin/store`, { headers: authHeaders })
      ).json()) as {
        orders: Array<{ id: string; internalNotes?: Array<{ note: string }> }>;
      };
      expect(
        adminStoreAfter.orders.find((o) => o.id === sslOrder.id)?.internalNotes?.[0]?.note
      ).toContain('VIP fragile');

      // 6. Phone-verified guest tracking & redaction + self-service cancellation
      const phoneOnlyTrack = await fetch(`${srv.baseUrl}/api/v1/orders/track/01788112233`);
      expect(phoneOnlyTrack.status).toBe(400);

      const unverifiedTrack = await fetch(`${srv.baseUrl}/api/v1/orders/track/${sslOrder.id}`);
      expect(unverifiedTrack.status).toBe(200);
      const unverifiedJson = (await unverifiedTrack.json()) as {
        requiresPhoneVerification: boolean;
        order: { customer?: unknown; internalNotes?: unknown };
      };
      expect(unverifiedJson.requiresPhoneVerification).toBe(true);
      expect(unverifiedJson.order.customer).toBeUndefined();
      expect(unverifiedJson.order.internalNotes).toBeUndefined();

      const wrongPhoneTrack = await fetch(`${srv.baseUrl}/api/v1/orders/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: sslOrder.id, phone: '01700000000' }),
      });
      expect(wrongPhoneTrack.status).toBe(403);

      const verifiedTrack = await fetch(`${srv.baseUrl}/api/v1/orders/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: sslOrder.id, phone: '01788112233' }),
      });
      expect(verifiedTrack.status).toBe(200);
      const verifiedJson = (await verifiedTrack.json()) as {
        order: {
          customer: { fullName: string; phone: string };
          internalNotes?: unknown;
          refundedAmountBdt?: number;
        };
      };
      expect(verifiedJson.order.customer.fullName).toBe('Sabrina Chowdhury');
      expect(verifiedJson.order.refundedAmountBdt).toBe(300);
      expect(verifiedJson.order.internalNotes).toBeUndefined();

      // Guest self-service cancellation while Confirmed -> 200
      const cancelSelfRes = await fetch(
        `${srv.baseUrl}/api/v1/orders/${sslOrder.id}/cancel-request`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: '01788112233',
            reason: 'Travelling out of Dhaka this week',
          }),
        }
      );
      expect(cancelSelfRes.status).toBe(200);
      const cancelSelfJson = (await cancelSelfRes.json()) as {
        order: { status: string; internalNotes?: unknown };
      };
      expect(cancelSelfJson.order.status).toBe('Cancelled');
      expect(cancelSelfJson.order.internalNotes).toBeUndefined();
    } finally {
      if (prevSandboxSecret === undefined) delete process.env.PAYMENT_SANDBOX_SIGNING_SECRET;
      else process.env.PAYMENT_SANDBOX_SIGNING_SECRET = prevSandboxSecret;
    }
  });

  it('enforces customer password authentication, password reset flow, suspension blocking, review photo/anti-spam rules, RBAC permissions, and audit logs', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // 1. Customer registers with password
    const regRes = await fetch(`${srv.baseUrl}/api/v1/customers/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Tasnia Farin',
        phone: '01777889900',
        email: 'tasnia@example.com',
        password: 'MySecretPassword#1',
        savedZone: 'Inside Dhaka',
        savedArea: 'Banani',
        savedAddress: 'Road 12, House 8, Banani',
      }),
    });
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as {
      token: string;
      customer: { id: string; phone: string; accountStatus?: string };
    };
    expect(regJson.token.length).toBeGreaterThan(20);

    // Wrong password -> 401
    const badLogin = await fetch(`${srv.baseUrl}/api/v1/customers/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01777889900', password: 'wrongpassword' }),
    });
    expect(badLogin.status).toBe(401);

    // 2. Two-step password reset flow
    const resetReq = await fetch(`${srv.baseUrl}/api/v1/customers/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01777889900' }),
    });
    expect(resetReq.status).toBe(200);
    const resetReqJson = (await resetReq.json()) as { resetCodePreview?: string };
    expect(resetReqJson.resetCodePreview).toBeTruthy();

    const resetConfirm = await fetch(`${srv.baseUrl}/api/v1/customers/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01777889900',
        code: resetReqJson.resetCodePreview,
        newPassword: 'UpdatedPassword#2026',
      }),
    });
    expect(resetConfirm.status).toBe(200);

    const newLoginRes = await fetch(`${srv.baseUrl}/api/v1/customers/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01777889900', password: 'UpdatedPassword#2026' }),
    });
    expect(newLoginRes.status).toBe(200);
    const newLoginJson = (await newLoginRes.json()) as { token: string };

    // Profile PATCH requires matching token -> mismatched phone/no auth fails
    const patchOk = await fetch(
      `${srv.baseUrl}/api/v1/customers/${encodeURIComponent(regJson.customer.id)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${newLoginJson.token}`,
        },
        body: JSON.stringify({
          fullName: 'Tasnia Farin Rahman',
          email: 'tasnia.updated@example.com',
        }),
      }
    );
    expect(patchOk.status).toBe(200);

    // 3. Review submission: reject spam links (400), accept valid photo review (201), reject duplicate (409)
    const spamReview = await fetch(
      `${srv.baseUrl}/api/v1/products/prod-cosrx-snail-essence/reviews`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: 'Spammer',
          rating: 5,
          comment: 'Visit https://spam.example.com for cheap replicas!',
        }),
      }
    );
    expect(spamReview.status).toBe(400);

    const photoReview = await fetch(
      `${srv.baseUrl}/api/v1/products/prod-cosrx-snail-essence/reviews`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${newLoginJson.token}`,
        },
        body: JSON.stringify({
          authorName: 'Tasnia Farin Rahman',
          location: 'Dhaka',
          rating: 5,
          title: 'Glass skin hydration',
          comment: 'Super soothing essence with zero stickiness under sunscreen.',
          skinType: 'Sensitive Skin',
          customerPhone: '01777889900',
          images: [
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
          ],
        }),
      }
    );
    expect(photoReview.status).toBe(201);

    const dupReview = await fetch(
      `${srv.baseUrl}/api/v1/products/prod-cosrx-snail-essence/reviews`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${newLoginJson.token}`,
        },
        body: JSON.stringify({
          authorName: 'Tasnia Farin Rahman',
          rating: 5,
          comment: 'Trying to submit a duplicate review for the same product.',
          customerPhone: '01777889900',
        }),
      }
    );
    expect(dupReview.status).toBe(409);

    // 4. Admin bootstrap (Super Admin) -> suspend customer -> verify 403 on sign-in
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SuperOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token: superToken, user: superUser } = (await bootRes.json()) as {
      token: string;
      user: { id: string; role: string };
    };
    const superHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superToken}`,
    };

    const suspendRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/customers/${encodeURIComponent(regJson.customer.id)}/status`,
      {
        method: 'PATCH',
        headers: superHeaders,
        body: JSON.stringify({ accountStatus: 'suspended' }),
      }
    );
    expect(suspendRes.status).toBe(200);

    const suspendedSignIn = await fetch(`${srv.baseUrl}/api/v1/customers/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01777889900', password: 'UpdatedPassword#2026' }),
    });
    expect(suspendedSignIn.status).toBe(403);

    // 5. RBAC: Super Admin creates an Order Manager staff account & cannot delete the last Super Admin
    const delLastSuper = await fetch(
      `${srv.baseUrl}/api/v1/admin/users/${encodeURIComponent(superUser.id)}`,
      { method: 'DELETE', headers: superHeaders }
    );
    expect(delLastSuper.status).toBeGreaterThanOrEqual(400);

    const createOrderMgrRes = await fetch(`${srv.baseUrl}/api/v1/admin/users`, {
      method: 'PUT',
      headers: superHeaders,
      body: JSON.stringify({
        name: 'Tariq Order Ops',
        email: 'orders.staff@junihacare.com',
        role: 'Order Manager',
        active: true,
        password: 'StaffPass#2026',
      }),
    });
    expect(createOrderMgrRes.status).toBe(200);

    // Order Manager signs in with email & password
    const staffLoginRes = await fetch(`${srv.baseUrl}/api/v1/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'orders.staff@junihacare.com',
        password: 'StaffPass#2026',
      }),
    });
    expect(staffLoginRes.status).toBe(200);
    const { token: orderMgrToken } = (await staffLoginRes.json()) as { token: string };
    const orderMgrHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${orderMgrToken}`,
    };

    // Order Manager CAN manage orders (200), CANNOT manage RBAC users (403) or delete products (403)
    const orderUpdateAllowed = await fetch(`${srv.baseUrl}/api/v1/admin/orders/JC-1041/status`, {
      method: 'PATCH',
      headers: orderMgrHeaders,
      body: JSON.stringify({ status: 'Processing' }),
    });
    expect(orderUpdateAllowed.status).toBe(200);

    const forbiddenRbac = await fetch(`${srv.baseUrl}/api/v1/admin/users`, {
      headers: orderMgrHeaders,
    });
    expect(forbiddenRbac.status).toBe(403);

    const forbiddenProductDel = await fetch(
      `${srv.baseUrl}/api/v1/admin/products/prod-cosrx-snail-essence`,
      { method: 'DELETE', headers: orderMgrHeaders }
    );
    expect(forbiddenProductDel.status).toBe(403);

    // Reports endpoint zeroes profit breakdown for Order Manager, includes profit for Super Admin
    const mgrReports = (await (
      await fetch(`${srv.baseUrl}/api/v1/admin/reports`, { headers: orderMgrHeaders })
    ).json()) as {
      profit: {
        grossRevenueBdt: number;
        estimatedCogsBdt: number;
        grossProfitBdt: number;
        productMargins: unknown[];
      };
    };
    expect(mgrReports.profit.grossRevenueBdt).toBe(0);
    expect(mgrReports.profit.estimatedCogsBdt).toBe(0);
    expect(mgrReports.profit.grossProfitBdt).toBe(0);
    expect(mgrReports.profit.productMargins).toEqual([]);

    const superReports = (await (
      await fetch(`${srv.baseUrl}/api/v1/admin/reports`, { headers: superHeaders })
    ).json()) as {
      profit: {
        grossRevenueBdt: number;
        productMargins: unknown[];
      };
    };
    expect(superReports.profit.grossRevenueBdt).toBeGreaterThan(0);
    expect(superReports.profit.productMargins.length).toBeGreaterThan(0);

    // 6. Audit logs record staff actions without exposing secrets/passwords
    const auditRes = await fetch(`${srv.baseUrl}/api/v1/admin/audit-logs?page=1&pageSize=20`, {
      headers: superHeaders,
    });
    expect(auditRes.status).toBe(200);
    const auditJson = (await auditRes.json()) as {
      items: Array<{ action: string; summary: string }>;
      total: number;
    };
    expect(auditJson.total).toBeGreaterThan(0);
    const serializedAudit = JSON.stringify(auditJson);
    expect(serializedAudit).not.toContain('StaffPass#2026');
    expect(serializedAudit).not.toContain('SuperOwner#2026');
  });

  it('persists and validates Theme Settings, Branding, Languages, Scheduled Banners, Navigation Tree, and all 7 CMS Static Pages', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // Bootstrap Super Admin
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'WebsiteOwner#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token: adminToken } = (await bootRes.json()) as { token: string };
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    };

    const initialCat = (await (
      await fetch(`${srv.baseUrl}/api/v1/catalog`)
    ).json()) as {
      settings: Record<string, unknown> & {
        navigationItems: Array<{
          id: string;
          parentId?: string | null;
          target: string;
          label: string;
          labelBn: string;
          enabled: boolean;
          pinnedInTopBar: boolean;
          sortOrder: number;
          customUrl?: string;
        }>;
        homepageSections: Array<Record<string, unknown>>;
        staticPages?: Record<string, Record<string, unknown>>;
        themeSettings?: {
          draft: Record<string, string>;
          published: Record<string, string>;
        };
      };
    };

    const baseSettings = initialCat.settings;

    // 1. Reject invalid HEX theme colour -> 400
    const badHexRes = await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        ...baseSettings,
        themeSettings: {
          draft: { ...baseSettings.themeSettings?.draft, primaryColor: 'not-a-hex' },
          published: baseSettings.themeSettings?.published,
        },
      }),
    });
    expect(badHexRes.status).toBe(400);

    // 2. Reject circular parent-child navigation menu -> 400
    const cycleNavRes = await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        ...baseSettings,
        navigationItems: [
          {
            id: 'nav-a',
            parentId: 'nav-b',
            target: 'shop',
            label: 'Menu A',
            labelBn: 'মেনু এ',
            enabled: true,
            pinnedInTopBar: true,
            sortOrder: 1,
          },
          {
            id: 'nav-b',
            parentId: 'nav-a',
            target: 'brands',
            label: 'Menu B',
            labelBn: 'মেনু বি',
            enabled: true,
            pinnedInTopBar: false,
            sortOrder: 2,
          },
        ],
      }),
    });
    expect(cycleNavRes.status).toBe(400);

    // 3. Reject unsafe banner CTA URL -> 400
    const badBannerRes = await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        ...baseSettings,
        banners: [
          {
            id: 'ban-bad',
            title: 'Unsafe Banner',
            desktopImageUrl: 'https://example.com/banner.jpg',
            ctaUrl: 'javascript:alert(1)',
            position: 'shop-top',
            active: true,
            sortOrder: 1,
          },
        ],
      }),
    });
    expect(badBannerRes.status).toBe(400);

    // 4. Valid update across Theme (draft + published), Branding, Language disable, Scheduled Banners,
    //    Hierarchical Navigation Tree, and all 7 CMS Static Pages (with XSS sanitization)
    const validUpdateRes = await fetch(`${srv.baseUrl}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        ...baseSettings,
        storeName: 'JUNIHA CARE STUDIO',
        tagline: 'Verified Asian Skincare',
        taglineBn: 'যাচাইকৃত এশিয়ান স্কিনকেয়ার',
        logoUrl: 'https://example.com/logo-main.png',
        footerLogoUrl: 'https://example.com/logo-footer.png',
        faviconUrl: 'https://example.com/favicon.png',
        socialLinks: {
          ...(baseSettings.socialLinks as Record<string, string>),
          youtube: 'https://youtube.com/@junihacare',
        },
        languageSettings: {
          banglaEnabled: false,
          defaultLocale: 'en',
        },
        themeSettings: {
          draft: {
            ...(baseSettings.themeSettings?.draft ?? {}),
            primaryColor: '#3b1d4a',
            buttonColor: '#b5126f',
            linkHoverColor: '#7a0c4b',
          },
          published: {
            ...(baseSettings.themeSettings?.published ?? {}),
            primaryColor: '#4a153b',
            backgroundColor: '#fffaf7',
            buttonColor: '#b5126f',
            linkHoverColor: '#7a0c4b',
          },
        },
        banners: [
          {
            id: 'ban-shop-top',
            title: 'Hydration Week',
            titleBn: 'হাইড্রেশন সপ্তাহ',
            subtitle: 'Shop authentic hyaluronic essences',
            desktopImageUrl: 'https://example.com/shop-top-desktop.jpg',
            mobileImageUrl: 'https://example.com/shop-top-mobile.jpg',
            ctaText: 'Shop Serums',
            ctaUrl: '/categories/serums',
            position: 'shop-top',
            startsAt: '2020-01-01T00:00:00.000Z',
            expiresAt: '2035-01-01T00:00:00.000Z',
            active: true,
            sortOrder: 1,
          },
        ],
        navigationItems: [
          {
            id: 'nav-parent',
            parentId: null,
            target: 'shop',
            label: 'Shop Skincare',
            labelBn: 'স্কিনকেয়ার শপ',
            enabled: true,
            pinnedInTopBar: true,
            sortOrder: 1,
          },
          {
            id: 'nav-child',
            parentId: 'nav-parent',
            target: 'brands',
            label: 'Brands',
            labelBn: 'ব্র্যান্ডস',
            enabled: true,
            pinnedInTopBar: false,
            sortOrder: 2,
          },
        ],
        staticPages: {
          about: {
            title: 'About Juniha Care',
            titleBn: 'জুনিহা কেয়ার সম্পর্কে',
            subtitle: 'Our promise',
            body: '<h2>Authenticity</h2><script>alert(1)</script><p onclick="evil()">Direct sourcing <a href="https://junihacare.com">learn more</a></p>',
            bodyBn: '<p>১০০% অরিজিনাল</p>',
            seoTitle: 'About Us | JUNIHA CARE',
            seoTitleBn: 'আমাদের সম্পর্কে | জুনিহা কেয়ার',
            seoDescription: 'Learn about our sourcing standards.',
            seoDescriptionBn: 'আমাদের সোর্সিং সম্পর্কে জানুন।',
          },
          contact: {
            title: 'Contact Our Team',
            titleBn: 'যোগাযোগ করুন',
            subtitle: 'Dhaka flagship & WhatsApp support',
            body: '<p>Reach us 10 AM to 8 PM <a href="javascript:alert(1)">bad</a></p>',
            seoTitle: 'Contact | JUNIHA CARE',
            seoDescription: 'Customer support channels in Dhaka.',
          },
          faq: {
            title: 'Frequently Asked Questions',
            body: '<h2>Delivery</h2><p>Inside Dhaka in 24-48h.</p>',
          },
          shipping: {
            title: 'Shipping Policy',
            body: '<p>Nationwide courier service.</p>',
          },
          returns: {
            title: 'Return & Refund Policy',
            body: '<p>Sealed items within 7 days.</p>',
          },
          privacy: {
            title: 'Privacy Policy',
            body: '<p>Your personal data stays protected.</p>',
          },
          terms: {
            title: 'Terms & Conditions',
            body: '<p>Standard BDT retail terms.</p>',
          },
        },
      }),
    });
    expect(validUpdateRes.status).toBe(200);
    const updatedSettingsJson = (await validUpdateRes.json()) as {
      settings: {
        storeName: string;
        languageSettings: { banglaEnabled: boolean; defaultLocale: string };
        themeSettings: {
          draft: { primaryColor: string };
          published: { primaryColor: string };
        };
        banners: Array<{ id: string; position: string }>;
        navigationItems: Array<{ id: string; parentId?: string | null }>;
        staticPages: Record<string, { title: string; body: string; seoTitle?: string }>;
      };
    };

    expect(updatedSettingsJson.settings.storeName).toBe('JUNIHA CARE STUDIO');
    expect(updatedSettingsJson.settings.languageSettings.banglaEnabled).toBe(false);
    expect(updatedSettingsJson.settings.themeSettings.draft.primaryColor).toBe('#3B1D4A');
    expect(updatedSettingsJson.settings.themeSettings.published.primaryColor).toBe('#4A153B');
    expect(updatedSettingsJson.settings.banners[0]?.id).toBe('ban-shop-top');
    expect(updatedSettingsJson.settings.navigationItems[1]?.parentId).toBe('nav-parent');

    // Verify XSS sanitization & SEO fields across static pages including contact
    expect(updatedSettingsJson.settings.staticPages.about?.body).not.toContain('<script');
    expect(updatedSettingsJson.settings.staticPages.about?.body).not.toContain('onclick');
    expect(updatedSettingsJson.settings.staticPages.about?.seoTitle).toBe('About Us | JUNIHA CARE');
    expect(updatedSettingsJson.settings.staticPages.contact?.title).toBe('Contact Our Team');
    expect(updatedSettingsJson.settings.staticPages.contact?.body).not.toContain('javascript:');
    expect(Object.keys(updatedSettingsJson.settings.staticPages)).toEqual(
      expect.arrayContaining(['about', 'contact', 'faq', 'shipping', 'returns', 'privacy', 'terms'])
    );

    // 5. Public catalog reflects published theme, banners, nav, and staticPages
    const refreshedCatalog = (await (
      await fetch(`${srv.baseUrl}/api/v1/catalog`)
    ).json()) as {
      settings: {
        storeName: string;
        faviconUrl?: string;
        socialLinks?: { youtube?: string };
        themeSettings?: { published: { primaryColor: string } };
      };
    };
    expect(refreshedCatalog.settings.storeName).toBe('JUNIHA CARE STUDIO');
    expect(refreshedCatalog.settings.faviconUrl).toBe('https://example.com/favicon.png');
    expect(refreshedCatalog.settings.socialLinks?.youtube).toBe('https://youtube.com/@junihacare');
    expect(refreshedCatalog.settings.themeSettings?.published.primaryColor).toBe('#4A153B');

    // 6. Bilingual + SEO fields on Category & Brand persist cleanly
    const catCreateRes = await fetch(`${srv.baseUrl}/api/v1/admin/categories`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        name: 'Essences',
        nameBn: 'এসেন্স',
        description: 'Hydrating essence collection',
        descriptionBn: 'হাইড্রেটিং এসেন্স সংগ্রহ',
        sortOrder: 12,
        active: true,
        seoTitle: 'Korean Essences BD',
        seoTitleBn: 'কোরিয়ান এসেন্স',
        seoDescription: 'Authentic essences in Bangladesh.',
        seoDescriptionBn: 'বাংলাদেশে অরিজিনাল এসেন্স।',
      }),
    });
    expect(catCreateRes.status).toBe(200);
    const catCreated = (await catCreateRes.json()) as {
      category: { nameBn: string; seoTitle?: string; seoTitleBn?: string };
    };
    expect(catCreated.category.nameBn).toBe('এসেন্স');
    expect(catCreated.category.seoTitle).toBe('Korean Essences BD');
    expect(catCreated.category.seoTitleBn).toBe('কোরিয়ান এসেন্স');
  });

  it('prevents spoofed verified-purchase reviews on cancelled orders and enforces combo schema dates/units', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // Bootstrap admin
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'VerifyCombo#2026' }),
    });
    expect(bootRes.status).toBe(201);
    const { token } = (await bootRes.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // Place and cancel an order
    const orderRes = await fetch(`${srv.baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          { productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 },
        ],
        customer: {
          fullName: 'Cancelled Buyer',
          phone: '01788990011',
          deliveryZone: 'Inside Dhaka',
          areaOrDistrict: 'Banani',
          streetAddress: 'Road 7, Block F, Banani',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    });
    expect(orderRes.status).toBe(201);
    const { order } = (await orderRes.json()) as { order: { id: string } };

    const cancelRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/orders/${encodeURIComponent(order.id)}/status`,
      {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ status: 'Cancelled' }),
      }
    );
    expect(cancelRes.status).toBe(200);

    // Submitting a review referencing the cancelled order AND attempting to inject verifiedPurchase: true must NOT mark verifiedPurchase
    const reviewRes = await fetch(
      `${srv.baseUrl}/api/v1/products/prod-rose-niacinamide-serum/reviews`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: 'Cancelled Buyer',
          rating: 5,
          comment: 'Trying to mark verified purchase on a cancelled order.',
          orderId: order.id,
          customerPhone: '01788990011',
          verifiedPurchase: true,
        }),
      }
    );
    expect(reviewRes.status).toBe(201);
    const reviewJson = (await reviewRes.json()) as { review: { verifiedPurchase: boolean } };
    expect(reviewJson.review.verifiedPurchase).toBe(false);

    // Combo API rejects inverted start/expiry dates
    const badComboRes = await fetch(`${srv.baseUrl}/api/v1/admin/combos`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        id: 'combo-bad-window',
        title: 'Bad Window Combo',
        titleBn: 'খারাপ তারিখ',
        subtitle: '2x Serum',
        items: [
          { productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 2 },
        ],
        bundlePriceBdt: 3600,
        startsAt: '2026-12-25',
        expiresAt: '2026-12-10',
        active: true,
      }),
    });
    expect(badComboRes.status).toBe(400);

    // Combo API accepts valid 2-pack combo
    const goodComboRes = await fetch(`${srv.baseUrl}/api/v1/admin/combos`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        id: 'combo-valid-twopack',
        title: 'Anua Serum Twin Pack',
        titleBn: 'আনুয়া ট্যুইন প্যাক',
        subtitle: '2x Rose Niacinamide Serum',
        items: [
          { productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 2 },
        ],
        bundlePriceBdt: 3800,
        startsAt: '2026-01-01',
        expiresAt: '2026-12-31',
        active: true,
      }),
    });
    expect(goodComboRes.status).toBe(200);
  });
});





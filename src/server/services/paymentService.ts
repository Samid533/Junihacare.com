import crypto from 'node:crypto';
import type {
  Order,
  PaymentGatewayMode,
  PaymentProvider,
  PaymentStatus,
  PaymentTransaction,
  RefundRecord,
} from '../../types/store.ts';
import { normalizePaymentSettings } from '../../utils/paymentHelpers.ts';
import type {
  IServerStoreRepository,
  ServerStoreState,
} from '../repositories/storeRepository.ts';
import { restoreCancelledOrderInDraft } from './inventoryService.ts';

/**
 * Strict allowlist of official Bangladesh payment gateway hosts.
 * Prevents SSRF by ensuring outbound requests only reach verified provider domains.
 */
const ALLOWED_GATEWAY_HOSTS = new Set<string>([
  'sandbox.sslcommerz.com',
  'securepay.sslcommerz.com',
  'tokenized.sandbox.bka.sh',
  'tokenized.pay.bka.sh',
  'sandbox.mynagad.com',
  'api.mynagad.com',
]);

function assertSafeGatewayUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error(`Unsafe gateway protocol blocked: ${parsed.protocol}`);
  }
  if (!ALLOWED_GATEWAY_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Unrecognized gateway host blocked: ${parsed.hostname}`);
  }
  return parsed;
}

const EPHEMERAL_SANDBOX_SECRET = crypto.randomBytes(32).toString('hex');

function getSandboxSigningSecret(): string {
  return process.env.PAYMENT_SANDBOX_SIGNING_SECRET?.trim() || EPHEMERAL_SANDBOX_SECRET;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (!cleanA || cleanA.length !== cleanB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(cleanA, 'utf8'), Buffer.from(cleanB, 'utf8'));
}

export function computeSslCommerzVerifySign(
  payload: Record<string, string>,
  storePasswd: string
): string | null {
  const verifyKeyRaw = payload.verify_key;
  if (!verifyKeyRaw) return null;
  const keys = verifyKeyRaw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  if (keys.length === 0) return null;

  const map: Record<string, string> = {};
  for (const key of keys) {
    map[key] = payload[key] ?? '';
  }
  map.store_passwd = crypto.createHash('md5').update(storePasswd, 'utf8').digest('hex');

  const sorted = Object.keys(map).sort();
  const hashString = sorted.map((k) => `${k}=${map[k]}`).join('&');
  return crypto.createHash('md5').update(hashString, 'utf8').digest('hex');
}

export function verifySslCommerzIpnSignature(
  payload: Record<string, string>,
  storePasswd: string
): boolean {
  const receivedSign = payload.verify_sign;
  if (!receivedSign || !storePasswd) return false;
  const expected = computeSslCommerzVerifySign(payload, storePasswd);
  if (!expected) return false;
  return timingSafeHexEqual(receivedSign, expected);
}

export function computeHmacSha256Hex(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

function signSandboxPayload(parts: Record<string, string | number>): string {
  const canonical = Object.keys(parts)
    .sort()
    .map((k) => `${k}=${String(parts[k])}`)
    .join('|');
  return computeHmacSha256Hex(canonical, getSandboxSigningSecret());
}

function verifySandboxSignature(
  parts: Record<string, string | number>,
  signature?: string
): boolean {
  if (!signature) return false;
  const expected = signSandboxPayload(parts);
  return timingSafeHexEqual(expected, signature);
}

function signNagadPayload(dataJson: string, privateKeyPem: string): string {
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(dataJson, 'utf8');
  signer.end();
  return signer.sign(privateKeyPem, 'base64');
}

function encryptNagadPayload(dataJson: string, pgPublicKeyPem: string): string {
  return crypto
    .publicEncrypt(
      {
        key: pgPublicKeyPem,
        padding: crypto.constants.RSA_PKCS1_PADDING,
      },
      Buffer.from(dataJson, 'utf8')
    )
    .toString('base64');
}

function decryptNagadPayload(cipherBase64: string, merchantPrivateKeyPem: string): string {
  return crypto
    .privateDecrypt(
      {
        key: merchantPrivateKeyPem,
        padding: crypto.constants.RSA_PKCS1_PADDING,
      },
      Buffer.from(cipherBase64, 'base64')
    )
    .toString('utf8');
}

function verifyNagadSignature(
  dataJson: string,
  signatureBase64: string,
  pgPublicKeyPem: string
): boolean {
  if (!signatureBase64 || !pgPublicKeyPem) return false;
  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(dataJson, 'utf8');
    verifier.end();
    return verifier.verify(pgPublicKeyPem, signatureBase64, 'base64');
  } catch {
    return false;
  }
}

export interface GatewayConfigReadiness {
  sslcommerzConfigured: boolean;
  bkashConfigured: boolean;
  nagadConfigured: boolean;
  activeMode: PaymentGatewayMode;
}

export interface InitiateGatewaySessionResult {
  ok: true;
  transaction: PaymentTransaction;
  gatewayUrl?: string;
  requiresSandboxAction: boolean;
  sandboxSession?: {
    transactionId: string;
    orderId: string;
    provider: 'sslcommerz' | 'bkash' | 'nagad';
    amountBdt: number;
    currency: 'BDT';
    gatewaySessionId: string;
    initSignature: string;
  };
}

export function resolveOnlineProviderForOrder(
  order: Order,
  requestedProvider?: 'sslcommerz' | 'bkash' | 'nagad'
): 'sslcommerz' | 'bkash' | 'nagad' | null {
  if (requestedProvider) return requestedProvider;
  if (order.paymentProvider === 'sslcommerz' || order.paymentMethod === 'SSLCOMMERZ') {
    return 'sslcommerz';
  }
  if (order.paymentProvider === 'bkash' || (order.paymentMethod === 'bKash' && order.paymentFlow !== 'manual')) {
    return 'bkash';
  }
  if (order.paymentProvider === 'nagad' || (order.paymentMethod === 'Nagad' && order.paymentFlow !== 'manual')) {
    return 'nagad';
  }
  if (order.paymentMethod === 'Card') {
    return 'sslcommerz';
  }
  return null;
}

export function createPaymentService(repo: IServerStoreRepository) {
  const getGatewayReadiness = (): GatewayConfigReadiness => {
    const state = repo.read();
    const cfg = normalizePaymentSettings(state.settings);
    return {
      sslcommerzConfigured: Boolean(
        process.env.SSLCOMMERZ_STORE_ID?.trim() && process.env.SSLCOMMERZ_STORE_PASSWD?.trim()
      ),
      bkashConfigured: Boolean(
        process.env.BKASH_APP_KEY?.trim() &&
          process.env.BKASH_APP_SECRET?.trim() &&
          process.env.BKASH_USERNAME?.trim() &&
          process.env.BKASH_PASSWORD?.trim()
      ),
      nagadConfigured: Boolean(
        process.env.NAGAD_MERCHANT_ID?.trim() &&
          process.env.NAGAD_MERCHANT_PRIVATE_KEY?.trim() &&
          process.env.NAGAD_PG_PUBLIC_KEY?.trim()
      ),
      activeMode: cfg.gatewayMode,
    };
  };

  const ensurePaymentArrays = (draft: ServerStoreState) => {
    if (!Array.isArray(draft.paymentTransactions)) draft.paymentTransactions = [];
    if (!Array.isArray(draft.processedWebhookKeys)) draft.processedWebhookKeys = [];
  };

  const getPublicAppOrigin = (originOverride?: string): string => {
    const base =
      originOverride?.trim() ||
      process.env.APP_URL?.trim() ||
      'http://localhost:3000';
    return base.replace(/\/+$/, '');
  };

  const callSslCommerzInitiate = async (
    order: Order,
    mode: PaymentGatewayMode,
    appOrigin: string
  ): Promise<{ gatewayUrl: string; sessionKey: string } | null> => {
    const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim();
    const storePasswd = process.env.SSLCOMMERZ_STORE_PASSWD?.trim();
    if (!storeId || !storePasswd) return null;

    const baseHost =
      mode === 'production'
        ? 'https://securepay.sslcommerz.com'
        : 'https://sandbox.sslcommerz.com';
    const endpoint = assertSafeGatewayUrl(`${baseHost}/gwprocess/v4/api.php`);

    const params = new URLSearchParams({
      store_id: storeId,
      store_passwd: storePasswd,
      total_amount: String(order.totalBdt),
      currency: 'BDT',
      tran_id: order.id,
      success_url: `${appOrigin}/api/v1/payments/sslcommerz/callback?outcome=success`,
      fail_url: `${appOrigin}/api/v1/payments/sslcommerz/callback?outcome=fail`,
      cancel_url: `${appOrigin}/api/v1/payments/sslcommerz/callback?outcome=cancel`,
      ipn_url: `${appOrigin}/api/v1/payments/sslcommerz/ipn`,
      shipping_method: 'Courier',
      product_name: order.items.map((i) => i.productName).join(', ').slice(0, 200) || 'Juniha Care Beauty Order',
      product_category: 'Skincare & Cosmetics',
      product_profile: 'physical-goods',
      cus_name: order.customer.fullName,
      cus_email: order.customer.email || 'care@junihacare.com',
      cus_add1: order.customer.streetAddress,
      cus_city: order.customer.district || 'Dhaka',
      cus_country: 'Bangladesh',
      cus_phone: order.customer.phone,
    });

    const resp = await fetch(endpoint.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      status?: string;
      GatewayPageURL?: string;
      sessionkey?: string;
      failedreason?: string;
    };

    if (!resp.ok || data.status !== 'SUCCESS' || !data.GatewayPageURL) {
      throw new Error(data.failedreason || 'SSLCOMMERZ gateway session could not be created.');
    }

    return {
      gatewayUrl: data.GatewayPageURL,
      sessionKey: data.sessionkey || `ssl_${order.id}_${Date.now()}`,
    };
  };

  const callSslCommerzValidator = async (
    valId: string,
    mode: PaymentGatewayMode
  ): Promise<{
    valid: boolean;
    tranId?: string;
    amount?: number;
    currency?: string;
    bankTranId?: string;
    rawStatus?: string;
  }> => {
    const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim();
    const storePasswd = process.env.SSLCOMMERZ_STORE_PASSWD?.trim();
    if (!storeId || !storePasswd) {
      return { valid: false, rawStatus: 'MISSING_CREDENTIALS' };
    }

    const baseHost =
      mode === 'production'
        ? 'https://securepay.sslcommerz.com'
        : 'https://sandbox.sslcommerz.com';
    const url = assertSafeGatewayUrl(`${baseHost}/validator/api/validationserverAPI.php`);
    url.searchParams.set('val_id', valId);
    url.searchParams.set('store_id', storeId);
    url.searchParams.set('store_passwd', storePasswd);
    url.searchParams.set('format', 'json');

    const resp = await fetch(url.toString());
    const json = (await resp.json().catch(() => ({}))) as {
      status?: string;
      tran_id?: string;
      currency_type?: string;
      currency?: string;
      amount?: string | number;
      currency_amount?: string | number;
      bank_tran_id?: string;
    };

    const status = String(json.status ?? '').toUpperCase();
    const amount = Number(json.currency_amount ?? json.amount ?? 0);
    const currency = String(json.currency_type ?? json.currency ?? '').toUpperCase();

    return {
      valid: status === 'VALID' || status === 'VALIDATED',
      tranId: json.tran_id,
      amount: Number.isFinite(amount) ? Math.round(amount) : 0,
      currency,
      bankTranId: json.bank_tran_id,
      rawStatus: status,
    };
  };

  const callBkashGrantToken = async (mode: PaymentGatewayMode): Promise<string | null> => {
    const appKey = process.env.BKASH_APP_KEY?.trim();
    const appSecret = process.env.BKASH_APP_SECRET?.trim();
    const username = process.env.BKASH_USERNAME?.trim();
    const password = process.env.BKASH_PASSWORD?.trim();
    if (!appKey || !appSecret || !username || !password) return null;

    const base =
      mode === 'production'
        ? 'https://tokenized.pay.bka.sh/v1.2.0-beta'
        : 'https://tokenized.sandbox.bka.sh/v1.2.0-beta';
    const url = assertSafeGatewayUrl(`${base}/tokenized/checkout/token/grant`);
    const resp = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        username,
        password,
      },
      body: JSON.stringify({ app_key: appKey, app_secret: appSecret }),
    });
    const json = (await resp.json().catch(() => ({}))) as { id_token?: string; statusMessage?: string };
    if (!resp.ok || !json.id_token) {
      throw new Error(json.statusMessage || 'bKash token grant failed.');
    }
    return json.id_token;
  };

  const callBkashCreate = async (
    order: Order,
    mode: PaymentGatewayMode,
    appOrigin: string
  ): Promise<{ gatewayUrl: string; paymentId: string } | null> => {
    const idToken = await callBkashGrantToken(mode);
    const appKey = process.env.BKASH_APP_KEY?.trim();
    if (!idToken || !appKey) return null;

    const base =
      mode === 'production'
        ? 'https://tokenized.pay.bka.sh/v1.2.0-beta'
        : 'https://tokenized.sandbox.bka.sh/v1.2.0-beta';
    const url = assertSafeGatewayUrl(`${base}/tokenized/checkout/create`);
    const resp = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: idToken,
        'X-APP-Key': appKey,
      },
      body: JSON.stringify({
        mode: '0011',
        payerReference: order.customer.phone,
        callbackURL: `${appOrigin}/api/v1/payments/bkash/callback`,
        amount: String(order.totalBdt),
        currency: 'BDT',
        intent: 'sale',
        merchantInvoiceNumber: order.id,
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      paymentID?: string;
      bkashURL?: string;
      statusCode?: string;
      statusMessage?: string;
    };
    if (!resp.ok || !json.paymentID || !json.bkashURL) {
      throw new Error(json.statusMessage || 'bKash create payment failed.');
    }
    return { gatewayUrl: json.bkashURL, paymentId: json.paymentID };
  };

  const callBkashExecuteOrQuery = async (
    paymentId: string,
    mode: PaymentGatewayMode
  ): Promise<{
    completed: boolean;
    trxId?: string;
    amount?: number;
    currency?: string;
    merchantInvoiceNumber?: string;
    rawStatus?: string;
  }> => {
    const idToken = await callBkashGrantToken(mode);
    const appKey = process.env.BKASH_APP_KEY?.trim();
    if (!idToken || !appKey) {
      return { completed: false, rawStatus: 'MISSING_CREDENTIALS' };
    }
    const base =
      mode === 'production'
        ? 'https://tokenized.pay.bka.sh/v1.2.0-beta'
        : 'https://tokenized.sandbox.bka.sh/v1.2.0-beta';

    const execUrl = assertSafeGatewayUrl(`${base}/tokenized/checkout/execute`);
    const resp = await fetch(execUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: idToken,
        'X-APP-Key': appKey,
      },
      body: JSON.stringify({ paymentID: paymentId }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      statusCode?: string;
      transactionStatus?: string;
      trxID?: string;
      amount?: string | number;
      currency?: string;
      merchantInvoiceNumber?: string;
    };

    const amount = Number(json.amount ?? 0);
    return {
      completed:
        json.statusCode === '0000' &&
        String(json.transactionStatus ?? '') === 'Completed' &&
        Boolean(json.trxID),
      trxId: json.trxID,
      amount: Number.isFinite(amount) ? Math.round(amount) : 0,
      currency: String(json.currency ?? '').toUpperCase(),
      merchantInvoiceNumber: json.merchantInvoiceNumber,
      rawStatus: json.transactionStatus || json.statusCode,
    };
  };

  const callNagadInitiate = async (
    order: Order,
    mode: PaymentGatewayMode,
    appOrigin: string
  ): Promise<{ gatewayUrl: string; paymentRefId: string } | null> => {
    const merchantId = process.env.NAGAD_MERCHANT_ID?.trim();
    const privateKey = process.env.NAGAD_MERCHANT_PRIVATE_KEY?.trim();
    const pgPublicKey = process.env.NAGAD_PG_PUBLIC_KEY?.trim();
    if (!merchantId || !privateKey || !pgPublicKey) return null;

    const base =
      mode === 'production'
        ? 'https://api.mynagad.com/remote-payment-gateway-1.0/api/dfs'
        : 'https://sandbox.mynagad.com/remote-payment-gateway-1.0/api/dfs';

    const datetime = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
    const challenge = crypto.randomBytes(16).toString('hex');
    const cleanOrderId = order.id.replace(/[^A-Za-z0-9]/g, '');

    const initSensitive = JSON.stringify({
      merchantId,
      datetime,
      orderId: cleanOrderId,
      challenge,
    });
    const initUrl = assertSafeGatewayUrl(
      `${base}/check-out/initialize/${encodeURIComponent(merchantId)}/${encodeURIComponent(cleanOrderId)}`
    );
    const initResp = await fetch(initUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-KM-Api-Version': 'v-0.2.0',
        'X-KM-IP-V4': '127.0.0.1',
        'X-KM-Client-Type': 'PC_WEB',
      },
      body: JSON.stringify({
        accountNumber: order.customer.phone,
        dateTime: datetime,
        sensitiveData: encryptNagadPayload(initSensitive, pgPublicKey),
        signature: signNagadPayload(initSensitive, privateKey),
      }),
    });

    const initJson = (await initResp.json().catch(() => ({}))) as {
      sensitiveData?: string;
      signature?: string;
      message?: string;
    };
    if (!initResp.ok || !initJson.sensitiveData || !initJson.signature) {
      throw new Error(initJson.message || 'Nagad initialize handshake failed.');
    }

    const decrypted = decryptNagadPayload(initJson.sensitiveData, privateKey);
    if (!verifyNagadSignature(decrypted, initJson.signature, pgPublicKey)) {
      throw new Error('Nagad initialization signature verification failed.');
    }
    const initData = JSON.parse(decrypted) as { paymentReferenceId: string; challenge: string };

    const completeSensitive = JSON.stringify({
      merchantId,
      orderId: cleanOrderId,
      currencyCode: '050',
      amount: String(order.totalBdt),
      challenge: initData.challenge,
    });

    const completeUrl = assertSafeGatewayUrl(
      `${base}/check-out/complete/${encodeURIComponent(initData.paymentReferenceId)}`
    );
    const completeResp = await fetch(completeUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-KM-Api-Version': 'v-0.2.0',
        'X-KM-IP-V4': '127.0.0.1',
        'X-KM-Client-Type': 'PC_WEB',
      },
      body: JSON.stringify({
        sensitiveData: encryptNagadPayload(completeSensitive, pgPublicKey),
        signature: signNagadPayload(completeSensitive, privateKey),
        merchantCallbackURL: `${appOrigin}/api/v1/payments/nagad/callback`,
        additionalMerchantInfo: { orderId: order.id },
      }),
    });
    const completeJson = (await completeResp.json().catch(() => ({}))) as {
      callBackUrl?: string;
      status?: string;
      message?: string;
    };
    if (!completeResp.ok || !completeJson.callBackUrl) {
      throw new Error(completeJson.message || 'Nagad checkout completion URL missing.');
    }
    return {
      gatewayUrl: completeJson.callBackUrl,
      paymentRefId: initData.paymentReferenceId,
    };
  };

  const callNagadVerify = async (
    paymentRefId: string,
    mode: PaymentGatewayMode
  ): Promise<{
    success: boolean;
    issuerRef?: string;
    amount?: number;
    orderId?: string;
    rawStatus?: string;
  }> => {
    const merchantId = process.env.NAGAD_MERCHANT_ID?.trim();
    if (!merchantId) {
      return { success: false, rawStatus: 'MISSING_CREDENTIALS' };
    }
    const base =
      mode === 'production'
        ? 'https://api.mynagad.com/remote-payment-gateway-1.0/api/dfs'
        : 'https://sandbox.mynagad.com/remote-payment-gateway-1.0/api/dfs';
    const url = assertSafeGatewayUrl(
      `${base}/verify/payment/${encodeURIComponent(paymentRefId)}`
    );
    const resp = await fetch(url.toString(), {
      headers: { 'Content-Type': 'application/json' },
    });
    const json = (await resp.json().catch(() => ({}))) as {
      status?: string;
      orderId?: string;
      amount?: string | number;
      issuerPaymentRefNo?: string;
      additionalMerchantInfo?: { orderId?: string };
    };

    const amount = Number(json.amount ?? 0);
    return {
      success: String(json.status ?? '').toLowerCase() === 'success',
      issuerRef: json.issuerPaymentRefNo,
      amount: Number.isFinite(amount) ? Math.round(amount) : 0,
      orderId: json.additionalMerchantInfo?.orderId || json.orderId,
      rawStatus: json.status,
    };
  };

  const initiateGatewayPayment = async (input: {
    orderId: string;
    provider?: 'sslcommerz' | 'bkash' | 'nagad';
    originUrl?: string;
  }): Promise<InitiateGatewaySessionResult | { ok: false; status: number; error: string }> => {
    const state = repo.read();
    const order = state.orders.find((o) => o.id === input.orderId);
    if (!order) {
      return { ok: false, status: 404, error: 'Order not found.' };
    }
    if (order.status === 'Cancelled' || order.status === 'Refunded') {
      return {
        ok: false,
        status: 409,
        error: `Order ${order.id} is ${order.status.toLowerCase()} and cannot accept payment.`,
      };
    }
    if (order.paymentStatus === 'Paid') {
      return {
        ok: false,
        status: 409,
        error: `Order ${order.id} has already been paid.`,
      };
    }

    const provider = resolveOnlineProviderForOrder(order, input.provider);
    if (!provider) {
      return {
        ok: false,
        status: 400,
        error: 'This order does not use an online payment gateway.',
      };
    }

    const cfg = normalizePaymentSettings(state.settings);
    const methodCfg =
      provider === 'sslcommerz'
        ? cfg.methods.sslcommerz
        : provider === 'bkash'
        ? cfg.methods.bkash
        : cfg.methods.nagad;

    if (!methodCfg.enabled) {
      return {
        ok: false,
        status: 400,
        error: `${methodCfg.label} is currently disabled by the store owner.`,
      };
    }

    const mode: PaymentGatewayMode = cfg.gatewayMode;
    const readiness = getGatewayReadiness();
    const hasProviderCreds =
      (provider === 'sslcommerz' && readiness.sslcommerzConfigured) ||
      (provider === 'bkash' && readiness.bkashConfigured) ||
      (provider === 'nagad' && readiness.nagadConfigured);

    if (mode === 'production' && !hasProviderCreds) {
      return {
        ok: false,
        status: 503,
        error: `${provider.toUpperCase()} production credentials are not configured on the server.`,
      };
    }

    const appOrigin = getPublicAppOrigin(input.originUrl);
    let gatewayUrl: string | undefined;
    let gatewaySessionId = `sess_${provider}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    let paymentId: string | undefined;
    let requiresSandboxAction = !hasProviderCreds;

    if (hasProviderCreds) {
      try {
        if (provider === 'sslcommerz') {
          const live = await callSslCommerzInitiate(order, mode, appOrigin);
          if (live) {
            gatewayUrl = live.gatewayUrl;
            gatewaySessionId = live.sessionKey;
          }
        } else if (provider === 'bkash') {
          const live = await callBkashCreate(order, mode, appOrigin);
          if (live) {
            gatewayUrl = live.gatewayUrl;
            paymentId = live.paymentId;
          }
        } else if (provider === 'nagad') {
          const live = await callNagadInitiate(order, mode, appOrigin);
          if (live) {
            gatewayUrl = live.gatewayUrl;
            paymentId = live.paymentRefId;
          }
        }
        requiresSandboxAction = false;
      } catch (err) {
        return {
          ok: false,
          status: 502,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to connect to Bangladesh payment gateway.',
        };
      }
    }

    const txId = `tx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const initSignature = signSandboxPayload({
      txId,
      orderId: order.id,
      provider,
      amountBdt: order.totalBdt,
      mode,
    });

    const savedTx = await repo.transact<PaymentTransaction | null>((draft) => {
      ensurePaymentArrays(draft);
      const targetOrder = draft.orders.find((o) => o.id === order.id);
      if (!targetOrder) return { commit: false, result: null };

      const now = new Date().toISOString();
      const tx: PaymentTransaction = {
        id: txId,
        orderId: targetOrder.id,
        provider,
        method:
          provider === 'sslcommerz'
            ? 'SSLCOMMERZ'
            : provider === 'bkash'
            ? 'bKash'
            : 'Nagad',
        flow: 'gateway',
        mode,
        status: 'Initiated',
        amountBdt: targetOrder.totalBdt,
        currency: 'BDT',
        gatewaySessionId,
        paymentId,
        verifiedServerSide: false,
        idempotencyKey: `${targetOrder.id}:${provider}:${txId}`,
        createdAt: now,
        updatedAt: now,
      };

      draft.paymentTransactions!.unshift(tx);
      targetOrder.transactions = [tx, ...(targetOrder.transactions ?? [])];
      targetOrder.paymentProvider = provider;
      targetOrder.paymentFlow = 'gateway';
      targetOrder.paymentGatewayMode = mode;
      if (targetOrder.paymentStatus === 'Failed' || targetOrder.paymentStatus === 'Cancelled') {
        targetOrder.paymentStatus = 'Pending Payment';
      }
      targetOrder.updatedAt = now;

      return { commit: true, result: tx };
    });

    if (!savedTx) {
      return { ok: false, status: 404, error: 'Order not found.' };
    }

    return {
      ok: true,
      transaction: savedTx,
      gatewayUrl,
      requiresSandboxAction,
      sandboxSession: requiresSandboxAction
        ? {
            transactionId: savedTx.id,
            orderId: order.id,
            provider,
            amountBdt: order.totalBdt,
            currency: 'BDT',
            gatewaySessionId,
            initSignature,
          }
        : undefined,
    };
  };

  /**
   * Idempotent gateway settlement core.
   * All verified gateway callbacks, IPNs, and signed sandbox completions funnel through here.
   */
  const settleGatewayOutcome = async (params: {
    orderId: string;
    transactionId?: string;
    provider: 'sslcommerz' | 'bkash' | 'nagad';
    outcome: 'Paid' | 'Authorized' | 'Failed' | 'Cancelled';
    dedupeKey: string;
    amountBdt: number;
    gatewayTrxId?: string;
    valId?: string;
    bankTranId?: string;
    paymentId?: string;
    rawStatus?: string;
    failureReason?: string;
    cancelOrderOnFailure?: boolean;
  }): Promise<
    | { ok: true; order: Order; transaction: PaymentTransaction; idempotentReplay: boolean }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; order: Order; transaction: PaymentTransaction; idempotentReplay: boolean }
      | { ok: false; status: number; error: string }
    >((draft) => {
      ensurePaymentArrays(draft);
      const order = draft.orders.find((o) => o.id === params.orderId);
      if (!order) {
        return { commit: false, result: { ok: false as const, status: 404, error: 'Order not found.' } };
      }

      const existingTx =
        (params.transactionId
          ? draft.paymentTransactions!.find((t) => t.id === params.transactionId)
          : undefined) ??
        draft.paymentTransactions!.find(
          (t) =>
            t.orderId === order.id &&
            t.provider === params.provider &&
            (t.paymentId === params.paymentId || t.status === 'Initiated')
        );

      // Idempotent replay check: never double-apply the same verified gateway event
      if (draft.processedWebhookKeys!.includes(params.dedupeKey)) {
        const fallbackTx: PaymentTransaction = existingTx ?? {
          id: params.transactionId || `tx_${order.id}`,
          orderId: order.id,
          provider: params.provider,
          method: order.paymentMethod,
          flow: 'gateway',
          mode: order.paymentGatewayMode ?? 'sandbox',
          status: order.paymentStatus === 'Paid' ? 'Paid' : 'Failed',
          amountBdt: order.totalBdt,
          currency: 'BDT',
          gatewayTrxId: params.gatewayTrxId,
          verifiedServerSide: true,
          createdAt: order.createdAt,
          updatedAt: order.updatedAt,
        };
        return {
          commit: false,
          result: { ok: true as const, order, transaction: fallbackTx, idempotentReplay: true },
        };
      }

      // Amount integrity check for Paid / Authorized
      if (
        (params.outcome === 'Paid' || params.outcome === 'Authorized') &&
        Math.round(params.amountBdt) !== Math.round(order.totalBdt)
      ) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 400,
            error: `Payment amount mismatch: gateway verified ৳${params.amountBdt}, expected ৳${order.totalBdt}.`,
          },
        };
      }

      // If order was already paid, replay cleanly without duplicating state mutations
      if (order.paymentStatus === 'Paid' && params.outcome === 'Paid') {
        draft.processedWebhookKeys!.push(params.dedupeKey);
        const txRecord = existingTx ?? order.transactions?.[0];
        if (txRecord) {
          return {
            commit: true,
            result: { ok: true as const, order, transaction: txRecord, idempotentReplay: true },
          };
        }
      }

      const nowDate = new Date();
      const now = nowDate.toISOString();

      let txRecord = existingTx;
      if (!txRecord) {
        txRecord = {
          id: params.transactionId || `tx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          orderId: order.id,
          provider: params.provider,
          method:
            params.provider === 'sslcommerz'
              ? 'SSLCOMMERZ'
              : params.provider === 'bkash'
              ? 'bKash'
              : 'Nagad',
          flow: 'gateway',
          mode: order.paymentGatewayMode ?? normalizePaymentSettings(draft.settings).gatewayMode,
          status: params.outcome === 'Authorized' ? 'Authorized' : params.outcome,
          amountBdt: order.totalBdt,
          currency: 'BDT',
          verifiedServerSide: true,
          createdAt: now,
          updatedAt: now,
        };
        draft.paymentTransactions!.unshift(txRecord);
      }

      txRecord.status = params.outcome === 'Authorized' ? 'Authorized' : params.outcome;
      txRecord.gatewayTrxId = params.gatewayTrxId ?? txRecord.gatewayTrxId;
      txRecord.valId = params.valId ?? txRecord.valId;
      txRecord.bankTranId = params.bankTranId ?? txRecord.bankTranId;
      txRecord.paymentId = params.paymentId ?? txRecord.paymentId;
      txRecord.rawStatus = params.rawStatus ?? params.outcome;
      txRecord.failureReason = params.failureReason;
      txRecord.verifiedServerSide = true;
      txRecord.updatedAt = now;

      // Sync embedded transactions on order
      const existingOnOrder = (order.transactions ?? []).some((t) => t.id === txRecord!.id);
      order.transactions = existingOnOrder
        ? (order.transactions ?? []).map((t) => (t.id === txRecord!.id ? { ...txRecord! } : t))
        : [{ ...txRecord }, ...(order.transactions ?? [])];

      draft.processedWebhookKeys!.push(params.dedupeKey);
      if (draft.processedWebhookKeys!.length > 5000) {
        draft.processedWebhookKeys = draft.processedWebhookKeys!.slice(-2500);
      }

      order.updatedAt = now;
      if (params.outcome === 'Paid') {
        order.paymentStatus = 'Paid';
        order.paymentVerifiedAt = now;
        order.paymentReference =
          params.gatewayTrxId || params.valId || params.paymentId || order.paymentReference;
        if (order.status === 'Pending') {
          order.status = 'Confirmed';
          order.timeline.push({
            status: 'Confirmed',
            timestamp: now,
            note: `${params.provider.toUpperCase()} payment verified server-side (TrxID: ${order.paymentReference}).`,
            actor: 'Payment Gateway',
          });
        } else {
          order.timeline.push({
            status: order.status,
            timestamp: now,
            note: `${params.provider.toUpperCase()} payment settled (TrxID: ${order.paymentReference}).`,
            actor: 'Payment Gateway',
          });
        }
      } else if (params.outcome === 'Authorized') {
        order.paymentStatus = 'Authorized';
        order.paymentReference =
          params.gatewayTrxId || params.valId || params.paymentId || order.paymentReference;
        order.timeline.push({
          status: order.status,
          timestamp: now,
          note: `${params.provider.toUpperCase()} payment authorized awaiting capture.`,
          actor: 'Payment Gateway',
        });
      } else {
        // Failed or Cancelled payment handling
        const nextPayStatus: PaymentStatus =
          params.outcome === 'Cancelled' ? 'Cancelled' : 'Failed';
        order.paymentStatus = nextPayStatus;
        if (params.cancelOrderOnFailure && order.status !== 'Cancelled') {
          restoreCancelledOrderInDraft(draft, order, 'Payment Failure Handler', nowDate);
          order.status = 'Cancelled';
        }
        order.timeline.push({
          status: order.status,
          timestamp: now,
          note: `${params.provider.toUpperCase()} payment ${nextPayStatus.toLowerCase()}${
            params.failureReason ? `: ${params.failureReason}` : ''
          }.`,
          actor: 'Payment Gateway',
        });
      }

      return {
        commit: true,
        result: { ok: true as const, order, transaction: txRecord, idempotentReplay: false },
      };
    });
  };

  /**
   * Authorizes a sandbox gateway checkout step ONLY when server settings are in sandbox mode
   * and the caller presents a valid server-issued HMAC initSignature.
   */
  const authorizeSandboxGatewayPayment = async (input: {
    transactionId: string;
    orderId: string;
    provider: 'sslcommerz' | 'bkash' | 'nagad';
    initSignature: string;
    outcome: 'Paid' | 'Failed' | 'Cancelled';
    cancelOrderOnFailure?: boolean;
    failureReason?: string;
  }) => {
    const state = repo.read();
    const cfg = normalizePaymentSettings(state.settings);
    if (cfg.gatewayMode !== 'sandbox') {
      return {
        ok: false as const,
        status: 403,
        error: 'Sandbox payment simulation is disabled when Production mode is active.',
      };
    }

    const order = state.orders.find((o) => o.id === input.orderId);
    if (!order) {
      return { ok: false as const, status: 404, error: 'Order not found.' };
    }

    const validInit = verifySandboxSignature(
      {
        txId: input.transactionId,
        orderId: order.id,
        provider: input.provider,
        amountBdt: order.totalBdt,
        mode: 'sandbox',
      },
      input.initSignature
    );
    if (!validInit) {
      return {
        ok: false as const,
        status: 403,
        error: 'Invalid or tampered sandbox payment session signature.',
      };
    }

    const prefix =
      input.provider === 'sslcommerz' ? 'SSL' : input.provider === 'bkash' ? 'BK' : 'NG';
    const trxId =
      input.outcome === 'Paid'
        ? `${prefix}SBX${crypto.randomBytes(4).toString('hex').toUpperCase()}`
        : undefined;
    const valId =
      input.provider === 'sslcommerz' && input.outcome === 'Paid'
        ? `VAL${crypto.randomBytes(5).toString('hex').toUpperCase()}`
        : undefined;

    return settleGatewayOutcome({
      orderId: order.id,
      transactionId: input.transactionId,
      provider: input.provider,
      outcome: input.outcome,
      dedupeKey: `sandbox:${input.provider}:${input.transactionId}:${input.outcome}`,
      amountBdt: order.totalBdt,
      gatewayTrxId: trxId,
      valId,
      bankTranId: trxId ? `BNK-${trxId}` : undefined,
      rawStatus: input.outcome === 'Paid' ? 'VALIDATED_SANDBOX' : input.outcome.toUpperCase(),
      failureReason:
        input.failureReason ||
        (input.outcome === 'Failed'
          ? 'Payment declined in sandbox simulator'
          : input.outcome === 'Cancelled'
          ? 'Customer cancelled payment in sandbox checkout'
          : undefined),
      cancelOrderOnFailure: Boolean(input.cancelOrderOnFailure),
    });
  };

  /**
   * Server-side payment verification endpoint (called on return redirects or client checks).
   * NEVER marks an order Paid based on browser URL params alone; requires gateway validation or verified proof.
   */
  const verifyGatewayPayment = async (input: {
    orderId: string;
    provider: 'sslcommerz' | 'bkash' | 'nagad';
    transactionId?: string;
    valId?: string;
    paymentId?: string;
    gatewayProofSignature?: string;
    reportedOutcome?: string;
    cancelOrderOnFailure?: boolean;
  }) => {
    const state = repo.read();
    const order = state.orders.find((o) => o.id === input.orderId);
    if (!order) {
      return { ok: false as const, status: 404, error: 'Order not found.' };
    }
    const mode = order.paymentGatewayMode ?? normalizePaymentSettings(state.settings).gatewayMode;

    // Explicit failure/cancel return can mark payment failed without granting Paid status
    if (
      input.reportedOutcome &&
      ['fail', 'failed', 'cancel', 'cancelled'].includes(input.reportedOutcome.toLowerCase())
    ) {
      const normalizedOutcome = input.reportedOutcome.toLowerCase().startsWith('cancel')
        ? ('Cancelled' as const)
        : ('Failed' as const);
      return settleGatewayOutcome({
        orderId: order.id,
        transactionId: input.transactionId,
        provider: input.provider,
        outcome: normalizedOutcome,
        dedupeKey: `verify:${input.provider}:${order.id}:${input.transactionId ?? 'latest'}:${normalizedOutcome}`,
        amountBdt: order.totalBdt,
        failureReason: `Gateway returned ${normalizedOutcome.toLowerCase()} callback.`,
        cancelOrderOnFailure: Boolean(input.cancelOrderOnFailure),
      });
    }

    // Live server-to-server provider verification
    const readiness = getGatewayReadiness();
    if (input.provider === 'sslcommerz' && readiness.sslcommerzConfigured) {
      if (!input.valId) {
        return { ok: false as const, status: 400, error: 'SSLCOMMERZ val_id is required for verification.' };
      }
      const verified = await callSslCommerzValidator(input.valId, mode);
      if (!verified.valid || verified.tranId !== order.id || verified.currency !== 'BDT') {
        await settleGatewayOutcome({
          orderId: order.id,
          transactionId: input.transactionId,
          provider: 'sslcommerz',
          outcome: 'Failed',
          dedupeKey: `ssl-fail:${order.id}:${input.valId}`,
          amountBdt: order.totalBdt,
          valId: input.valId,
          rawStatus: verified.rawStatus,
          failureReason: 'SSLCOMMERZ validation failed or mismatched order reference.',
        });
        return {
          ok: false as const,
          status: 400,
          error: 'SSLCOMMERZ server validation did not confirm payment.',
        };
      }
      return settleGatewayOutcome({
        orderId: order.id,
        transactionId: input.transactionId,
        provider: 'sslcommerz',
        outcome: 'Paid',
        dedupeKey: `ssl:${input.valId}`,
        amountBdt: verified.amount ?? 0,
        valId: input.valId,
        bankTranId: verified.bankTranId,
        gatewayTrxId: verified.bankTranId || input.valId,
        rawStatus: verified.rawStatus,
      });
    }

    if (input.provider === 'bkash' && readiness.bkashConfigured) {
      if (!input.paymentId) {
        return { ok: false as const, status: 400, error: 'bKash paymentID is required for execution.' };
      }
      const verified = await callBkashExecuteOrQuery(input.paymentId, mode);
      if (!verified.completed || verified.currency !== 'BDT') {
        return {
          ok: false as const,
          status: 400,
          error: 'bKash server execution did not return Completed status.',
        };
      }
      return settleGatewayOutcome({
        orderId: order.id,
        transactionId: input.transactionId,
        provider: 'bkash',
        outcome: 'Paid',
        dedupeKey: `bkash:${verified.trxId || input.paymentId}`,
        amountBdt: verified.amount ?? 0,
        paymentId: input.paymentId,
        gatewayTrxId: verified.trxId,
        rawStatus: verified.rawStatus,
      });
    }

    if (input.provider === 'nagad' && readiness.nagadConfigured) {
      if (!input.paymentId) {
        return { ok: false as const, status: 400, error: 'Nagad paymentRefId is required for verification.' };
      }
      const verified = await callNagadVerify(input.paymentId, mode);
      if (!verified.success) {
        return {
          ok: false as const,
          status: 400,
          error: 'Nagad verification API did not confirm payment.',
        };
      }
      return settleGatewayOutcome({
        orderId: order.id,
        transactionId: input.transactionId,
        provider: 'nagad',
        outcome: 'Paid',
        dedupeKey: `nagad:${verified.issuerRef || input.paymentId}`,
        amountBdt: verified.amount ?? 0,
        paymentId: input.paymentId,
        gatewayTrxId: verified.issuerRef || input.paymentId,
        rawStatus: verified.rawStatus,
      });
    }

    // If order is already server-verified Paid, return current verified state idempotently
    if (order.paymentStatus === 'Paid' && order.paymentVerifiedAt) {
      const tx =
        (state.paymentTransactions ?? []).find((t) => t.orderId === order.id && t.status === 'Paid') ??
        order.transactions?.[0];
      if (tx) {
        return { ok: true as const, order, transaction: tx, idempotentReplay: true };
      }
    }

    // Reject unverified browser claims to mark Paid without server proof
    return {
      ok: false as const,
      status: 403,
      error:
        'Unverified browser payment confirmation rejected. Payment can only be marked Paid via gateway server verification or signed IPN.',
    };
  };

  /**
   * Handles incoming provider IPN / webhook notifications with signature verification & idempotency.
   */
  const handleProviderWebhook = async (
    provider: 'sslcommerz' | 'bkash' | 'nagad',
    rawPayload: Record<string, unknown>,
    headers: Record<string, string | undefined>
  ) => {
    const stringPayload: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawPayload)) {
      if (v !== undefined && v !== null) {
        stringPayload[k] = String(v);
      }
    }

    if (provider === 'sslcommerz') {
      const storePasswd = process.env.SSLCOMMERZ_STORE_PASSWD?.trim();
      const orderId = stringPayload.tran_id;
      if (!orderId) {
        return { ok: false as const, status: 400, error: 'Missing tran_id in SSLCOMMERZ IPN.' };
      }
      if (storePasswd) {
        if (!verifySslCommerzIpnSignature(stringPayload, storePasswd)) {
          return {
            ok: false as const,
            status: 403,
            error: 'Invalid SSLCOMMERZ IPN verify_sign signature.',
          };
        }
      } else {
        const hmacHeader = headers['x-sandbox-signature'];
        const state = repo.read();
        const cfg = normalizePaymentSettings(state.settings);
        if (cfg.gatewayMode !== 'sandbox') {
          return {
            ok: false as const,
            status: 403,
            error: 'SSLCOMMERZ store password not configured for production IPN verification.',
          };
        }
        const okSig = verifySandboxSignature(
          {
            provider: 'sslcommerz',
            orderId,
            valId: stringPayload.val_id ?? '',
            amount: stringPayload.amount ?? '',
            status: stringPayload.status ?? '',
          },
          hmacHeader
        );
        if (!okSig) {
          return { ok: false as const, status: 403, error: 'Missing or invalid IPN signature.' };
        }
      }

      const rawStatus = String(stringPayload.status ?? '').toUpperCase();
      const outcome =
        rawStatus === 'VALID' || rawStatus === 'VALIDATED'
          ? ('Paid' as const)
          : rawStatus === 'CANCELLED'
          ? ('Cancelled' as const)
          : ('Failed' as const);

      return settleGatewayOutcome({
        orderId,
        provider: 'sslcommerz',
        outcome,
        dedupeKey: `ipn:sslcommerz:${stringPayload.val_id || orderId}:${rawStatus}`,
        amountBdt: Math.round(Number(stringPayload.currency_amount ?? stringPayload.amount ?? 0)),
        valId: stringPayload.val_id,
        bankTranId: stringPayload.bank_tran_id,
        gatewayTrxId: stringPayload.bank_tran_id || stringPayload.val_id,
        rawStatus,
        failureReason: outcome === 'Paid' ? undefined : `SSLCOMMERZ IPN status: ${rawStatus}`,
      });
    }

    if (provider === 'bkash') {
      const secret = process.env.BKASH_APP_SECRET?.trim() || getSandboxSigningSecret();
      const signature = headers['x-bkash-signature'] || headers['x-sandbox-signature'];
      const orderId = stringPayload.merchantInvoiceNumber || stringPayload.orderId;
      if (!orderId) {
        return { ok: false as const, status: 400, error: 'Missing order reference in bKash webhook.' };
      }

      const expected = computeHmacSha256Hex(
        `${orderId}|${stringPayload.paymentID ?? ''}|${stringPayload.trxID ?? ''}|${stringPayload.transactionStatus ?? ''}|${stringPayload.amount ?? ''}`,
        secret
      );
      if (!signature || !timingSafeHexEqual(signature, expected)) {
        return { ok: false as const, status: 403, error: 'Invalid bKash webhook signature.' };
      }

      const txStatus = String(stringPayload.transactionStatus ?? '');
      const outcome =
        txStatus === 'Completed'
          ? ('Paid' as const)
          : txStatus === 'Authorized'
          ? ('Authorized' as const)
          : txStatus === 'Cancelled'
          ? ('Cancelled' as const)
          : ('Failed' as const);

      return settleGatewayOutcome({
        orderId,
        provider: 'bkash',
        outcome,
        dedupeKey: `ipn:bkash:${stringPayload.trxID || stringPayload.paymentID || orderId}:${txStatus}`,
        amountBdt: Math.round(Number(stringPayload.amount ?? 0)),
        paymentId: stringPayload.paymentID,
        gatewayTrxId: stringPayload.trxID,
        rawStatus: txStatus,
        failureReason: outcome === 'Paid' || outcome === 'Authorized' ? undefined : `bKash status: ${txStatus}`,
      });
    }

    // Nagad webhook / callback verification
    const orderId = stringPayload.orderId;
    if (!orderId) {
      return { ok: false as const, status: 400, error: 'Missing orderId in Nagad webhook.' };
    }
    const pgPublicKey = process.env.NAGAD_PG_PUBLIC_KEY?.trim();
    const sigHeader = headers['x-nagad-signature'] || headers['x-sandbox-signature'];
    if (pgPublicKey) {
      const okRsa = verifyNagadSignature(
        JSON.stringify(rawPayload),
        sigHeader ?? '',
        pgPublicKey
      );
      if (!okRsa) {
        return { ok: false as const, status: 403, error: 'Invalid Nagad RSA signature.' };
      }
    } else {
      const okHmac = verifySandboxSignature(
        {
          provider: 'nagad',
          orderId,
          paymentRefId: stringPayload.paymentRefId ?? '',
          status: stringPayload.status ?? '',
          amount: stringPayload.amount ?? '',
        },
        sigHeader
      );
      if (!okHmac) {
        return { ok: false as const, status: 403, error: 'Invalid Nagad webhook signature.' };
      }
    }

    const rawStatus = String(stringPayload.status ?? '');
    const outcome =
      rawStatus.toLowerCase() === 'success'
        ? ('Paid' as const)
        : rawStatus.toLowerCase() === 'cancelled'
        ? ('Cancelled' as const)
        : ('Failed' as const);

    return settleGatewayOutcome({
      orderId,
      provider: 'nagad',
      outcome,
      dedupeKey: `ipn:nagad:${stringPayload.issuerPaymentRefNo || stringPayload.paymentRefId || orderId}:${rawStatus}`,
      amountBdt: Math.round(Number(stringPayload.amount ?? 0)),
      paymentId: stringPayload.paymentRefId,
      gatewayTrxId: stringPayload.issuerPaymentRefNo || stringPayload.paymentRefId,
      rawStatus,
      failureReason: outcome === 'Paid' ? undefined : `Nagad status: ${rawStatus}`,
    });
  };

  const refundOrderPayment = async (input: {
    orderId: string;
    amountBdt: number;
    reason: string;
    method?: string;
    refundTrxId?: string;
    markOrderRefunded?: boolean;
    processedBy?: string;
  }): Promise<
    | { ok: true; order: Order; refund: RefundRecord }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; order: Order; refund: RefundRecord }
      | { ok: false; status: number; error: string }
    >((draft) => {
      ensurePaymentArrays(draft);
      const order = draft.orders.find((o) => o.id === input.orderId);
      if (!order) {
        return { commit: false, result: { ok: false as const, status: 404, error: 'Order not found.' } };
      }

      if (
        order.paymentStatus !== 'Paid' &&
        order.paymentStatus !== 'Partially Refunded' &&
        order.paymentStatus !== 'Authorized'
      ) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 409,
            error: `Cannot refund order ${order.id} while payment status is "${order.paymentStatus}".`,
          },
        };
      }

      const alreadyRefunded = order.refundedAmountBdt ?? 0;
      const maxRefundable = Math.max(0, order.totalBdt - alreadyRefunded);
      const refundAmount = Math.round(input.amountBdt);
      if (!Number.isInteger(refundAmount) || refundAmount <= 0) {
        return {
          commit: false,
          result: { ok: false as const, status: 400, error: 'Refund amount must be positive.' },
        };
      }
      if (refundAmount > maxRefundable) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 409,
            error: `Refund of ৳${refundAmount} exceeds remaining refundable balance (৳${maxRefundable}).`,
          },
        };
      }

      const now = new Date().toISOString();
      const provider: PaymentProvider =
        order.paymentProvider ??
        (order.paymentMethod === 'SSLCOMMERZ'
          ? 'sslcommerz'
          : order.paymentMethod === 'bKash'
          ? 'bkash'
          : order.paymentMethod === 'Nagad'
          ? 'nagad'
          : 'cod');

      const refundRecord: RefundRecord = {
        id: `REF-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        orderId: order.id,
        amountBdt: refundAmount,
        currency: 'BDT',
        provider,
        method: input.method?.trim() || order.paymentMethod,
        refundTrxId:
          input.refundTrxId?.trim() ||
          `RFD${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        reason: input.reason.trim(),
        status: 'Completed',
        processedBy: input.processedBy ?? 'Store Owner',
        createdAt: now,
      };

      const totalRefunded = alreadyRefunded + refundAmount;
      order.refundedAmountBdt = totalRefunded;
      order.refunds = [...(order.refunds ?? []), refundRecord];
      order.paymentStatus =
        totalRefunded >= order.totalBdt ? 'Refunded' : 'Partially Refunded';

      if (totalRefunded >= order.totalBdt || input.markOrderRefunded) {
        order.status = 'Refunded';
      }
      order.updatedAt = now;

      order.timeline.push({
        status: order.status,
        timestamp: now,
        note: `Refund ${refundRecord.id} processed for ৳${refundAmount.toLocaleString()} (${refundRecord.method}): ${refundRecord.reason}`,
        actor: refundRecord.processedBy,
      });

      return {
        commit: true,
        result: { ok: true as const, order, refund: refundRecord },
      };
    });
  };

  /**
   * Utility for unit/API testing & sandbox IPN helper signing.
   */
  const signSandboxWebhook = (parts: Record<string, string | number>): string => {
    return signSandboxPayload(parts);
  };

  return {
    getGatewayReadiness,
    initiateGatewayPayment,
    authorizeSandboxGatewayPayment,
    verifyGatewayPayment,
    handleProviderWebhook,
    refundOrderPayment,
    signSandboxWebhook,
  };
}

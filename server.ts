import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  calculateInvoiceTotals,
  validatePaymentInput,
  validateRefundRequest,
} from './src/lib/financeCalculations.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type RawBodyRequest = Request & { rawBody?: Buffer };

const ALLOWED_PROVIDERS = new Set([
  'bank_transfer',
  'international_card',
  'stripe',
  'esewa',
  'khalti',
  'fonepay',
  'other_approved',
]);

const ALLOWED_CURRENCIES = new Set(['NPR', 'USD', 'EUR', 'GBP', 'INR']);

const FORBIDDEN_CARD_FIELDS = [
  'cardNumber',
  'card_number',
  'pan',
  'cvv',
  'cvc',
  'securityCode',
  'expiry',
  'expiryMonth',
  'expiryYear',
  'cardPin',
];

const processedWebhookIds = new Map<string, number>();
const WEBHOOK_TTL_MS = 24 * 60 * 60 * 1000;

function recordWebhookEventId(eventKey: string): boolean {
  const now = Date.now();
  for (const [key, ts] of processedWebhookIds.entries()) {
    if (now - ts > WEBHOOK_TTL_MS) {
      processedWebhookIds.delete(key);
    }
  }
  if (processedWebhookIds.has(eventKey)) {
    return false;
  }
  processedWebhookIds.set(eventKey, now);
  return true;
}

function hasForbiddenCardField(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const record = body as Record<string, unknown>;
  return FORBIDDEN_CARD_FIELDS.some((field) => field in record && record[field] !== undefined);
}

function timingSafeHexEqual(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

function verifyStripeSignature(rawBody: Buffer, sigHeader: string, secret: string): boolean {
  if (!sigHeader || !secret) return false;
  const parts = sigHeader.split(',').reduce<Record<string, string[]>>((acc, chunk) => {
    const idx = chunk.indexOf('=');
    if (idx === -1) return acc;
    const k = chunk.slice(0, idx).trim();
    const v = chunk.slice(idx + 1).trim();
    if (!acc[k]) acc[k] = [];
    acc[k].push(v);
    return acc;
  }, {});

  const timestamp = parts.t?.[0];
  const signatures = parts.v1 ?? [];
  if (!timestamp || signatures.length === 0) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
    return false;
  }

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return signatures.some((sig) => timingSafeHexEqual(expected, sig));
}

function verifyGenericHmac(rawBody: Buffer, providedSig: string, secret: string): boolean {
  if (!providedSig || !secret) return false;
  const cleanProvided = providedSig.replace(/^sha256=/i, '').trim();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return timingSafeHexEqual(expected, cleanProvided);
}

function getProviderReadiness() {
  const stripeReady = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
  const esewaReady = Boolean(process.env.ESEWA_MERCHANT_CODE && process.env.ESEWA_SECRET_KEY);
  const khaltiReady = Boolean(process.env.KHALTI_SECRET_KEY);
  const fonepayReady = Boolean(process.env.FONEPAY_MERCHANT_CODE && process.env.FONEPAY_SECRET_KEY);
  const cardReady = Boolean(process.env.INTERNATIONAL_CARD_WEBHOOK_SECRET && stripeReady);

  return [
    {
      provider: 'bank_transfer',
      configured: true,
      mode: 'manual_bank_verification',
      note: 'Requires verified bank statement reference before marking paid.',
    },
    {
      provider: 'stripe',
      configured: stripeReady,
      mode: 'hosted_checkout',
      note: stripeReady ? 'Server credentials detected.' : 'Awaiting STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.',
    },
    {
      provider: 'international_card',
      configured: cardReady,
      mode: 'hosted_checkout',
      note: cardReady ? 'Server credentials detected.' : 'Awaiting approved card processor and webhook credentials.',
    },
    {
      provider: 'esewa',
      configured: esewaReady,
      mode: 'hosted_checkout',
      note: esewaReady ? 'Server credentials detected.' : 'Awaiting ESEWA_MERCHANT_CODE and ESEWA_SECRET_KEY.',
    },
    {
      provider: 'khalti',
      configured: khaltiReady,
      mode: 'hosted_checkout',
      note: khaltiReady ? 'Server credentials detected.' : 'Awaiting KHALTI_SECRET_KEY.',
    },
    {
      provider: 'fonepay',
      configured: fonepayReady,
      mode: 'hosted_checkout',
      note: fonepayReady ? 'Server credentials detected.' : 'Awaiting FONEPAY_MERCHANT_CODE and FONEPAY_SECRET_KEY.',
    },
    {
      provider: 'other_approved',
      configured: false,
      mode: 'hosted_checkout',
      note: 'Requires approved merchant integration and server-side verifier.',
    },
  ];
}

function getWebhookSecret(provider: string): string {
  switch (provider) {
    case 'stripe':
      return process.env.STRIPE_WEBHOOK_SECRET || '';
    case 'esewa':
      return process.env.ESEWA_SECRET_KEY || '';
    case 'khalti':
      return process.env.KHALTI_SECRET_KEY || '';
    case 'fonepay':
      return process.env.FONEPAY_SECRET_KEY || '';
    case 'international_card':
      return process.env.INTERNATIONAL_CARD_WEBHOOK_SECRET || '';
    default:
      return '';
  }
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

function resolveFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    }
  } catch {
    // Fall through cleanly
  }
  return '';
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && now < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public signing certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  cachedGoogleCerts = { certs, expiresAt: now + ttlMs };
  return certs;
}

interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function base64UrlToBuffer(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

async function verifyFirebaseIdToken(authHeader: string | undefined): Promise<VerifiedFirebaseToken> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('MISSING_TOKEN');
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('INVALID_TOKEN');
  }
  const projectId = resolveFirebaseProjectId();
  if (!projectId) {
    throw new Error('SERVER_AUTH_UNCONFIGURED');
  }

  const header = JSON.parse(base64UrlToBuffer(parts[0]).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('INVALID_TOKEN');
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('INVALID_TOKEN');
  }

  const signedContent = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
  const signature = base64UrlToBuffer(parts[2]);
  const signatureValid = crypto.verify('RSA-SHA256', signedContent, cert, signature);
  if (!signatureValid) {
    throw new Error('INVALID_TOKEN');
  }

  const payload = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf8')) as {
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    payload.aud !== projectId ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 60
  ) {
    throw new Error('INVALID_TOKEN');
  }

  if (payload.email_verified !== true || typeof payload.email !== 'string') {
    throw new Error('EMAIL_UNVERIFIED');
  }

  return {
    uid: payload.sub,
    email: payload.email.toLowerCase(),
    emailVerified: true,
  };
}

type AuthenticatedRequest = RawBodyRequest & { authUser?: VerifiedFirebaseToken };

async function requireVerifiedAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    req.authUser = await verifyFirebaseIdToken(req.header('authorization'));
    next();
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INVALID_TOKEN';
    if (code === 'EMAIL_UNVERIFIED') {
      res.status(403).json({ error: 'A verified email account is required.' });
      return;
    }
    if (code === 'SERVER_AUTH_UNCONFIGURED') {
      res.status(503).json({ error: 'Server authentication verifier is not configured.' });
      return;
    }
    res.status(401).json({ error: 'Valid Firebase authentication token required.' });
  }
}

const apiRateBuckets = new Map<string, { count: number; resetAt: number }>();
const API_RATE_WINDOW_MS = 60 * 1000;
const API_RATE_MAX = 120;

function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = apiRateBuckets.get(key);
  if (!entry || now >= entry.resetAt) {
    apiRateBuckets.set(key, { count: 1, resetAt: now + API_RATE_WINDOW_MS });
    next();
    return;
  }
  if (entry.count >= API_RATE_MAX) {
    res.status(429).json({ error: 'Too many API requests. Please try again shortly.' });
    return;
  }
  entry.count += 1;
  next();
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use('/api', apiRateLimiter);

  // Preserve raw bytes exclusively for cryptographic webhook verification
  app.use(
    express.json({
      limit: '256kb',
      verify: (req: RawBodyRequest, _res, buf) => {
        req.rawBody = Buffer.from(buf);
      },
    }),
  );

  // Returns ONLY non-secret boolean readiness flags
  app.get('/api/payments/providers/status', (_req: Request, res: Response) => {
    res.json({
      providers: getProviderReadiness(),
      serverVerificationActive: true,
      cardStorageAllowed: false,
    });
  });

  // Server-side authoritative financial calculation & validation endpoint (verified auth required, no raw card fields, no DB writes)
  app.post('/api/finance/validate-calculation', requireVerifiedAuth, (req: Request, res: Response) => {
    if (hasForbiddenCardField(req.body)) {
      res.status(400).json({
        valid: false,
        errors: ['Raw card details are strictly forbidden.'],
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const action = String(body.action || '').toLowerCase();

    if (action === 'invoice' || action === 'quotation') {
      const result = calculateInvoiceTotals({
        subtotal: Number(body.subtotal ?? 0),
        lineItems: Array.isArray(body.lineItems) ? body.lineItems : undefined,
        serviceChargeRatePercent: Number(body.serviceChargeRatePercent ?? 0),
        taxRatePercent: Number(body.taxRatePercent ?? 0),
        advancePaid: Number(body.advancePaid ?? 0),
        currency: String(body.currency || 'NPR') as 'NPR',
      });
      res.status(result.valid ? 200 : 400).json(result);
      return;
    }

    if (action === 'payment') {
      const result = validatePaymentInput({
        amount: Number(body.amount),
        quotedAmount: body.quotedAmount !== undefined ? Number(body.quotedAmount) : undefined,
        currency: body.currency,
        method: body.method,
        transactionRef: String(body.transactionRef || ''),
        customerEmail: String(body.customerEmail || ''),
        bookingReference: String(body.bookingReference || ''),
      });
      res.status(result.valid ? 200 : 400).json(result);
      return;
    }

    if (action === 'refund') {
      const payment =
        body.payment && typeof body.payment === 'object'
          ? (body.payment as { id: string; amount: number; currency: 'NPR'; status: 'verified_paid' })
          : null;
      const existingRefunds = Array.isArray(body.existingRefunds) ? body.existingRefunds : [];
      const result = validateRefundRequest({
        amount: Number(body.amount),
        currency: body.currency,
        payment,
        existingRefunds,
      });
      res.status(result.valid ? 200 : 400).json(result);
      return;
    }

    res.status(400).json({
      valid: false,
      errors: ['Unsupported validation action. Expected invoice, quotation, payment, or refund.'],
    });
  });

  // Fail-closed hosted checkout session initiator (never accepts raw card details or simulates success)
  app.post('/api/payments/checkout-session', (req: Request, res: Response) => {
    if (hasForbiddenCardField(req.body)) {
      res.status(400).json({
        error: 'Raw card details are strictly forbidden. Use an approved hosted checkout provider.',
      });
      return;
    }

    const { provider, bookingReference, amount, currency } = req.body ?? {};
    if (typeof provider !== 'string' || !ALLOWED_PROVIDERS.has(provider)) {
      res.status(400).json({ error: 'Unsupported payment provider.' });
      return;
    }
    if (typeof bookingReference !== 'string' || !/^[A-Z0-9-]{3,40}$/i.test(bookingReference.trim())) {
      res.status(400).json({ error: 'Invalid booking reference format.' });
      return;
    }
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 100_000_000) {
      res.status(400).json({ error: 'Invalid payment amount.' });
      return;
    }
    if (typeof currency !== 'string' || !ALLOWED_CURRENCIES.has(currency)) {
      res.status(400).json({ error: 'Unsupported currency.' });
      return;
    }

    if (provider === 'bank_transfer') {
      res.json({
        status: 'awaiting_bank_proof',
        provider,
        bookingReference: bookingReference.trim().toUpperCase(),
        message: 'Bank transfer recorded as pending. Payment is confirmed only after bank statement verification.',
      });
      return;
    }

    const statusEntry = getProviderReadiness().find((p) => p.provider === provider);
    if (!statusEntry || !statusEntry.configured) {
      res.status(503).json({
        error: 'This payment provider is not yet activated. Configure approved merchant credentials on the server before accepting live payments.',
        provider,
        activated: false,
      });
      return;
    }

    res.status(501).json({
      error: 'Live provider adapter hook ready. Attach your approved merchant hosted-checkout SDK call here after provider onboarding.',
      provider,
      activated: false,
    });
  });

  // Fail-closed server-side payment status verification endpoint (verified auth required)
  app.post('/api/payments/verify/:provider', requireVerifiedAuth, (req: Request, res: Response) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (!ALLOWED_PROVIDERS.has(provider)) {
      res.status(400).json({ error: 'Unsupported payment provider.' });
      return;
    }
    if (hasForbiddenCardField(req.body)) {
      res.status(400).json({ error: 'Raw card details are strictly forbidden.' });
      return;
    }

    const statusEntry = getProviderReadiness().find((p) => p.provider === provider);
    if (!statusEntry || !statusEntry.configured || provider === 'bank_transfer') {
      res.status(503).json({
        verified: false,
        error: 'Server-side provider verification requires active merchant credentials and live provider API response.',
      });
      return;
    }

    res.status(501).json({
      verified: false,
      error: 'Connect the approved merchant lookup API call on the server to confirm live transactions.',
    });
  });

  // Fail-closed webhook receiver with HMAC signature & replay checks
  app.post('/api/payments/webhook/:provider', (req: RawBodyRequest, res: Response) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (!ALLOWED_PROVIDERS.has(provider) || provider === 'bank_transfer') {
      res.status(400).json({ error: 'Invalid webhook provider.' });
      return;
    }

    const secret = getWebhookSecret(provider);
    if (!secret) {
      res.status(503).json({ error: 'Webhook endpoint inactive: provider secret is not configured.' });
      return;
    }

    const rawBody = req.rawBody;
    if (!rawBody || rawBody.length === 0) {
      res.status(400).json({ error: 'Missing raw webhook payload.' });
      return;
    }

    const verified =
      provider === 'stripe'
        ? verifyStripeSignature(rawBody, String(req.header('stripe-signature') || ''), secret)
        : verifyGenericHmac(rawBody, String(req.header('x-webhook-signature') || ''), secret);

    if (!verified) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const eventId = String((req.body && req.body.id) || crypto.createHash('sha256').update(rawBody).digest('hex'));
    const dedupKey = `${provider}:${eventId}`;
    if (!recordWebhookEventId(dedupKey)) {
      res.status(200).json({ received: true, duplicate: true });
      return;
    }

    // Verified & deduplicated; persist server-side ledger update via Firebase Admin SDK once configured.
    res.status(202).json({
      received: true,
      verified: true,
      duplicate: false,
      provider,
      note: 'Signature verified. Connect server-side ledger writer to finalize status updates.',
    });
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const subpathBase = '/nepal-himalayan-journeys-app';

  const resolveRequestOrigin = (req: Request): string => {
    const proto = String(req.header('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.header('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    return host ? `${proto}://${host}` : '';
  };

  const serveRobots = (prefix: string) => (req: Request, res: Response) => {
    const origin = resolveRequestOrigin(req);
    const sitemapUrl = origin ? `${origin}${prefix}/sitemap.xml` : `${prefix}/sitemap.xml`;
    res.type('text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /admin/\n\nSitemap: ${sitemapUrl}\n`);
  };

  const serveSitemap = (prefix: string) => (req: Request, res: Response) => {
    const distSitemap = path.resolve(__dirname, 'dist', 'sitemap.xml');
    const pubSitemap = path.resolve(__dirname, 'public', 'sitemap.xml');
    const sourcePath = fs.existsSync(distSitemap) ? distSitemap : pubSitemap;
    if (!fs.existsSync(sourcePath)) {
      res.status(404).type('text/plain').send('Sitemap not found');
      return;
    }
    const origin = resolveRequestOrigin(req);
    const rawXml = fs.readFileSync(sourcePath, 'utf8');
    const resolvedXml = origin
      ? rawXml.replace(/<loc>(\/[^<]*)<\/loc>/g, (_m, p: string) => {
          const cleanPath = p === '/' ? (prefix ? `${prefix}/` : '/') : `${prefix}${p}`;
          return `<loc>${origin}${cleanPath}</loc>`;
        })
      : rawXml;
    res.type('application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(resolvedXml);
  };

  app.get('/robots.txt', serveRobots(''));
  app.get(`${subpathBase}/robots.txt`, serveRobots(subpathBase));
  app.get('/sitemap.xml', serveSitemap(''));
  app.get(`${subpathBase}/sitemap.xml`, serveSitemap(subpathBase));

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      const assetsStatic = express.static(path.join(distPath, 'assets'), {
        maxAge: '30d',
        immutable: true,
      });
      const imagesStatic = express.static(path.join(distPath, 'src', 'assets', 'images'), {
        maxAge: '30d',
        immutable: true,
      });
      const rootStatic = express.static(distPath, {
        maxAge: '1h',
      });
      app.use(`${subpathBase}/assets`, assetsStatic);
      app.use('/assets', assetsStatic);
      app.use(`${subpathBase}/src/assets/images`, imagesStatic);
      app.use('/src/assets/images', imagesStatic);
      app.use(subpathBase, rootStatic);
      app.use(rootStatic);
      app.get('*', (_req: Request, res: Response) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

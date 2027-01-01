import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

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

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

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

  // Fail-closed server-side payment status verification endpoint
  app.post('/api/payments/verify/:provider', (req: Request, res: Response) => {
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
    const subpathBase = '/nepal-himalayan-journeys-app';
    if (fs.existsSync(distPath)) {
      const assetsStatic = express.static(path.join(distPath, 'assets'), {
        maxAge: '30d',
        immutable: true,
      });
      const rootStatic = express.static(distPath, {
        maxAge: '1h',
      });
      app.use(`${subpathBase}/assets`, assetsStatic);
      app.use('/assets', assetsStatic);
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

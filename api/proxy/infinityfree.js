/**
 * Boss URL Shortener — Vercel Node.js Proxy: /api/proxy/infinityfree
 *
 * This proxy handles InfinityFree's proprietary AES bot-protection challenge.
 *
 * Problem:
 *   InfinityFree intercepts ALL incoming HTTP requests (including server-to-server
 *   POST calls) with a JavaScript AES decryption challenge. The challenge page:
 *     1. Loads /aes.js (AES decryption library)
 *     2. Runs slowAES.decrypt() with hardcoded encrypted values (a, b, c)
 *     3. Sets document.cookie = "__test=<decrypted>; path=/; max-age=21600"
 *     4. Redirects to ?i=1
 *
 * Solution:
 *   This proxy intercepts the challenge page, extracts the AES key/IV/ciphertext
 *   values from the script, decrypts them in Node.js using the standard `crypto`
 *   module (CBC mode, matching slowAES.decrypt behavior), and replays the final
 *   API request with the correct __test cookie.
 *
 * Security:
 *   - INFINITYFREE_API_SECRET is read from environment variables only
 *   - Never exposed to browser JavaScript
 *   - Validates JSON response from InfinityFree PHP receiver
 *   - Rejects HTML challenge pages as authentication failures
 *   - Applies 20s timeout
 *   - Restricts forwarded target URLs to t3.infy.click only
 *   - Cookie cached in process memory for 5 hours (InfinityFree sets 6-hour max-age)
 *
 * Runtime: Node.js serverless (Vercel)
 * Target:  POST https://t3.infy.click/api/receive.php
 */

import { createDecipheriv } from 'node:crypto';

const INFY_BASE = 'https://t3.infy.click';
const INFY_RECEIVER_PATH = '/api/receive.php';
const TIMEOUT_MS = 20000;

// --- In-memory cookie cache ---
// Cloudflare Workers are single-request; Vercel serverless functions warm-start.
// Cache lasts for 5 hours (InfinityFree sets 6-hour max-age).
let _cachedCookie = null; // { value: '__test=HEXVALUE', expiresAt: timestamp }

function getCachedCookie() {
  if (_cachedCookie && Date.now() < _cachedCookie.expiresAt) {
    return _cachedCookie.value;
  }
  return null;
}

function setCachedCookie(cookieValue) {
  // Expire 5 hours from now (conservative — InfinityFree max-age is 6 hours)
  _cachedCookie = {
    value: cookieValue,
    expiresAt: Date.now() + 5 * 60 * 60 * 1000,
  };
}

function invalidateCookie() {
  _cachedCookie = null;
}

/**
 * Convert hex string to Buffer (mimics toNumbers() in InfinityFree challenge)
 */
function hexToBuffer(hex) {
  const result = [];
  for (let i = 0; i < hex.length; i += 2) {
    result.push(parseInt(hex.substring(i, i + 2), 16));
  }
  return Buffer.from(result);
}

/**
 * Convert Buffer to lowercase hex string (mimics toHex() in InfinityFree challenge)
 */
function bufferToHex(buf) {
  return buf.toString('hex').toLowerCase();
}

/**
 * Solve the InfinityFree AES challenge page.
 * 
 * The challenge sets: document.cookie = "__test=" + toHex(slowAES.decrypt(c, 2, a, b))
 * where mode=2 is CBC, a=key, b=IV, c=ciphertext.
 * 
 * @param {string} html - The challenge page HTML
 * @returns {{ cookieHeader: string, redirectTarget: string } | null}
 */
function solveAesChallenge(html) {
  // Extract: var a=toNumbers("KEY"), b=toNumbers("IV"), c=toNumbers("CIPHERTEXT")
  const aMatch = html.match(/var a=toNumbers\("([0-9a-fA-F]+)"\)/);
  const bMatch = html.match(/,b=toNumbers\("([0-9a-fA-F]+)"\)/);
  const cMatch = html.match(/,c=toNumbers\("([0-9a-fA-F]+)"\)/);

  if (!aMatch || !bMatch || !cMatch) {
    console.error('[infy-proxy] Could not extract AES values from challenge page');
    return null;
  }

  const keyHex = aMatch[1];
  const ivHex = bMatch[1];
  const ciphertextHex = cMatch[1];

  try {
    const key = hexToBuffer(keyHex);
    const iv = hexToBuffer(ivHex);
    const ciphertext = hexToBuffer(ciphertextHex);

    // slowAES mode 2 = CBC
    const decipher = createDecipheriv('aes-128-cbc', key, iv);
    decipher.setAutoPadding(true);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const decryptedHex = bufferToHex(decrypted);

    // Extract redirect target from location.href= in challenge
    const hrefMatch = html.match(/location\.href="([^"]+)"/);
    const redirectTarget = hrefMatch ? hrefMatch[1] : `${INFY_BASE}/?i=1`;

    return {
      cookieHeader: `__test=${decryptedHex}`,
      redirectTarget,
    };
  } catch (err) {
    console.error('[infy-proxy] AES decryption failed:', err.message);
    return null;
  }
}

/**
 * Make a fetch request with a 20s timeout.
 * Returns { status, headers, body } or throws on timeout/network error.
 */
async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    const body = await res.text();
    return { status: res.status, headers: res.headers, body };
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

/**
 * Detect if a response body is an InfinityFree AES challenge page.
 */
function isAesChallenge(body) {
  return typeof body === 'string' && body.includes('slowAES.decrypt') && body.includes('__test=');
}

/**
 * Post to InfinityFree receiver, handling the AES challenge automatically.
 * Uses cached cookie when available; re-solves challenge on cache miss.
 * 
 * @param {string} apiSecret - Bearer token
 * @param {object} payload - { original_url, stage_one_url }
 * @returns {{ ok: boolean, data?: object, error?: string }}
 */
async function callInfinityFreeReceiver(apiSecret, payload) {
  const targetUrl = `${INFY_BASE}${INFY_RECEIVER_PATH}`;
  const bodyStr = JSON.stringify(payload);

  const baseHeaders = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'User-Agent': 'Mozilla/5.0 (compatible; Boss-URL-Shortener/2.0)',
  };
  if (apiSecret) {
    baseHeaders['Authorization'] = `Bearer ${apiSecret}`;
  }

  // --- Attempt 1: Use cached __test cookie ---
  const cachedCookie = getCachedCookie();
  if (cachedCookie) {
    const headers = { ...baseHeaders, 'Cookie': cachedCookie };
    try {
      const { status, body } = await fetchWithTimeout(targetUrl, {
        method: 'POST',
        headers,
        body: bodyStr,
        redirect: 'follow',
      });

      if (!isAesChallenge(body)) {
        return parseReceiverResponse(status, body);
      }
      // Cookie expired on server side — invalidate and fall through to re-solve
      console.warn('[infy-proxy] Cached cookie rejected (challenge returned), re-solving...');
      invalidateCookie();
    } catch (err) {
      console.warn('[infy-proxy] Cached cookie attempt failed:', err.message);
      invalidateCookie();
    }
  }

  // --- Attempt 2: Solve the AES challenge ---
  // First, GET the challenge page to extract AES values
  let challengeBody;
  try {
    const { body } = await fetchWithTimeout(targetUrl, {
      method: 'GET',
      headers: { ...baseHeaders },
      redirect: 'follow',
    });
    challengeBody = body;
  } catch (err) {
    return { ok: false, error: `Failed to reach InfinityFree for challenge: ${err.message}` };
  }

  if (!isAesChallenge(challengeBody)) {
    // No challenge — just parse the GET response (unusual but handle gracefully)
    console.log('[infy-proxy] No AES challenge present on GET, trying POST directly');
    try {
      const { status, body } = await fetchWithTimeout(targetUrl, {
        method: 'POST',
        headers: baseHeaders,
        body: bodyStr,
        redirect: 'follow',
      });
      return parseReceiverResponse(status, body);
    } catch (err) {
      return { ok: false, error: `InfinityFree direct POST failed: ${err.message}` };
    }
  }

  // Solve the AES challenge
  const solved = solveAesChallenge(challengeBody);
  if (!solved) {
    return { ok: false, error: 'Failed to solve InfinityFree AES bot-protection challenge' };
  }

  console.log('[infy-proxy] AES challenge solved, cookie:', solved.cookieHeader.substring(0, 25) + '...');
  setCachedCookie(solved.cookieHeader);

  // --- Attempt 3: POST with solved cookie ---
  const headers = { ...baseHeaders, 'Cookie': solved.cookieHeader };
  try {
    const { status, body } = await fetchWithTimeout(targetUrl, {
      method: 'POST',
      headers,
      body: bodyStr,
      redirect: 'follow',
    });

    if (isAesChallenge(body)) {
      invalidateCookie();
      return { ok: false, error: 'InfinityFree bot-protection challenge persists after solving — hosting may be blocking server IPs' };
    }

    return parseReceiverResponse(status, body);
  } catch (err) {
    if (err.name === 'AbortError') {
      return { ok: false, error: 'InfinityFree receiver timed out after 20s' };
    }
    return { ok: false, error: `InfinityFree POST failed: ${err.message}` };
  }
}

/**
 * Parse InfinityFree receiver response.
 */
function parseReceiverResponse(status, body) {
  let json;
  try {
    json = JSON.parse(body);
  } catch {
    return {
      ok: false,
      error: `InfinityFree receiver returned non-JSON (HTTP ${status}): ${body.slice(0, 200)}`,
    };
  }

  if (json.ok !== true) {
    const msg = json.error || json.message || `HTTP ${status}`;
    return { ok: false, error: `InfinityFree receiver error: ${msg}`, data: json };
  }

  if (!json.custom_domain_url && !json.encoded_url) {
    return { ok: false, error: 'InfinityFree receiver response missing custom_domain_url and encoded_url', data: json };
  }

  return { ok: true, data: json };
}

// ---------------------------------------------------------------------------
// Vercel Serverless Handler
// ---------------------------------------------------------------------------

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

/**
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 */
export default async function handler(req, res) {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  // Diagnostic GET
  if (req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({
      status: 'UP',
      proxy: '/api/proxy/infinityfree',
      target: `${INFY_BASE}${INFY_RECEIVER_PATH}`,
      description: 'AES challenge-solving proxy for InfinityFree receiver',
      cookieCached: Boolean(getCachedCookie()),
    }));
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ error: 'Method not allowed. Use POST.' }));
    return;
  }

  // Read request body
  let rawBody = '';
  try {
    rawBody = await new Promise((resolve, reject) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
      req.on('error', reject);
    });
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ error: 'Failed to read request body' }));
    return;
  }

  // Parse body
  let parsed;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ error: 'Request body must be valid JSON' }));
    return;
  }

  // Validate required fields
  if (!parsed.original_url || !parsed.stage_one_url) {
    res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ error: 'Missing required fields: original_url, stage_one_url' }));
    return;
  }

  // Read secret from server-side environment only
  const apiSecret = process.env.INFINITYFREE_API_SECRET || '';

  const result = await callInfinityFreeReceiver(apiSecret, {
    original_url: parsed.original_url,
    stage_one_url: parsed.stage_one_url,
  });

  if (!result.ok) {
    res.writeHead(502, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ ok: false, error: result.error }));
    return;
  }

  res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
  res.end(JSON.stringify(result.data));
}

import { InfinityFreeApiResponse } from '../types';

export interface DispatchInfinityFreeOptions {
  originalUrl: string;
  stageOneUrl: string; // The VPS-generated Stage One / Stage Two URL
  receiverUrl?: string;
  apiSecret?: string;
  timeoutMs?: number;
  /**
   * Optional Vercel proxy URL that handles the InfinityFree AES bot-protection challenge.
   * When set, the Worker routes calls through this proxy instead of contacting
   * InfinityFree directly (Cloudflare Workers cannot solve the JavaScript challenge).
   * Example: https://boss-url.vercel.app/api/proxy/infinityfree
   */
  proxyUrl?: string;
}

export interface DispatchInfinityFreeResult {
  success: boolean;
  data?: InfinityFreeApiResponse;
  customUrl?: string;
  encodedUrl?: string;
  code?: string;
  error?: string;
}

const DEFAULT_INFINITYFREE_RECEIVER_URL = 'https://t3.infy.click/api/receive.php';
const DEFAULT_INFY_PROXY_URL = 'https://boss-url.vercel.app/api/proxy/infinityfree';
const DEFAULT_TIMEOUT_MS = 25000; // InfinityFree is slow; allow 25s for challenge + API

/**
 * Dispatches shortened link metadata to the external InfinityFree PHP Receiver API.
 *
 * IMPORTANT — InfinityFree Bot Protection:
 *   InfinityFree intercepts ALL server-to-server HTTP calls (including POST to /api/receive.php)
 *   with a JavaScript AES decryption challenge page. Standard fetch clients receive an HTML
 *   challenge page instead of JSON.
 *
 *   Solution: Route through the Vercel Node.js proxy (/api/proxy/infinityfree) which:
 *     1. Detects the AES challenge page
 *     2. Extracts key/IV/ciphertext values from the challenge HTML
 *     3. Decrypts using Node.js crypto (AES-128-CBC, matching slowAES.decrypt)
 *     4. Sets the __test cookie and replays the original API POST
 *     5. Caches the cookie for 5 hours (InfinityFree max-age: 6 hours)
 *
 *   The INFINITYFREE_API_SECRET is stored in Vercel's environment variables and
 *   is never exposed to the browser or transmitted insecurely.
 *
 * Target: POST https://t3.infy.click/api/receive.php
 * Headers:
 *   Authorization: Bearer <INFINITYFREE_API_SECRET>
 *   Content-Type: application/json
 * Body:
 *   {
 *     "original_url": "<ORIGINAL_DESTINATION_URL>",
 *     "stage_one_url": "<VPS_GENERATED_STAGE_ONE_URL>"
 *   }
 *
 * Response expected:
 *   {
 *     "ok": true,
 *     "message": "InfinityFree URL created successfully",
 *     "custom_domain_code": "AbCd1234",
 *     "custom_domain_url": "https://t3.infy.click/r/AbCd1234",
 *     "encoded_url": "https://t3%2Einfy%2Eclick/go/AbCd1234",
 *     "original_url": "https://example.com",
 *     "stage_one_url": "https://107.174.37.181/RY639Z"
 *   }
 */
export async function dispatchToInfinityFreeReceiver(
  options: DispatchInfinityFreeOptions
): Promise<DispatchInfinityFreeResult> {
  const {
    originalUrl,
    stageOneUrl,
    receiverUrl = DEFAULT_INFINITYFREE_RECEIVER_URL,
    apiSecret,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    proxyUrl,
  } = options;

  // Determine the effective target URL.
  // Use the Vercel proxy when proxyUrl is set (Cloudflare Workers must route through it
  // to solve the AES challenge). Fall back to direct call when proxyUrl is absent.
  const effectiveProxy = (proxyUrl || '').trim() || DEFAULT_INFY_PROXY_URL;

  // The payload is the same regardless of whether we use the proxy or direct call
  const payload = {
    original_url: originalUrl,
    stage_one_url: stageOneUrl,
  };

  // --- Route via Vercel proxy (preferred path in Cloudflare Workers runtime) ---
  // The proxy handles the AES challenge, reads INFINITYFREE_API_SECRET from its own env,
  // and returns the same JSON structure as the InfinityFree PHP receiver.
  if (effectiveProxy) {
    const result = await callEndpoint(effectiveProxy, payload, timeoutMs, undefined);
    if (result.success || result.error?.includes('Database')) {
      // If the proxy returned a usable response (success or DB-level error from PHP), use it
      return result;
    }
    // Proxy failed — log and return the error without retrying the direct endpoint
    // (direct endpoint cannot solve the AES challenge from Cloudflare Workers)
    return {
      success: false,
      error: `InfinityFree proxy failed: ${result.error}`,
    };
  }

  // --- Direct call fallback (only works from Node.js environments, not Cloudflare Workers) ---
  return callEndpoint(receiverUrl, payload, timeoutMs, apiSecret);
}

async function callEndpoint(
  targetUrl: string,
  payload: { original_url: string; stage_one_url: string },
  timeoutMs: number,
  apiSecret: string | undefined
): Promise<DispatchInfinityFreeResult> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'User-Agent': 'Boss-URL-Shortener/2.0 (Cloudflare-Worker)',
  };

  if (apiSecret && apiSecret.trim()) {
    headers['Authorization'] = `Bearer ${apiSecret.trim()}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const text = await res.text();

    // Detect InfinityFree AES challenge page (not parseable as JSON)
    if (text.includes('slowAES.decrypt') || text.includes('__test=')) {
      return {
        success: false,
        error: 'InfinityFree returned AES bot-protection challenge page instead of JSON response. ' +
               'Ensure INFINITYFREE_PROXY_URL is set to the Vercel proxy endpoint that handles this challenge.',
      };
    }

    let json: InfinityFreeApiResponse & { custom_domain_code?: string };
    try {
      json = JSON.parse(text);
    } catch {
      return {
        success: false,
        error: `InfinityFree receiver returned non-JSON response (HTTP ${res.status}): ${text.slice(0, 150)}`,
      };
    }

    if (!res.ok || json.ok !== true) {
      const errMsg = json.error || json.message || `HTTP ${res.status}`;
      return {
        success: false,
        data: json,
        error: `InfinityFree receiver rejected request: ${errMsg}`,
      };
    }

    // Support both custom_url (legacy) and custom_domain_url (new PHP receiver field)
    const customUrl = (json as any).custom_domain_url || json.custom_url;
    const encodedUrl = json.encoded_url;
    const code = (json as any).custom_domain_code || json.code;

    if (!customUrl && !encodedUrl) {
      return {
        success: false,
        data: json,
        error: 'InfinityFree receiver response missing both custom_domain_url and encoded_url',
      };
    }

    return {
      success: true,
      data: json,
      customUrl,
      encodedUrl,
      code,
    };
  } catch (err: unknown) {
    clearTimeout(timeoutId);

    if (err instanceof Error && err.name === 'AbortError') {
      return {
        success: false,
        error: `InfinityFree receiver connection timed out after ${timeoutMs}ms`,
      };
    }

    const msg = err instanceof Error ? err.message : 'Unknown network failure';
    return {
      success: false,
      error: `Failed to reach InfinityFree receiver at ${targetUrl}: ${msg}`,
    };
  }
}

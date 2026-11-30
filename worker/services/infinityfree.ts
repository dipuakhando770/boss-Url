import { InfinityFreeApiResponse } from '../types';

export interface DispatchInfinityFreeOptions {
  originalUrl: string;
  stageOneUrl: string; // The VPS-generated Stage One / Stage Two URL
  receiverUrl?: string;
  apiSecret?: string;
  timeoutMs?: number;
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
const DEFAULT_TIMEOUT_MS = 10000;

/**
 * Dispatches shortened link metadata to the external InfinityFree PHP Receiver API.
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
 *     "code": "GENERATED_CODE",
 *     "stage_one_url": "VPS_STAGE_ONE_URL",
 *     "custom_url": "https://t3.infy.click/r/GENERATED_CODE",
 *     "encoded_url": "https://t3.infy.click/go/URL_SAFE_TOKEN"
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
  } = options;

  const targetUrl = (receiverUrl || '').trim() || DEFAULT_INFINITYFREE_RECEIVER_URL;

  const payload = {
    original_url: originalUrl,
    stage_one_url: stageOneUrl,
  };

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
    let json: InfinityFreeApiResponse;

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

    if (!json.custom_url && !json.encoded_url) {
      return {
        success: false,
        data: json,
        error: 'InfinityFree receiver response missing both custom_url and encoded_url',
      };
    }

    return {
      success: true,
      data: json,
      customUrl: json.custom_url,
      encodedUrl: json.encoded_url,
      code: json.code,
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

/**
 * Boss URL Shortener — Vercel Node.js Proxy: /api/proxy/stage2
 *
 * This is a STANDALONE file with ZERO imports from the worker or shared code.
 * It exists solely to forward POST requests from the Cloudflare Worker
 * (which cannot reach raw IPs due to CF Error 1003) to the VPS backend.
 *
 * Runtime: Node.js serverless (Vercel)
 * Target:  POST https://107.174.37.181/api/links/stage1
 *
 * The VPS returns the final short-link URL in the "stage1_url" field, e.g.:
 *   { "stage1_url": "https://107.174.37.181/s1_neCUtd", ... }
 *
 * This proxy passes the exact VPS response body and status back to the caller.
 * The final short-link domain remains https://107.174.37.181/ at all times.
 */

const VPS_API_URL = 'https://107.174.37.181/api/links/stage1';
const TIMEOUT_MS = 15000;

/**
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 */
export default async function handler(req, res) {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  // GET — diagnostic ping
  if (req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(
      JSON.stringify({
        status: 'UP',
        proxy: '/api/proxy/stage2',
        target: VPS_API_URL,
        description: 'Vercel Node.js gateway → VPS Stage 2 API (HTTPS raw IP port 443)',
        method: 'POST',
      })
    );
    return;
  }

  // Only allow POST beyond this point
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ error: 'Method not allowed. Use POST.' }));
    return;
  }

  // Read body
  let body = '';
  try {
    body = await new Promise((resolve, reject) => {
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

  // Validate JSON body
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ error: 'Request body must be valid JSON' }));
    return;
  }

  if (!parsed.url || typeof parsed.url !== 'string') {
    res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ error: 'Missing required field: url' }));
    return;
  }

  // Forward to VPS using Node.js https module (can reach raw IPs over HTTPS on port 443)
  const { request: httpsRequest } = await import('https');

  const vpsPayload = JSON.stringify({ url: parsed.url });

  const executeHttpsPost = (targetUrl, payload, redirectsLeft = 3) => {
    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(targetUrl);
      const timer = setTimeout(() => {
        req_handle.destroy(new Error('VPS request timed out'));
      }, TIMEOUT_MS);

      const req_handle = httpsRequest(
        {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port ? parseInt(parsedUrl.port, 10) : 443,
          path: parsedUrl.pathname + parsedUrl.search,
          method: 'POST',
          rejectUnauthorized: false, // Allow connection directly to raw IP over TLS
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
            'User-Agent': 'Boss-URL-Shortener-Proxy/2.0',
          },
        },
        (vpsRes) => {
          clearTimeout(timer);
          const chunks = [];
          vpsRes.on('data', (c) => chunks.push(c));
          vpsRes.on('end', async () => {
            const status = vpsRes.statusCode || 502;
            const body = Buffer.concat(chunks).toString('utf-8');

            // Handle HTTP 301/302/307/308 redirect safely by re-dispatching POST to HTTPS location
            if ([301, 302, 307, 308].includes(status) && vpsRes.headers.location && redirectsLeft > 0) {
              const location = vpsRes.headers.location;
              const secureTarget = location.startsWith('http')
                ? location.replace(/^http:\/\//i, 'https://')
                : `https://${parsedUrl.hostname}${location}`;
              console.warn(`[proxy/stage2] Received HTTP ${status} redirect to ${location}. Following POST to ${secureTarget}`);
              try {
                const redirectedResult = await executeHttpsPost(secureTarget, payload, redirectsLeft - 1);
                resolve(redirectedResult);
                return;
              } catch (redirErr) {
                reject(redirErr);
                return;
              }
            }

            resolve({
              status,
              body,
            });
          });
          vpsRes.on('error', reject);
        }
      );

      req_handle.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      req_handle.write(payload);
      req_handle.end();
    });
  };

  try {
    const vpsResponse = await executeHttpsPost(VPS_API_URL, vpsPayload);

    res.writeHead(vpsResponse.status, {
      'Content-Type': 'application/json',
      ...corsHeaders,
    });
    res.end(vpsResponse.body);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'VPS connection failed';
    console.error('[proxy/stage2] VPS https error:', msg);
    res.writeHead(502, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ error: msg, stage1_url: null }));
  }
}

<?php
/**
 * Boss URL Shortener — InfinityFree PHP Receiver API
 * File: api/receive.php
 *
 * Endpoint: POST https://see.lain.ch/api/receive.php
 *
 * Required Headers:
 *   Authorization: Bearer <INFINITYFREE_API_SECRET>
 *   Content-Type: application/json
 *
 * Required Body:
 *   {
 *     "original_url":  "https://example.com",
 *     "stage_one_url": "https://107.174.37.181/RY639Z"
 *   }
 *
 * Success Response:
 *   {
 *     "ok": true,
 *     "message": "InfinityFree URL created successfully",
 *     "custom_domain_code": "AbCd1234",
 *     "custom_domain_url": "https://see.lain.ch/r/AbCd1234",
 *     "encoded_url": "https://see%2Elain%2Ech/go/AbCd1234",
 *     "original_url": "https://example.com",
 *     "stage_one_url": "https://107.174.37.181/RY639Z"
 *   }
 *
 * Error Response:
 *   { "ok": false, "error": "Description" }
 */

// Prevent PHP warnings from leaking into JSON output
error_reporting(0);
ini_set('display_errors', '0');

// CORS — allow server-to-server calls from authorized origins
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

// Load configuration
$config_path = __DIR__ . '/../config.php';
if (!file_exists($config_path)) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Server misconfiguration: config.php not found']);
    exit;
}
require_once $config_path;

// ============================================================
// Helper: clean JSON response
// ============================================================
function respond(array $payload, int $code = 200): void {
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

// ============================================================
// Method validation — only POST allowed
// ============================================================
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(['ok' => false, 'error' => 'Method Not Allowed. Use POST.'], 405);
}

// ============================================================
// Content-Type check
// ============================================================
$content_type = $_SERVER['CONTENT_TYPE'] ?? '';
if (strpos($content_type, 'application/json') === false) {
    respond(['ok' => false, 'error' => 'Content-Type must be application/json'], 415);
}

// ============================================================
// Bearer token authentication
// ============================================================
$auth_header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
if (empty($auth_header) && function_exists('apache_request_headers')) {
    $req_headers = apache_request_headers();
    foreach ($req_headers as $h_name => $h_val) {
        if (strcasecmp($h_name, 'Authorization') === 0) {
            $auth_header = $h_val;
            break;
        }
    }
}
if (!preg_match('/^Bearer\s+(.+)$/i', $auth_header, $auth_matches)) {
    respond(['ok' => false, 'error' => 'Missing Authorization header'], 401);
}

$provided_secret = trim($auth_matches[1]);
if (!hash_equals(API_SECRET, $provided_secret)) {
    // Log invalid attempt without revealing the expected secret
    error_log('[boss-receiver] Invalid API secret attempt from ' . ($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
    respond(['ok' => false, 'error' => 'Unauthorized: Invalid API secret'], 401);
}

// ============================================================
// Read and validate JSON body
// ============================================================
$raw = file_get_contents('php://input');
if ($raw === false || strlen($raw) === 0) {
    respond(['ok' => false, 'error' => 'Empty request body'], 400);
}
if (strlen($raw) > 32768) {
    respond(['ok' => false, 'error' => 'Request body too large'], 413);
}

$body = json_decode($raw, true);
if (json_last_error() !== JSON_ERROR_NONE) {
    respond(['ok' => false, 'error' => 'Invalid JSON: ' . json_last_error_msg()], 400);
}

$original_url  = trim($body['original_url']  ?? '');
$stage_one_url = trim($body['stage_one_url'] ?? '');

if (empty($original_url)) {
    respond(['ok' => false, 'error' => 'Missing required field: original_url'], 422);
}
if (empty($stage_one_url)) {
    respond(['ok' => false, 'error' => 'Missing required field: stage_one_url'], 422);
}

// Validate URLs are well-formed HTTPS URLs
function validate_https_url(string $url): bool {
    if (!filter_var($url, FILTER_VALIDATE_URL)) return false;
    $parsed = parse_url($url);
    if (empty($parsed['scheme']) || !in_array($parsed['scheme'], ['http', 'https'])) return false;
    if (empty($parsed['host'])) return false;
    return true;
}

if (!validate_https_url($original_url)) {
    respond(['ok' => false, 'error' => 'original_url must be a valid URL'], 422);
}
if (!validate_https_url($stage_one_url)) {
    respond(['ok' => false, 'error' => 'stage_one_url must be a valid URL'], 422);
}

// ============================================================
// Database connection
// ============================================================
try {
    $dsn = 'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4';
    $pdo = new PDO($dsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT            => 10,
        PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci",
    ]);
} catch (PDOException $e) {
    error_log('[boss-receiver] DB connection failed: ' . $e->getMessage());
    respond(['ok' => false, 'error' => 'Database connection failed'], 503);
}

// ============================================================
// Ensure table exists (idempotent schema migration)
// ============================================================
try {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `short_links` (
            `id`             INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            `code`           VARCHAR(16)  NOT NULL,
            `original_url`   TEXT         NOT NULL,
            `stage_one_url`  TEXT         NOT NULL,
            `request_hash`   VARCHAR(64)  NOT NULL,
            `created_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY `uq_code` (`code`),
            UNIQUE KEY `uq_request_hash` (`request_hash`),
            KEY `idx_created_at` (`created_at`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");
} catch (PDOException $e) {
    error_log('[boss-receiver] Schema migration failed: ' . $e->getMessage());
    respond(['ok' => false, 'error' => 'Database schema error'], 500);
}

// ============================================================
// Idempotency: check if request was already processed
// ============================================================
// Hash is based on stage_one_url (the VPS URL is unique per shortening operation)
$request_hash = hash('sha256', $stage_one_url);

try {
    $stmt = $pdo->prepare("SELECT `code` FROM `short_links` WHERE `request_hash` = ? LIMIT 1");
    $stmt->execute([$request_hash]);
    $existing = $stmt->fetch();

    if ($existing) {
        $code        = $existing['code'];
        $custom_url  = BASE_DOMAIN . REDIRECT_PATH . $code;
        $encoded_url = build_encoded_url($code);

        respond([
            'ok'                => true,
            'message'           => 'Existing InfinityFree URL returned (idempotent)',
            'custom_domain_code'=> $code,
            'custom_domain_url' => $custom_url,
            'encoded_url'       => $encoded_url,
            'original_url'      => $original_url,
            'stage_one_url'     => $stage_one_url,
        ]);
    }
} catch (PDOException $e) {
    error_log('[boss-receiver] Idempotency check failed: ' . $e->getMessage());
    respond(['ok' => false, 'error' => 'Database error during duplicate check'], 500);
}

// ============================================================
// Generate unique custom short code
// ============================================================
function generate_code(int $length = 8): string {
    $chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    $code = '';
    for ($i = 0; $i < $length; $i++) {
        $code .= $chars[random_int(0, strlen($chars) - 1)];
    }
    return $code;
}

function build_encoded_url(string $code): string {
    // Encode hostname dots: see.lain.ch → see%2Elain%2Ech
    // Path remains unencoded: /go/CODE
    $base = BASE_DOMAIN;  // https://see.lain.ch
    $host = parse_url($base, PHP_URL_HOST);  // see.lain.ch
    $scheme = parse_url($base, PHP_URL_SCHEME);  // https
    $encoded_host = str_replace('.', '%2E', $host);
    return $scheme . '://' . $encoded_host . ENCODED_PATH . $code;
}

$code = '';
$max_attempts = 10;
for ($attempt = 0; $attempt < $max_attempts; $attempt++) {
    $candidate = generate_code(8);
    try {
        $stmt = $pdo->prepare("SELECT id FROM `short_links` WHERE `code` = ? LIMIT 1");
        $stmt->execute([$candidate]);
        if (!$stmt->fetch()) {
            $code = $candidate;
            break;
        }
    } catch (PDOException $e) {
        error_log('[boss-receiver] Code collision check failed: ' . $e->getMessage());
        respond(['ok' => false, 'error' => 'Database error during code generation'], 500);
    }
}

if (empty($code)) {
    respond(['ok' => false, 'error' => 'Failed to generate a unique short code after ' . $max_attempts . ' attempts'], 500);
}

// ============================================================
// Insert record
// ============================================================
try {
    $stmt = $pdo->prepare("
        INSERT INTO `short_links` (`code`, `original_url`, `stage_one_url`, `request_hash`, `created_at`)
        VALUES (?, ?, ?, ?, NOW())
    ");
    $stmt->execute([$code, $original_url, $stage_one_url, $request_hash]);
} catch (PDOException $e) {
    // Handle race condition: duplicate entry means another request beat us to it
    if (strpos($e->getMessage(), 'Duplicate entry') !== false) {
        // Fetch the existing record
        try {
            $stmt = $pdo->prepare("SELECT `code` FROM `short_links` WHERE `request_hash` = ? LIMIT 1");
            $stmt->execute([$request_hash]);
            $existing = $stmt->fetch();
            if ($existing) {
                $code        = $existing['code'];
                $custom_url  = BASE_DOMAIN . REDIRECT_PATH . $code;
                $encoded_url = build_encoded_url($code);
                respond([
                    'ok'                => true,
                    'message'           => 'Existing InfinityFree URL returned (race condition idempotent)',
                    'custom_domain_code'=> $code,
                    'custom_domain_url' => $custom_url,
                    'encoded_url'       => $encoded_url,
                    'original_url'      => $original_url,
                    'stage_one_url'     => $stage_one_url,
                ]);
            }
        } catch (PDOException $inner) {
            // Fall through to generic error
        }
    }
    error_log('[boss-receiver] Insert failed: ' . $e->getMessage());
    respond(['ok' => false, 'error' => 'Database insert failed'], 500);
}

// ============================================================
// Build response URLs
// ============================================================
$custom_url  = BASE_DOMAIN . REDIRECT_PATH . $code;
$encoded_url = build_encoded_url($code);

respond([
    'ok'                => true,
    'message'           => 'InfinityFree URL created successfully',
    'custom_domain_code'=> $code,
    'custom_domain_url' => $custom_url,
    'encoded_url'       => $encoded_url,
    'original_url'      => $original_url,
    'stage_one_url'     => $stage_one_url,
], 201);

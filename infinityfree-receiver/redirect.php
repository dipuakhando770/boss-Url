<?php
/**
 * Boss URL Shortener — InfinityFree Redirect Handler
 * File: r/index.php
 *
 * Routes:
 *   GET https://t3.infy.click/r/CODE → 302 to stage_one_url
 *   GET https://t3.infy.click/go/CODE → 302 to stage_one_url (same record)
 */

error_reporting(0);
ini_set('display_errors', '0');

require_once __DIR__ . '/../config.php';

// Extract code from URL
// .htaccess rewrites /r/CODE → redirect.php?code=CODE
$code = trim($_GET['code'] ?? basename($_SERVER['REQUEST_URI'] ?? ''), "/ \t\n\r");
// Strip query string if present (fallback)
if (($q = strpos($code, '?')) !== false) {
    $code = substr($code, 0, $q);
}

if (empty($code) || !preg_match('/^[a-zA-Z0-9]{4,16}$/', $code)) {
    http_response_code(400);
    echo '<h1>Invalid short code</h1>';
    exit;
}

// Connect to database
try {
    $dsn = 'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4';
    $pdo = new PDO($dsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT            => 5,
    ]);
} catch (PDOException $e) {
    http_response_code(503);
    echo '<h1>Service temporarily unavailable</h1>';
    exit;
}

// Lookup code
try {
    $stmt = $pdo->prepare("SELECT `stage_one_url` FROM `short_links` WHERE `code` = ? LIMIT 1");
    $stmt->execute([$code]);
    $row = $stmt->fetch();
} catch (PDOException $e) {
    http_response_code(503);
    echo '<h1>Database error</h1>';
    exit;
}

if (!$row || empty($row['stage_one_url'])) {
    http_response_code(404);
    echo '<h1>Short link not found</h1>';
    exit;
}

$destination = $row['stage_one_url'];

// Security: only redirect to http/https URLs
$parsed = parse_url($destination);
if (!isset($parsed['scheme']) || !in_array($parsed['scheme'], ['http', 'https'])) {
    http_response_code(400);
    echo '<h1>Invalid destination</h1>';
    exit;
}

// 302 Found redirect to stage one URL
header('Location: ' . $destination, true, 302);
header('Cache-Control: no-store, no-cache, must-revalidate');
exit;

<?php
/**
 * Boss URL Shortener — InfinityFree PHP Receiver
 * File: config.php
 *
 * IMPORTANT SECURITY NOTES:
 * - This file must NOT be committed to any public repository with the actual secret
 * - Change API_SECRET to a strong random string (minimum 32 characters)
 * - The DB_* values must match your InfinityFree cPanel MySQL credentials
 * - This file must be outside the web root OR protected with .htaccess
 */

// ============================================================
// SHARED API SECRET (must match INFINITYFREE_API_SECRET in Cloudflare Worker secrets)
// Generate a strong secret: openssl rand -hex 32
// ============================================================
define('API_SECRET', getenv('INFINITYFREE_API_SECRET') ?: 'CHANGE_ME_TO_STRONG_32CHAR_SECRET');

// ============================================================
// MYSQL DATABASE CREDENTIALS (InfinityFree cPanel)
// Find these in your InfinityFree cPanel > MySQL Databases
// ============================================================
define('DB_HOST',   getenv('DB_HOST')     ?: 'sql106.infinityfree.com');
define('DB_PORT',   (int)(getenv('DB_PORT') ?: 3306));
define('DB_NAME',   getenv('DB_NAME')     ?: 'if0_your_dbname');
define('DB_USER',   getenv('DB_USER')     ?: 'if0_your_username');
define('DB_PASS',   getenv('DB_PASS')     ?: 'your_database_password');

// ============================================================
// DOMAIN CONFIGURATION
// ============================================================
define('BASE_DOMAIN',   'https://t3.infy.click');
define('REDIRECT_PATH', '/r/');   // Normal redirect: /r/CODE
define('ENCODED_PATH',  '/go/');  // Encoded redirect: /go/CODE (same code)

// ============================================================
// SECURITY
// ============================================================
define('ALLOWED_ORIGINS', ['https://boss-url.vercel.app', 'https://urlshort.nasirdigitalhub.com']);

// ============================================================
// RATE LIMITING (simple per-IP, stored in DB)
// ============================================================
define('RATE_LIMIT_MAX',    30);   // requests per window
define('RATE_LIMIT_WINDOW', 60);   // seconds

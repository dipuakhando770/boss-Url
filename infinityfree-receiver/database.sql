-- Boss URL Shortener — InfinityFree Receiver MySQL / MariaDB Schema
-- Target Domain: https://see.lain.ch/
-- Import this file via InfinityFree cPanel -> phpMyAdmin -> Import

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS `short_links` (
  `id`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code`          VARCHAR(16)  NOT NULL,
  `original_url`  TEXT         NOT NULL,
  `stage_one_url` TEXT         NOT NULL,
  `request_hash`  VARCHAR(64)  NOT NULL,
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_code` (`code`),
  UNIQUE KEY `uq_request_hash` (`request_hash`),
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

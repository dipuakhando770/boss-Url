-- Migration 0003: InfinityFree Custom Domain & Encoded URL Integration
-- Safe, backward-compatible column additions for Cloudflare D1
ALTER TABLE links ADD COLUMN custom_domain_url TEXT;
ALTER TABLE links ADD COLUMN encoded_url TEXT;
ALTER TABLE links ADD COLUMN custom_domain_code TEXT;

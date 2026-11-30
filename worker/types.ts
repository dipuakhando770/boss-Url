// Worker Environment Bindings and Type Definitions

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  APP_NAME?: string;
  STAGE1_DOMAIN?: string;
  STAGE2_API_URL?: string;
  /**
   * Base URL of the existing VPS backend. The verified Stage 2 endpoint is
   * `${BOSS_VPS_API_BASE_URL}/api/links/stage1` (trailing slash normalized).
   */
  BOSS_VPS_API_BASE_URL?: string;
  NODE_ENV?: string;
  /**
   * PROXY_GATEWAY_URL — Optional HTTPS gateway used when the primary runtime
   * (Cloudflare Workers / Vercel Edge) cannot reach the VPS IP directly.
   * Set this to https://boss-url.vercel.app/api/proxy/stage2
   * The Vercel Node.js function at that URL can reach https://107.174.37.181 directly.
   */
  PROXY_GATEWAY_URL?: string;
  ADMIN_PATH?: string;
  ENVIRONMENT?: string;
  JWT_SECRET?: string;
  BOOTSTRAP_SECRET?: string;
  /**
   * INFINITYFREE_RECEIVER_URL — Receiver API endpoint on InfinityFree PHP hosting.
   * Default: https://t3.infy.click/api/receive.php
   */
  INFINITYFREE_RECEIVER_URL?: string;
  /**
   * INFINITYFREE_API_SECRET — Shared secret bearer token for InfinityFree API authorization.
   * Transmitted securely server-side: `Authorization: Bearer <SECRET>`
   * NEVER exposed to frontend / browser JavaScript.
   */
  INFINITYFREE_API_SECRET?: string;
  /**
   * INFINITYFREE_PROXY_URL — Vercel Node.js proxy that solves the InfinityFree AES
   * bot-protection challenge and forwards requests to t3.infy.click/api/receive.php.
   * Required in Cloudflare Workers runtime which cannot solve the JS challenge directly.
   * Default: https://boss-url.vercel.app/api/proxy/infinityfree
   */
  INFINITYFREE_PROXY_URL?: string;
}

export interface UserRecord {
  id: string;
  email: string;
  password_hash: string;
  salt: string;
  name: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  created_at: number;
  updated_at: number;
}

export interface SessionRecord {
  id: string;
  user_id: string;
  token: string;
  expires_at: number;
  created_at: number;
}

export interface PackageRecord {
  id: string;
  name: string;
  duration_days: number;
  link_quota: number;
  price: number;
  is_active: number;
  created_at: number;
}

export interface SubscriptionRecord {
  id: string;
  user_id: string;
  package_id: string;
  links_used: number;
  starts_at: number;
  expires_at: number;
  status: 'active' | 'expired' | 'suspended';
  created_at: number;
  package_name?: string;
  link_quota?: number;
}

export interface ApprovedDomainRecord {
  id: string;
  domain: string;
  status: 'approved' | 'pending' | 'rejected';
  notes: string | null;
  created_at: number;
}

export interface LinkRecord {
  id: string;
  user_id: string;
  original_url: string;
  destination_domain: string;
  stage1_code: string;
  stage1_url: string;
  stage2_code: string | null;
  stage2_id: number | null;
  final_url: string | null;
  custom_domain_url?: string | null;
  encoded_url?: string | null;
  custom_domain_code?: string | null;
  title: string | null;
  status: 'pending' | 'completed' | 'failed' | 'disabled';
  clicks_count: number;
  error_message: string | null;
  created_at: number;
  updated_at: number;
  user_email?: string;
}

export interface ClickRecord {
  id: string;
  link_id: string;
  ip_hash: string | null;
  country: string | null;
  city: string | null;
  referrer: string | null;
  user_agent: string | null;
  device_type: string | null;
  browser: string | null;
  created_at: number;
}

export interface AuditLogRecord {
  id: string;
  admin_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  details: string | null;
  created_at: number;
  admin_email?: string;
}

export interface SettingRecord {
  key: string;
  value: string;
  updated_at: number;
}

export interface Stage2ApiResponse {
  error: boolean;
  message?: string;
  success?: boolean;
  mode?: string;
  stage1_id?: number;
  stage1_code?: string;
  stage1_url?: string;
  original_url?: string;
}

export interface InfinityFreeApiResponse {
  ok: boolean;
  code?: string;
  custom_domain_code?: string;  // new PHP receiver field name
  stage_one_url?: string;
  custom_url?: string;          // legacy field name
  custom_domain_url?: string;   // new PHP receiver field name
  encoded_url?: string;
  original_url?: string;
  message?: string;
  error?: string;
}

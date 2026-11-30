import { describe, it, expect, vi } from 'vitest';
import { processTwoStageShortening } from '../worker/services/shortener';
import { UserRecord, SubscriptionRecord } from '../worker/types';

describe('Two-Stage URL Shortening Pipeline Service', () => {
  const dummyUser: UserRecord = {
    id: 'usr_test_123',
    email: 'tester@example.com',
    password_hash: 'hash',
    salt: 'salt',
    name: 'Tester',
    role: 'user',
    status: 'active',
    created_at: Date.now(),
    updated_at: Date.now(),
  };

  const dummySub: SubscriptionRecord = {
    id: 'sub_test_123',
    user_id: 'usr_test_123',
    package_id: 'pkg_starter',
    links_used: 5,
    link_quota: 50,
    starts_at: Date.now(),
    expires_at: Date.now() + 86400000,
    status: 'active',
    created_at: Date.now(),
  };

  it('rejects unregistered domain with exact Bengali message', async () => {
    const mockDb: any = {
      getApprovedDomains: vi.fn().mockResolvedValue(['nasirdigitalhub.com']),
      getUserActiveSubscription: vi.fn().mockResolvedValue(dummySub),
    };

    const res = await processTwoStageShortening(mockDb, {
      originalUrl: 'https://unauthorized-domain.com/landing',
      user: dummyUser,
      stage1Domain: 'https://urlshort.nasirdigitalhub.com',
      stage2ApiUrl: 'https://107.174.37.181/api/links/stage1',
    });

    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('DOMAIN_NOT_REGISTERED');
    expect(res.banglaMessage).toBe('এই ডোমেইনটি এখনো অনুমোদিত নয়। অনুমোদনের জন্য অ্যাডমিনের সঙ্গে যোগাযোগ করুন।');
  });

  it('rejects request when subscription quota is exceeded', async () => {
    const expiredSub: SubscriptionRecord = {
      ...dummySub,
      links_used: 50,
      link_quota: 50,
    };

    const mockDb: any = {
      getApprovedDomains: vi.fn().mockResolvedValue(['nasirdigitalhub.com']),
      getUserActiveSubscription: vi.fn().mockResolvedValue(expiredSub),
    };

    const res = await processTwoStageShortening(mockDb, {
      originalUrl: 'https://nasirdigitalhub.com/landing',
      user: dummyUser,
      stage1Domain: 'https://urlshort.nasirdigitalhub.com',
      stage2ApiUrl: 'https://107.174.37.181/api/links/stage1',
    });

    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('QUOTA_EXCEEDED');
  });

  it('successfully persists Stage 1 and maps Stage 2 VPS URL upon VPS success', async () => {
    // Mock database methods
    const mockDb: any = {
      getApprovedDomains: vi.fn().mockResolvedValue(['nasirdigitalhub.com']),
      getUserActiveSubscription: vi.fn().mockResolvedValue(dummySub),
      getLinkByStage1Code: vi.fn().mockResolvedValue(null),
      createStage1Link: vi.fn().mockResolvedValue(undefined),
      updateStage2Completed: vi.fn().mockResolvedValue(undefined),
      incrementSubscriptionUsage: vi.fn().mockResolvedValue(undefined),
      getLinkById: vi.fn().mockResolvedValue({
        id: 'lnk_123',
        stage1_code: 'testcode',
        stage1_url: 'https://urlshort.nasirdigitalhub.com/testcode',
        final_url: 'https://107.174.37.181/s1_xyz789',
        status: 'completed',
      }),
    };

    // Mock global fetch for Stage 2 VPS API
    const mockVpsResponse = {
      error: false,
      message: 'Stage 1 link created successfully',
      success: true,
      mode: 'local',
      stage1_id: 88,
      stage1_code: 's1_xyz789',
      stage1_url: 'https://107.174.37.181/s1_xyz789',
      original_url: 'https://urlshort.nasirdigitalhub.com/testcode',
    };

    const originalFetch = global.fetch;
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockVpsResponse,
    });

    const res = await processTwoStageShortening(mockDb, {
      originalUrl: 'https://nasirdigitalhub.com/campaign-pro',
      customCode: 'testcode',
      user: dummyUser,
      stage1Domain: 'https://urlshort.nasirdigitalhub.com',
      stage2ApiUrl: 'https://107.174.37.181/api/links/stage1',
    });

    expect(res.success).toBe(true);
    expect(res.finalUrl).toBe('https://107.174.37.181/s1_xyz789');
    expect(mockDb.createStage1Link).toHaveBeenCalled();
    expect(mockDb.updateStage2Completed).toHaveBeenCalledWith(
      expect.any(String),
      's1_xyz789',
      88,
      'https://107.174.37.181/s1_xyz789'
    );
    expect(mockDb.incrementSubscriptionUsage).toHaveBeenCalledWith('sub_test_123');

    global.fetch = originalFetch;
  });

  it('fails safely and persists failure without fabricating success if VPS is down', async () => {
    const mockDb: any = {
      getApprovedDomains: vi.fn().mockResolvedValue(['nasirdigitalhub.com']),
      getUserActiveSubscription: vi.fn().mockResolvedValue(dummySub),
      getLinkByStage1Code: vi.fn().mockResolvedValue(null),
      createStage1Link: vi.fn().mockResolvedValue(undefined),
      updateStage2Failed: vi.fn().mockResolvedValue(undefined),
    };

    const originalFetch = global.fetch;
    global.fetch = vi.fn().mockRejectedValue(new Error('Connection refused to 107.174.37.180'));

    const res = await processTwoStageShortening(mockDb, {
      originalUrl: 'https://nasirdigitalhub.com/campaign-pro',
      user: dummyUser,
      stage1Domain: 'https://urlshort.nasirdigitalhub.com',
      stage2ApiUrl: 'https://107.174.37.181/api/links/stage1',
    });

    expect(res.success).toBe(false);
    expect(res.status).toBe(502);
    expect(res.errorCode).toBe('STAGE2_VPS_FAILED');
    expect(mockDb.updateStage2Failed).toHaveBeenCalled();

    global.fetch = originalFetch;
  });

  it('detects Cloudflare Error 1003 (Direct IP access not allowed) and recovers via HTTPS gateway', async () => {
    const mockDb: any = {
      getApprovedDomains: vi.fn().mockResolvedValue(['nasirdigitalhub.com']),
      getUserActiveSubscription: vi.fn().mockResolvedValue(dummySub),
      getLinkByStage1Code: vi.fn().mockResolvedValue(null),
      createStage1Link: vi.fn().mockResolvedValue(undefined),
      updateStage2Completed: vi.fn().mockResolvedValue(undefined),
      updateStage2Failed: vi.fn().mockResolvedValue(undefined),
      incrementSubscriptionUsage: vi.fn().mockResolvedValue(undefined),
      getLinkById: vi.fn().mockResolvedValue({
        id: 'lnk_recovered_123',
        stage1_code: 'recovered',
        stage1_url: 'https://urlshort.nasirdigitalhub.com/recovered',
        final_url: 'https://107.174.37.181/s1_recovered',
        status: 'completed',
      }),
    };

    const originalFetch = global.fetch;
    // First call (direct IP) fails with Cloudflare Error 1003
    // Second call (HTTPS gateway) succeeds with valid VPS response
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: async () => 'error code: 1003 Direct IP access not allowed',
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          error: false,
          success: true,
          mode: 'local',
          stage1_id: 99,
          stage1_code: 's1_recovered',
          stage1_url: 'https://107.174.37.181/s1_recovered',
          original_url: 'https://urlshort.nasirdigitalhub.com/recovered',
        }),
      })
      // Third call: InfinityFree proxy attempt (fails gracefully — no proxy configured in this test)
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        text: async () => JSON.stringify({ ok: false, error: 'InfinityFree proxy not reachable in test' }),
      });

    global.fetch = fetchMock;

    const res = await processTwoStageShortening(mockDb, {
      originalUrl: 'https://nasirdigitalhub.com/recovery-test',
      customCode: 'recovered',
      user: dummyUser,
      stage1Domain: 'https://urlshort.nasirdigitalhub.com',
      stage2ApiUrl: 'https://107.174.37.181/api/links/stage1', // raw IP triggering 1003
      proxyGatewayUrl: 'https://boss-url.vercel.app/api/proxy/stage2', // HTTPS gateway fallback
      infinityfreeProxyUrl: 'https://boss-url.vercel.app/api/proxy/infinityfree',
    });

    expect(fetchMock).toHaveBeenCalledTimes(3); // 1=direct(1003), 2=gateway(ok), 3=infinityfree proxy(fail)
    expect(res.success).toBe(true);
    expect(res.finalUrl).toBe('https://107.174.37.181/s1_recovered');
    expect(mockDb.updateStage2Completed).toHaveBeenCalledWith(
      expect.any(String),
      's1_recovered',
      99,
      'https://107.174.37.181/s1_recovered'
    );

    global.fetch = originalFetch;
  });

  it('safely handles and follows unexpected HTTP 301 redirect from VPS by upgrading to HTTPS POST', async () => {
    const mockDb: any = {
      getApprovedDomains: vi.fn().mockResolvedValue(['nasirdigitalhub.com']),
      getUserActiveSubscription: vi.fn().mockResolvedValue(dummySub),
      getLinkByStage1Code: vi.fn().mockResolvedValue(null),
      createStage1Link: vi.fn().mockResolvedValue(undefined),
      updateStage2Completed: vi.fn().mockResolvedValue(undefined),
      updateStage2Failed: vi.fn().mockResolvedValue(undefined),
      incrementSubscriptionUsage: vi.fn().mockResolvedValue(undefined),
      getLinkById: vi.fn().mockResolvedValue({
        id: 'lnk_301_test',
        stage1_code: 'test301',
        stage1_url: 'https://urlshort.nasirdigitalhub.com/test301',
        final_url: 'https://107.174.37.181/s1_301ok',
        status: 'completed',
      }),
    };

    const originalFetch = global.fetch;
    // First call returns 301 Moved Permanently with Location: https://107.174.37.181/api/links/stage1
    // Second call to HTTPS Location succeeds with JSON
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 301,
        headers: new Headers({
          'Location': 'https://107.174.37.181/api/links/stage1',
        }),
        text: async () => '<html>301 Moved Permanently</html>',
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          error: false,
          success: true,
          mode: 'local',
          stage1_id: 105,
          stage1_code: 's1_301ok',
          stage1_url: 'https://107.174.37.181/s1_301ok',
          original_url: 'https://urlshort.nasirdigitalhub.com/test301',
        }),
      });

    global.fetch = fetchMock;

    const res = await processTwoStageShortening(mockDb, {
      originalUrl: 'https://nasirdigitalhub.com/test-301',
      customCode: 'test301',
      user: dummyUser,
      stage1Domain: 'https://urlshort.nasirdigitalhub.com',
      stage2ApiUrl: 'https://107.174.37.181/api/links/stage1',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.success).toBe(true);
    expect(res.finalUrl).toBe('https://107.174.37.181/s1_301ok');
    expect(mockDb.updateStage2Completed).toHaveBeenCalledWith(
      expect.any(String),
      's1_301ok',
      105,
      'https://107.174.37.181/s1_301ok'
    );

    global.fetch = originalFetch;
  });

  it('successfully forwards to InfinityFree receiver via proxy and returns custom domain + encoded URL', async () => {
    const mockDb: any = {
      getApprovedDomains: vi.fn().mockResolvedValue(['nasirdigitalhub.com']),
      getUserActiveSubscription: vi.fn().mockResolvedValue(dummySub),
      getLinkByStage1Code: vi.fn().mockResolvedValue(null),
      createStage1Link: vi.fn().mockResolvedValue(undefined),
      updateStage2Completed: vi.fn().mockResolvedValue(undefined),
      updateStage2Failed: vi.fn().mockResolvedValue(undefined),
      updateCustomDomainUrls: vi.fn().mockResolvedValue(undefined),
      incrementSubscriptionUsage: vi.fn().mockResolvedValue(undefined),
      getLinkById: vi.fn().mockResolvedValue({
        id: 'lnk_infy_123',
        stage1_code: 'infycode',
        stage1_url: 'https://urlshort.nasirdigitalhub.com/infycode',
        final_url: 'https://107.174.37.181/s1_infy',
        custom_domain_url: 'https://t3.infy.click/r/AbCd1234',
        encoded_url: 'https://t3%2Einfy%2Eclick/go/AbCd1234',
        custom_domain_code: 'AbCd1234',
        status: 'completed',
      }),
    };

    const originalFetch = global.fetch;
    const fetchMock = vi.fn()
      // First call: VPS Stage 2 API
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          error: false,
          success: true,
          mode: 'local',
          stage1_id: 101,
          stage1_code: 's1_infy',
          stage1_url: 'https://107.174.37.181/s1_infy',
          original_url: 'https://urlshort.nasirdigitalhub.com/infycode',
        }),
      })
      // Second call: InfinityFree Vercel Proxy (which solved AES challenge)
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({
          ok: true,
          message: 'InfinityFree URL created successfully',
          custom_domain_code: 'AbCd1234',
          custom_domain_url: 'https://t3.infy.click/r/AbCd1234',
          encoded_url: 'https://t3%2Einfy%2Eclick/go/AbCd1234',
          original_url: 'https://nasirdigitalhub.com/campaign-infy',
          stage_one_url: 'https://107.174.37.181/s1_infy',
        }),
      });

    global.fetch = fetchMock;

    const res = await processTwoStageShortening(mockDb, {
      originalUrl: 'https://nasirdigitalhub.com/campaign-infy',
      customCode: 'infycode',
      user: dummyUser,
      stage1Domain: 'https://urlshort.nasirdigitalhub.com',
      stage2ApiUrl: 'https://107.174.37.181/api/links/stage1',
      infinityfreeProxyUrl: 'https://boss-url.vercel.app/api/proxy/infinityfree',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.success).toBe(true);
    // finalUrl is the VPS URL (always preserved regardless of InfinityFree outcome)
    expect(res.finalUrl).toBe('https://107.174.37.181/s1_infy');
    expect(res.customDomainUrl).toBe('https://t3.infy.click/r/AbCd1234');
    expect(res.encodedUrl).toBe('https://t3%2Einfy%2Eclick/go/AbCd1234');
    expect(res.customDomainCode).toBe('AbCd1234');
    expect(mockDb.updateCustomDomainUrls).toHaveBeenCalledWith(
      expect.any(String),
      'https://t3.infy.click/r/AbCd1234',
      'https://t3%2Einfy%2Eclick/go/AbCd1234',
      'AbCd1234'
    );

    global.fetch = originalFetch;
  });

  it('detects InfinityFree AES challenge page and reports it as a proxy error (not success)', async () => {
    const mockDb: any = {
      getApprovedDomains: vi.fn().mockResolvedValue(['nasirdigitalhub.com']),
      getUserActiveSubscription: vi.fn().mockResolvedValue(dummySub),
      getLinkByStage1Code: vi.fn().mockResolvedValue(null),
      createStage1Link: vi.fn().mockResolvedValue(undefined),
      updateStage2Completed: vi.fn().mockResolvedValue(undefined),
      updateStage2Failed: vi.fn().mockResolvedValue(undefined),
      updateCustomDomainUrls: vi.fn().mockResolvedValue(undefined),
      incrementSubscriptionUsage: vi.fn().mockResolvedValue(undefined),
      getLinkById: vi.fn().mockResolvedValue({
        id: 'lnk_aes_test',
        stage1_code: 'aestest',
        stage1_url: 'https://urlshort.nasirdigitalhub.com/aestest',
        final_url: 'https://107.174.37.181/s1_aes',
        status: 'completed',
      }),
    };

    const originalFetch = global.fetch;
    const fetchMock = vi.fn()
      // VPS call succeeds
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          error: false, success: true, stage1_id: 200,
          stage1_code: 's1_aes', stage1_url: 'https://107.174.37.181/s1_aes',
        }),
      })
      // InfinityFree proxy returns AES challenge HTML (simulates proxy failure to solve)
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        text: async () => JSON.stringify({
          ok: false,
          error: 'InfinityFree bot-protection challenge persists after solving — hosting may be blocking server IPs',
        }),
      });

    global.fetch = fetchMock;

    const res = await processTwoStageShortening(mockDb, {
      originalUrl: 'https://nasirdigitalhub.com/aes-test',
      customCode: 'aestest',
      user: dummyUser,
      stage1Domain: 'https://urlshort.nasirdigitalhub.com',
      stage2ApiUrl: 'https://107.174.37.181/api/links/stage1',
      infinityfreeProxyUrl: 'https://boss-url.vercel.app/api/proxy/infinityfree',
    });

    // VPS link must remain intact even when InfinityFree fails
    expect(res.success).toBe(true);
    expect(res.finalUrl).toBe('https://107.174.37.181/s1_aes');
    expect(res.customDomainUrl).toBeUndefined();
    expect(res.encodedUrl).toBeUndefined();
    expect(res.infinityfreeError).toBeDefined();
    expect(mockDb.updateCustomDomainUrls).not.toHaveBeenCalled();

    global.fetch = originalFetch;
  });

  it('preserves Stage One URL and reports error when InfinityFree receiver fails', async () => {
    const mockDb: any = {
      getApprovedDomains: vi.fn().mockResolvedValue(['nasirdigitalhub.com']),
      getUserActiveSubscription: vi.fn().mockResolvedValue(dummySub),
      getLinkByStage1Code: vi.fn().mockResolvedValue(null),
      createStage1Link: vi.fn().mockResolvedValue(undefined),
      updateStage2Completed: vi.fn().mockResolvedValue(undefined),
      updateStage2Failed: vi.fn().mockResolvedValue(undefined),
      updateCustomDomainUrls: vi.fn().mockResolvedValue(undefined),
      incrementSubscriptionUsage: vi.fn().mockResolvedValue(undefined),
      getLinkById: vi.fn().mockResolvedValue({
        id: 'lnk_infy_fail',
        stage1_code: 's1fail',
        stage1_url: 'https://urlshort.nasirdigitalhub.com/s1fail',
        final_url: 'https://107.174.37.181/s1_fail',
        status: 'completed',
      }),
    };

    const originalFetch = global.fetch;
    const fetchMock = vi.fn()
      // First call: VPS Stage 2 API succeeds
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          error: false,
          success: true,
          mode: 'local',
          stage1_id: 102,
          stage1_code: 's1_fail',
          stage1_url: 'https://107.174.37.181/s1_fail',
          original_url: 'https://urlshort.nasirdigitalhub.com/s1fail',
        }),
      })
      // Second call: InfinityFree Receiver API fails (500 or timeout)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => JSON.stringify({ ok: false, error: 'Database connection failed on InfinityFree' }),
      });

    global.fetch = fetchMock;

    const res = await processTwoStageShortening(mockDb, {
      originalUrl: 'https://nasirdigitalhub.com/campaign-fail',
      customCode: 's1fail',
      user: dummyUser,
      stage1Domain: 'https://urlshort.nasirdigitalhub.com',
      stage2ApiUrl: 'https://107.174.37.181/api/links/stage1',
      infinityfreeReceiverUrl: 'https://t3.infy.click/api/receive.php',
      infinityfreeApiSecret: 'test-secret-123',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    // VPS short link must be preserved
    expect(res.success).toBe(true);
    expect(res.finalUrl).toBe('https://107.174.37.181/s1_fail');
    expect(res.encodedUrl).toBeUndefined();
    expect(res.customDomainUrl).toBeUndefined();
    expect(res.infinityfreeError).toContain('Database connection failed');
    expect(mockDb.updateCustomDomainUrls).not.toHaveBeenCalled();

    global.fetch = originalFetch;
  });
});

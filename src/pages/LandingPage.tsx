import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api, ApiError } from '../lib/api';
import { DomainCheckerModal } from '../components/DomainCheckerModal';
import { 
  Copy, 
  Check, 
  ArrowRight, 
  ShieldCheck, 
  Zap, 
  BarChart, 
  Sparkles, 
  AlertCircle,
  ExternalLink,
  Loader2
} from 'lucide-react';

interface LandingPageProps {
  navigate: (path: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ navigate }) => {
  const { user } = useAuth();
  const { t } = useTheme();

  const [urlInput, setUrlInput] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banglaAlert, setBanglaAlert] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<{
    link_id?: string;
    final_url: string;
    stage1_url: string;
    stage1_code: string;
    stage2_url?: string;
    custom_domain_url?: string;
    encoded_url?: string;
    custom_domain_code?: string;
    infinityfree_error?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [retryingReceiver, setRetryingReceiver] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [checkerOpen, setCheckerOpen] = useState(false);

  const handleShorten = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBanglaAlert(null);
    setSuccessResult(null);
    setRetryError(null);

    if (!user) {
      // Prompt user to login or register
      navigate('/login');
      return;
    }

    if (!urlInput.trim()) {
      setErrorMsg('Please enter a destination URL.');
      return;
    }

    setLoading(true);

    try {
      const res = await api.shortenLink({
        url: urlInput.trim(),
        custom_code: customCode.trim() || undefined,
      });

      setSuccessResult({
        link_id: res.link?.id,
        final_url: res.final_url,
        stage1_url: res.stage1_url,
        stage1_code: res.stage1_code,
        stage2_url: res.stage2_url || res.link?.final_url,
        custom_domain_url: res.custom_domain_url || res.link?.custom_domain_url,
        encoded_url: res.encoded_url || res.link?.encoded_url,
        custom_domain_code: res.custom_domain_code || res.link?.custom_domain_code,
        infinityfree_error: res.infinityfree_error,
      });
      setUrlInput('');
      setCustomCode('');
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
        if (err.banglaMessage) {
          setBanglaAlert(err.banglaMessage);
        }
      } else {
        setErrorMsg('Failed to process shortening request.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRetryReceiver = async () => {
    if (!successResult?.link_id) return;
    setRetryingReceiver(true);
    setRetryError(null);
    try {
      const res = await api.retryCustomDomain(successResult.link_id);
      setSuccessResult(prev => prev ? {
        ...prev,
        custom_domain_url: res.custom_domain_url,
        encoded_url: res.encoded_url,
        custom_domain_code: res.custom_domain_code,
        infinityfree_error: undefined,
        final_url: res.encoded_url || prev.final_url,
      } : null);
    } catch (err: unknown) {
      setRetryError(err instanceof Error ? err.message : 'InfinityFree receiver retry failed');
    } finally {
      setRetryingReceiver(false);
    }
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="min-h-screen flex flex-col justify-between">
      {/* Background Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-gradient-to-b from-boss-500/10 via-transparent to-transparent pointer-events-none blur-3xl -z-10" />

      {/* Main Container */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-20">
        
        {/* Hero Header */}
        <div className="text-center max-w-3xl mx-auto mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-boss-50 dark:bg-boss-950/60 border border-boss-200 dark:border-boss-800 text-boss-600 dark:text-boss-400 text-xs font-semibold uppercase tracking-wider mb-6 animate-pulse">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Two-Stage Enterprise Shortening Architecture</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-900 dark:text-white leading-[1.15] mb-6">
            {t.heroTitle}
          </h1>

          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
            {t.heroSubtitle}
          </p>
        </div>

        {/* Shortener Action Card */}
        <div className="max-w-3xl mx-auto">
          <div className="glass rounded-3xl p-6 sm:p-8 shadow-2xl border border-slate-200/80 dark:border-slate-800">
            <form onSubmit={handleShorten} className="space-y-4">
              
              {/* Destination URL Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
                  Destination Long URL
                </label>
                <div className="relative">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={e => setUrlInput(e.target.value)}
                    placeholder={t.inputPlaceholder}
                    required
                    className="w-full px-4 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-boss-500 text-sm sm:text-base font-medium transition-all"
                  />
                </div>
              </div>

              {/* Optional Custom Alias & Domain Checker Action */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                    Custom Alias (Optional)
                  </label>
                  <input
                    type="text"
                    value={customCode}
                    onChange={e => setCustomCode(e.target.value)}
                    placeholder={t.customCodePlaceholder}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-boss-500 focus:outline-none"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <button
                    type="button"
                    onClick={() => setCheckerOpen(true)}
                    className="w-full py-2.5 px-3 rounded-xl border border-dashed border-boss-300 dark:border-boss-700/60 text-boss-600 dark:text-boss-400 hover:bg-boss-50 dark:hover:bg-boss-950/40 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t.checkDomainBtn}</span>
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-boss-600 via-boss-500 to-indigo-600 hover:from-boss-700 hover:to-indigo-700 text-white font-bold text-base shadow-glow flex items-center justify-center gap-2 transition-all transform hover:-translate-y-0.5 disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>{t.shortening}</span>
                  </>
                ) : (
                  <>
                    <span>{t.shortenBtn}</span>
                    <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </button>

            </form>

            {/* Error Notification */}
            {errorMsg && (
              <div className="mt-5 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-500" />
                <div className="space-y-1">
                  <p className="font-semibold">{errorMsg}</p>
                  {banglaAlert && (
                    <div className="mt-2 p-2.5 rounded-xl bg-rose-100/80 dark:bg-rose-900/40 border border-rose-300/50 font-bold text-rose-900 dark:text-rose-100 text-xs">
                      “{banglaAlert}”
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Success Result Box */}
            {successResult && (
              <div className="mt-6 p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100 animate-in fade-in">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {t.successTitle}
                  </span>
                  <div className="flex items-center gap-2 text-[10px]">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-200/80 dark:bg-emerald-800 text-emerald-800 dark:text-emerald-200 font-semibold">
                      {successResult.encoded_url ? 'InfinityFree Encoded URL' : t.stage2Badge}
                    </span>
                  </div>
                </div>

                {/* Primary Final URL Box */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/80 mb-4">
                  <div className="font-mono text-base sm:text-lg font-bold text-boss-600 dark:text-boss-400 truncate w-full sm:w-auto">
                    {successResult.final_url}
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(successResult.final_url, 'primary')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition-all"
                    >
                      {copiedKey === 'primary' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedKey === 'primary' ? t.copied : t.copyLink}</span>
                    </button>
                    <a
                      href={successResult.final_url}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-boss-600 transition-colors"
                      title="Open link"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>

                {/* Custom Domain Results Section */}
                <div className="space-y-3 pt-3 border-t border-emerald-200/70 dark:border-emerald-800/70">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Custom Domain Results
                  </h4>

                  {/* Stage One URL */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-emerald-100 dark:border-emerald-900 text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold uppercase text-slate-400 block">Stage One URL</span>
                      <span className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate block">
                        {successResult.stage2_url || successResult.stage1_url}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => copyToClipboard(successResult.stage2_url || successResult.stage1_url, 'stage1')}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 font-semibold text-[11px] flex items-center gap-1 transition-all"
                      >
                        {copiedKey === 'stage1' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === 'stage1' ? 'Copied' : 'Copy'}</span>
                      </button>
                      <a
                        href={successResult.stage2_url || successResult.stage1_url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-boss-600 transition-colors"
                        title="Open Stage One link"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {/* Custom Domain URL */}
                  {successResult.custom_domain_url && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-emerald-100 dark:border-emerald-900 text-xs">
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase text-slate-400 block">Custom Domain URL</span>
                        <span className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate block">
                          {successResult.custom_domain_url}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={() => copyToClipboard(successResult.custom_domain_url!, 'custom_domain')}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 font-semibold text-[11px] flex items-center gap-1 transition-all"
                        >
                          {copiedKey === 'custom_domain' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedKey === 'custom_domain' ? 'Copied' : 'Copy'}</span>
                        </button>
                        <a
                          href={successResult.custom_domain_url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-boss-600 transition-colors"
                          title="Open Custom Domain link"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Encoded Custom Domain URL */}
                  {successResult.encoded_url && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-emerald-100 dark:border-emerald-900 text-xs">
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400 block">Encoded Custom Domain URL</span>
                        <span className="font-mono font-medium text-boss-600 dark:text-boss-400 truncate block">
                          {successResult.encoded_url}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={() => copyToClipboard(successResult.encoded_url!, 'encoded')}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 font-semibold text-[11px] flex items-center gap-1 transition-all"
                        >
                          {copiedKey === 'encoded' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedKey === 'encoded' ? 'Copied' : 'Copy'}</span>
                        </button>
                        <a
                          href={successResult.encoded_url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-boss-600 transition-colors"
                          title="Open Encoded link"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  )}

                  {/* InfinityFree Failure & Retry State */}
                  {(!successResult.encoded_url && (successResult.infinityfree_error || retryError)) && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <div className="space-y-1">
                          <p className="font-semibold">Stage One URL is ready, but InfinityFree receiver was unavailable:</p>
                          <p className="text-[11px] opacity-90">{retryError || successResult.infinityfree_error}</p>
                        </div>
                      </div>
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={handleRetryReceiver}
                          disabled={retryingReceiver}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
                        >
                          {retryingReceiver ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                          <span>{retryingReceiver ? 'Connecting...' : 'Retry Custom Domain'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                </div>

                {/* Pipeline Flow details */}
                <div className="mt-4 pt-3 border-t border-emerald-200/60 dark:border-emerald-800/60 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>Cloudflare Stage 1: <code className="text-emerald-700 dark:text-emerald-300 font-mono">{successResult.stage1_url}</code></span>
                  <span>Code: <code className="text-emerald-700 dark:text-emerald-300 font-mono">{successResult.stage1_code}</code></span>
                </div>
              </div>
            )}

          </div>
        </div>

        {/* Feature Grid */}
        <div className="mt-20 grid grid-cols-1 md:grid-cols-3 gap-8">
          
          <div className="p-6 rounded-3xl glass border border-slate-200 dark:border-slate-800 hover:shadow-lg transition-all">
            <div className="w-12 h-12 rounded-2xl bg-boss-50 dark:bg-boss-950 flex items-center justify-center text-boss-600 dark:text-boss-400 mb-4">
              <Zap className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-2">
              Two-Stage Redirection
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Every link is registered on Cloudflare Workers (Stage 1) and synced with the high-speed VPS cluster (Stage 2) for maximum deliverability and failover reliability.
            </p>
          </div>

          <div className="p-6 rounded-3xl glass border border-slate-200 dark:border-slate-800 hover:shadow-lg transition-all">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950 flex items-center justify-center text-amber-600 dark:text-amber-400 mb-4">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-2">
              Strict Domain Allowlist
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Granular hostname boundary verification protects your campaigns against phishing, spam, and malicious domain injection before links are created.
            </p>
          </div>

          <div className="p-6 rounded-3xl glass border border-slate-200 dark:border-slate-800 hover:shadow-lg transition-all">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-4">
              <BarChart className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-2">
              Deep Click Analytics
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Track referrers, geographic countries, device types, and click velocity in real-time with server-side privacy-first hashing.
            </p>
          </div>

        </div>

      </div>

      {/* Domain Checker Modal */}
      <DomainCheckerModal isOpen={checkerOpen} onClose={() => setCheckerOpen(false)} />
    </div>
  );
};

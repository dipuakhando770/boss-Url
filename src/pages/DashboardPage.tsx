import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api, ApiError } from '../lib/api';
import { ShortLink } from '../types';
import { DomainCheckerModal } from '../components/DomainCheckerModal';
import { AnalyticsModal } from '../components/AnalyticsModal';
import { 
  Link2, 
  Copy, 
  Check, 
  BarChart2, 
  Trash2, 
  ExternalLink, 
  Plus, 
  Search, 
  ShieldCheck, 
  AlertCircle, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  Loader2,
  RefreshCw 
} from 'lucide-react';

interface DashboardPageProps {
  navigate: (path: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ navigate }) => {
  const { user, subscription, refreshUser } = useAuth();
  const { t } = useTheme();

  const [links, setLinks] = useState<ShortLink[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Shorten form inside dashboard
  const [urlInput, setUrlInput] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [shortening, setShortening] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [banglaAlert, setBanglaAlert] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    link_id?: string;
    final_url: string;
    stage1_url: string;
    stage2_url?: string;         // VPS Ready URL (the actual short link from VPS)
    custom_domain_url?: string;  // InfinityFree custom domain URL
    encoded_url?: string;        // InfinityFree encoded URL (hostname dots percent-encoded)
    infinityfree_error?: string;
  } | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  // Modals
  const [checkerOpen, setCheckerOpen] = useState(false);
  const [selectedLinkForAnalytics, setSelectedLinkForAnalytics] = useState<ShortLink | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchLinks = async (query: string = '') => {
    setLoadingLinks(true);
    try {
      const res = await api.getLinks({ q: query, limit: 50 });
      setLinks(res.links);
    } catch (err) {
      console.error('Failed to load links:', err);
    } finally {
      setLoadingLinks(false);
    }
  };

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    fetchLinks(searchQuery);
  }, [user, searchQuery]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBanglaAlert(null);
    setCreatedResult(null);

    if (!urlInput.trim()) return;

    setShortening(true);

    try {
      const res = await api.shortenLink({
        url: urlInput.trim(),
        custom_code: customCode.trim() || undefined,
        title: linkTitle.trim() || undefined,
      });

      setCreatedResult({
        link_id: res.link?.id,
        final_url: res.final_url,
        stage1_url: res.stage1_url,
        // stage2_url is the actual VPS Ready URL (what links.ts returns as final_url/stage2_url)
        stage2_url: res.vps_ready_url || res.stage2_url || res.link?.final_url || res.final_url,
        custom_domain_url: res.custom_domain_url || res.link?.custom_domain_url,
        encoded_url: res.encoded_url || res.link?.encoded_url,
        infinityfree_error: res.infinityfree_error,
      });

      setUrlInput('');
      setCustomCode('');
      setLinkTitle('');
      await refreshUser();
      await fetchLinks(searchQuery);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.banglaMessage) {
          setBanglaAlert(err.banglaMessage);
        }
      } else {
        setFormError('Failed to create short link');
      }
    } finally {
      setShortening(false);
    }
  };

  const handleRetryCustomDomain = async (linkId: string) => {
    setRetryingId(linkId);
    try {
      const res = await api.retryCustomDomain(linkId);
      setLinks(prev => prev.map(l => l.id === linkId ? {
        ...l,
        custom_domain_url: res.custom_domain_url,
        encoded_url: res.encoded_url,
        custom_domain_code: res.custom_domain_code,
      } : l));
      if (createdResult && createdResult.link_id === linkId) {
        setCreatedResult(prev => prev ? {
          ...prev,
          custom_domain_url: res.custom_domain_url,
          encoded_url: res.encoded_url,
          infinityfree_error: undefined,
          final_url: res.encoded_url || prev.final_url,
        } : null);
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setRetryingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this short link?')) return;
    try {
      await api.deleteLink(id);
      setLinks(prev => prev.filter(l => l.id !== id));
    } catch (err) {
      alert('Failed to delete link');
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const quotaPercent = subscription 
    ? Math.min(Math.round((subscription.links_used / (subscription.link_quota || 1)) * 100), 100) 
    : 0;

  const daysLeft = subscription 
    ? Math.max(Math.ceil((subscription.expires_at - Date.now()) / (1000 * 60 * 60 * 24)), 0)
    : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      
      {/* Top Header & Quota Bar */}
      <div className="mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              {t.dashboardTitle}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Welcome back, <span className="font-semibold text-slate-800 dark:text-slate-200">{user?.name}</span>
            </p>
          </div>

          <button
            onClick={() => setCheckerOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-boss-300 dark:border-boss-800 bg-boss-50/50 dark:bg-boss-950/40 text-boss-600 dark:text-boss-400 text-xs font-semibold hover:bg-boss-100 transition-colors"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t.checkDomainBtn}</span>
          </button>
        </div>

        {/* Subscription & Quota Card */}
        {subscription && (
          <div className="p-5 rounded-2xl glass border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t.activePlan}
              </span>
              <p className="text-lg font-bold text-boss-600 dark:text-boss-400 mt-0.5">
                {subscription.package_name || 'Starter Plan'}
              </p>
              <div className="flex items-center gap-1.5 mt-1 text-xs text-slate-500">
                <Clock className="w-3.5 h-3.5" />
                <span>{daysLeft} {t.daysRemaining}</span>
              </div>
            </div>

            <div className="md:col-span-2">
              <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                <span className="text-slate-700 dark:text-slate-300">{t.quotaUsed}</span>
                <span className="text-boss-600 dark:text-boss-400">
                  {subscription.links_used} / {subscription.link_quota} ({quotaPercent}%)
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div 
                  className={`h-full rounded-full transition-all duration-500 ${
                    quotaPercent > 90 ? 'bg-rose-500' : 'bg-gradient-to-r from-boss-500 to-indigo-600'
                  }`}
                  style={{ width: `${quotaPercent}%` }}
                />
              </div>
            </div>

          </div>
        )}
      </div>

      {/* URL Shortening Form Card */}
      <div className="mb-10 p-6 rounded-3xl glass border border-slate-200 dark:border-slate-800 shadow-lg">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
          <Plus className="w-4 h-4 text-boss-500" />
          <span>Create New Two-Stage Short Link</span>
        </h2>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                Destination URL *
              </label>
              <input
                type="url"
                value={urlInput}
                onChange={e => setUrlInput(e.target.value)}
                required
                placeholder="https://nasirdigitalhub.com/target-page"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-boss-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                Custom Alias (Optional)
              </label>
              <input
                type="text"
                value={customCode}
                onChange={e => setCustomCode(e.target.value)}
                placeholder="e.g. boss2026"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-boss-500 focus:outline-none"
              />
            </div>

          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
              Campaign Title / Label (Optional)
            </label>
            <input
              type="text"
              value={linkTitle}
              onChange={e => setLinkTitle(e.target.value)}
              placeholder="e.g. Black Friday Campaign"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-boss-500 focus:outline-none"
            />
          </div>

          {/* Error & Bangla Warning */}
          {formError && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <div>
                <p className="font-semibold">{formError}</p>
                {banglaAlert && (
                  <div className="mt-1.5 p-2 rounded-lg bg-rose-100/80 dark:bg-rose-900/40 font-bold text-rose-900 dark:text-rose-100">
                    “{banglaAlert}”
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={shortening}
              className="py-2.5 px-6 rounded-xl bg-boss-600 hover:bg-boss-700 text-white font-bold text-sm shadow-glow flex items-center gap-2 transition-all disabled:opacity-50"
            >
              {shortening ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
              <span>{shortening ? 'Generating Two-Stage Link...' : 'Shorten Link'}</span>
            </button>
          </div>

        </form>

        {/* Newly Created Link Results Card */}
        {createdResult && (
          <div className="mt-6 p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100 animate-in fade-in">

            {/* Header */}
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                All URLs Generated
              </span>
              {/* Copy All URLs button */}
              <button
                type="button"
                onClick={() => {
                  const vpsUrl = createdResult.stage2_url || createdResult.final_url;
                  const customUrl = createdResult.custom_domain_url;
                  const encodedUrl = createdResult.encoded_url;
                  const parts = [
                    `VPS Ready URL:\n${vpsUrl}`,
                    customUrl ? `InfinityFree Custom URL:\n${customUrl}` : null,
                    encodedUrl ? `InfinityFree Encoded URL:\n${encodedUrl}` : null,
                  ].filter(Boolean);
                  navigator.clipboard.writeText(parts.join('\n\n'));
                  setCopiedId('copy-all');
                  setTimeout(() => setCopiedId(null), 2500);
                }}
                className="px-3 py-1.5 rounded-lg bg-boss-600 hover:bg-boss-700 text-white font-semibold text-xs flex items-center gap-1.5 transition-all shadow-sm"
              >
                {copiedId === 'copy-all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'copy-all' ? 'All Copied!' : 'Copy All URLs'}</span>
              </button>
            </div>

            {/* ── URL Row Helper ── */}
            {/* Row 1: VPS Ready URL */}
            <div className="space-y-2.5">
              {/* VPS Ready URL */}
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-900/70">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        VPS Ready URL
                      </span>
                      <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30">
                        Ready ✓
                      </span>
                    </div>
                    <span className="font-mono text-xs text-slate-800 dark:text-slate-100 truncate block">
                      {createdResult.stage2_url || createdResult.final_url}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(createdResult.stage2_url || createdResult.final_url, 'res-vps')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[10px] flex items-center gap-1 transition-all"
                    >
                      {copiedId === 'res-vps' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === 'res-vps' ? 'Copied' : 'Copy'}</span>
                    </button>
                    <a
                      href={createdResult.stage2_url || createdResult.final_url}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-boss-600 dark:hover:text-boss-400 transition-colors"
                      title="Open VPS link"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Row 2: InfinityFree Custom Domain URL */}
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-900/70">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        InfinityFree Custom Domain URL
                      </span>
                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full border ${
                        createdResult.custom_domain_url
                          ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border-emerald-400/30'
                          : 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 border-amber-400/30'
                      }`}>
                        {createdResult.custom_domain_url ? 'Ready ✓' : 'Failed ✗'}
                      </span>
                    </div>
                    {createdResult.custom_domain_url ? (
                      <span className="font-mono text-xs text-slate-800 dark:text-slate-100 truncate block">
                        {createdResult.custom_domain_url}
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-600 dark:text-amber-400 italic">
                        {createdResult.infinityfree_error
                          ? createdResult.infinityfree_error.slice(0, 90)
                          : 'InfinityFree receiver unavailable'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {createdResult.custom_domain_url ? (
                      <>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(createdResult.custom_domain_url!, 'res-custom')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[10px] flex items-center gap-1 transition-all"
                        >
                          {copiedId === 'res-custom' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedId === 'res-custom' ? 'Copied' : 'Copy'}</span>
                        </button>
                        <a
                          href={createdResult.custom_domain_url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-boss-600 dark:hover:text-boss-400 transition-colors"
                          title="Open custom domain link"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </>
                    ) : createdResult.link_id ? (
                      <button
                        type="button"
                        onClick={() => handleRetryCustomDomain(createdResult.link_id!)}
                        disabled={retryingId === createdResult.link_id}
                        className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[10px] flex items-center gap-1 transition-all"
                      >
                        {retryingId === createdResult.link_id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                        <span>Retry</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Row 3: InfinityFree Encoded URL */}
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-900/70">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        InfinityFree Encoded URL
                      </span>
                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full border ${
                        createdResult.encoded_url
                          ? 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border-indigo-400/30'
                          : 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 border-amber-400/30'
                      }`}>
                        {createdResult.encoded_url ? 'Ready ✓' : 'Failed ✗'}
                      </span>
                      {createdResult.encoded_url && (
                        <span className="text-[9px] text-slate-400 italic">hostname dots percent-encoded</span>
                      )}
                    </div>
                    {createdResult.encoded_url ? (
                      <span className="font-mono text-xs text-indigo-700 dark:text-indigo-300 truncate block">
                        {createdResult.encoded_url}
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-600 dark:text-amber-400 italic">
                        Generated after Custom Domain URL is ready
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {createdResult.encoded_url && (
                      <button
                        type="button"
                        onClick={() => copyToClipboard(createdResult.encoded_url!, 'res-enc')}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-[10px] flex items-center gap-1 transition-all"
                      >
                        {copiedId === 'res-enc' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === 'res-enc' ? 'Copied' : 'Copy'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Encoded URL browser-compatibility notice */}
              {createdResult.encoded_url && (
                <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-relaxed px-1">
                  ⚠ Encoded URLs use percent-encoded hostname dots (e.g. <code>t3%2Einfy%2Eclick</code>).
                  Some browsers may not resolve percent-encoded hostnames. Use the Custom Domain URL for reliable navigation.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Links History & Search */}
      <div className="rounded-3xl glass border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Your Shortened Links
          </h2>

          <div className="relative w-full sm:w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t.searchLinks}
              className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-boss-500 focus:outline-none"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          </div>
        </div>

        {/* Links Table */}
        {loadingLinks ? (
          <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-boss-500" />
            <p className="text-sm">Loading your links...</p>
          </div>
        ) : links.length === 0 ? (
          <div className="py-16 text-center text-slate-500 dark:text-slate-400">
            <Link2 className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <p className="font-semibold text-sm">{t.noLinksFound}</p>
            <p className="text-xs text-slate-400 mt-1">Shorten your first link above to see it here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100/70 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4 rounded-l-xl">Shortened Link (VPS Final)</th>
                  <th className="py-3 px-4">Original Destination</th>
                  <th className="py-3 px-4 text-center">Clicks</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-4 rounded-r-xl text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {links.map(link => {
                  const displayUrl = link.encoded_url || link.final_url || link.stage1_url;
                  const isCopied = copiedId === link.id;

                  return (
                    <tr key={link.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors">
                      
                      {/* Short URL & Copy */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-boss-600 dark:text-boss-400 truncate max-w-xs">
                            {displayUrl}
                          </span>
                          <button
                            onClick={() => copyToClipboard(displayUrl, link.id)}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            title="Copy primary short link"
                          >
                            {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                          {link.encoded_url && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                              Encoded
                            </span>
                          )}
                        </div>
                        {link.title && (
                          <span className="text-[10px] text-slate-400 block">{link.title}</span>
                        )}
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                          {link.final_url && link.encoded_url && (
                            <span className="flex items-center gap-1">
                              Stage 1: {link.final_url}
                              <button
                                type="button"
                                onClick={() => copyToClipboard(link.final_url!, `s1-${link.id}`)}
                                className="hover:text-boss-600"
                                title="Copy Stage 1 VPS link"
                              >
                                {copiedId === `s1-${link.id}` ? <Check className="w-2.5 h-2.5 text-emerald-500" /> : <Copy className="w-2.5 h-2.5" />}
                              </button>
                            </span>
                          )}
                          {!link.encoded_url && link.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => handleRetryCustomDomain(link.id)}
                              disabled={retryingId === link.id}
                              className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
                            >
                              {retryingId === link.id ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <RefreshCw className="w-2.5 h-2.5" />}
                              <span>Sync InfinityFree</span>
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Destination URL */}
                      <td className="py-3.5 px-4 max-w-xs truncate text-slate-600 dark:text-slate-400 font-mono">
                        <a 
                          href={link.original_url} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="hover:text-boss-600 dark:hover:text-boss-400 hover:underline flex items-center gap-1"
                        >
                          <span className="truncate">{link.original_url}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </td>

                      {/* Clicks */}
                      <td className="py-3.5 px-4 text-center font-bold text-slate-800 dark:text-slate-200">
                        {link.clicks_count}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        {link.status === 'completed' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                            <CheckCircle2 className="w-3 h-3" />
                            Active
                          </span>
                        )}
                        {link.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400">
                            Pending
                          </span>
                        )}
                        {link.status === 'failed' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400">
                            <XCircle className="w-3 h-3" />
                            Failed
                          </span>
                        )}
                      </td>

                      {/* Created */}
                      <td className="py-3.5 px-4 text-slate-500">
                        {new Date(link.created_at).toLocaleDateString()}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setSelectedLinkForAnalytics(link)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-boss-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            title="View Analytics"
                          >
                            <BarChart2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(link.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                            title="Delete Link"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>

                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

      </div>

      {/* Domain Checker Modal */}
      <DomainCheckerModal isOpen={checkerOpen} onClose={() => setCheckerOpen(false)} />

      {/* Analytics Breakdown Modal */}
      <AnalyticsModal 
        link={selectedLinkForAnalytics} 
        onClose={() => setSelectedLinkForAnalytics(null)} 
      />

    </div>
  );
};

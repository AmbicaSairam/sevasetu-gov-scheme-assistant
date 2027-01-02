import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  Lock,
  Mic,
  PlusCircle,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AdminAnalyticsSummary,
  SchemeDefinition,
  SupportedLanguage,
  VerificationStatus,
} from '@gsa/shared';
import { UI_STRINGS } from '../../i18n/translations.ts';
import {
  createOrUpdateScheme,
  deleteScheme,
  fetchAdminAnalytics,
  updateSchemeVerification,
  verifyAdminPasscode,
} from '../../services/api.ts';
import { CountUp } from '../common/CountUp.tsx';

interface AdminDashboardProps {
  language: SupportedLanguage;
  schemes: SchemeDefinition[];
  theme?: 'light' | 'dark';
  onSchemeAdded: () => void;
}

const CHART_COLORS = ['#F97316', '#10B981', '#6366F1', '#0EA5E9'];
const ADMIN_SESSION_KEY = 'gsa-admin-passcode';

const SAMPLE_NEW_SCHEME_TEMPLATE: SchemeDefinition = {
  id: 'ap-nethanna-nestham',
  name: {
    en: 'Nethanna Nestham / Bharosa (Handloom Weavers Support)',
    te: 'నేతన్న నేస్తం / భరోసా (చేనేత కార్మికుల సహాయం)',
    hi: 'नेथन्ना नेस्तम / भरोसा (हथकरघा बुनकर सहायता)',
  },
  shortDescription: {
    en: 'Annual financial assistance of Rs 24,000-25,000 for eligible handloom weaver families owning a traditional loom in Andhra Pradesh.',
    te: 'ఆంధ్రప్రదేశ్‌లో సొంత చేనేత మగ్గం కలిగిన అర్హులైన చేనేత కుటుంబాలకు ఏడాదికి రూ. 24,000-25,000 ఆర్థిక సహాయం.',
    hi: 'आंध्र प्रदेश में पारंपरिक हथकरघा वाले बुनकर परिवारों को प्रति वर्ष 24,000-25,000 रुपये की आर्थिक सहायता।',
  },
  jurisdiction: 'andhra_pradesh',
  category: 'livelihood',
  benefitAmount: {
    en: 'Rs 25,000 / year',
    te: 'సంవత్సరానికి రూ. 25,000',
    hi: '25,000 रुपये / वर्ष',
  },
  benefitSummary: {
    en: 'Direct bank transfer to registered handloom weaver households to modernize looms and buy raw materials.',
    te: 'మగ్గాల ఆధునీకరణ మరియు ముడి సరుకు కొనుగోలుకు నేరుగా ఖాతాలో జమ.',
    hi: 'करघों के आधुनिकीकरण और कच्चे माल के लिए पंजीकृत बुनकरों को सीधी सहायता।',
  },
  officialSourceUrl: 'https://ap.gov.in/',
  lastChecked: '2026-12-27',
  verificationStatus: 'unverified',
  department: {
    en: 'Department of Handlooms and Textiles, Govt. of Andhra Pradesh',
    te: 'చేనేత మరియు జౌళి శాఖ, ఆంధ్రప్రదేశ్ ప్రభుత్వం',
    hi: 'हथकरघा एवं वस्त्र विभाग, आंध्र प्रदेश सरकार',
  },
  targetTags: ['weaver', 'handloom', 'loom', 'andhra_pradesh', 'livelihood'],
  requiredDocuments: [
    {
      name: {
        en: 'Handloom Weaver ID, Aadhaar Card & AP Rice Card',
        te: 'చేనేత కార్మిక ID, ఆధార్ కార్డు & AP రైస్ కార్డు',
        hi: 'बुनकर पहचान पत्र, आधार कार्ड व चावल कार्ड',
      },
      mandatory: true,
    },
  ],
  applicationSteps: {
    en: ['Verify handloom geo-tagging and weaver registration at your Grama/Ward Sachivalayam.'],
    te: ['గ్రామ/వార్డు సచివాలయంలో చేనేత మగ్గం జియో-ట్యాగింగ్ పూర్తి చేయండి.'],
    hi: ['ग्राम/वार्ड सचिवालय में हथकरघा जियो-टैगिंग और पंजीकरण सत्यापित कराएं।'],
  },
  officeToVisit: {
    name: {
      en: 'Grama / Ward Sachivalayam & Asst. Director of Handlooms, AP',
      te: 'గ్రామ / వార్డు సచివాలయం & చేనేత శాఖ కార్యాలయం',
      hi: 'ग्राम / वार्ड सचिवालय और हथकरघा कार्यालय, AP',
    },
    portalUrl: 'https://ap.gov.in/',
    helpline: '1902',
  },
  eligibilityRule: {
    type: 'all',
    id: 'nethanna_root',
    children: [
      {
        type: 'condition',
        id: 'nethanna_state',
        field: 'state',
        op: 'eq',
        value: 'andhra_pradesh',
        label: { en: 'Resident of Andhra Pradesh', te: 'ఆంధ్రప్రదేశ్ నివాసి', hi: 'आंध्र प्रदेश का निवासी' },
        failReason: { en: 'Applies only to Andhra Pradesh weavers.', te: 'ఆంధ్రప్రదేశ్ చేనేత కార్మికులకు మాత్రమే.', hi: 'केवल आंध्र प्रदेश के बुनकरों के लिए।' },
        remediation: { en: 'Must be domiciled in Andhra Pradesh.', te: 'ఆంధ్రప్రదేశ్ నివాసి అయి ఉండాలి.', hi: 'आंध्र प्रदेश का निवासी होना आवश्यक है।' },
      },
      {
        type: 'condition',
        id: 'nethanna_occ',
        field: 'occupation',
        op: 'eq',
        value: 'weaver',
        label: { en: 'Occupation is handloom weaver', te: 'వృత్తి చేనేత కార్మికుడు', hi: 'व्यवसाय हथकरघा बुनकर' },
        failReason: { en: 'Restricted to handloom weaver households.', te: 'చేనేత కుటుంబాలకు మాత్రమే.', hi: 'केवल बुनकर परिवारों के लिए।' },
        remediation: { en: 'Applies to active handloom weavers.', te: 'సక్రియ చేనేత కార్మికులకు వర్తిస్తుంది.', hi: 'सक्रिय हथकरघा बुनकर पात्र हैं।' },
      },
      {
        type: 'condition',
        id: 'nethanna_loom',
        field: 'ownsTraditionalHandloom',
        op: 'eq',
        value: true,
        label: { en: 'Owns a registered traditional handloom', te: 'నమోదిత చేనేత మగ్గం ఉంది', hi: 'पंजीकृत पारंपरिक हथकरघा है' },
        failReason: { en: 'Ownership of a traditional handloom is required.', te: 'సొంత చేనేత మగ్గం ఉండాలి.', hi: 'पारंपरिक हथकरघा का स्वामित्व आवश्यक है।' },
        remediation: { en: 'Register your loom with the Handlooms Department.', te: 'చేనేత శాఖలో మీ మగ్గాన్ని నమోదు చేయించండి.', hi: 'हथकरघा विभाग में अपना करघा पंजीकृत कराएं।' },
      },
    ],
  },
};

export function AdminDashboard({
  language,
  schemes,
  theme = 'light',
  onSchemeAdded,
}: AdminDashboardProps) {
  const t = UI_STRINGS[language];
  const [analytics, setAnalytics] = useState<AdminAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [registryFilter, setRegistryFilter] = useState('');

  // Admin passcode is NEVER hardcoded in the client bundle; unlocked via sessionStorage per browser tab
  const [passcodeInput, setPasscodeInput] = useState('');
  const [unlockedPasscode, setUnlockedPasscode] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(ADMIN_SESSION_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [authStatus, setAuthStatus] = useState<string | null>(null);

  const [schemeJson, setSchemeJson] = useState(
    JSON.stringify(SAMPLE_NEW_SCHEME_TEMPLATE, null, 2)
  );
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);

  const loadAnalytics = useCallback(
    async (codeOverride?: string) => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchAdminAnalytics(codeOverride ?? (unlockedPasscode || undefined));
        setAnalytics(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to fetch analytics');
      } finally {
        setLoading(false);
      }
    },
    [unlockedPasscode]
  );

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthStatus(null);
    const candidate = passcodeInput.trim();
    if (!candidate) return;
    const ok = await verifyAdminPasscode(candidate);
    if (!ok) {
      setAuthStatus('Invalid admin passcode.');
      return;
    }
    setUnlockedPasscode(candidate);
    setPasscodeInput('');
    try {
      window.sessionStorage.setItem(ADMIN_SESSION_KEY, candidate);
    } catch {
      // Ignore storage error
    }
    setAuthStatus('Admin controls unlocked for this session.');
    await loadAnalytics(candidate);
  };

  const handleLock = () => {
    setUnlockedPasscode('');
    setAuthStatus('Admin controls locked.');
    try {
      window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Ignore storage error
    }
  };

  const handleSaveScheme = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockedPasscode) {
      setSaveStatus('Please unlock admin controls with the server ADMIN_PASSCODE first.');
      return;
    }
    setSaving(true);
    setSaveStatus(null);
    try {
      const parsed = JSON.parse(schemeJson) as SchemeDefinition;
      const res = await createOrUpdateScheme(parsed, unlockedPasscode);
      const statusNote =
        (res.scheme.verificationStatus ?? 'unverified') === 'verified'
          ? 'active (verified)'
          : 'blocked pending verification';
      setSaveStatus(`Saved "${res.scheme.id}" (${statusNote}).`);
      onSchemeAdded();
      await loadAnalytics(unlockedPasscode);
    } catch (err) {
      setSaveStatus(err instanceof Error ? `Error: ${err.message}` : 'Failed to save scheme JSON');
    } finally {
      setSaving(false);
    }
  };

  const handleVerificationChange = async (
    schemeId: string,
    verificationStatus: VerificationStatus
  ) => {
    if (!unlockedPasscode) {
      setSaveStatus('Unlock admin controls first to change verification status.');
      return;
    }
    setRowBusyId(schemeId);
    setSaveStatus(null);
    try {
      await updateSchemeVerification(
        schemeId,
        {
          verificationStatus,
          verifiedBy: verificationStatus === 'verified' ? 'Admin Reviewer' : undefined,
        },
        unlockedPasscode
      );
      setSaveStatus(`Updated "${schemeId}" status to "${verificationStatus}".`);
      onSchemeAdded();
      await loadAnalytics(unlockedPasscode);
    } catch (err) {
      setSaveStatus(err instanceof Error ? `Error: ${err.message}` : 'Verification update failed');
    } finally {
      setRowBusyId(null);
    }
  };

  const handleDeleteScheme = async (schemeId: string) => {
    if (!unlockedPasscode) return;
    if (!window.confirm(`Delete scheme "${schemeId}" from the rule catalog?`)) return;
    setRowBusyId(schemeId);
    setSaveStatus(null);
    try {
      await deleteScheme(schemeId, unlockedPasscode);
      setSaveStatus(`Deleted "${schemeId}" from the catalog.`);
      onSchemeAdded();
      await loadAnalytics(unlockedPasscode);
    } catch (err) {
      setSaveStatus(err instanceof Error ? `Error: ${err.message}` : 'Delete failed');
    } finally {
      setRowBusyId(null);
    }
  };

  const handleExportAnalytics = () => {
    if (!analytics) return;
    const blob = new Blob([JSON.stringify(analytics, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gsa-analytics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredSchemes = useMemo(() => {
    if (!registryFilter.trim()) return schemes;
    const q = registryFilter.trim().toLowerCase();
    return schemes.filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.name.en.toLowerCase().includes(q) ||
        s.name.te.toLowerCase().includes(q) ||
        s.name.hi.toLowerCase().includes(q) ||
        s.jurisdiction.toLowerCase().includes(q)
    );
  }, [schemes, registryFilter]);

  const langChartData = analytics
    ? [
        { name: 'English', value: analytics.languageBreakdown.en },
        { name: 'Telugu', value: analytics.languageBreakdown.te },
        { name: 'Hindi', value: analytics.languageBreakdown.hi },
      ].filter((d) => d.value > 0)
    : [];

  const schemeChartData = (analytics?.topQueriedSchemes ?? []).slice(0, 6).map((s) => {
    const raw = s.schemeName[language].replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    return {
      name: raw.length > 20 ? `${raw.slice(0, 19).replace(/[\s(&,-]+$/, '')}…` : raw,
      queries: s.queryCount,
      eligible: s.eligibleCount,
    };
  });

  const axisColor = theme === 'dark' ? '#CBD5E1' : '#334155';
  const gridColor = theme === 'dark' ? '#2A3856' : '#E5DFD3';
  const isUnlocked = Boolean(unlockedPasscode);
  const verifiedPct =
    analytics?.catalogHealth && analytics.catalogHealth.totalSchemes > 0
      ? Math.round(
          (analytics.catalogHealth.verifiedSchemes / analytics.catalogHealth.totalSchemes) * 100
        )
      : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-8">
      {/* Header Banner */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel-strong relative overflow-hidden rounded-3xl p-6 sm:p-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-gradient-to-br from-indigo-400/20 to-teal-400/20 blur-3xl"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-civic-saffron">
              Governance & Telemetry
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold text-civic-ink sm:text-4xl">
              {t.adminTitle}
            </h1>
            <p className="mt-1 text-sm text-civic-slate sm:text-base">{t.adminSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {analytics && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={handleExportAnalytics}
                className="inline-flex items-center gap-2 rounded-xl border border-civic-border bg-civic-paper/85 px-4 py-2 text-xs font-bold text-civic-ink shadow-sm transition-colors hover:border-civic-saffron hover:text-civic-saffron"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </motion.button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => void loadAnalytics()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#0F1B33] to-[#0D5A52] px-4 py-2 text-xs font-bold text-white shadow-sm hover:from-orange-600 hover:to-amber-500 dark:from-orange-500 dark:to-amber-400 dark:text-[#070C18]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Telemetry
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* Admin Unlock Control */}
      <div className="glass-panel rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-civic-ink">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                isUnlocked ? 'bg-emerald-500/15 text-civic-emerald' : 'bg-civic-sand text-civic-slate'
              }`}
            >
              {isUnlocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </span>
            <span>
              {isUnlocked
                ? 'Rule Authoring & Verification Unlocked'
                : 'Rule Editing & Verification Locked (Read-Only View)'}
            </span>
          </div>

          {isUnlocked ? (
            <button
              type="button"
              onClick={handleLock}
              className="rounded-xl border border-civic-border bg-civic-paper/80 px-3.5 py-1.5 text-xs font-bold text-civic-slate hover:border-civic-ruby hover:text-civic-ruby"
            >
              Lock Admin Controls
            </button>
          ) : (
            <form onSubmit={handleUnlock} className="flex items-center gap-2">
              <label className="sr-only" htmlFor="admin-pass-unlock">
                Admin passcode
              </label>
              <input
                id="admin-pass-unlock"
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter server ADMIN_PASSCODE"
                className="w-56 min-w-[220px] rounded-xl border border-civic-border bg-civic-paper/85 px-3 py-1.5 text-xs font-medium text-civic-ink outline-none focus:border-civic-saffron"
              />
              <button
                type="submit"
                className="rounded-xl bg-civic-ink px-4 py-1.5 text-xs font-bold text-white hover:bg-civic-saffron dark:bg-orange-500 dark:text-[#070C18]"
              >
                Unlock
              </button>
            </form>
          )}
        </div>
        {authStatus && <p className="mt-2 text-xs font-semibold text-civic-slate">{authStatus}</p>}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm font-semibold text-civic-ruby">
          {error}
        </div>
      )}

      {analytics && (
        <>
          {/* KPI Bento Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: t.totalSessions,
                value: analytics.totalSessions,
                icon: Users,
                gradient: 'from-indigo-500 to-sky-500',
              },
              {
                label: t.totalTurns,
                value: analytics.totalTurns,
                icon: Activity,
                gradient: 'from-orange-500 to-amber-500',
              },
              {
                label: t.voiceTurns,
                value: analytics.voiceTurns,
                icon: Mic,
                gradient: 'from-amber-500 to-rose-500',
              },
              {
                label: t.eligibleMatches,
                value: analytics.outcomeBreakdown.eligible,
                icon: CheckCircle2,
                gradient: 'from-emerald-500 to-teal-500',
              },
            ].map((kpi, idx) => {
              const Icon = kpi.icon;
              return (
                <motion.div
                  key={kpi.label}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.06 }}
                  whileHover={{ y: -4 }}
                  className="glass-panel rounded-3xl p-5 transition-shadow hover:shadow-hover"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-civic-slate">
                      {kpi.label}
                    </span>
                    <span className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${kpi.gradient} text-white shadow-md`}>
                      <Icon className="h-5 w-5" />
                    </span>
                  </div>
                  <p className="mt-4 font-display text-3xl font-extrabold text-civic-ink">
                    <CountUp value={kpi.value} />
                  </p>
                </motion.div>
              );
            })}
          </div>

          {/* Rule Verification Health Strip */}
          {analytics.catalogHealth && (
            <div className="glass-panel space-y-4 rounded-3xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-civic-slate">
                  Rule Catalog Verification Integrity
                </span>
                <span className="font-mono text-sm font-bold text-civic-emerald">
                  {verifiedPct}% Verified
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-civic-sand">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${verifiedPct}%` }}
                  transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4">
                  <ShieldCheck className="h-5 w-5 text-civic-emerald" />
                  <div>
                    <p className="text-xs font-bold text-civic-emerald">Verified Active Rules</p>
                    <p className="font-display text-xl font-extrabold text-civic-ink">
                      {analytics.catalogHealth.verifiedSchemes} / {analytics.catalogHealth.totalSchemes}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4">
                  <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="text-xs font-bold text-amber-700 dark:text-amber-300">Needs Review (Blocked)</p>
                    <p className="font-display text-xl font-extrabold text-civic-ink">
                      {analytics.catalogHealth.needsReviewSchemes}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-500/25 bg-slate-500/10 p-4">
                  <ShieldAlert className="h-5 w-5 text-slate-600 dark:text-slate-300" />
                  <div>
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-300">Unverified (Blocked)</p>
                    <p className="font-display text-xl font-extrabold text-civic-ink">
                      {analytics.catalogHealth.unverifiedSchemes}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Charts */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-3xl p-6 lg:col-span-7">
              <h2 className="mb-4 font-display text-lg font-extrabold text-civic-ink">
                {t.topSchemesChart}
              </h2>
              {schemeChartData.length === 0 ? (
                <div className="flex h-60 items-center justify-center text-xs font-medium text-civic-slate">
                  Run a few eligibility checks in the Assistant tab to see scheme query trends.
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={schemeChartData} layout="vertical" margin={{ left: 20, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: axisColor }} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={165}
                        tick={{ fontSize: 11, fill: axisColor }}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '14px',
                          border: '1px solid rgba(148,163,184,0.3)',
                          background: theme === 'dark' ? '#0E1628' : '#FFFFFF',
                          color: theme === 'dark' ? '#F3F6FC' : '#0C1526',
                        }}
                        itemStyle={{ color: theme === 'dark' ? '#F3F6FC' : '#0C1526' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px', color: axisColor, paddingTop: '6px' }} />
                      <Bar
                        dataKey="queries"
                        name="Queries"
                        fill="#F97316"
                        radius={[0, 8, 8, 0]}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="eligible"
                        name="Eligible"
                        fill="#10B981"
                        radius={[0, 8, 8, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="glass-panel rounded-3xl p-6 lg:col-span-5">
              <h2 className="mb-4 font-display text-lg font-extrabold text-civic-ink">
                {t.languageChart}
              </h2>
              {langChartData.length === 0 ? (
                <div className="flex h-60 items-center justify-center text-xs font-medium text-civic-slate">
                  No turns recorded yet.
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={langChartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="46%"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={5}
                        label
                        isAnimationActive={false}
                      >
                        {langChartData.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          borderRadius: '14px',
                          border: '1px solid rgba(148,163,184,0.3)',
                          background: theme === 'dark' ? '#0E1628' : '#FFFFFF',
                          color: theme === 'dark' ? '#F3F6FC' : '#0C1526',
                        }}
                        itemStyle={{ color: theme === 'dark' ? '#F3F6FC' : '#0C1526' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px', color: axisColor }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Service Stack Status */}
          <div className="glass-panel rounded-3xl p-6">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Cloud className="h-5 w-5 text-civic-saffron" />
              <h2 className="font-display text-lg font-extrabold text-civic-ink">
                {t.awsInfraTitle}
              </h2>
              <span className="ml-auto rounded-full bg-civic-sand px-3 py-1 font-mono text-xs font-bold text-civic-ink">
                {analytics.awsStatus.region} ({analytics.awsStatus.storageMode ?? analytics.awsStatus.mode})
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(analytics.awsStatus.services).map(([svc, info]) => (
                <div
                  key={svc}
                  className="flex items-start gap-3 rounded-2xl border border-civic-border bg-civic-paper/75 p-4 transition-colors hover:border-civic-saffron/35"
                >
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-civic-sand text-civic-ink">
                    {svc === 'dynamodb' || svc === 's3' ? (
                      <Database className="h-4 w-4" />
                    ) : (
                      <Server className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-civic-ink">
                        {svc}
                      </p>
                      <span
                        className={`h-2 w-2 rounded-full ${
                          info.configured ? 'bg-civic-emerald' : 'bg-amber-400'
                        }`}
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-civic-slate">{info.provider}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Scheme Rule Verification Registry Table */}
          <div className="glass-panel rounded-3xl p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-civic-ink">
                  Scheme Rule Verification Registry ({filteredSchemes.length})
                </h2>
                <p className="text-xs text-civic-slate">
                  Unverified or needs-review rules are automatically blocked from citizen verdicts.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-civic-slate" />
                <input
                  type="text"
                  value={registryFilter}
                  onChange={(e) => setRegistryFilter(e.target.value)}
                  placeholder="Filter rules..."
                  className="h-9 w-full rounded-xl border border-civic-border bg-civic-paper/85 pl-8 pr-3 text-xs font-medium text-civic-ink focus:border-civic-saffron focus:outline-none"
                />
              </div>
            </div>

            <div className="civic-scroll max-h-96 overflow-auto rounded-2xl border border-civic-border bg-civic-paper/65">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-civic-sand/95 text-civic-ink backdrop-blur-md">
                  <tr>
                    <th className="px-4 py-3 font-bold">Scheme</th>
                    <th className="px-3 py-3 font-bold">Jurisdiction</th>
                    <th className="px-3 py-3 font-bold">Status</th>
                    <th className="px-3 py-3 font-bold">Last Checked</th>
                    <th className="px-4 py-3 text-right font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-civic-border/60">
                  {filteredSchemes.map((scheme) => {
                    const status = scheme.verificationStatus ?? 'unverified';
                    const busy = rowBusyId === scheme.id;
                    return (
                      <tr key={scheme.id} className="transition-colors hover:bg-civic-sand/40">
                        <td className="px-4 py-3">
                          <p className="font-bold text-civic-ink">{scheme.name[language]}</p>
                          <p className="font-mono text-[11px] text-civic-slate">{scheme.id}</p>
                        </td>
                        <td className="px-3 py-3 capitalize text-civic-slate">
                          {scheme.jurisdiction.replace('_', ' ')}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 font-bold ${
                              status === 'verified'
                                ? 'bg-emerald-500/[0.12] text-civic-emerald'
                                : status === 'needs_review'
                                  ? 'bg-amber-500/[0.12] text-amber-700 dark:text-amber-300'
                                  : 'bg-slate-500/[0.12] text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {status}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-civic-slate">
                          {scheme.lastChecked}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={!isUnlocked || busy || status === 'verified'}
                              onClick={() => void handleVerificationChange(scheme.id, 'verified')}
                              className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-bold text-civic-emerald disabled:opacity-40"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              disabled={!isUnlocked || busy || status === 'needs_review'}
                              onClick={() => void handleVerificationChange(scheme.id, 'needs_review')}
                              className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 font-bold text-amber-700 dark:text-amber-300 disabled:opacity-40"
                            >
                              Review
                            </button>
                            <button
                              type="button"
                              disabled={!isUnlocked || busy || status === 'unverified'}
                              onClick={() => void handleVerificationChange(scheme.id, 'unverified')}
                              className="rounded-lg border border-slate-500/35 bg-slate-500/10 px-2.5 py-1 font-bold text-slate-600 dark:text-slate-300 disabled:opacity-40"
                            >
                              Block
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSchemeJson(JSON.stringify(scheme, null, 2));
                                setSaveStatus(`Loaded "${scheme.id}" into editor below.`);
                              }}
                              className="rounded-lg border border-civic-border bg-civic-paper px-2.5 py-1 font-bold text-civic-ink hover:border-civic-saffron"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${scheme.id}`}
                              disabled={!isUnlocked || busy}
                              onClick={() => void handleDeleteScheme(scheme.id)}
                              className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-civic-ruby disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Code-Style Rule JSON Studio */}
          <form onSubmit={handleSaveScheme} className="glass-panel rounded-3xl p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <PlusCircle className="h-5 w-5 text-civic-saffron" />
                <h2 className="font-display text-lg font-extrabold text-civic-ink">
                  {t.addSchemeTitle}
                </h2>
              </div>
              <span className="rounded-full bg-civic-sand px-3 py-1 text-xs font-bold text-civic-slate">
                {isUnlocked ? 'Authenticated' : 'Unlock admin controls above to save'}
              </span>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0A1020] shadow-lg">
              <div className="flex items-center justify-between border-b border-slate-800 bg-[#0F172A] px-4 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                </div>
                <span className="font-mono text-[11px] font-semibold text-slate-400">
                  scheme-rule-definition.json
                </span>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      setSchemeJson(JSON.stringify(JSON.parse(schemeJson), null, 2));
                    } catch {
                      setSaveStatus('Invalid JSON syntax — unable to format.');
                    }
                  }}
                  className="font-mono text-[11px] font-semibold text-amber-300 hover:underline"
                >
                  Format JSON
                </button>
              </div>
              <textarea
                aria-label="Scheme JSON definition"
                value={schemeJson}
                onChange={(e) => setSchemeJson(e.target.value)}
                rows={12}
                className="civic-scroll w-full bg-[#0A1020] p-4 font-mono text-xs text-emerald-300 outline-none"
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-civic-slate">
                Validated strictly against SchemeDefinitionSchema. New schemes without verificationStatus default to unverified (blocked) until reviewed.
              </p>
              <button
                type="submit"
                disabled={saving || !isUnlocked}
                className="rounded-xl bg-gradient-to-r from-[#0F1B33] to-[#0D5A52] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-all hover:from-orange-600 hover:to-amber-500 disabled:opacity-45 dark:from-orange-500 dark:to-amber-400 dark:text-[#070C18]"
              >
                {saving ? 'Saving...' : 'Save Scheme Rule'}
              </button>
            </div>

            {saveStatus && (
              <p className="mt-3 rounded-xl border border-civic-border bg-civic-sand/70 px-3.5 py-2 text-xs font-bold text-civic-ink">
                {saveStatus}
              </p>
            )}
          </form>
        </>
      )}
    </div>
  );
}

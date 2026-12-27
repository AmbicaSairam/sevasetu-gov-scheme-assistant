import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  CheckCircle2,
  Cloud,
  Database,
  Mic,
  PlusCircle,
  RefreshCw,
  Server,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AdminAnalyticsSummary, SchemeDefinition, SupportedLanguage } from '@gsa/shared';
import { UI_STRINGS } from '../../i18n/translations.ts';
import { createOrUpdateScheme, fetchAdminAnalytics } from '../../services/api.ts';

interface AdminDashboardProps {
  language: SupportedLanguage;
  onSchemeAdded: () => void;
}

const CHART_COLORS = ['#1B365D', '#C2591A', '#146C43', '#D97706'];

const SAMPLE_NEW_SCHEME_TEMPLATE: SchemeDefinition = {
  id: 'ap-nethanna-nestham',
  name: {
    en: 'Nethanna Nestham / Bharosa (Handloom Weavers Support)',
    te: 'నేతన్న నేస్తం / భరోసా (చేనేత కార్మికుల సహాయం)',
    hi: 'नेथन्ना नेस्तम / भरोसा (हथकरघा बुनकर सहायता)',
  },
  shortDescription: {
    en: 'Annual financial assistance of Rs 24,000–25,000 for eligible handloom weaver families owning a traditional loom in Andhra Pradesh.',
    te: 'ఆంధ్రప్రదేశ్‌లో సొంత చేనేత మగ్గం కలిగిన అర్హులైన చేనేత కుటుంబాలకు ఏడాదికి రూ. 24,000–25,000 ఆర్థిక సహాయం.',
    hi: 'आंध्र प्रदेश में पारंपरिक हथकरघा वाले बुनकर परिवारों को प्रति वर्ष 24,000–25,000 रुपये की आर्थिक सहायता।',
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
  department: {
    en: 'Department of Handlooms and Textiles, Govt. of Andhra Pradesh',
    te: 'చేనేత మరియు జౌళి శాఖ, ఆంధ్రప్రదేశ్ ప్రభుత్వం',
    hi: 'हथकरघा एवं वस्त्र विभाग, आंध्र प्रदेश सरकार',
  },
  targetTags: ['weaver', 'handloom', 'loom', 'andhra_pradesh', 'livelihood'],
  requiredDocuments: [
    {
      name: {
        en: 'Handloom Weaver ID & Aadhaar Card + AP Rice Card',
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

export function AdminDashboard({ language, onSchemeAdded }: AdminDashboardProps) {
  const t = UI_STRINGS[language];
  const [analytics, setAnalytics] = useState<AdminAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [passcode, setPasscode] = useState('batch16-admin-verify');
  const [schemeJson, setSchemeJson] = useState(
    JSON.stringify(SAMPLE_NEW_SCHEME_TEMPLATE, null, 2)
  );
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminAnalytics();
      setAnalytics(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const handleSaveScheme = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveStatus(null);
    try {
      const parsed = JSON.parse(schemeJson) as SchemeDefinition;
      await createOrUpdateScheme(parsed, passcode);
      setSaveStatus(`Saved "${parsed.id}" into DynamoDB and S3 successfully.`);
      onSchemeAdded();
      await loadAnalytics();
    } catch (err) {
      setSaveStatus(err instanceof Error ? `Error: ${err.message}` : 'Failed to save scheme JSON');
    } finally {
      setSaving(false);
    }
  };

  const langChartData = analytics
    ? [
        { name: 'English', value: analytics.languageBreakdown.en },
        { name: 'Telugu', value: analytics.languageBreakdown.te },
        { name: 'Hindi', value: analytics.languageBreakdown.hi },
      ].filter((d) => d.value > 0)
    : [];

  const schemeChartData = (analytics?.topQueriedSchemes ?? []).slice(0, 6).map((s) => ({
    name: s.schemeName[language].slice(0, 26),
    queries: s.queryCount,
    eligible: s.eligibleCount,
  }));

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-civic-border bg-white p-6 shadow-card">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-civic-ink sm:text-3xl">
            {t.adminTitle}
          </h1>
          <p className="mt-1 text-sm text-civic-slate">{t.adminSubtitle}</p>
        </div>

        <button
          type="button"
          onClick={loadAnalytics}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-full border border-civic-border bg-civic-cream px-4 py-2 text-xs font-semibold text-civic-navy transition-colors hover:border-civic-saffron hover:text-civic-saffron"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Telemetry
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-civic-ruby">
          {error}
        </div>
      )}

      {analytics && (
        <>
          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: t.totalSessions,
                value: analytics.totalSessions,
                icon: Users,
                accent: 'text-civic-navy bg-slate-100',
              },
              {
                label: t.totalTurns,
                value: analytics.totalTurns,
                icon: Activity,
                accent: 'text-civic-saffron bg-orange-50',
              },
              {
                label: t.voiceTurns,
                value: analytics.voiceTurns,
                icon: Mic,
                accent: 'text-amber-700 bg-amber-50',
              },
              {
                label: t.eligibleMatches,
                value: analytics.outcomeBreakdown.eligible,
                icon: CheckCircle2,
                accent: 'text-civic-emerald bg-emerald-50',
              },
            ].map((kpi, idx) => {
              const Icon = kpi.icon;
              return (
                <motion.div
                  key={kpi.label}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  whileHover={{ y: -2 }}
                  className="rounded-3xl border border-civic-border bg-white p-5 shadow-card transition-shadow hover:shadow-hover"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-civic-slate">{kpi.label}</span>
                    <span className={`rounded-xl p-2 ${kpi.accent}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-serif text-3xl font-semibold text-civic-ink">
                    {kpi.value}
                  </p>
                </motion.div>
              );
            })}
          </div>

          {/* Charts */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-3xl border border-civic-border bg-white p-6 shadow-card lg:col-span-7">
              <h2 className="mb-4 font-serif text-lg font-semibold text-civic-ink">
                {t.topSchemesChart}
              </h2>
              {schemeChartData.length === 0 ? (
                <div className="flex h-60 items-center justify-center text-xs text-civic-slate">
                  Run a few eligibility checks in the Assistant tab to see live DynamoDB scheme trends.
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={schemeChartData} layout="vertical" margin={{ left: 20, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD3" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={165}
                        tick={{ fontSize: 11, fill: '#132238' }}
                      />
                      <Tooltip />
                      <Bar dataKey="queries" name="Queries" fill="#1B365D" radius={[0, 6, 6, 0]} />
                      <Bar dataKey="eligible" name="Eligible" fill="#146C43" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-civic-border bg-white p-6 shadow-card lg:col-span-5">
              <h2 className="mb-4 font-serif text-lg font-semibold text-civic-ink">
                {t.languageChart}
              </h2>
              {langChartData.length === 0 ? (
                <div className="flex h-60 items-center justify-center text-xs text-civic-slate">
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
                        cy="50%"
                        innerRadius={52}
                        outerRadius={84}
                        paddingAngle={4}
                        label
                      >
                        {langChartData.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* AWS Service Status */}
          <div className="rounded-3xl border border-civic-border bg-white p-6 shadow-card">
            <div className="mb-4 flex items-center gap-2">
              <Cloud className="h-5 w-5 text-civic-saffron" />
              <h2 className="font-serif text-lg font-semibold text-civic-ink">
                {t.awsInfraTitle}
              </h2>
              <span className="ml-auto rounded-full bg-civic-sand px-3 py-1 text-xs font-semibold text-civic-navy">
                Region: {analytics.awsStatus.region} ({analytics.awsStatus.mode.toUpperCase()})
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(analytics.awsStatus.services).map(([svc, info]) => (
                <div
                  key={svc}
                  className="flex items-start gap-3 rounded-2xl border border-civic-border bg-civic-cream/40 p-3.5"
                >
                  <div className="mt-0.5 rounded-lg bg-white p-2 text-civic-navy shadow-sm">
                    {svc === 'dynamodb' || svc === 's3' ? (
                      <Database className="h-4 w-4" />
                    ) : (
                      <Server className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-civic-ink">
                      {svc}
                    </p>
                    <p className="mt-0.5 text-xs text-civic-slate">{info.provider}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Dynamic Data-Driven Rule Insertion */}
          <form
            onSubmit={handleSaveScheme}
            className="rounded-3xl border border-civic-border bg-white p-6 shadow-card"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <PlusCircle className="h-5 w-5 text-civic-saffron" />
                <h2 className="font-serif text-lg font-semibold text-civic-ink">
                  {t.addSchemeTitle}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-civic-slate" htmlFor="admin-pass">
                  Admin Passcode:
                </label>
                <input
                  id="admin-pass"
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="rounded-xl border border-civic-border bg-civic-cream/50 px-3 py-1.5 text-xs outline-none focus:border-civic-saffron"
                />
              </div>
            </div>

            <textarea
              value={schemeJson}
              onChange={(e) => setSchemeJson(e.target.value)}
              rows={12}
              className="civic-scroll w-full rounded-2xl border border-civic-border bg-slate-950 p-4 font-mono text-xs text-emerald-300 outline-none focus:border-civic-saffron"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-civic-slate">
                Submitting persists the scheme JSON directly to DynamoDB and S3 so it evaluates immediately without code changes.
              </p>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-civic-navy px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-civic-saffron disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Scheme Rule to DynamoDB + S3'}
              </button>
            </div>

            {saveStatus && (
              <p className="mt-3 rounded-xl bg-civic-cream px-3 py-2 text-xs font-semibold text-civic-ink">
                {saveStatus}
              </p>
            )}
          </form>
        </>
      )}
    </div>
  );
}

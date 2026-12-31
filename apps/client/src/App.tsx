import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { FieldDefinition, SchemeDefinition, SupportedLanguage } from '@gsa/shared';
import { AdminDashboard } from './components/admin/AdminDashboard.tsx';
import { AssistantWorkspace } from './components/assistant/AssistantWorkspace.tsx';
import { SchemeExplorer } from './components/explorer/SchemeExplorer.tsx';
import { CursorSpotlight } from './components/layout/CursorSpotlight.tsx';
import { Navbar, type ActiveTab } from './components/layout/Navbar.tsx';
import { fetchFieldSchema, fetchHealth, fetchSchemes } from './services/api.ts';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('assistant');
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [awsMode, setAwsMode] = useState<'local' | 'aws'>('local');
  const [storageMode, setStorageMode] = useState<'aws' | 'local-aws-emulators' | 'local-file'>('local-file');
  const [serverAsrAvailable, setServerAsrAvailable] = useState<boolean>(true);
  const [fields, setFields] = useState<FieldDefinition[]>([]);
  const [schemes, setSchemes] = useState<SchemeDefinition[]>([]);
  const [largeText, setLargeText] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('gsa-large-text') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', largeText);
    try {
      window.localStorage.setItem('gsa-large-text', String(largeText));
    } catch {
      // Ignore storage restrictions
    }
  }, [largeText]);

  const loadBootstrapData = useCallback(async () => {
    try {
      const [health, schemaFields, schemeList] = await Promise.all([
        fetchHealth(),
        fetchFieldSchema(),
        fetchSchemes(),
      ]);
      setAwsMode(health.awsMode);
      if (health.storageMode) setStorageMode(health.storageMode);
      setServerAsrAvailable(
        typeof health.services?.serverAsrAvailable === 'boolean'
          ? health.services.serverAsrAvailable
          : true
      );
      setFields(schemaFields);
      setSchemes(schemeList);
    } catch {
      // Handled smoothly on individual user actions if API is warming up
    }
  }, []);

  useEffect(() => {
    loadBootstrapData();
  }, [loadBootstrapData]);

  return (
    <div className="relative flex min-h-screen flex-col">
      <CursorSpotlight />

      <div className="relative z-10 flex min-h-screen flex-col">
        <Navbar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          language={language}
          onSelectLanguage={setLanguage}
          awsMode={awsMode}
          storageMode={storageMode}
          largeText={largeText}
          onToggleLargeText={() => setLargeText((v) => !v)}
        />

        <main className="flex-1">
          <AnimatePresence mode="wait">
            {activeTab === 'assistant' && (
              <motion.div
                key="assistant"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
              >
                <AssistantWorkspace
                  language={language}
                  onLanguageDetected={setLanguage}
                  fieldDefinitions={fields}
                  serverAsrAvailable={serverAsrAvailable}
                />
              </motion.div>
            )}

            {activeTab === 'explorer' && (
              <motion.div
                key="explorer"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
              >
                <SchemeExplorer schemes={schemes} language={language} />
              </motion.div>
            )}

            {activeTab === 'admin' && (
              <motion.div
                key="admin"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
              >
                <AdminDashboard
                  language={language}
                  schemes={schemes}
                  onSchemeAdded={loadBootstrapData}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <footer className="border-t border-civic-border/80 bg-white/60 py-4 text-center text-xs text-civic-slate">
          <div className="mx-auto max-w-7xl px-4">
            Government Scheme Eligibility Assistant — Deterministic Official Rule Verification with Voice and Chat Support (EN / TE / HI)
          </div>
        </footer>
      </div>
    </div>
  );
}

export default App;

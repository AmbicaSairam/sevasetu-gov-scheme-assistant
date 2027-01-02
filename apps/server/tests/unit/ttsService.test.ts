import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createAwsClients } from '../../src/config/awsClients.js';
import { loadConfig } from '../../src/config/env.js';
import { detectLanguageFromText } from '../../src/nlu/multilingualParser.js';
import {
  escapeXml,
  prepareSpeechText,
  resolveSpeechLanguage,
  splitSpeechChunks,
  TtsService,
} from '../../src/speech/ttsService.js';
import { AwsRepository } from '../../src/storage/awsRepository.js';
import { loadLocalDataFiles } from '../../src/storage/dynamoBootstrap.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../../data');

describe('Multilingual TTS Language Routing & SSML Safety (Telugu Fix)', async () => {
  const { schemes } = await loadLocalDataFiles(DATA_DIR);

  it('always resolves Telugu and Hindi script text to native voice language even if caller passes en', () => {
    expect(
      resolveSpeechLanguage('మీరు ప్రస్తుతం 3 ప్రభుత్వ పథకాలకు అర్హులు: PM-KISAN & Annadata.', 'en')
    ).toBe('te');
    expect(
      resolveSpeechLanguage('आप वर्तमान में 2 सरकारी योजनाओं के पात्र हैं।', 'en')
    ).toBe('hi');
    expect(
      resolveSpeechLanguage('You are eligible for 2 government schemes.', 'en')
    ).toBe('en');
    expect(
      resolveSpeechLanguage('You are eligible for PM-KISAN.', 'te')
    ).toBe('te');
  });

  it('expands currency, ampersands, slashes, and XML-escapes special chars so Edge SSML never breaks', () => {
    const te = prepareSpeechText('AP రైస్ కార్డు & ఆధార్, రూ. 4,000, గ్రామ/వార్డు సచివాలయం https://ap.gov.in/', 'te');
    expect(te).not.toContain('&');
    expect(te).not.toContain('https://');
    expect(te).toContain('మరియు');
    expect(te).toContain('రూపాయలు');
    expect(te).toContain('లేదా');

    const hi = prepareSpeechText('बुनकर ID & राशन कार्ड, रु. 25000', 'hi');
    expect(hi).toContain('और');
    expect(hi).toContain('रुपये');

    const escaped = escapeXml('A & B <C> "D" \'E\'');
    expect(escaped).toBe('A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;');
  });

  it('ensures every single bundled Telugu scheme name/doc cleans cleanly for SSML', () => {
    for (const s of schemes) {
      const prepared = prepareSpeechText(
        `${s.name.te} ${s.benefitAmount.te} ${s.officeToVisit.name.te}`,
        'te'
      );
      expect(prepared.includes('&')).toBe(false);
      expect(prepared.includes('<')).toBe(false);
      expect(prepared.includes('>')).toBe(false);
    }
  });

  it('splits long Telugu responses cleanly at sentence boundaries without losing text', () => {
    const sentence = 'మీరు ప్రస్తుతం అర్హులు అయిన పథకం వివరాలు ఇక్కడ ఉన్నాయి.';
    const longText = Array.from({ length: 20 }, () => sentence).join(' ');
    const chunks = splitSpeechChunks(longText, 300);
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(300);
    }
    expect(chunks.join(' ')).toBe(longText);
  });

  it('returns resolvedLanguage=te even when offline/falling back to browser speech', async () => {
    const config = loadConfig({ awsMode: 'local', usePolly: false, localTtsEngine: 'none' });
    const clients = createAwsClients(config);
    const repo = new AwsRepository(config, clients);
    const tts = new TtsService(config, clients, repo);

    const res = await tts.synthesize('మీరు NTR Bharosa & PM-KISAN పథకాలకు అర్హులు.', 'en');
    expect(res.resolvedLanguage).toBe('te');
    expect(res.fallbackToBrowserSpeech).toBe(true);
  });

  it('preserves Telugu UI preference when user types mixed acronyms like BPL, LPG, CGHS', () => {
    expect(detectLanguageFromText('BPL card, LPG, AP', 'te')).toBe('te');
    expect(detectLanguageFromText('CGHS ECHS', 'te')).toBe('te');
    expect(detectLanguageFromText('I am 65 years old farmer with 2 acres of land in Andhra Pradesh', 'te')).toBe('en');
  });
});

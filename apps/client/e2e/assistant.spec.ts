import { expect, test } from '@playwright/test';

const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

test.describe('Government Scheme Eligibility Assistant End-to-End Browser Verification', () => {
  test('completes full multilingual eligibility check, confirmation loop, directory search, and analytics', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('/');
    await expect(page.getByText('Government Scheme Eligibility Assistant', { exact: true })).toBeVisible();

    // Verify zero emojis in rendered UI
    const bodyText = await page.locator('body').innerText();
    expect(EMOJI_REGEX.test(bodyText)).toBe(false);

    // 1. Submit farmer scenario with 2 acres -> triggers speech/numeric confirmation banner
    const input = page.getByTestId('chat-input');
    await input.fill(
      'I am a farmer in Andhra Pradesh with 2 acres of land. I do not pay income tax and have no government employee in my family.'
    );
    await page.getByTestId('chat-submit').click();

    await expect(page.getByText('Your Verified Details')).toBeVisible();
    await expect(page.getByText('Waiting for your confirmation')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yes, correct' })).toBeVisible();

    // Results must NOT appear until verification completes
    await expect(
      page.getByRole('heading', { name: 'PM-KISAN (Pradhan Mantri Kisan Samman Nidhi)' })
    ).toBeHidden();

    // Confirm the extracted 2 acres detail
    await page.getByRole('button', { name: 'Yes, correct' }).click();
    await expect(page.getByRole('button', { name: 'Yes, correct' })).toBeHidden();

    // Verify Eligible tab shows PM-KISAN & Annadata Sukhibhava scheme cards
    await expect(
      page.getByRole('heading', { name: 'PM-KISAN (Pradhan Mantri Kisan Samman Nidhi)' })
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Annadata Sukhibhava (Andhra Pradesh Farmer Support)' })
    ).toBeVisible();

    // First eligible card is auto-expanded; verify Documents + Steps + Office + Official Source link
    await expect(page.getByText('Documents to Carry').first()).toBeVisible();
    await expect(page.getByText('Steps to Apply').first()).toBeVisible();
    await expect(page.getByText('Office & Portal to Visit').first()).toBeVisible();

    // Check Not Eligible tab explains failed rules & remediation
    await page.getByTestId('result-tab-not_eligible').click();
    await page.getByRole('heading', { level: 3 }).first().click();
    await expect(page.getByText('What would make you eligible').first()).toBeVisible();

    // 2. Start fresh in English, type Telugu directly -> auto-detects Telugu and renders 100% Telugu
    await page.getByRole('button', { name: 'New Check' }).click();
    await expect(page.getByTestId('lang-en')).toBeVisible();

    await page
      .getByTestId('chat-input')
      .fill('నేను తెలంగాణ రైతును, నాకు 3 ఎకరాల భూమి, తెల్ల రేషన్ కార్డు, 150 యూనిట్ల కరెంట్ ఉంది.');
    await page.getByTestId('chat-submit').click();
    await expect(page.getByText('ప్రభుత్వ పథకాల అర్హత సహాయకుడు', { exact: true })).toBeVisible();
    await expect(page.getByText('మీ నిర్ధారణ కోసం వేచి ఉన్నాము')).toBeVisible();
    await expect(page.getByRole('button', { name: 'అవును, సరైనదే' })).toBeVisible();
    await page.getByRole('button', { name: 'అవును, సరైనదే' }).click();

    await expect(
      page.getByRole('heading', { name: /రైతు భరోసా \(తెలంగాణ/ })
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /గృహజ్యోతి/ })
    ).toBeVisible();

    // 3. Switch back to English and inspect Scheme Directory (filter Telangana + Deepam)
    await page.getByTestId('lang-en').click();
    await page.getByRole('button', { name: 'Scheme Directory' }).click();
    await expect(
      page.getByText('Official Central, Andhra Pradesh & Telangana Scheme Directory')
    ).toBeVisible();

    await page.getByTestId('explorer-jurisdiction').selectOption('telangana');
    await expect(
      page.getByRole('heading', { name: 'Rythu Bharosa (Telangana Farmer Investment Support)' })
    ).toBeVisible();
    await page.getByTestId('explorer-jurisdiction').selectOption('all');

    await page.getByTestId('explorer-search').fill('Deepam');
    await expect(
      page.getByRole('heading', { name: 'Deepam 2.0 Scheme (3 Free LPG Cylinders / Year)' })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Inspect Rules & Documents' }).first().click();
    await expect(page.getByText('Civil Supplies Department, Govt. of Andhra Pradesh')).toBeVisible();
    await page.getByRole('button', { name: 'Close modal' }).click();
    await expect(page.getByText('Civil Supplies Department, Govt. of Andhra Pradesh')).toBeHidden();

    // 4. Inspect Admin Analytics Dashboard (real DynamoDB telemetry)
    await page.getByRole('button', { name: 'Analytics & Rules' }).click();
    await expect(page.getByText('System Analytics & AWS Telemetry')).toBeVisible();
    await expect(page.getByText('Most Queried Schemes')).toBeVisible();
    await expect(page.getByText('AWS & Speech Service Stack')).toBeVisible();

    // Verify rendered UI still has zero emojis across tabs
    const finalBodyText = await page.locator('body').innerText();
    expect(EMOJI_REGEX.test(finalBodyText)).toBe(false);

    // Ensure no uncaught console errors occurred
    const fatalErrors = consoleErrors.filter(
      (e) => !e.includes('speechSynthesis') && !e.includes('Audio')
    );
    expect(fatalErrors).toEqual([]);
  });

  test('captures voice input cleanly via SpeechRecognition delayed final result and server WAV fallback', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      permissions: ['microphone'],
    });
    const page = await context.newPage();

    // 1. Test async Web Speech finalization when final result arrives 150ms AFTER stop()
    await page.addInitScript(() => {
      // Provide deterministic synthetic mic stream + non-silent oscillator signal
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.08;
        osc.frequency.value = 220;
        const dest = ctx.createMediaStreamDestination();
        osc.connect(gain);
        gain.connect(dest);
        osc.start();
        return dest.stream;
      };

      class MockSpeechRecognition {
        lang = 'en-IN';
        continuous = true;
        interimResults = true;
        onresult: ((ev: unknown) => void) | null = null;
        onerror: ((ev: unknown) => void) | null = null;
        onend: (() => void) | null = null;

        start() {
          // Intentionally emit no interim result before stop() to verify delayed final flush
        }

        stop() {
          setTimeout(() => {
            this.onresult?.({
              results: [
                Object.assign([{ transcript: 'I am 65 years old farmer with two acres in Telangana' }], {
                  isFinal: true,
                }),
              ],
            });
            this.onend?.();
          }, 150);
        }
      }

      const w = window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      };
      w.SpeechRecognition = MockSpeechRecognition;
      w.webkitSpeechRecognition = MockSpeechRecognition;
    });

    await page.goto('/');
    await page.getByTestId('voice-mic-button').click();
    await expect(page.getByText('Listening in English', { exact: false })).toBeVisible();
    await page.getByTestId('voice-mic-button').click();

    // Delayed SpeechRecognition transcript must still submit and trigger numeric land confirmation
    await expect(page.getByText('Waiting for your confirmation')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yes, correct' })).toBeVisible();
    await page.getByRole('button', { name: 'Yes, correct' }).click();
    await expect(
      page.getByRole('heading', { name: 'Rythu Bharosa (Telangana Farmer Investment Support)' })
    ).toBeVisible();

    // 2. Test WAV upload fallback to /api/voice/turn when SpeechRecognition fails with network error
    const page2 = await context.newPage();
    await page2.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.08;
        osc.frequency.value = 260;
        const dest = ctx.createMediaStreamDestination();
        osc.connect(gain);
        gain.connect(dest);
        osc.start();
        return dest.stream;
      };

      class FailingSpeechRecognition {
        lang = 'en-IN';
        continuous = true;
        interimResults = true;
        onresult: ((ev: unknown) => void) | null = null;
        onerror: ((ev: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;

        start() {
          setTimeout(() => {
            this.onerror?.({ error: 'network' });
            this.onend?.();
          }, 40);
        }
        stop() {
          this.onend?.();
        }
      }
      const w = window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      };
      w.SpeechRecognition = FailingSpeechRecognition;
      w.webkitSpeechRecognition = FailingSpeechRecognition;
    });

    let uploadedWavSize = 0;
    await page2.route('**/api/voice/turn', async (route) => {
      const postBuf = route.request().postDataBuffer();
      uploadedWavSize = postBuf?.length ?? 0;
      const apiRes = await page2.request.post('http://127.0.0.1:4000/api/chat?audio=true', {
        data: {
          message: 'I am 72 years old without CGHS',
          language: 'en',
          inputModality: 'voice',
        },
      });
      const json = await apiRes.json();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          transcription: {
            transcript: 'I am 72 years old without CGHS',
            detectedLanguage: 'en',
            provider: 'local-whisper-onnx (Xenova/whisper-tiny)',
          },
          ...json,
        }),
      });
    });

    await page2.goto('/');
    await page2.getByTestId('voice-mic-button').click();
    await page2.waitForTimeout(450);
    await page2.getByTestId('voice-mic-button').click();

    await expect(page2.getByRole('button', { name: 'Yes, correct' })).toBeVisible();
    await page2.getByRole('button', { name: 'Yes, correct' }).click();
    await expect(
      page2.getByRole('heading', { name: /Ayushman Bharat PM-JAY Vay Vandana/i })
    ).toBeVisible();
    expect(uploadedWavSize).toBeGreaterThan(2000);

    // 3. Test silent recording rejects locally without calling Whisper/server
    const page3 = await context.newPage();
    await page3.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext();
        const dest = ctx.createMediaStreamDestination();
        return dest.stream;
      };
      class SilentSpeechRecognition {
        lang = 'en-IN';
        continuous = true;
        interimResults = true;
        onresult: ((ev: unknown) => void) | null = null;
        onerror: ((ev: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        start() {}
        stop() {
          this.onend?.();
        }
      }
      const w = window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      };
      w.SpeechRecognition = SilentSpeechRecognition;
      w.webkitSpeechRecognition = SilentSpeechRecognition;
    });

    await page3.goto('/');
    await page3.getByTestId('voice-mic-button').click();
    await page3.waitForTimeout(150);
    await page3.getByTestId('voice-mic-button').click();
    await expect(page3.getByText('No clear speech was detected', { exact: false })).toBeVisible();

    await context.close();
  });
});

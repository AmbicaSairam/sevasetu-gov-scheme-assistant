import { expect, test } from '@playwright/test';

const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

test.describe('SevaSetu End-to-End Browser Verification', () => {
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
    await expect(page.getByText('SevaSetu', { exact: true })).toBeVisible();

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
    await expect(page.getByText('సేవాసేతు', { exact: true })).toBeVisible();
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
});

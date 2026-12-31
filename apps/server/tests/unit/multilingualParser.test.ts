import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseUtteranceLocally } from '../../src/nlu/multilingualParser.js';
import { composeHumanAssistantReply } from '../../src/services/responseComposer.js';
import { evaluateAllSchemes } from '../../src/engine/ruleEvaluator.js';
import { loadLocalDataFiles } from '../../src/storage/dynamoBootstrap.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../../data');
const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe('Multilingual Schema-Driven NLU & Human Response Composer', async () => {
  const { fields, schemes } = await loadLocalDataFiles(DATA_DIR);
  const fieldMap = new Map(fields.map((f) => [f.key, f]));

  it('extracts English citizen attributes with numeric and unit conversions', () => {
    const parsed = parseUtteranceLocally({
      text: 'I am 65 years old in Andhra Pradesh, I have 2 acres of land, White Ration Card, I do not pay income tax, no government employee in family, no pension, rural income Rs 7000 per month',
      fieldDefinitions: fields,
      schemes,
    });

    expect(parsed.detectedLanguage).toBe('en');
    const byField = Object.fromEntries(parsed.updates.map((u) => [u.field, u.value]));
    expect(byField.age).toBe(65);
    expect(byField.state).toBe('andhra_pradesh');
    expect(byField.totalLandAcres).toBe(2);
    expect(byField.isBplOrWhiteRationCard).toBe(true);
    expect(byField.isIncomeTaxPayer).toBe(false);
    expect(byField.isGovtEmployeeOrPensionerInFamily).toBe(false);
    expect(byField.receivesOtherGovtPension).toBe(false);
    expect(byField.residenceArea).toBe('rural');
    expect(byField.monthlyHouseholdIncome).toBe(7000);
  });

  it('extracts Telugu script utterances accurately', () => {
    const parsed = parseUtteranceLocally({
      text: 'నా వయస్సు 65 సంవత్సరాలు, నేను ఆంధ్రప్రదేశ్ రైతును, నాకు 2 ఎకరాల భూమి ఉంది, పింఛను లేదు',
      fieldDefinitions: fields,
      schemes,
    });

    expect(parsed.detectedLanguage).toBe('te');
    const byField = Object.fromEntries(parsed.updates.map((u) => [u.field, u.value]));
    expect(byField.age).toBe(65);
    expect(byField.state).toBe('andhra_pradesh');
    expect(byField.occupation).toBe('farmer');
    expect(byField.totalLandAcres).toBe(2);
    expect(byField.receivesOtherGovtPension).toBe(false);
  });

  it('extracts Telangana Telugu utterances accurately even when UI preference was English', () => {
    const parsed = parseUtteranceLocally({
      text: 'నేను తెలంగాణ రైతును, నాకు 3 ఎకరాల భూమి ఉంది, తెల్ల రేషన్ కార్డు మరియు 150 యూనిట్ల కరెంట్ బిల్లు',
      preferredLanguage: 'en',
      fieldDefinitions: fields,
      schemes,
    });

    expect(parsed.detectedLanguage).toBe('te');
    const byField = Object.fromEntries(parsed.updates.map((u) => [u.field, u.value]));
    expect(byField.state).toBe('telangana');
    expect(byField.occupation).toBe('farmer');
    expect(byField.totalLandAcres).toBe(3);
    expect(byField.isBplOrWhiteRationCard).toBe(true);
    expect(byField.monthlyElectricityUnits).toBe(150);
  });

  it('extracts Hindi Devanagari utterances with lakh income normalization', () => {
    const parsed = parseUtteranceLocally({
      text: 'मेरी उम्र 45 साल है, मैं आंध्र प्रदेश का किसान हूँ, मेरे पास 3 एकड़ जमीन है और वार्षिक आय 1.5 लाख रुपये है',
      fieldDefinitions: fields,
      schemes,
    });

    expect(parsed.detectedLanguage).toBe('hi');
    const byField = Object.fromEntries(parsed.updates.map((u) => [u.field, u.value]));
    expect(byField.age).toBe(45);
    expect(byField.state).toBe('andhra_pradesh');
    expect(byField.occupation).toBe('farmer');
    expect(byField.totalLandAcres).toBe(3);
    expect(byField.annualHouseholdIncome).toBe(150000);
  });

  it('handles confirmation acceptance and numeric correction across languages', () => {
    const pending = [
      {
        id: 'p1',
        field: 'totalLandAcres',
        proposedValue: 2,
        displayValue: '2',
        prompt: {
          en: 'You said you have 2 acres of land, correct?',
          te: 'మీకు 2 ఎకరాల భూమి ఉందని చెప్పారు, సరైనదేనా?',
          hi: 'आपने कहा कि आपके पास 2 एकड़ जमीन है, क्या यह सही है?',
        },
      },
    ];

    const accept = parseUtteranceLocally({
      text: 'అవును సరైనదే',
      fieldDefinitions: fields,
      schemes,
      pendingConfirmations: pending,
    });
    expect(accept.confirmationResponse).toEqual({ field: 'totalLandAcres', accepted: true });

    const correct = parseUtteranceLocally({
      text: 'No, actually 4 acres',
      fieldDefinitions: fields,
      schemes,
      pendingConfirmations: pending,
    });
    expect(correct.confirmationResponse?.accepted).toBe(false);
    expect(correct.confirmationResponse?.correctedValue).toBe(4);
  });

  it('generates natural emoji-free human responses in EN, TE, and HI', () => {
    const evals = evaluateAllSchemes(schemes, {
      age: 72,
      coveredByPublicHealthScheme: false,
    });

    for (const lang of ['en', 'te', 'hi'] as const) {
      const reply = composeHumanAssistantReply({
        language: lang,
        evaluations: evals,
        pendingConfirmations: [],
        followUp: null,
        focusedCategories: ['health'],
        focusedSchemeIds: [],
        extractedFieldKeys: ['age'],
        fieldMap,
      });
      expect(reply.length).toBeGreaterThan(40);
      expect(EMOJI_REGEX.test(reply)).toBe(false);
    }
  });

  it('normalizes spoken English, Telugu, and Hindi number words from voice transcripts', () => {
    const en = parseUtteranceLocally({
      text: 'I am sixty five years old farmer with two acres of land',
      fieldDefinitions: fields,
      schemes,
    });
    expect(en.updates.find((u) => u.field === 'age')?.value).toBe(65);
    expect(en.updates.find((u) => u.field === 'totalLandAcres')?.value).toBe(2);

    const te = parseUtteranceLocally({
      text: 'నాకు రెండు ఎకరాల భూమి ఉంది',
      fieldDefinitions: fields,
      schemes,
    });
    expect(te.updates.find((u) => u.field === 'totalLandAcres')?.value).toBe(2);

    const hi = parseUtteranceLocally({
      text: 'मेरे पास दो एकड़ जमीन है',
      fieldDefinitions: fields,
      schemes,
    });
    expect(hi.updates.find((u) => u.field === 'totalLandAcres')?.value).toBe(2);
  });

  it('handles the exact Abstract utterance, compound Indic numbers, fractions, family govt employee, and confirmation with extra details', () => {
    const abs = parseUtteranceLocally({
      text: 'I am 65 years old, I live alone and I have no pension.',
      fieldDefinitions: fields,
      schemes,
    });
    const absMap = Object.fromEntries(abs.updates.map((u) => [u.field, u.value]));
    expect(absMap.age).toBe(65);
    expect(absMap.maritalStatus).toBe('single');
    expect(absMap.receivesOtherGovtPension).toBe(false);

    const fam = parseUtteranceLocally({
      text: 'I am a student in Telangana and my father is a government employee',
      fieldDefinitions: fields,
      schemes,
    });
    const famMap = Object.fromEntries(fam.updates.map((u) => [u.field, u.value]));
    expect(famMap.occupation).toBe('student');
    expect(famMap.isGovtEmployeeOrPensionerInFamily).toBe(true);

    const teCompound = parseUtteranceLocally({
      text: 'నా వయస్సు అరవై ఐదు సంవత్సరాలు, నాకు రెండున్నర ఎకరాల భూమి ఉంది',
      fieldDefinitions: fields,
      schemes,
    });
    expect(teCompound.updates.find((u) => u.field === 'age')?.value).toBe(65);
    expect(teCompound.updates.find((u) => u.field === 'totalLandAcres')?.value).toBe(2.5);

    const hiCompound = parseUtteranceLocally({
      text: 'मेरी उम्र पैंसठ साल है, मेरे पास ढाई एकड़ जमीन है और वार्षिक आय डेढ़ लाख रुपये है',
      fieldDefinitions: fields,
      schemes,
    });
    expect(hiCompound.updates.find((u) => u.field === 'age')?.value).toBe(65);
    expect(hiCompound.updates.find((u) => u.field === 'totalLandAcres')?.value).toBe(2.5);
    expect(hiCompound.updates.find((u) => u.field === 'annualHouseholdIncome')?.value).toBe(150000);

    const confirmExtra = parseUtteranceLocally({
      text: 'Yes, correct, and I live in Telangana',
      fieldDefinitions: fields,
      schemes,
      pendingConfirmations: [
        {
          id: 'p1',
          field: 'totalLandAcres',
          proposedValue: 2,
          displayValue: '2',
          prompt: { en: '2 acres?', te: '2 ఎకరాలు?', hi: '2 एकड़?' },
        },
      ],
      lastFollowUpField: 'isBplOrWhiteRationCard',
    });
    expect(confirmExtra.confirmationResponse).toEqual({ field: 'totalLandAcres', accepted: true });
    expect(confirmExtra.updates.find((u) => u.field === 'state')?.value).toBe('telangana');
    expect(confirmExtra.updates.find((u) => u.field === 'isBplOrWhiteRationCard')).toBeUndefined();
  });
});

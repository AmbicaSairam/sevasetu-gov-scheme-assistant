import type {
  CitizenProfile,
  ExtractedFieldDelta,
  FieldDefinition,
  PendingConfirmation,
  PrimitiveFieldValue,
  SchemeDefinition,
  SupportedLanguage,
} from '@gsa/shared';

export interface ParsedUtteranceResult {
  detectedLanguage: SupportedLanguage;
  updates: ExtractedFieldDelta[];
  focusedCategories: string[];
  focusedSchemeIds: string[];
  confirmationResponse?: {
    field: string;
    accepted: boolean;
    correctedValue?: PrimitiveFieldValue;
  };
}

const TELUGU_DIGITS: Record<string, string> = {
  '౦': '0',
  '౧': '1',
  '౨': '2',
  '౩': '3',
  '౪': '4',
  '౫': '5',
  '౬': '6',
  '౭': '7',
  '౮': '8',
  '౯': '9',
};

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const ENGLISH_TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const ENGLISH_UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const UNIT_NUMBER_WORDS: Record<string, string> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  thirteen: '13',
  fourteen: '14',
  fifteen: '15',
  sixteen: '16',
  seventeen: '17',
  eighteen: '18',
  nineteen: '19',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  sixty: '60',
  seventy: '70',
  eighty: '80',
  ninety: '90',
  ఒక: '1',
  ఒకటి: '1',
  రెండు: '2',
  మూడు: '3',
  నాలుగు: '4',
  ఐదు: '5',
  ఆరు: '6',
  ఏడు: '7',
  ఎనిమిది: '8',
  తొమ్మిది: '9',
  పది: '10',
  ఇరవై: '20',
  ముప్పై: '30',
  నలభై: '40',
  యాభై: '50',
  అరవై: '60',
  డెబ్భై: '70',
  ఎనభై: '80',
  తొంభై: '90',
  एक: '1',
  दो: '2',
  तीन: '3',
  चार: '4',
  पांच: '5',
  पाँच: '5',
  छह: '6',
  सात: '7',
  आठ: '8',
  नौ: '9',
  दस: '10',
  बीस: '20',
  तीस: '30',
  चालीस: '40',
  पचास: '50',
  साठ: '60',
  सत्तर: '70',
  अस्सी: '80',
  नब्बे: '90',
};

function normalizeSpokenNumbers(input: string): string {
  // Replace unambiguous English compound numbers ("sixty five" / "sixty-five" -> "65")
  let out = input.replace(
    /\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi,
    (_, tens: string, unit: string) =>
      String((ENGLISH_TENS[tens.toLowerCase()] ?? 0) + (ENGLISH_UNITS[unit.toLowerCase()] ?? 0))
  );

  // Replace single spoken number words only when followed by scheme units
  const wordAlternation = Object.keys(UNIT_NUMBER_WORDS)
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const unitRx = new RegExp(
    `(^|\\s)(${wordAlternation})(?=\\s+(?:acres?|ac|hectares?|ha|cents?|years?|yrs?|lakhs?|lacs?|thousands?|units?|percent|%|rupees?|rs\\.?|ఎకరం|ఎకరాలు|ఎకరాల|సెంట్లు|సంవత్సరాలు|ఏళ్ళు|ఏండ్లు|యూనిట్లు|యూనిట్ల|వేలు|లక్షలు|లక్ష|एकड़|साल|वर्ष|यूनिट|लाख|हजार|हज़ार|रुपये)(?=$|\\s|[.,!?।]))`,
    'gi'
  );
  out = out.replace(unitRx, (_, prefix: string, word: string) => {
    const mapped = UNIT_NUMBER_WORDS[word.toLowerCase()] ?? UNIT_NUMBER_WORDS[word];
    return mapped !== undefined ? `${prefix}${mapped}` : `${prefix}${word}`;
  });

  return out;
}

export function normalizeIndicDigits(input: string): string {
  const digits = input
    .replace(/[౦-౯]/g, (d) => TELUGU_DIGITS[d] ?? d)
    .replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] ?? d);
  return normalizeSpokenNumbers(digits);
}

export function detectLanguageFromText(
  text: string,
  fallback: SupportedLanguage = 'en'
): SupportedLanguage {
  const teluguCount = (text.match(/[\u0C00-\u0C7F]/g) ?? []).length;
  const hindiCount = (text.match(/[\u0900-\u097F]/g) ?? []).length;

  if (teluguCount >= 1 && teluguCount >= hindiCount) return 'te';
  if (hindiCount >= 1 && hindiCount > teluguCount) return 'hi';

  const lower = text.toLowerCase();
  const romanTeluguCues = ['nenu', 'naaku', 'ekaraalu', 'ekaram', 'samvatsaralu', 'avunu', 'kaadu', 'pention', 'aadayam', 'bhoomi', 'raythu'];
  const romanHindiCues = ['meri', 'mera', 'umar', 'saal', 'ekad', 'haan', 'nahi', 'mahina', 'kamai', 'sarkari', 'yojana', 'kisan'];

  const teHits = romanTeluguCues.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower)).length;
  const hiHits = romanHindiCues.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower)).length;

  if (teHits >= 2 && teHits > hiHits) return 'te';
  if (hiHits >= 2 && hiHits > teHits) return 'hi';

  // If user explicitly typed a substantive English sentence (3+ ASCII words, no Indic chars), return 'en'
  const latinWords = (text.match(/\b[a-zA-Z]{2,}\b/g) ?? []).length;
  if (latinWords >= 3) return 'en';

  return fallback;
}

const AFFIRMATIVE_PATTERNS = [
  /^\s*(?:yes|yeah|yep|yup|correct|right|true|ok|okay|sure|confirm|confirmed|avunu|ounu|sare|haan|ha|ji|sahi|అవును|సరే|సరైనదే|हाँ|हां|जी|सही|सही है)(?=$|\s|[.,!?।])/i,
  /(?:^|\s)(?:that is correct|yes it is|that's right|exactly|అవును సరైనదే|हाँ सही है)(?=$|\s|[.,!?।])/i,
];

const NEGATIVE_PATTERNS = [
  /^\s*(?:no|nope|wrong|incorrect|not correct|nahi|nahin|kaadu|kadu|ledu|కాదు|తప్పు|లేదు|नहीं|गलत)(?=$|\s|[.,!?।])/i,
];

function containsCue(text: string, cue: string): boolean {
  const escaped = cue.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // For Latin ASCII strings use word boundaries; for Indic scripts use substring match with whitespace/punctuation boundaries
  if (/^[a-z0-9\s\-/]+$/.test(cue.toLowerCase())) {
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(text);
  }
  return text.toLowerCase().includes(cue.toLowerCase());
}

function parseNumberToken(rawNum: string, multiplierWord?: string): number {
  const clean = Number(rawNum.replace(/,/g, ''));
  if (Number.isNaN(clean)) return 0;
  if (!multiplierWord) return clean;
  const m = multiplierWord.toLowerCase();
  if (/^(lakh|lakhs|lac|lacs|l|లక్ష|లక్షలు|लाख)$/.test(m)) return Math.round(clean * 100000);
  if (/^(k|thousand|thousands|వేలు|వేల|हजार|हज़ार)$/.test(m)) return Math.round(clean * 1000);
  if (/^(crore|crores|cr|కోటి|కోట్లు|करोड़)$/.test(m)) return Math.round(clean * 10000000);
  return clean;
}

export function parseUtteranceLocally(params: {
  text: string;
  preferredLanguage?: SupportedLanguage;
  fieldDefinitions: FieldDefinition[];
  schemes: SchemeDefinition[];
  pendingConfirmations?: PendingConfirmation[];
  lastFollowUpField?: string | null;
}): ParsedUtteranceResult {
  const normalized = normalizeIndicDigits(params.text);
  const lower = normalized.toLowerCase();
  const detectedLanguage = detectLanguageFromText(normalized, params.preferredLanguage ?? 'en');
  const updates: ExtractedFieldDelta[] = [];
  const fieldDefMap = new Map(params.fieldDefinitions.map((f) => [f.key, f]));

  const addUpdate = (field: string, value: PrimitiveFieldValue, confidence = 0.9, span?: string) => {
    const def = fieldDefMap.get(field);
    const existingIdx = updates.findIndex((u) => u.field === field);
    const delta: ExtractedFieldDelta = {
      field,
      value,
      confidence,
      sourceSpan: span,
      needsConfirmation: Boolean(def?.requiresConfirmation),
    };
    if (existingIdx >= 0) {
      updates[existingIdx] = delta;
    } else {
      updates.push(delta);
    }
  };

  // 1. Resolve pending confirmation if present
  let confirmationResponse: ParsedUtteranceResult['confirmationResponse'];
  const activePending = params.pendingConfirmations?.[0];
  if (activePending) {
    const isAff = AFFIRMATIVE_PATTERNS.some((rx) => rx.test(lower));
    const isNeg = NEGATIVE_PATTERNS.some((rx) => rx.test(lower));
    if (isAff && !isNeg) {
      confirmationResponse = {
        field: activePending.field,
        accepted: true,
      };
      return {
        detectedLanguage,
        updates: [],
        focusedCategories: [],
        focusedSchemeIds: [],
        confirmationResponse,
      };
    }
    if (isNeg) {
      confirmationResponse = {
        field: activePending.field,
        accepted: false,
      };
      // Continue parsing below to see if user supplied a corrected value in the same message (e.g., "No, actually 3 acres")
    }
  }

  // 2. Direct contextual binding if answering the exact follow-up question concisely
  if (params.lastFollowUpField) {
    const followDef = fieldDefMap.get(params.lastFollowUpField);
    if (followDef) {
      if (followDef.type === 'boolean' && updates.every((u) => u.field !== followDef.key)) {
        if (AFFIRMATIVE_PATTERNS.some((rx) => rx.test(lower)) || /\b(i have|i am|we have|ఉంది|ఉన్నారు|है|हूँ)\b/i.test(lower)) {
          addUpdate(followDef.key, true, 0.95, params.text);
        } else if (NEGATIVE_PATTERNS.some((rx) => rx.test(lower)) || /\b(don't have|do not have|none|never|లేదు|లేరు|नहीं है)\b/i.test(lower)) {
          addUpdate(followDef.key, false, 0.95, params.text);
        }
      } else if (followDef.type === 'number') {
        const bareNum = normalized.trim().match(/^(\d+(?:\.\d+)?)\s*(lakh|lakhs|lac|k|thousand|వేలు|లక్షలు|लाख|हजार)?$/i);
        if (bareNum) {
          const val = parseNumberToken(bareNum[1], bareNum[2]);
          addUpdate(followDef.key, val, 0.95, bareNum[0]);
        }
      }
    }
  }

  // 3. Extract numeric fields with multilingual unit patterns
  // Age
  const ageRegexes = [
    /(?:i am|i'm|age(?:\s+is)?|aged)\s+(\d{1,3})\s*(?:years?|yrs?|y\.?o\.?)?/i,
    /\b(\d{1,3})\s*(?:years?\s+old|yrs?\s+old|years?\s+of\s+age)\b/i,
    /(?:వయస్సు|వయసు|నాకు|నా వయస్సు)\s*(\d{1,3})\s*(?:సంవత్సరాలు|ఏళ్ళు|ఏండ్లు)?/i,
    /(\d{1,3})\s*(?:సంవత్సరాలు|ఏళ్ళు|ఏండ్లు|saal|sal|varsh|वर्ष|साल)/i,
    /(?:उम्र|आयु)\s*(\d{1,3})/i,
  ];
  for (const rx of ageRegexes) {
    const m = normalized.match(rx);
    if (m) {
      const ageVal = Number(m[1]);
      if (ageVal >= 1 && ageVal <= 115) {
        addUpdate('age', ageVal, 0.94, m[0]);
        break;
      }
    }
  }

  // Land acres / cents / hectares
  if (/\b(no land|landless|0 acres|zero acres|don't own any land|do not own land)\b/i.test(lower) || /భూమి లేదు|జమీన్ నహీ|जमीन नहीं/.test(lower)) {
    addUpdate('ownsAgriculturalLand', false, 0.92, 'no land');
    addUpdate('totalLandAcres', 0, 0.92, '0 acres');
  } else {
    const wetMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:acres?|ac)\s*(?:of\s*)?wet|wet\s*(?:land\s*)?(\d+(?:\.\d+)?)\s*(?:acres?|ac)|(\d+(?:\.\d+)?)\s*(?:ఎకరాలు|ఎకరాల)?\s*మాగాణి/i);
    if (wetMatch) {
      const val = Number(wetMatch[1] ?? wetMatch[2] ?? wetMatch[3]);
      addUpdate('wetLandAcres', val, 0.9, wetMatch[0]);
      addUpdate('ownsAgriculturalLand', val > 0, 0.9, wetMatch[0]);
    }

    const dryMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:acres?|ac)\s*(?:of\s*)?dry|dry\s*(?:land\s*)?(\d+(?:\.\d+)?)\s*(?:acres?|ac)|(\d+(?:\.\d+)?)\s*(?:ఎకరాలు|ఎకరాల)?\s*మెట్ట/i);
    if (dryMatch) {
      const val = Number(dryMatch[1] ?? dryMatch[2] ?? dryMatch[3]);
      addUpdate('dryLandAcres', val, 0.9, dryMatch[0]);
      addUpdate('ownsAgriculturalLand', val > 0, 0.9, dryMatch[0]);
    }

    const landMatch = normalized.match(
      /(\d+(?:\.\d+)?)\s*(acres?|ac|hectares?|ha|cents?|ఎకరం|ఎకరాలు|ఎకరాల|సెంట్లు|ekaraalu|ekaram|एकड़|हेक्टेयर|ekad)(?=$|\s|[.,!?।])/i
    );
    if (landMatch) {
      let acres = Number(landMatch[1]);
      const unit = landMatch[2].toLowerCase();
      if (/hectare|ha|हेक्टेयर/.test(unit)) acres = Number((acres * 2.471).toFixed(2));
      if (/cent|సెంట్లు/.test(unit)) acres = Number((acres / 100).toFixed(2));
      addUpdate('totalLandAcres', acres, 0.93, landMatch[0]);
      addUpdate('ownsAgriculturalLand', acres > 0, 0.93, landMatch[0]);
    }
  }

  // Income (annual vs monthly)
  const monthlyIncomeMatch =
    normalized.match(/(?:monthly\s+(?:family\s+|household\s+)?income|per\s+month|\/month|\/mo|నెలకు|నెలవారీ\s*ఆదాయం|मासिक\s*आय|महीने)\D{0,15}(?:rs\.?|inr|₹|రూ\.?|रुपये)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lakhs|వేలు|हजार|लाख)?/i) ||
    normalized.match(/(?:rs\.?|inr|₹|రూ\.?)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lakhs|వేలు|हजार|लाख)?\s*(?:per\s+month|a\s+month|monthly|\/month|నెలకు|प्रति\s*माह|महीना)/i);

  if (monthlyIncomeMatch) {
    const val = parseNumberToken(monthlyIncomeMatch[1], monthlyIncomeMatch[2]);
    if (val >= 0) addUpdate('monthlyHouseholdIncome', val, 0.92, monthlyIncomeMatch[0]);
  } else {
    const annualIncomeMatch =
      normalized.match(/(?:annual\s+(?:family\s+|household\s+)?income|yearly\s+income|income(?:\s+is)?|earning|salary|వార్షిక\s*ఆదాయం|ఆదాయం|वार्षिक\s*आय|सालाना\s*आय|आय|कमाई)\D{0,18}(?:rs\.?|inr|₹|రూ\.?)?\s*(\d[\d,]*(?:\.\d+)?)\s*(lakh|lakhs|lac|lacs|k|thousand|crore|లక్ష|లక్షలు|వేలు|लाख|हजार)?/i) ||
      normalized.match(/(?:rs\.?|inr|₹)\s*(\d[\d,]*(?:\.\d+)?)\s*(lakh|lakhs|lac|k|thousand|లక్ష|లక్షలు|लाख)?\s*(?:per\s+year|annually|annual|per\s+annum|yearly|సంవత్సరానికి|सालाना)?/i);

    if (annualIncomeMatch) {
      const val = parseNumberToken(annualIncomeMatch[1], annualIncomeMatch[2]);
      // Heuristic: if someone enters <= 30000 without stating "annual", check context; if > 30000 treat as annual
      if (val > 0) {
        if (val <= 25000 && !/annual|year|yearly|annum|వార్షిక|సాలాన|सालाना|वार्षिक/i.test(annualIncomeMatch[0])) {
          addUpdate('monthlyHouseholdIncome', val, 0.85, annualIncomeMatch[0]);
        } else {
          addUpdate('annualHouseholdIncome', val, 0.9, annualIncomeMatch[0]);
        }
      }
    }
  }

  // Disability %
  const disabilityMatch = normalized.match(/(\d{1,3})\s*%\s*(?:disab|handicap|sadarem|udid|వైకల్య|विकलांग|दिव्यांग)|(?:disability|sadarem|వైకల్యం|विकलांगता)\D{0,15}(\d{1,3})\s*%?/i);
  if (disabilityMatch) {
    const pct = Number(disabilityMatch[1] ?? disabilityMatch[2]);
    if (pct >= 0 && pct <= 100) addUpdate('disabilityPercentage', pct, 0.93, disabilityMatch[0]);
  }

  // Electricity units
  const elecMatch = normalized.match(/(\d{1,4})\s*(?:units?|యూనిట్లు|యూనిట్ల|यूनिट)\s*(?:of\s*)?(?:electricity|power|current|కరెంట్|విద్యుత్|बिजली)?/i);
  if (elecMatch) {
    const units = Number(elecMatch[1]);
    if (units >= 0 && units <= 5000) addUpdate('monthlyElectricityUnits', units, 0.9, elecMatch[0]);
  }

  // 4. Schema-driven enum options extraction across ALL enum fields
  for (const field of params.fieldDefinitions) {
    if (field.type !== 'enum' || !field.options) continue;
    for (const option of field.options) {
      const allSyns = [
        ...option.synonyms.en,
        ...option.synonyms.te,
        ...option.synonyms.hi,
      ];
      if (allSyns.some((syn) => containsCue(lower, syn))) {
        // Avoid setting occupation=govt_employee on negative "not a govt employee"
        if (
          field.key === 'occupation' &&
          option.value === 'govt_employee' &&
          /(?:not|no|never|without|కాదు|లేరు|नहीं)\s+(?:a\s+|any\s+)?(?:govt|government|ప్రభుత్వ|सरकारी)/i.test(lower)
        ) {
          continue;
        }
        addUpdate(field.key, option.value, 0.9, option.value);
        break;
      }
    }
  }

  // 5. Contextual negation and affirmation for boolean fields
  if (
    /(?:no|don't|do\s+not|not|never|without)\s+(?:get(?:ting)?|receiv(?:e|ing)|have|draw(?:ing)?)\s+(?:any\s+)?(?:other\s+|govt\.?\s+|government\s+)?pension|\bno\s+(?:other\s+)?pension\b/i.test(lower) ||
    /పింఛను?\s*లేదు|పెన్షన్\s*లేదు|पेंशन\s*नहीं/.test(lower)
  ) {
    addUpdate('receivesOtherGovtPension', false, 0.94, 'no pension');
  } else if (/\b(already getting pension|receiving pension|have a govt pension)\b/i.test(lower)) {
    addUpdate('receivesOtherGovtPension', true, 0.9, 'receiving pension');
  }

  if (
    /(?:no|not|don't\s+have|do\s+not\s+have|without)\s+(?:a\s+|any\s+)?(?:bpl|white\s+ration\s+card|rice\s+card|ration\s+card)/i.test(lower) ||
    /రేషన్\s*కార్డు\s*లేదు|రైస్\s*కార్డు\s*లేదు|राशन\s*कार्ड\s*नहीं/.test(lower)
  ) {
    addUpdate('isBplOrWhiteRationCard', false, 0.92, 'no ration card');
  } else if (/\b(bpl|white ration card|rice card|antyodaya|aay card)\b/i.test(lower) || /తెల్ల రేషన్|రైస్ కార్డు|बीपीएल|राशन कार्ड/.test(lower)) {
    addUpdate('isBplOrWhiteRationCard', true, 0.92, 'bpl/rice card');
  }

  if (
    /(?:do\s+not|don't|did\s+not|didn't|does\s+not|doesn't|never|not(?:\s+an?)?|no)\s+(?:pay(?:ing)?\s+)?(?:any\s+)?(?:income\s+tax|taxpayer|tax\s+payer|itr)|non[- ]?tax\s*payer/i.test(lower) ||
    /పన్ను\s*(?:చెల్లించ|కట్ట)|ఇన్కమ్\s*టాక్స్\s*లేదు|टैक्स\s*नहीं|आयकर\s*नहीं/.test(lower)
  ) {
    addUpdate('isIncomeTaxPayer', false, 0.93, 'non taxpayer');
  } else if (/\b(i pay income tax|we pay income tax|am an income tax payer|income tax payer|file itr)\b/i.test(lower)) {
    addUpdate('isIncomeTaxPayer', true, 0.88, 'taxpayer');
  }

  if (
    /(?:no|not(?:\s+a)?|neither|without|don't\s+have|do\s+not\s+have)\s+(?:a\s+|any\s+)?(?:regular\s+)?(?:govt\.?|government|public\s+sector)\s+(?:employee|job|servant|officer|pensioner)/i.test(lower) ||
    /ప్రభుత్వ\s*ఉద్యోగి\s*లేరు|सरकारी\s*कर्मचारी\s*नहीं/.test(lower)
  ) {
    addUpdate('isGovtEmployeeOrPensionerInFamily', false, 0.92, 'no govt employee');
  }

  if (
    /(?:no|don't\s+own|do\s+not\s+own|don't\s+have|do\s+not\s+have|without)\s+(?:a\s+|any\s+)?(?:private\s+)?(?:car|four[- ]?wheeler|vehicle)/i.test(lower) ||
    /కారు\s*లేదు|कार\s*नहीं/.test(lower)
  ) {
    addUpdate('ownsFourWheelerPrivate', false, 0.9, 'no car');
  } else if (/\b(own a car|have a car|own a four wheeler)\b/i.test(lower)) {
    addUpdate('ownsFourWheelerPrivate', true, 0.86, 'owns car');
  }

  if (
    /(?:no|don't\s+own|do\s+not\s+own|don't\s+have|do\s+not\s+have|without)\s+(?:a\s+|any\s+|own\s+)?(?:pucca\s+house|own\s+house)|\b(kutcha house|homeless|rented house|living in hut)\b/i.test(lower) ||
    /పక్కా\s*ఇల్లు\s*లేదు|కచ్చా|ఇల్లు\s*లేదు|पक्का\s*मकान\s*नहीं|कच्चा\s*मकान/.test(lower)
  ) {
    addUpdate('hasPuccaHouse', false, 0.92, 'no pucca house');
  } else if (/\b(have a pucca house|own a pucca house)\b/i.test(lower)) {
    addUpdate('hasPuccaHouse', true, 0.9, 'pucca house');
  }

  if (
    /(?:no|don't\s+have|do\s+not\s+have|without|need\s+new)\s+(?:an?\s+|any\s+)?(?:existing\s+)?(?:lpg|gas|cylinder)(?:\s+connection)?/i.test(lower) ||
    /గ్యాస్\s*కనెక్షన్\s*లేదు|गैस\s*कनेक्शन\s*नहीं/.test(lower)
  ) {
    addUpdate('hasExistingLpgConnection', false, 0.92, 'no lpg');
  } else if (/\b(already have lpg|have gas connection|existing lpg|active gas connection|want free cylinder|deepam)\b/i.test(lower) || /గ్యాస్ కనెక్షన్ ఉంది|దీపం|गैस कनेक्शन है/.test(lower)) {
    addUpdate('hasExistingLpgConnection', true, 0.9, 'has lpg');
  }

  if (/\b(school going child|children in school|child in class|studying in class [1-9]|school child)\b/i.test(lower) || /బడికి వెళ్ళే|తల్లికి వందనం|स्कूल जाने वाला बच्चा/.test(lower)) {
    addUpdate('hasSchoolGoingChildClass1To12', true, 0.9, 'school child');
  }

  if (/\b(regular student|convener quota|full time|regular college)\b/i.test(lower) || /రెగ్యులర్|కన్వీనర్|नियमित छात्र/.test(lower)) {
    addUpdate('isRegularCollegeMode', true, 0.9, 'regular mode');
  } else if (/\b(distance education|correspondence|management quota)\b/i.test(lower)) {
    addUpdate('isRegularCollegeMode', false, 0.9, 'distance/management');
  }

  if (/\b(above 80|80th percentile|85%|90%|95%|merit student)\b/i.test(lower)) {
    addUpdate('class12Above80Percentile', true, 0.85, 'above 80th percentile');
  }

  if (
    /(?:no|not(?:\s+covered\s+by)?|without|don't\s+have|do\s+not\s+have)\s+(?:any\s+)?(?:cghs|echs|capf|govt\.?\s+health|government\s+health)|private\s+health/i.test(lower) ||
    /(?:cghs|echs|capf|ప్రభుత్వ ఆరోగ్య)\s*లేదు|(?:cghs|echs|capf|सरकारी स्वास्थ्य)\s*नहीं/i.test(lower)
  ) {
    addUpdate('coveredByPublicHealthScheme', false, 0.92, 'no cghs');
  } else if (/\b(cghs|echs|capf)\b/i.test(lower)) {
    addUpdate('coveredByPublicHealthScheme', true, 0.9, 'cghs/echs');
  }

  if (/\b(fisherman id|registered fisherman|fisheries card)\b/i.test(lower) || /మత్స్యకార|मछुआरा कार्ड/.test(lower)) {
    addUpdate('hasRegisteredFishermanId', true, 0.88, 'fisherman id');
  }

  if (/\b(certificate of vending|cov|letter of recommendation|lor|ulb id)\b/i.test(lower)) {
    addUpdate('hasStreetVendingCertOrLoR', true, 0.88, 'cov/lor');
  }

  // Handle negative correction when user rejected a pending confirmation with a new number (e.g. "No, 3 acres")
  if (confirmationResponse && !confirmationResponse.accepted) {
    const corrected = updates.find((u) => u.field === confirmationResponse.field);
    if (corrected) {
      confirmationResponse.correctedValue = corrected.value;
    } else {
      const bareCorrectionNum = normalized.match(/(\d+(?:\.\d+)?)/);
      if (bareCorrectionNum && fieldDefMap.get(confirmationResponse.field)?.type === 'number') {
        confirmationResponse.correctedValue = Number(bareCorrectionNum[1]);
        addUpdate(confirmationResponse.field, Number(bareCorrectionNum[1]), 0.95, bareCorrectionNum[0]);
      }
    }
  }

  // 6. Dynamically match focused categories & schemes from scheme targetTags & titles
  const focusedCategories = new Set<string>();
  const focusedSchemeIds = new Set<string>();
  for (const scheme of params.schemes) {
    const nameTokens = [
      scheme.name.en.toLowerCase(),
      scheme.name.te.toLowerCase(),
      scheme.name.hi.toLowerCase(),
      scheme.id.replace(/-/g, ' '),
    ];
    if (nameTokens.some((n) => lower.includes(n))) {
      focusedSchemeIds.add(scheme.id);
      focusedCategories.add(scheme.category);
    }
    if (scheme.targetTags.some((tag) => containsCue(lower, tag.replace(/_/g, ' ')))) {
      focusedCategories.add(scheme.category);
    }
  }

  return {
    detectedLanguage,
    updates,
    focusedCategories: Array.from(focusedCategories),
    focusedSchemeIds: Array.from(focusedSchemeIds),
    confirmationResponse,
  };
}

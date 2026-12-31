import type {
  FieldDefinition,
  PendingConfirmation,
  SchemeEvaluationResult,
  SupportedLanguage,
} from '@gsa/shared';
import type { SelectedFollowUp } from '../engine/questionSelector.js';

export function composeHumanAssistantReply(params: {
  language: SupportedLanguage;
  evaluations: SchemeEvaluationResult[];
  pendingConfirmations: PendingConfirmation[];
  followUp: SelectedFollowUp | null;
  focusedCategories: string[];
  focusedSchemeIds: string[];
  extractedFieldKeys: string[];
  fieldMap: Map<string, FieldDefinition>;
  hadCorrection?: boolean;
}): string {
  const lang = params.language;
  const eligible = params.evaluations.filter((e) => e.status === 'eligible');
  const notEligible = params.evaluations.filter((e) => e.status === 'not_eligible');
  const needsInfo = params.evaluations.filter((e) => e.status === 'needs_more_info');
  const blockedFocused = params.evaluations.filter(
    (e) =>
      e.status === 'blocked_unverified' &&
      (params.focusedSchemeIds.includes(e.schemeId) ||
        params.focusedCategories.includes(e.category))
  );

  const lines: string[] = [];

  if (params.hadCorrection) {
    lines.push(
      lang === 'te'
        ? 'ధన్యవాదాలు, మీ వివరాలను సరిదిద్దాను.'
        : lang === 'hi'
          ? 'धन्यवाद, मैंने आपका विवरण अपडेट कर दिया है।'
          : 'Thank you, I have updated your details.'
    );
  }

  // While any verification confirmation is pending, return ONLY the confirmation question
  // so final results and voice are presented only after verification is complete.
  if (params.pendingConfirmations.length > 0) {
    const firstConf = params.pendingConfirmations[0];
    lines.push(firstConf.prompt[lang]);
    return lines.join('\n\n');
  }

  // Summarize eligible schemes clearly
  if (eligible.length > 0) {
    const header =
      lang === 'te'
        ? `మీరు ప్రస్తుతం ${eligible.length} ప్రభుత్వ పథకాలకు అర్హులు:`
        : lang === 'hi'
          ? `आप वर्तमान में ${eligible.length} सरकारी योजनाओं के लिए पात्र हैं:`
          : `Based on the official rules, you are eligible for ${eligible.length} scheme${eligible.length === 1 ? '' : 's'}:`;
    lines.push(header);

    const topEligible = eligible.slice(0, 3);
    for (const s of topEligible) {
      const docs = s.requiredDocuments
        .filter((d) => d.mandatory)
        .slice(0, 3)
        .map((d) => d.name[lang])
        .join(', ');
      const firstStep = s.applicationSteps[lang][0] ?? '';
      const office = s.officeToVisit.name[lang];

      if (lang === 'te') {
        lines.push(
          `${s.schemeName.te} (${s.benefitAmount.te}). అవసరమైన పత్రాలు: ${docs}. దరఖాస్తు విధానం: ${firstStep} సంప్రదించాల్సిన కార్యాలయం: ${office}.`
        );
      } else if (lang === 'hi') {
        lines.push(
          `${s.schemeName.hi} (${s.benefitAmount.hi})। आवश्यक दस्तावेज: ${docs}। आवेदन प्रक्रिया: ${firstStep} संपर्क कार्यालय: ${office}।`
        );
      } else {
        lines.push(
          `${s.schemeName.en} (${s.benefitAmount.en}). Key documents: ${docs}. Next step: ${firstStep} Office to visit: ${office}.`
        );
      }
    }
  }

  // Highlight relevant ineligibility reasons if user asked about a specific scheme/category or no schemes matched
  const focusedNotEligible = notEligible.filter(
    (e) =>
      params.focusedSchemeIds.includes(e.schemeId) ||
      params.focusedCategories.includes(e.category)
  );
  const explainIneligible =
    focusedNotEligible.length > 0
      ? focusedNotEligible.slice(0, 2)
      : eligible.length === 0 && needsInfo.length === 0
        ? notEligible.slice(0, 2)
        : [];

  if (explainIneligible.length > 0) {
    for (const s of explainIneligible) {
      const firstFail = s.failedRules[0];
      if (!firstFail) continue;
      const reason = firstFail.failReason?.[lang] ?? '';
      const fix = firstFail.remediation?.[lang] ?? '';
      if (lang === 'te') {
        lines.push(
          `${s.schemeName.te} పథకానికి ప్రస్తుతం అర్హత లేదు: ${reason} అర్హత పొందడానికి: ${fix}`
        );
      } else if (lang === 'hi') {
        lines.push(
          `${s.schemeName.hi} के लिए आप अभी पात्र नहीं हैं: ${reason} पात्र बनने के लिए: ${fix}`
        );
      } else {
        lines.push(
          `Not eligible for ${s.schemeName.en}: ${reason} How to qualify: ${fix}`
        );
      }
    }
  }

  if (blockedFocused.length > 0) {
    const firstBlocked = blockedFocused[0];
    const reason = firstBlocked.blockedReason?.[lang] ?? '';
    lines.push(
      lang === 'te'
        ? `గమనిక: ${firstBlocked.schemeName.te} - ${reason}`
        : lang === 'hi'
          ? `सूचना: ${firstBlocked.schemeName.hi} - ${reason}`
          : `Note: ${firstBlocked.schemeName.en} — ${reason}`
    );
  }

  if (params.followUp) {
    if (eligible.length === 0 && lines.length === 0) {
      const intro =
        lang === 'te'
          ? 'మీకు సరిపోయే కేంద్ర, ఆంధ్రప్రదేశ్ మరియు తెలంగాణ పథకాలను ఖచ్చితంగా తనిఖీ చేయడానికి మరో చిన్న సమాచారం కావాలి.'
          : lang === 'hi'
            ? 'आपकी पात्रता सटीक रूप से जांचने के लिए मुझे एक और छोटी जानकारी चाहिए।'
            : 'To confirm your exact eligibility across Central, Andhra Pradesh, and Telangana schemes, I need one more detail.';
      lines.push(intro);
    } else if (eligible.length > 0) {
      const moreIntro =
        lang === 'te'
          ? `మరిన్ని ${needsInfo.length} పథకాలను తనిఖీ చేయడానికి:`
          : lang === 'hi'
            ? `अन्य ${needsInfo.length} योजनाओं की जांच के लिए:`
            : `To check ${needsInfo.length} additional scheme${needsInfo.length === 1 ? '' : 's'} that may apply to you:`;
      lines.push(`${moreIntro} ${params.followUp.prompt}`);
      return lines.join('\n\n');
    }
    lines.push(params.followUp.prompt);
  } else if (eligible.length === 0 && explainIneligible.length === 0) {
    lines.push(
      lang === 'te'
        ? 'దయచేసి మీ వయస్సు, వృత్తి, రాష్ట్రం, ఆదాయం లేదా భూమి వివరాలను చెప్పండి, నేను అర్హతలను తనిఖీ చేస్తాను.'
        : lang === 'hi'
          ? 'कृपया अपनी आयु, व्यवसाय, राज्य, आय या भूमि का विवरण बताएं ताकि मैं आपकी पात्रता जांच सकूं।'
          : 'Please share your age, state, occupation, household income, or land details so I can check which Central, Andhra Pradesh, and Telangana schemes fit you.'
    );
  }

  return lines.join('\n\n');
}

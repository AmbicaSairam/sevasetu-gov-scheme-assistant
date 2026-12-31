import type { SupportedLanguage } from '@gsa/shared';

export interface UiStrings {
  brandTitle: string;
  brandSubtitle: string;
  eyebrowJurisdictions: string;
  navAssistant: string;
  navExplorer: string;
  navAdmin: string;
  heroTitle: string;
  heroSubtitle: string;
  placeholder: string;
  send: string;
  speakPrompt: string;
  recordingHint: string;
  listeningLanguageNote: string;
  preparingVoiceEngine: string;
  processingSpeech: string;
  checkingRules: string;
  voiceUnsupportedError: string;
  voicePermissionError: string;
  voiceEmptyError: string;
  voiceServerFailedError: string;
  autoSpeakLabel: string;
  playAudio: string;
  stopAudio: string;
  stopVoiceGlobal: string;
  speakingNow: string;
  resetSession: string;
  confirmHeading: string;
  confirmYes: string;
  confirmEdit: string;
  saveCorrection: string;
  enterExactValue: string;
  waitingVerificationTitle: string;
  waitingVerificationDesc: string;
  verifiedEngine: string;
  bedrockEngine: string;
  profileTitle: string;
  profileEmpty: string;
  tabEligible: string;
  tabNeedsInfo: string;
  tabNotEligible: string;
  tabBlocked: string;
  emptyEligible: string;
  emptyNeedsInfo: string;
  emptyNotEligible: string;
  emptyBlocked: string;
  blockedRuleBadge: string;
  verifiedRuleBadge: string;
  needsReviewBadge: string;
  unverifiedBadge: string;
  largeTextLabel: string;
  printReportLabel: string;
  privacyNotice: string;
  allVerificationStatuses: string;
  docsTitle: string;
  stepsTitle: string;
  officeTitle: string;
  helplineLabel: string;
  rulesPassedTitle: string;
  rulesFailedTitle: string;
  howToQualify: string;
  missingInfoNeeded: string;
  officialSource: string;
  lastChecked: string;
  jurisdictionCentral: string;
  jurisdictionAp: string;
  jurisdictionTelangana: string;
  categories: Record<string, string>;
  starterTitle: string;
  starters: Array<{ label: string; prompt: string }>;
  explorerTitle: string;
  explorerSubtitle: string;
  searchPlaceholder: string;
  allJurisdictions: string;
  allCategories: string;
  viewDetails: string;
  close: string;
  adminTitle: string;
  adminSubtitle: string;
  totalSessions: string;
  totalTurns: string;
  voiceTurns: string;
  eligibleMatches: string;
  topSchemesChart: string;
  languageChart: string;
  awsInfraTitle: string;
  addSchemeTitle: string;
}

export const UI_STRINGS: Record<SupportedLanguage, UiStrings> = {
  en: {
    brandTitle: 'Government Scheme Eligibility Assistant',
    brandSubtitle: 'Central, Andhra Pradesh & Telangana',
    eyebrowJurisdictions: 'Central Government · Andhra Pradesh · Telangana',
    navAssistant: 'Eligibility Assistant',
    navExplorer: 'Scheme Directory',
    navAdmin: 'Analytics & Rules',
    heroTitle: 'Find government schemes you qualify for, in your own language.',
    heroSubtitle:
      'Speak or type naturally in English, Telugu, or Hindi. Decisions are verified strictly against official Central, Andhra Pradesh, and Telangana rules.',
    placeholder: 'Describe your situation (e.g., age, state, land, income, occupation)...',
    send: 'Check Eligibility',
    speakPrompt: 'Speak Now',
    recordingHint: 'Listening... Tap microphone to finish',
    listeningLanguageNote: 'Listening in English — speak clearly and tap mic when finished',
    preparingVoiceEngine: 'Loading offline browser speech engine (first time only)...',
    processingSpeech: 'Transcribing your voice...',
    checkingRules: 'Checking verified official rules...',
    voiceUnsupportedError: 'Microphone recording is unavailable in this browser or needs HTTPS. You can type below instead.',
    voicePermissionError: 'Microphone access was blocked. Please allow microphone permission in your browser settings and try again.',
    voiceEmptyError: 'No clear speech was detected. Please speak into your microphone and try again.',
    voiceServerFailedError: 'Could not transcribe voice recording cleanly. Please try speaking again or switch your language above.',
    autoSpeakLabel: 'Voice Replies',
    playAudio: 'Listen',
    stopAudio: 'Stop',
    stopVoiceGlobal: 'Stop Voice',
    speakingNow: 'Speaking result aloud',
    resetSession: 'New Check',
    confirmHeading: 'Verification required',
    confirmYes: 'Yes, correct',
    confirmEdit: 'Correct value',
    saveCorrection: 'Update',
    enterExactValue: 'Enter exact value...',
    waitingVerificationTitle: 'Waiting for your confirmation',
    waitingVerificationDesc:
      'Please verify the highlighted detail on the left. Your complete eligibility results and spoken summary will appear as soon as verification finishes.',
    verifiedEngine: 'Verified Official Rules',
    bedrockEngine: 'Amazon Bedrock + Official Rules',
    profileTitle: 'Your Verified Details',
    profileEmpty: 'Details you mention in voice or chat will appear here for live inspection and editing.',
    tabEligible: 'Eligible',
    tabNeedsInfo: 'Need More Info',
    tabNotEligible: 'Not Eligible',
    tabBlocked: 'Blocked / Unverified',
    emptyEligible: 'Share a few more details in chat or voice to unlock matching eligible schemes.',
    emptyNeedsInfo: 'All candidate schemes have been resolved.',
    emptyNotEligible: 'No schemes ruled out yet.',
    emptyBlocked: 'All scheme rules are currently verified.',
    blockedRuleBadge: 'Assessment Blocked',
    verifiedRuleBadge: 'Verified Rule',
    needsReviewBadge: 'Needs Review',
    unverifiedBadge: 'Unverified Rule',
    largeTextLabel: 'Larger Text',
    printReportLabel: 'Print Report',
    privacyNotice: 'No login or Aadhaar upload required. AI extracts spoken/typed details only; verified official rules decide eligibility.',
    allVerificationStatuses: 'All Rule Statuses',
    docsTitle: 'Documents to Carry',
    stepsTitle: 'Steps to Apply',
    officeTitle: 'Office & Portal to Visit',
    helplineLabel: 'Helpline',
    rulesPassedTitle: 'Verified Rules Met',
    rulesFailedTitle: 'Rule Not Met',
    howToQualify: 'What would make you eligible',
    missingInfoNeeded: 'Details still needed to confirm',
    officialSource: 'Official Portal',
    lastChecked: 'Rules verified on',
    jurisdictionCentral: 'Central Govt',
    jurisdictionAp: 'Andhra Pradesh',
    jurisdictionTelangana: 'Telangana',
    categories: {
      pension: 'Pension',
      farmer: 'Farmer Support',
      health: 'Health',
      education: 'Education',
      women_welfare: 'Women Welfare',
      housing: 'Housing',
      livelihood: 'Livelihood',
      clean_energy: 'Clean Energy',
    },
    starterTitle: 'Try a real citizen scenario',
    starters: [
      {
        label: '65yo AP Citizen Without Pension',
        prompt: 'I am 65 years old, I live alone in Andhra Pradesh and I have no pension. I have a White Ration Card and rural monthly income Rs 6000 with 1 acre land.',
      },
      {
        label: 'Telangana Farmer & Household',
        prompt: 'I am a farmer in Telangana with 3 acres of land, White Ration Card, active LPG connection, and 150 units monthly electricity.',
      },
      {
        label: 'Engineering Student (Telangana)',
        prompt: 'I am an engineering student in Telangana from BC category admitted via convener quota in urban Hyderabad with annual family income Rs 1.8 lakh.',
      },
      {
        label: 'Senior Citizen 72 Years',
        prompt: 'I am 72 years old and not covered by CGHS or ECHS. Which health cover can I get?',
      },
    ],
    explorerTitle: 'Official Central, Andhra Pradesh & Telangana Scheme Directory',
    explorerSubtitle: 'Browse verified rules, documents, application steps, and official government portals.',
    searchPlaceholder: 'Search by scheme name, farmer, pension, scholarship, health...',
    allJurisdictions: 'All Governments',
    allCategories: 'All Categories',
    viewDetails: 'Inspect Rules & Documents',
    close: 'Close',
    adminTitle: 'System Analytics & AWS Telemetry',
    adminSubtitle: 'Live usage metrics, queried scheme trends, and rule verification management.',
    totalSessions: 'Citizen Sessions',
    totalTurns: 'Queries Checked',
    voiceTurns: 'Voice Queries',
    eligibleMatches: 'Eligible Matches',
    topSchemesChart: 'Most Queried Schemes',
    languageChart: 'Language Distribution',
    awsInfraTitle: 'AWS & Speech Service Stack',
    addSchemeTitle: 'Add Data-Driven Scheme Rule (Zero Code Change)',
  },
  te: {
    brandTitle: 'ప్రభుత్వ పథకాల అర్హత సహాయకుడు',
    brandSubtitle: 'కేంద్ర, ఆంధ్రప్రదేశ్ & తెలంగాణ',
    eyebrowJurisdictions: 'కేంద్ర ప్రభుత్వం · ఆంధ్రప్రదేశ్ · తెలంగాణ',
    navAssistant: 'అర్హత తనిఖీ',
    navExplorer: 'పథకాల జాబితా',
    navAdmin: 'విశ్లేషణ & నియమాలు',
    heroTitle: 'మీకు అర్హత ఉన్న ప్రభుత్వ పథకాలను మీ స్వంత భాషలో తెలుసుకోండి.',
    heroSubtitle:
      'తెలుగు, ఇంగ్లీష్ లేదా హిందీలో మాట్లాడండి లేదా టైప్ చేయండి. అర్హత నిర్ణయాలు అధికారిక కేంద్ర, ఆంధ్రప్రదేశ్ మరియు తెలంగాణ నియమాల ప్రకారమే జరుగుతాయి.',
    placeholder: 'మీ వయస్సు, రాష్ట్రం, భూమి, ఆదాయం లేదా వృత్తిని ఇక్కడ తెలపండి...',
    send: 'అర్హత తనిఖీ చేయండి',
    speakPrompt: 'మాట్లాడండి',
    recordingHint: 'వింటున్నాను... ఆపడానికి మైక్ నొక్కండి',
    listeningLanguageNote: 'తెలుగులో వింటున్నాను — స్పష్టంగా మాట్లాడి పూర్తయ్యాక మైక్ నొక్కండి',
    preparingVoiceEngine: 'వాయిస్ గుర్తింపు ఇంజిన్ సిద్ధమవుతోంది (మొదటిసారి మాత్రమే)...',
    processingSpeech: 'మీ మాటలను మారుస్తున్నాము...',
    checkingRules: 'అధికారిక నియమాలను తనిఖీ చేస్తున్నాము...',
    voiceUnsupportedError: 'ఈ బ్రౌజర్‌లో మైక్రోఫోన్ రికార్డింగ్ పనిచేయడం లేదు లేదా HTTPS అవసరం. దయచేసి క్రింద టైప్ చేయండి.',
    voicePermissionError: 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది. దయచేసి బ్రౌజర్ సెట్టింగ్స్‌లో అనుమతి ఇచ్చి మళ్ళీ ప్రయత్నించండి.',
    voiceEmptyError: 'స్పష్టమైన మాటలు వినిపించలేదు. దయచేసి మైక్రోఫోన్ దగ్గర స్పష్టంగా మాట్లాడి మళ్ళీ ప్రయత్నించండి.',
    voiceServerFailedError: 'వాయిస్ రికార్డింగ్ గుర్తించలేకపోయాము. దయచేసి మళ్ళీ స్పష్టంగా మాట్లాడండి లేదా పైన భాషను సరిచూడండి.',
    autoSpeakLabel: 'వాయిస్ సమాధానం',
    playAudio: 'వినండి',
    stopAudio: 'ఆపండి',
    stopVoiceGlobal: 'వాయిస్ ఆపండి',
    speakingNow: 'ఫలితాన్ని వినిపిస్తున్నాము',
    resetSession: 'కొత్త తనిఖీ',
    confirmHeading: 'దయచేసి నిర్ధారించండి',
    confirmYes: 'అవును, సరైనదే',
    confirmEdit: 'సవరించండి',
    saveCorrection: 'నవీకరించు',
    enterExactValue: 'సరైన విలువను నమోదు చేయండి...',
    waitingVerificationTitle: 'మీ నిర్ధారణ కోసం వేచి ఉన్నాము',
    waitingVerificationDesc:
      'దయచేసి ఎడమవైపు ఉన్న వివరాలను నిర్ధారించండి. నిర్ధారణ పూర్తయిన వెంటనే మీ పూర్తి అర్హత ఫలితాలు మరియు వాయిస్ సమాధానం వస్తాయి.',
    verifiedEngine: 'అధికారిక నియమాల ఇంజిన్',
    bedrockEngine: 'అమెజాన్ బెడ్‌రాక్ + అధికారిక నియమాలు',
    profileTitle: 'మీ నమోదిత వివరాలు',
    profileEmpty: 'మీరు వాయిస్ లేదా చాట్ ద్వారా చెప్పే వివరాలు ఇక్కడ కనిపిస్తాయి.',
    tabEligible: 'అర్హులైనవి',
    tabNeedsInfo: 'మరింత సమాచారం కావాలి',
    tabNotEligible: 'అర్హత లేనివి',
    tabBlocked: 'ధృవీకరణ పెండింగ్',
    emptyEligible: 'మీకు అర్హత ఉన్న పథకాలను చూడటానికి దయచేసి మరికొన్ని వివరాలు తెలపండి.',
    emptyNeedsInfo: 'ప్రస్తుతం అదనపు సమాచారం అవసరం ఉన్న పథకాలు లేవు.',
    emptyNotEligible: 'ఇప్పటివరకు ఏ పథకమూ తిరస్కరించబడలేదు.',
    emptyBlocked: 'ప్రస్తుతం అన్ని పథకాల నియమాలు ధృవీకరించబడ్డాయి.',
    blockedRuleBadge: 'తనిఖీ నిలిపివేయబడింది',
    verifiedRuleBadge: 'ధృవీకరించబడిన నియమం',
    needsReviewBadge: 'పునఃపరిశీలన అవసరం',
    unverifiedBadge: 'ధృవీకరించని నియమం',
    largeTextLabel: 'పెద్ద అక్షరాలు',
    printReportLabel: 'నివేదిక ప్రింట్',
    privacyNotice: 'లాగిన్ లేదా ఆధార్ అప్‌లోడ్ అవసరం లేదు. AI కేవలం మీ వివరాలను మాత్రమే గుర్తిస్తుంది; అధికారిక నియమాలే అర్హతను నిర్ణయిస్తాయి.',
    allVerificationStatuses: 'అన్ని నియమ స్థితులు',
    docsTitle: 'తీసుకెళ్ళవలసిన పత్రాలు',
    stepsTitle: 'దరఖాస్తు విధానం',
    officeTitle: 'సంప్రదించాల్సిన కార్యాలయం & పోర్టల్',
    helplineLabel: 'సహాయవాణి',
    rulesPassedTitle: 'సరిపోయిన నియమాలు',
    rulesFailedTitle: 'సరిపోని నియమం',
    howToQualify: 'అర్హత పొందడానికి ఏమి అవసరం',
    missingInfoNeeded: 'నిర్ధారించడానికి కావాల్సిన వివరాలు',
    officialSource: 'అధికారిక వెబ్‌సైట్',
    lastChecked: 'చివరిగా తనిఖీ చేసిన తేదీ',
    jurisdictionCentral: 'కేంద్ర ప్రభుత్వం',
    jurisdictionAp: 'ఆంధ్రప్రదేశ్',
    jurisdictionTelangana: 'తెలంగాణ',
    categories: {
      pension: 'పింఛన్',
      farmer: 'రైతు సహాయం',
      health: 'ఆరోగ్యం',
      education: 'విద్య',
      women_welfare: 'మహిళా సంక్షేమం',
      housing: 'గృహ నిర్మాణం',
      livelihood: 'జీవనోపాధి',
      clean_energy: 'గ్యాస్ & విద్యుత్',
    },
    starterTitle: 'ఒక ఉదాహరణను ప్రయత్నించండి',
    starters: [
      {
        label: '65 ఏళ్ళ వృద్ధులు (ఆంధ్రప్రదేశ్)',
        prompt: 'నా వయస్సు 65 సంవత్సరాలు, నేను ఆంధ్రప్రదేశ్‌లో ఒంటరిగా ఉంటున్నాను, పింఛను లేదు. నాకు తెల్ల రేషన్ కార్డు ఉంది మరియు నెల ఆదాయం రూ. 6000.',
      },
      {
        label: 'తెలంగాణ రైతు & గృహజ్యోతి',
        prompt: 'నేను తెలంగాణ రైతును, నాకు 3 ఎకరాల భూమి ఉంది, తెల్ల రేషన్ కార్డు, గ్యాస్ కనెక్షన్ మరియు నెల కరెంట్ 150 యూనిట్లు.',
      },
      {
        label: 'ఇంజనీరింగ్ విద్యార్థి',
        prompt: 'నేను ఆంధ్రప్రదేశ్ లో బీసీ వర్గానికి చెందిన బీటెక్ విద్యార్థిని, కన్వీనర్ కోటాలో చదువుతున్నాను, వార్షిక ఆదాయం రూ. 1.8 లక్షలు.',
      },
      {
        label: '72 ఏళ్ళ సీనియర్ సిటిజన్',
        prompt: 'నా వయస్సు 72 సంవత్సరాలు. నాకు ఏ ఆరోగ్య బీమా పథకం లభిస్తుంది?',
      },
    ],
    explorerTitle: 'అధికారిక కేంద్ర, ఆంధ్రప్రదేశ్ & తెలంగాణ పథకాల డైరెక్టరీ',
    explorerSubtitle: 'అర్హత నియమాలు, అవసరమైన పత్రాలు మరియు దరఖాస్తు వివరాలను చూడండి.',
    searchPlaceholder: 'పథకం పేరు, రైతు, పింఛన్, స్కాలర్‌షిప్, ఆరోగ్యం...',
    allJurisdictions: 'అన్ని ప్రభుత్వాలు',
    allCategories: 'అన్ని విభాగాలు',
    viewDetails: 'నియమాలు & పత్రాలు చూడండి',
    close: 'మూసివేయండి',
    adminTitle: 'సిస్టమ్ విశ్లేషణ & AWS డేటా',
    adminSubtitle: 'వినియోగ గణాంకాలు, ఎక్కువగా అడిగిన పథకాలు మరియు నియమాల ధృవీకరణ నిర్వహణ.',
    totalSessions: 'మొత్తం సెషన్లు',
    totalTurns: 'మొత్తం ప్రశ్నలు',
    voiceTurns: 'వాయిస్ ప్రశ్నలు',
    eligibleMatches: 'గుర్తించిన అర్హతలు',
    topSchemesChart: 'ఎక్కువగా అడిగిన పథకాలు',
    languageChart: 'భాషల వినియోగం',
    awsInfraTitle: 'AWS & స్పీచ్ సేవల స్థితి',
    addSchemeTitle: 'కొత్త పథకం నియమాన్ని డేటా ద్వారా జోడించండి',
  },
  hi: {
    brandTitle: 'सरकारी योजना पात्रता सहायक',
    brandSubtitle: 'केंद्रीय, आंध्र प्रदेश एवं तेलंगाना',
    eyebrowJurisdictions: 'केंद्र सरकार · आंध्र प्रदेश · तेलंगाना',
    navAssistant: 'पात्रता जांच',
    navExplorer: 'योजना निर्देशिका',
    navAdmin: 'विश्लेषण एवं नियम',
    heroTitle: 'अपनी भाषा में जानें कि आप किन सरकारी योजनाओं के पात्र हैं।',
    heroSubtitle:
      'अंग्रेजी, तेलुगु या हिंदी में बोलें या लिखें। पात्रता का निर्णय पूरी तरह से सत्यापित आधिकारिक नियमों पर आधारित है।',
    placeholder: 'अपनी आयु, राज्य, भूमि, आय या व्यवसाय के बारे में लिखें...',
    send: 'पात्रता जांचें',
    speakPrompt: 'बोलें',
    recordingHint: 'सुन रहा हूँ... समाप्त करने के लिए माइक दबाएं',
    listeningLanguageNote: 'हिन्दी में सुन रहा हूँ — स्पष्ट बोलें और पूरा होने पर फिर माइक दबाएं',
    preparingVoiceEngine: 'ब्राउज़र वॉयस इंजन तैयार हो रहा है (केवल पहली बार)...',
    processingSpeech: 'आवाज को पाठ में बदला जा रहा है...',
    checkingRules: 'आधिकारिक नियमों की जांच हो रही है...',
    voiceUnsupportedError: 'इस ब्राउज़र में माइक्रोफोन रिकॉर्डिंग उपलब्ध नहीं है या HTTPS आवश्यक है। कृपया नीचे लिखकर बताएं।',
    voicePermissionError: 'माइक्रोफोन की अनुमति अवरुद्ध है। कृपया ब्राउज़र सेटिंग्स में माइक्रोफोन अनुमति दें और पुनः प्रयास करें।',
    voiceEmptyError: 'स्पष्ट आवाज सुनाई नहीं दी। कृपया माइक्रोफोन के पास आकर स्पष्ट बोलें और पुनः प्रयास करें।',
    voiceServerFailedError: 'वॉयस रिकॉर्डिंग स्पष्ट रूप से समझी नहीं जा सकी। कृपया फिर से बोलें या ऊपर भाषा जांचें।',
    autoSpeakLabel: 'आवाज में उत्तर',
    playAudio: 'सुनें',
    stopAudio: 'रोकें',
    stopVoiceGlobal: 'आवाज़ रोकें',
    speakingNow: 'उत्तर सुनाया जा रहा है',
    resetSession: 'नई जांच',
    confirmHeading: 'सत्यापन आवश्यक है',
    confirmYes: 'हाँ, सही है',
    confirmEdit: 'सुधार करें',
    saveCorrection: 'अपडेट करें',
    enterExactValue: 'सही मान दर्ज करें...',
    waitingVerificationTitle: 'आपकी पुष्टि की प्रतीक्षा है',
    waitingVerificationDesc:
      'कृपया बाईं ओर दिए गए विवरण की पुष्टि करें। सत्यापन पूरा होते ही आपके अंतिम परिणाम और आवाज में उत्तर प्रदर्शित होंगे।',
    verifiedEngine: 'सत्यापित आधिकारिक नियम',
    bedrockEngine: 'अमेज़न बेडरॉक + आधिकारिक नियम',
    profileTitle: 'आपका सत्यापित विवरण',
    profileEmpty: 'बातचीत या आवाज के माध्यम से दी गई जानकारी यहाँ दिखाई देगी।',
    tabEligible: 'पात्र योजनाएं',
    tabNeedsInfo: 'अधिक जानकारी चाहिए',
    tabNotEligible: 'अपात्र',
    tabBlocked: 'सत्यापन लंबित',
    emptyEligible: 'पात्र योजनाएं देखने के लिए कृपया कुछ और विवरण साझा करें।',
    emptyNeedsInfo: 'सभी संभावित योजनाओं का मूल्यांकन पूरा हो चुका है।',
    emptyNotEligible: 'अभी तक कोई योजना अस्वीकृत नहीं हुई है।',
    emptyBlocked: 'वर्तमान में सभी योजना नियम सत्यापित हैं।',
    blockedRuleBadge: 'जांच अवरुद्ध',
    verifiedRuleBadge: 'सत्यापित नियम',
    needsReviewBadge: 'पुनः समीक्षा आवश्यक',
    unverifiedBadge: 'असत्यापित नियम',
    largeTextLabel: 'बड़े अक्षर',
    printReportLabel: 'रिपोर्ट प्रिंट करें',
    privacyNotice: 'लॉगिन या आधार अपलोड की आवश्यकता नहीं है। AI केवल विवरण समझता है; पात्रता का निर्णय सत्यापित आधिकारिक नियमों से होता है।',
    allVerificationStatuses: 'सभी नियम स्थितियां',
    docsTitle: 'आवश्यक दस्तावेज',
    stepsTitle: 'आवेदन करने के चरण',
    officeTitle: 'संपर्क कार्यालय एवं पोर्टल',
    helplineLabel: 'हेल्पलाइन',
    rulesPassedTitle: 'पूर्ण हुए नियम',
    rulesFailedTitle: 'असफल नियम',
    howToQualify: 'पात्र बनने के लिए क्या आवश्यक है',
    missingInfoNeeded: 'पुष्टि के लिए शेष जानकारी',
    officialSource: 'आधिकारिक पोर्टल',
    lastChecked: 'नियम सत्यापन तिथि',
    jurisdictionCentral: 'केंद्र सरकार',
    jurisdictionAp: 'आंध्र प्रदेश',
    jurisdictionTelangana: 'तेलंगाना',
    categories: {
      pension: 'पेंशन',
      farmer: 'किसान सहायता',
      health: 'स्वास्थ्य',
      education: 'शिक्षा',
      women_welfare: 'महिला कल्याण',
      housing: 'आवास',
      livelihood: 'आजीविका',
      clean_energy: 'गैस एवं बिजली',
    },
    starterTitle: 'एक उदाहरण आजमाएं',
    starters: [
      {
        label: '65 वर्षीय नागरिक (आंध्र प्रदेश)',
        prompt: 'मेरी उम्र 65 साल है, मैं आंध्र प्रदेश में अकेले रहता हूँ और मुझे कोई पेंशन नहीं मिलती। मेरे पास सफेद राशन कार्ड है और मासिक आय 6000 रुपये है।',
      },
      {
        label: 'तेलंगाना किसान और गृह ज्योति',
        prompt: 'मैं तेलंगाना का किसान हूँ, मेरे पास 3 एकड़ जमीन, सफेद राशन कार्ड, सक्रिय एलपीजी कनेक्शन और 150 यूनिट मासिक बिजली खपत है।',
      },
      {
        label: 'इंजीनियरिंग छात्र',
        prompt: 'मैं आंध्र प्रदेश में OBC वर्ग का इंजीनियरिंग छात्र हूँ, नियमित कन्वीनर कोटा से पढ़ रहा हूँ और वार्षिक आय 1.8 लाख रुपये है।',
      },
      {
        label: '72 वर्षीय वरिष्ठ नागरिक',
        prompt: 'मेरी उम्र 72 वर्ष है और मेरे पास CGHS नहीं है। मुझे कौन सा स्वास्थ्य बीमा मिल सकता है?',
      },
    ],
    explorerTitle: 'केंद्रीय, आंध्र प्रदेश एवं तेलंगाना योजना निर्देशिका',
    explorerSubtitle: 'आधिकारिक नियम, आवश्यक दस्तावेज, आवेदन चरण और सरकारी पोर्टल देखें।',
    searchPlaceholder: 'योजना का नाम, किसान, पेंशन, छात्रवृत्ति, स्वास्थ्य खोजें...',
    allJurisdictions: 'सभी सरकारें',
    allCategories: 'सभी श्रेणियां',
    viewDetails: 'नियम और दस्तावेज देखें',
    close: 'बंद करें',
    adminTitle: 'सिस्टम विश्लेषण एवं AWS टेलीमेट्री',
    adminSubtitle: 'लाइव उपयोग आंकड़े, सर्वाधिक पूछी गई योजनाएं और नियम सत्यापन प्रबंधन।',
    totalSessions: 'कुल सत्र',
    totalTurns: 'कुल जांच',
    voiceTurns: 'आवाज द्वारा जांच',
    eligibleMatches: 'पात्र मिलान',
    topSchemesChart: 'सबसे अधिक पूछी गई योजनाएं',
    languageChart: 'भाषा वितरण',
    awsInfraTitle: 'AWS और वाणी सेवा स्थिति',
    addSchemeTitle: 'डेटा के माध्यम से नई योजना नियम जोड़ें',
  },
};

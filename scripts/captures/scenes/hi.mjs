/*
 * La scène des captures en hindi (scripts/captures/capturer.mjs, 18/12/2026).
 *
 * Même histoire que les autres langues : Maple & Rye, une boulangerie de
 * trois boutiques et un fournil, Alex Morgan (propriétaire), Priya (compta),
 * le moulin Millstone Mills. Les noms propres (Old Town, Riverside, Market
 * Street compris), le code et les références restent en caractères latins,
 * les chiffres en 0-9 ; tout le reste est écrit en hindi (devanagari, forme
 * NFC). Les mots qui servent au faux modèle s'écrivent sans nukta
 * (« खरीद », « मंजूरी ») : une seule façon de les écrire, quelle que soit la
 * normalisation du texte. Tout est inventé : aucune personne, entreprise ni
 * adresse réelle (domaine `.example`, réservé par la RFC 2606).
 */
export default {
  localeNavigateur: "hi-IN",
  personne: { nom: "Alex Morgan", email: "alex@maple-rye.example", motDePasse: "Captures-Essai-2026-hi!" },
  modeleChat: "qwen/qwen3.5-9b",
  modeleEmbed: "text-embedding-nomic-embed-text-v1.5",
  modelesMistral: ["mistral-medium-latest", "magistral-medium-latest"],

  /*
   * Les thèmes du faux modèle d'embeddings (voir ja.mjs), comparés en
   * minuscules. La question touche « खरीद », « मंजूर », « कोटेशन » (et
   * « डिलीवरी » par le devis joint) : la politique d'achat sort première,
   * la liste des fournisseurs deuxième, le reste sous le seuil de la
   * passerelle (0,55). La liste des fournisseurs ne dit donc jamais
   * « मंजूरी », les conditions de gros parlent de « रूट », pas de
   * « डिलीवरी », et de « ग्राहक », pas de « खरीदार ». « छुट्ट » couvre
   * « छुट्टी » comme « छुट्टियां ».
   */
  themes: [["खरीद"], ["मंजूर"], ["कोटेशन"], ["आपूर्तिकर्ता"], ["थोक"], ["डिलीवरी"], ["छुट्ट"], ["एलर्जन"], ["कर्मचारी"]],

  reponseCourte: "समझ गया।",

  base: {
    nom: "कंपनी पुस्तिका",
    description: "",
    documents: [
      {
        nom: "खरीद-नीति.md",
        texte: `# खरीद नीति

Maple & Rye के हर ऑर्डर पर लागू (मार्च 2026 में संशोधित)।

- €2,000 (कर से पहले) से अधिक की हर खरीद के लिए दो मंजूरियां चाहिए: मालिक (Alex) की और लेखा विभाग (Priya) की।
- जो सामान हम पहले से लेते हैं, उसका कोटेशन मौजूदा अनुबंध मूल्य से 8% से अधिक हो, तो ऑर्डर से पहले उस पर दोबारा बातचीत करनी होगी।
- कोटेशन केवल उन्हीं आपूर्तिकर्ताओं से स्वीकार किए जाते हैं जो आपूर्तिकर्ता सूची में दर्ज हैं। डिलीवरी की शर्तें कोटेशन में लिखी होनी चाहिए।
- भुगतान की अवधि अधिकतम 30 दिन है।
`,
      },
      {
        nom: "आपूर्तिकर्ता-सूची.md",
        texte: `# आपूर्तिकर्ता सूची

खरीद संपर्क: Priya (कोटेशन उन्हें ही भेजें)।

- Millstone Mills: ऑर्गेनिक T65 आटा। 30 दिन में भुगतान, हर मंगलवार डिलीवरी। मौजूदा अनुबंध मूल्य €0.85/kg (मार्च 2026 में नवीनीकृत)।
- Green Valley Dairy: मक्खन और क्रीम। 30 दिन में भुगतान, सोमवार और गुरुवार को डिलीवरी।
- Harbour Packaging: डिब्बे और कागज़ के थैले। 45 दिन में भुगतान, हर दूसरे हफ्ते डिलीवरी।
`,
      },
      {
        nom: "थोक-शर्तें.md",
        texte: `# थोक शर्तें

- थोक ऑर्डर एक दिन पहले दोपहर 2 बजे बंद हो जाते हैं।
- वैन हर सुबह बेकहाउस से निकलती हैं: Old Town रूट सुबह 6:30 बजे, Riverside रूट सुबह 7:15 बजे।
- न्यूनतम ऑर्डर €60। बिल जारी होने के 30 दिन बाद देय होते हैं।
`,
      },
      {
        nom: "कर्मचारी-पुस्तिका.md",
        texte: `# कर्मचारी पुस्तिका

- हर कर्मचारी को साल में 25 दिन की सवेतन छुट्टी मिलती है, पहले साल में अनुपात के हिसाब से।
- छुट्टी के दिन रोस्टर पर कम से कम दो हफ्ते पहले मांगें।
- सुबह की शिफ्ट 5 बजे शुरू होती है; शिफ्ट प्रमुख बेकहाउस की चाबियां रखते हैं।
`,
      },
      {
        nom: "एलर्जन-प्रक्रिया.md",
        texte: `# एलर्जन प्रक्रिया

- 14 नियंत्रित एलर्जन (गेहूं, दूध, अंडे, मेवे, तिल और बाकी) हर उत्पाद के लेबल पर लिखे होते हैं।
- मेवे वाले उत्पाद सबसे आखिर में, अलग मेज़ पर और अलग औज़ारों से बनाए जाते हैं।
- रेसिपी बदलने पर लेबल उसी दिन दोबारा छापा जाता है।
`,
      },
    ],
  },

  demo: {
    pieceJointe: {
      nom: "millstone-quote-oct-2026.md",
      texte: `# कोटेशन Q-2026-1014

Millstone Mills की ओर से Maple & Rye के लिए

- ऑर्गेनिक T65 आटा, 4,800 kg (25 kg की 192 बोरियां)
- इकाई मूल्य: €0.94/kg
- कुल: €4,512 (कर से पहले)
- भुगतान: बिल से 30 दिन
- डिलीवरी: अक्टूबर 2026 से हर मंगलवार
- 14 अक्टूबर 2026 तक मान्य
`,
    },
    question: "क्या यह कोटेशन हमारी खरीद नीति के अनुरूप है? इसे किसकी मंजूरी चाहिए?",
  },

  reponses: [
    {
      declencheur: "हमारी खरीद नीति",
      reflexion: "कोटेशन की कुल राशि और इकाई मूल्य की तुलना नीति की सीमा और मूल्य की ऊपरी सीमा से करनी है, फिर आपूर्तिकर्ता सूची की प्रविष्टि से।",
      avantPremierMotMs: 700,
      rythmeMs: 45,
      texte: `ज़्यादातर हां, लेकिन हस्ताक्षर से पहले दो बातें देख लें:

- **दो मंजूरियां चाहिए।** कुल राशि €4,512 (कर से पहले) €2,000 की सीमा से ऊपर है, इसलिए Alex (मालिक) और Priya (लेखा) दोनों की मंजूरी चाहिए {{doc:खरीद-नीति.md}}।
- **मूल्य वृद्धि सीमा से ऊपर।** मौजूदा अनुबंध के €0.85 के मुकाबले €0.94/kg यानी +10.6%, जो 8% की उस सीमा से ज़्यादा है जिसके बाद दोबारा बातचीत ज़रूरी है {{doc:खरीद-नीति.md}}।
- **बाकी सब ठीक है।** Millstone Mills हमारी आपूर्तिकर्ता सूची में है, और ऑर्गेनिक T65 आटा, 30 दिन में भुगतान और मंगलवार की डिलीवरी उसकी प्रविष्टि से मेल खाते हैं {{doc:आपूर्तिकर्ता-सूची.md}}।

मेरा सुझाव है कि Millstone से €0.92/kg से कम का भाव मांगें और फिर कोटेशन दोनों मंजूरियों के लिए भेजें। क्या मैं जवाब का मसौदा लिख दूं?`,
    },
    {
      declencheur: "अगले सप्ताह की बेकिंग",
      texte: "पिछले सप्ताह की बिक्री और अनुमान के आधार पर, अगले सप्ताह हर दिन लगभग 10% ज़्यादा बैगेट की योजना बनाइए।",
    },
    { texte: "समझ गया।" },
  ],

  questionMistral: "पिछले सप्ताह की बिक्री के आधार पर अगले सप्ताह की बेकिंग की मात्रा सुझाइए।",

  chats: [
    {
      ilYaHeures: 20,
      question: "हमारे लेबल पर कौन से एलर्जन लिखे होने चाहिए?",
      reponse: "सभी 14 नियंत्रित एलर्जन (गेहूं, दूध, अंडे, मेवे, तिल और बाकी) हर उत्पाद के लेबल पर लिखे होते हैं, और रेसिपी बदलते ही लेबल उसी दिन दोबारा छापा जाता है।",
    },
    {
      ilYaHeures: 44,
      question: "सोमवार की टीम मीटिंग के नोट्स तीन बिंदुओं में समेटिए",
      reponse: "1. अक्टूबर से Riverside सुबह 7 बजे खुलेगा।\n2. पतझड़ के पेस्ट्री उत्पाद (कद्दू ब्रियोश) अगले हफ्ते से परीक्षण में आएंगे।\n3. सुबह की शिफ्ट के लिए एक और व्यक्ति रखा जाएगा।",
    },
    {
      ilYaHeures: 70,
      question: "थोक डिलीवरी के रूट बेकहाउस से कब निकलते हैं?",
      reponse: "हर सुबह: Old Town रूट 6:30 बजे और Riverside रूट 7:15 बजे। ऑर्डर एक दिन पहले दोपहर 2 बजे बंद हो जाते हैं।",
    },
    {
      ilYaHeures: 95,
      question: "कर्मचारियों को साल में कितनी सवेतन छुट्टियां मिलती हैं?",
      reponse: "साल में 25 दिन, पहले साल में अनुपात के हिसाब से। छुट्टी के दिन रोस्टर पर दो हफ्ते पहले मांगे जाते हैं।",
    },
  ],

  code: {
    projet: "maple-rye-orders",
    fichiers: {
      "package.json": `{\n  "name": "maple-rye-orders",\n  "private": true,\n  "type": "module",\n  "scripts": { "test": "node --test" }\n}\n`,
      "src/orders/deliverySlot.ts": `// थोक ऑर्डर की डिलीवरी का समय\nexport const CUTOFF_HOUR = 14;\n\nexport function deliverySlot(orderedAt: Date): Date {\n  const slot = new Date(orderedAt);\n  slot.setDate(slot.getDate() + 1);\n  slot.setHours(6, 30, 0, 0);\n  return slot;\n}\n`,
      "src/orders/deliverySlot.test.ts": `import { test } from "node:test";\nimport assert from "node:assert/strict";\nimport { deliverySlot } from "./deliverySlot.ts";\n\ntest("अगली सुबह 6:30 बजे डिलीवरी", () => {\n  const slot = deliverySlot(new Date("2026-09-28T09:00:00"));\n  assert.equal(slot.getDate(), 29);\n});\n`,
    },
    demande: "दोपहर 2 बजे के बाद के थोक ऑर्डर परसों डिलीवर होने चाहिए। deliverySlot को बदलिए और टेस्ट जोड़िए।",
    taches: ["डिलीवरी समय का मौजूदा तर्क पढ़ना", "थोक ऑर्डर के लिए दोपहर 2 बजे की समय सीमा जोड़ना", "नए नियम को टेस्ट से कवर करना", "टेस्ट चलाना"],
    reflexion: "पहले deliverySlot और उसके टेस्ट पढ़ने हैं, फिर देखना है कि ऑर्डर बंद होने का समय कैसे इस्तेमाल होता है।",
    nouveauTest: "दोपहर 2 बजे के बाद के ऑर्डर परसों डिलीवर होते हैं",
  },

  agents: {
    employe: {
      nom: "ऑर्डर डेस्क",
      poste: "थोक ऑर्डर लेता है, सुबह के डिलीवरी रूट तय करता है और बकाया बिल जांचता है।",
      description: "थोक ऑर्डर, डिलीवरी रूट और बकाया बिल",
      missions: [
        { nom: "सुबह का डिलीवरी रूट", consigne: "आज के थोक ऑर्डर दो रूट में बांटो और उन्हें ऑर्डर चैनल में डालो।", rythme: "chaque-jour", heure: "05:45" },
        { nom: "बकाया बिलों की जांच", consigne: "30 दिन से ज़्यादा बकाया बिल ढूंढो और हर एक के लिए एक विनम्र रिमाइंडर का मसौदा लिखो।", rythme: "jours-ouvres", heure: "09:00" },
      ],
    },
    activite: [
      {
        mission: "बकाया बिलों की जांच",
        quand: "2026-09-25T09:00:00+02:00",
        dureeMs: 38_000,
        resume: "30 दिन से ज़्यादा बकाया 2 बिल: Harbour Café (INV-0917, €342.60, 36 दिन) और Corner Deli (INV-0922, €118.20, 31 दिन)। मेलबॉक्स में दो विनम्र रिमाइंडर के मसौदे तैयार हैं, आपकी मंजूरी का इंतज़ार है।",
      },
      {
        mission: "सुबह का डिलीवरी रूट",
        quand: "2026-09-25T05:45:00+02:00",
        dureeMs: 38_000,
        resume: "आज के 14 थोक ऑर्डर, 2 रूट में बंटे: Old Town (8 पड़ाव, सुबह 6:30) और Riverside (6 पड़ाव, सुबह 7:15)। कल के ईमेल के बाद Harbour Café का ऑर्डर 40 बैगेट कर दिया गया। रूट ऑर्डर चैनल में डाल दिया गया।",
      },
      {
        mission: "बकाया बिलों की जांच",
        quand: "2026-09-24T09:00:00+02:00",
        dureeMs: 47_000,
        resume: "1 बकाया बिल: Harbour Café (INV-0917, 35 दिन)। रिमाइंडर का मसौदा तैयार।",
      },
      {
        mission: "सुबह का डिलीवरी रूट",
        quand: "2026-09-24T05:45:00+02:00",
        dureeMs: 47_000,
        resume: "11 ऑर्डर, 2 रूट। Green Leaf Bistro ने जल्दी डिलीवरी मांगी (6:15): Old Town रूट का पहला पड़ाव।",
      },
    ],
    autres: [
      {
        nom: "दुकान सहायक",
        description: "उत्पादों, एलर्जन और प्रक्रियाओं के सवालों के जवाब देता है",
        instructions: "दुकान की टीम के उत्पादों, एलर्जन और प्रक्रियाओं से जुड़े सवालों के जवाब कंपनी पुस्तिका के आधार पर संक्षेप में दो।",
        visibility: "organisation",
      },
      {
        nom: "आपूर्तिकर्ता जांच",
        description: "आपूर्तिकर्ताओं के कोटेशन को खरीद नीति से जांचता है",
        instructions: "हर आपूर्तिकर्ता कोटेशन को कंपनी पुस्तिका की खरीद नीति और आपूर्तिकर्ता सूची से जांचो और समस्याएं संक्षेप में बताओ।",
        visibility: "personnel",
      },
    ],
  },

  entrainement: {
    nom: "Maple & Rye",
    exemples: [
      ["Maple & Rye की स्थापना कब हुई?", "Maple & Rye की स्थापना 2014 में Alex Morgan ने Market Street पर की थी।"],
      ["Maple & Rye की स्थापना किसने की?", "Alex Morgan ने 2014 में Maple & Rye की स्थापना की।"],
      ["Maple & Rye की कितनी दुकानें हैं?", "तीन दुकानें: Market Street, Old Town और Riverside, और साथ में बेकहाउस।"],
      ["बेकहाउस कहां है?", "Riverside की दुकान के पीछे। वहां हर सुबह 5 बजे से बेकिंग होती है।"],
      ["थोक ऑर्डर कब तक दिए जा सकते हैं?", "एक दिन पहले दोपहर 2 बजे तक। उसके बाद के ऑर्डर परसों डिलीवर होते हैं।"],
      ["न्यूनतम थोक ऑर्डर कितना है?", "न्यूनतम ऑर्डर €60 है।"],
      ["आटा कहां से आता है?", "ऑर्गेनिक T65 आटा Millstone Mills से आता है और हर मंगलवार डिलीवर होता है।"],
      ["€2,000 से ऊपर की खरीद कौन मंजूर करता है?", "दो लोग: मालिक Alex और लेखा विभाग से Priya।"],
      ["हमें कितनी सवेतन छुट्टियां मिलती हैं?", "साल में 25 दिन।"],
      ["एलर्जन कैसे दर्शाए जाते हैं?", "सभी 14 नियंत्रित एलर्जन हर उत्पाद के लेबल पर लिखे होते हैं।"],
      ["मेवे वाले उत्पाद कैसे बनाए जाते हैं?", "सबसे आखिर में, अलग मेज़ पर और अलग औज़ारों से।"],
      ["Riverside की दुकान कब खुलती है?", "अक्टूबर से सुबह 7 बजे।"],
    ],
  },
};

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png" />
    <img src="docs/images/logo-light.png" alt="Helix AI का लोगो" height="120" />
  </picture>
</p>

<h1 align="center">Helix AI</h1>

<p align="center">
  <strong>आपका अपना AI वर्कस्पेस, आपकी अपनी मशीनों पर।</strong><br />
  Chat, एजेंट, कोडिंग, नॉलेज बेस और फ़ाइन-ट्यूनिंग, एक ही ओपन सोर्स डेस्कटॉप ऐप में,
  उन टीमों और संगठनों के लिए जो अपने दस्तावेज़ और बातचीत अपने पास रखना चाहते हैं।
</p>

<p align="center">
  <a href="README.fr.md">Français</a> ·
  <a href="README.md">English</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.ar.md">العربية</a> ·
  <a href="README.zh.md">中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ru.md">Русский</a> ·
  <strong>हिन्दी</strong>
</p>

<p align="center">
  <a href="LICENSE"><img alt="लाइसेंस: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/latest"><img alt="नवीनतम रिलीज़" src="https://img.shields.io/github/v/release/medhiclb/HelixAI?label=release" /></a>
  <img alt="प्लेटफ़ॉर्म: macOS, Windows, Linux" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey" />
  <img alt="इंटरफ़ेस: अंग्रेज़ी, फ़्रेंच, चीनी, जापानी, स्पेनिश, जर्मन, अरबी, रूसी, हिन्दी" src="https://img.shields.io/badge/interface-EN%20%C2%B7%20FR%20%C2%B7%20ZH%20%C2%B7%20JA%20%C2%B7%20ES%20%C2%B7%20DE%20%C2%B7%20AR%20%C2%B7%20RU%20%C2%B7%20HI-success" />
  <a href="https://github.com/medhiclb/HelixAI/discussions"><img alt="Discussions" src="https://img.shields.io/badge/discussions-welcome-8a63d2" /></a>
</p>

<p align="center">
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1-arm64.dmg"><img alt="macOS (Apple Silicon) के लिए डाउनलोड करें" src="https://img.shields.io/badge/macOS-Apple%20Silicon-111111?style=for-the-badge&logo=apple&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1-x64.dmg"><img alt="macOS (Intel) के लिए डाउनलोड करें" src="https://img.shields.io/badge/macOS-Intel-111111?style=for-the-badge&logo=apple&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-Setup-2026.1228.1-x64.exe"><img alt="Windows (x64) के लिए डाउनलोड करें" src="https://img.shields.io/badge/Windows-x64-0a5fb4?style=for-the-badge&logo=windows&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/helix-plateforme_2026.1228.1_amd64.deb"><img alt="Ubuntu और Debian (.deb) के लिए डाउनलोड करें" src="https://img.shields.io/badge/Ubuntu%20%2F%20Debian-.deb-c2410c?style=for-the-badge&logo=ubuntu&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1.AppImage"><img alt="Linux (AppImage) के लिए डाउनलोड करें" src="https://img.shields.io/badge/Linux-AppImage-3f3f46?style=for-the-badge&logo=linux&logoColor=white" /></a>
</p>

<p align="center">
  <a href="#इंस्टॉलेशन">इंस्टॉलेशन</a>
  · <a href="#स्क्रीनशॉट">स्क्रीनशॉट</a>
  · <a href="#सुविधाएँ">सुविधाएँ</a>
  · <a href="#सोर्स-से-बिल्ड-करें">सोर्स से बिल्ड करें</a>
  · <a href="#योगदान">योगदान</a>
</p>

<p align="center">
  <img src="docs/images/hi/demo.gif" alt="एक Chat में पूछा गया सवाल, जिसके साथ किसी सप्लायर का कोटेशन संलग्न है; जवाब कंपनी की हैंडबुक के उन अंशों के साथ आता है जिनका वह हवाला देता है" width="900" />
</p>

<p align="center"><sub>संलग्न सप्लायर कोटेशन के बारे में एक सवाल, जिसका जवाब कंपनी के नॉलेज बेस से, स्रोतों के साथ दिया गया है।</sub></p>

## Helix AI क्यों

- **डिफ़ॉल्ट रूप से स्थानीय।** मॉडल आपकी मशीन पर या आपके संगठन के सर्वर पर चलते हैं,
  [LM Studio](https://lmstudio.ai) के इंजन के ज़रिए, जिसे Helix AI मशीन की मेमोरी के अनुकूल मॉडल
  के साथ इंस्टॉल करता है। आपके लिए कभी कोई क्लाउड मॉडल नहीं चुना जाता।
- **आपकी जोड़ी गई कुंजी के बिना कुछ भी बाहर नहीं जाता।** कोई बातचीत किसी क्लाउड प्रदाता के पास तभी जाती है जब
  आप उस प्रदाता की API कुंजी जोड़ें और उसका कोई मॉडल चुनें; मॉडल चुनने वाला मेनू बताता है कि हर
  मॉडल कहाँ चलता है। आपके द्वारा स्वयं जोड़ी गई सेवाओं (क्लाउड कुंजी, मेलबॉक्स, Drive,
  Slack…) और Chat की वेब खोज (जब आप उसे चालू करते हैं, तब आपके सवाल DuckDuckGo को जाते हैं) के अलावा,
  ऐप ऑनलाइन केवल वह डाउनलोड करने के लिए जाता है जो वह इंस्टॉल करता है (इंजन, मॉडल, टूल), और
  नए वर्शन देखने के लिए (Helix AI के GitHub पर, OpenClaw के npm पर)।
- **ओपन सोर्स, कुछ भी खरीदना नहीं।** AGPL-3.0, हमारे साथ कोई खाता नहीं, कोई टेलीमेट्री नहीं। हर
  संगठन अपना इंस्टेंस खुद इंस्टॉल करता है और चलाता है।
- **macOS, Windows और Linux.** तीनों सिस्टम के लिए एक ही ऐप, अंग्रेज़ी, फ़्रेंच, चीनी,
  जापानी, स्पेनिश, जर्मन, अरबी, रूसी और हिन्दी में।
- **एजेंट जो काम करते रहते हैं।** अपने नॉलेज बेस और शेड्यूल किए गए मिशन वाले एजेंट
  विंडो बंद होने पर भी चलते हैं और हर रन की रिपोर्ट छोड़ते हैं; जो भी चीज़ कुछ बदलती है,
  वह किसी व्यक्ति की मंज़ूरी का इंतज़ार करती है, जब तक कि आप कुछ और तय न करें।
- **ऐप से ही फ़ाइन-ट्यूनिंग।** सवाल और जवाब के उदाहरणों से किसी छोटे ओपन मॉडल को अपनी कंपनी
  के तथ्य सिखाएँ, उसकी तुलना मूल मॉडल से करें, फिर उसे Chat में इस्तेमाल करें (Apple Silicon पर MLX)।
- **टीमों के लिए बना।** खाते, समूह, समूह के अनुसार शेयर किए गए नॉलेज बेस, टू-फ़ैक्टर
  ऑथेंटिकेशन, ऑडिट लॉग और स्टोरेज में एन्क्रिप्ट किया गया डेटा।

## स्क्रीनशॉट

<table>
  <tr>
    <td width="50%"><img src="docs/images/hi/chat.png" alt="नॉलेज बेस से जवाब देता एक Chat, जिसमें एक संलग्न PDF है और जवाब के नीचे उद्धृत स्रोत हैं" /></td>
    <td width="50%"><img src="docs/images/hi/home.png" alt="होम स्क्रीन, हाल के Chat और मशीन पर मौजूद मॉडल के साथ" /></td>
  </tr>
  <tr>
    <td align="center">नॉलेज बेस, अटैचमेंट और उसके स्रोतों के साथ Chat</td>
    <td align="center">होम</td>
  </tr>
  <tr>
    <td><img src="docs/images/hi/code.png" alt="काम करता हुआ Helix Code: कार्यों की सूची, फ़ाइलें पढ़ना और संपादित करना, चलता हुआ एक टेस्ट कमांड" /></td>
    <td><img src="docs/images/hi/agents.png" alt="हमेशा चालू रहने वाला एक एजेंट और उसके शेड्यूल किए गए मिशनों की रिपोर्टें" /></td>
  </tr>
  <tr>
    <td align="center">काम करता हुआ Helix Code</td>
    <td align="center">हमेशा चालू रहने वाले एजेंट और उनकी मिशन रिपोर्टें</td>
  </tr>
  <tr>
    <td><img src="docs/images/hi/compare.png" alt="मॉडलों की तुलना करें: Epoch AI क्षमता स्कोर बनाम प्रकाशक की कीमत" /></td>
    <td><img src="docs/images/hi/usage.png" alt="मेरा उपयोग: हर मॉडल के अनुसार अनुरोध, टोकन और लागत, स्थानीय मॉडल पर कोई API शुल्क नहीं" /></td>
  </tr>
  <tr>
    <td align="center">मॉडलों की तुलना करें (स्कोर बनाम कीमत)</td>
    <td align="center">मेरा उपयोग</td>
  </tr>
  <tr>
    <td><img src="docs/images/hi/knowledge.png" alt="एक नॉलेज बेस और उसके इंडेक्स किए गए दस्तावेज़" /></td>
    <td><img src="docs/images/hi/training.png" alt="मॉडल ट्रेन करें: सवाल और जवाब के उदाहरण" /></td>
  </tr>
  <tr>
    <td align="center">नॉलेज बेस</td>
    <td align="center">मॉडल ट्रेन करें</td>
  </tr>
</table>

## इंस्टॉलेशन

अपने सिस्टम के लिए पैकेज यहाँ से डाउनलोड करें:
[v2026.1228.1 रिलीज़](https://github.com/medhiclb/HelixAI/releases/tag/v2026.1228.1)।
SHA-256 चेकसम: [`SHA256SUMS.txt`](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/SHA256SUMS.txt)।

| प्लेटफ़ॉर्म | डाउनलोड | इंस्टॉलेशन |
|---|---|---|
| **macOS** (Apple Silicon) | [Helix-2026.1228.1-arm64.dmg](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1-arm64.dmg) | डिस्क इमेज खोलें और Helix को Applications में खींचें। पहली बार खोलने पर: System Settings › Privacy & Security › "Open Anyway" |
| **macOS** (Intel) | [Helix-2026.1228.1-x64.dmg](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1-x64.dmg) | ऊपर जैसा ही। स्थानीय मॉडल llama.cpp पर चलते हैं, जिसे Helix खुद इंस्टॉल करता है। |
| **Windows 10/11** (x64) | [Helix-Setup-2026.1228.1-x64.exe](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-Setup-2026.1228.1-x64.exe) | इंस्टॉलर चलाएँ (एडमिन अधिकारों की ज़रूरत नहीं)। अगर SmartScreen दिखे: "More info" › "Run anyway" |
| **Ubuntu, Debian** (x64) | [helix-plateforme_2026.1228.1_amd64.deb](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/helix-plateforme_2026.1228.1_amd64.deb) | `sudo apt install ./helix-plateforme_2026.1228.1_amd64.deb` |
| **अन्य Linux** (x64) | [Helix-2026.1228.1.AppImage](https://github.com/medhiclb/HelixAI/releases/download/v2026.1228.1/Helix-2026.1228.1.AppImage) | `chmod +x Helix-2026.1228.1.AppImage`, फिर उसे चलाएँ। Ubuntu 24.04 पर `.deb` को प्राथमिकता दें |

**macOS, एक कमांड में** (सुझाया गया): डिस्क इमेज को `SHA256SUMS.txt` और उसके कोड सिग्नेचर से
जाँचने के बाद, ऐप Gatekeeper की चेतावनी के बिना इंस्टॉल हो जाता है:

```bash
curl -fsSL https://raw.githubusercontent.com/medhiclb/HelixAI/main/scripts/installer-macos.sh | sh
```

पहली बार खोलने पर Helix AI वह सब तैयार करता है जिसकी उसे ज़रूरत है: LM Studio का हेडलेस इंजन (पिन किया गया वर्शन,
जाँचा गया चेकसम), या LM Studio ऐप अगर वह मशीन पर पहले से इस्तेमाल में है, और मशीन के लिए
सबसे उपयुक्त मॉडल। 16 GB मेमोरी की सलाह दी जाती है; छोटी मशीनों पर हल्का मॉडल
चुना जाता है। Python, Node और, Helix Code के लिए, [OpenCode](https://github.com/anomalyco/opencode)
न होने पर एक क्लिक में इंस्टॉल हो जाते हैं (पिन किए गए वर्शन, जाँचे गए चेकसम); Chat मॉडल
LM Studio के कैटलॉग से आता है, उसी वर्शन में जो LM Studio देता है।

नए वर्शन की सूचना ऐप में मिलती है: macOS पर एक क्लिक; Windows और Linux पर नया पैकेज
पेश किया जाता है और पिछले पैकेज के ऊपर इंस्टॉल होता है, और आपका डेटा सुरक्षित रहता है। जब तक ऐप नोटराइज़ नहीं होता,
macOS हर नए वर्शन के बाद एक बार पूछता है कि क्या Helix अपने कीचेन आइटम ("Helix Safe
Storage") तक एक्सेस कर सकता है: "Always Allow" चुनें। Windows 11 पर Smart App Control, चालू होने पर, बिना सिग्नेचर वाले
ऐप ब्लॉक करता है और उन्हें फिर भी चलाने का विकल्प नहीं देता।

Windows पर, "Free" स्तर पर हमेशा चालू रहने वाले
एजेंट के कमांड PowerShell से होकर चलते हैं।

### सर्वर पर (Docker)

किसी टीम के लिए, हर कंप्यूटर पर ऐप इंस्टॉल किए बिना: इंस्टेंस आपके संगठन के किसी एक
सर्वर पर चलता है और हर कोई उसे अपने ब्राउज़र में खोलता है।

```bash
docker build -t helixai https://github.com/medhiclb/HelixAI.git
docker run -d --name helixai --restart unless-stopped -p 8787:8787 \
  -v helixai-donnees:/data -v helixai-espace:/espace \
  -e HELIX_MOTEUR_URL=http://host.docker.internal:11434/v1 \
  --add-host host.docker.internal:host-gateway \
  helixai
```

इमेज में कोई मॉडल नहीं होता: जवाब `HELIX_MOTEUR_URL` में बताए गए OpenAI-संगत इंजन से आते हैं
(Ollama, LM Studio, vLLM, llama.cpp server)। `https://<server>:8787` खोलें
और self-signed सर्टिफ़िकेट को एक बार स्वीकार करें। पहली बार शुरू होने पर, एडमिन सर्वर पर पढ़ा गया
इंस्टेंस टोकन पेस्ट करता है, फिर पहला खाता बनाता है:

```bash
docker exec helixai cat /data/instance-token
```

इसके बाद सहकर्मी अपने आमंत्रण कोड से जुड़ते हैं। विवरण, reverse proxy और Docker Compose:
[docs/GUIDE.md](docs/GUIDE.md#installer-sur-un-serveur-docker)।

## सुविधाएँ

- **Chat**, स्थानीय मॉडलों के साथ जो **हर मशीन के लिए चुने जाते हैं**: Helix AI सबसे अच्छी रेटिंग वाला ओपन
  मॉडल (Apache 2.0 या MIT) इंस्टॉल करता है जो उसकी मेमोरी में समा सके, छोटे लैपटॉप से लेकर वर्कस्टेशन तक, और
  उन बाकी मॉडलों का सुझाव देता है जिन्हें वह मशीन चला सकती है। कैटलॉग में Qwen, Mistral (Magistral, Ministral),
  OpenAI gpt-oss, Z.ai GLM, IBM Granite, Ai2 OLMo, Meta और DeepSeek शामिल हैं। क्लाउड मॉडल आपकी
  अपनी API कुंजी से काम करते हैं। अटैचमेंट, डिक्टेशन (Whisper, मशीन पर), इमेज बनाना (Z-Image Turbo,
  FLUX.2 klein) और छोटे वीडियो (Wan 2.1 और 2.2), ये भी मशीन पर। जवाब लिखे जाते समय भेजा गया संदेश उसे बीच में काटने के बजाय अपनी बारी का इंतज़ार करता है।
  किसी जवाब को कॉपी करें, उसे फिर से बनाएँ, या पहले से भेजा गया सवाल संपादित करें; **वॉइस मोड** में आप बोलते हैं,
  जवाब ज़ोर से पढ़ा जाता है, फिर Chat तब तक दोबारा सुनता है जब तक आप उसे रोक न दें। Apple Silicon Mac पर, एक
  सेटिंग (डिफ़ॉल्ट रूप से बंद) मेमोरी से बड़े mixture-of-experts मॉडल को आंशिक रूप से डिस्क से पढ़ती है, जो
  मेमोरी में समाने वाले मॉडल से धीमा होता है।
- **प्रॉम्प्ट और स्किल**: किसी संदेश की शुरुआत में « / » टाइप करें और सेव किया गया प्रॉम्प्ट (`{{विषय}}` जैसे
  वेरिएबल के साथ, निजी या समूहों या पूरे इंस्टेंस के साथ शेयर किया गया) या कोई स्किल बुलाएँ। और स्किल
  [सामुदायिक कैटलॉग](catalogue/competences) से आती हैं, हर एक को इंस्टॉल करने से पहले पूरा पढ़ा जा सकता है।
- **मॉडलों की तुलना करें**: हर वह मॉडल जिसे आप इस्तेमाल कर सकते हैं, क्षमता स्कोर बनाम उसके प्रकाशक
  की कीमत पर रखा गया, ताकि स्थानीय और क्लाउड मॉडल को एक ही चार्ट पर तौला जा सके। Chat में, **Arena** एक ही
  सवाल दो मॉडलों से साथ-साथ पूछता है, चाहें तो नाम छिपाकर, और वह जवाब रखता है जिसके लिए आप वोट देते हैं;
  वोटों से एक रैंकिंग बनती है।
- **Chat के बगल में संपादन**: किसी जवाब के नीचे "बगल में खोलें" उसे (या उसके मुख्य कोड ब्लॉक को) Chat के
  बगल वाले पैनल में रखता है। उसे हाथ से संपादित करें, या Chat से मॉडल से बदलाव माँगें, पूरे
  दस्तावेज़ के लिए या सिर्फ़ चुने गए अंश के लिए; हर बदलाव एक वर्शन है जिस पर आप लौट सकते हैं, जिसे कॉपी कर सकते हैं, या
  PDF या Word के रूप में सेव कर सकते हैं, और दस्तावेज़ Chat के साथ ही रहता है। जो जवाब HTML पेज या SVG
  चित्र है, उसे रेंडर करके दिखाया जा सकता है, एक ऐसे फ़्रेम में जिसकी नेटवर्क तक पहुँच नहीं है।
- **Chat एक्सपोर्ट और शेयर करें**: पूरा Chat Markdown, PDF या Word में एक्सपोर्ट होता है। इंस्टेंस के किसी
  सहकर्मी या समूह के साथ शेयर करने पर, वह उसे पढ़ सकता है पर उसमें लिख नहीं सकता, और एक लिंक उसे सहकर्मी की
  मशीन पर खोलता है।
- **Chat में वेब खोज**: इसे « + » मेनू से चालू करें और यह तब तक एक चिप के रूप में बनी रहती है जब तक आप
  उसे हटा न दें। सवाल DuckDuckGo को जाते हैं, आपका इंस्टेंस मिले हुए पेज खोलता है, और जवाब
  अपने स्रोत लिंक के रूप में दिखाता है। पेज डेटा के रूप में पढ़े जाते हैं, कभी निर्देशों के रूप में नहीं; एडमिन
  इसे पूरे इंस्टेंस के लिए बंद कर सकता है।
- **Chat में गहन रिसर्च**: « + » मेनू की दूसरी प्रविष्टि। मॉडल कुछ उप-सवालों की
  एक योजना लिखता है, आपका इंस्टेंस हर एक को खोजता है और सबसे अच्छे पेज पढ़ता है, फिर मॉडल
  एक संरचित रिपोर्ट (सारांश, खंड, निष्कर्ष) लिखता है जो अपने स्रोतों का हवाला नंबर से देती है। यह
  सीमाओं के भीतर काम करता है (20 खोज, 30 पेज, पाँच मिनट), Stop बटन इसे रोक देता है, और
  काम के दौरान मॉडल के पास कोई टूल नहीं होता।
- **नॉलेज बेस (RAG)**: दस्तावेज़ इकट्ठा करें, इंस्टेंस उन्हें मशीन पर इंडेक्स करता है, और
  जवाब उन अंशों का हवाला देते हैं जिनका वे इस्तेमाल करते हैं। हर किसी को केवल वही दस्तावेज़ मिलते हैं जिन्हें देखने की उसे अनुमति है।
- **Cowork**: एक एजेंट जो आपकी फ़ाइलों पर और, आपकी मंज़ूरी से, एक वर्चुअल डेस्कटॉप
  (LibreOffice, ब्राउज़र) पर काम करके Word, Excel, PowerPoint और PDF दस्तावेज़ बनाता है।
- **व्यावसायिक टूल**: एक क्लिक में इंस्टॉल होने वाले तैयार सेट, हर एक में एक एजेंट, स्किल और प्रॉम्प्ट। किसी
  भी कंपनी के लिए आठ (कोटेशन और इनवॉइस, ग्राहकों को ईमेल, HR, बिक्री फ़ॉलो-अप, मीटिंग मिनट्स, प्रतिस्पर्धा और
  उद्योग पर नज़र, ग्राहक सहायता, अनुबंध की सरल समीक्षा) और पेशे के अनुसार बीस: आर्किटेक्ट, डॉक्टर, वकील,
  अकाउंटेंट, रियल एस्टेट एजेंसियाँ, कारीगर और निर्माण। ये मसौदे लिखते हैं जिन्हें पेशेवर जाँचता है; स्थानीय
  मॉडल और किसी बाहरी कनेक्टर के बिना, दस्तावेज़ इंस्टेंस से बाहर नहीं जाते।
- **Helix Code**: आपके प्रोजेक्ट फ़ोल्डर पर काम करने वाला कोडिंग एजेंट (OpenCode पर बना), जिसके साथ
  उसके कार्यों, कमांड और संपादित फ़ाइलों का लाइव पैनल है; यह **VS Code** में भी है (एक्सटेंशन हर
  [रिलीज़](https://github.com/medhiclb/HelixAI/releases/latest) के साथ संलग्न है; उसे "Install from VSIX…" से इंस्टॉल करें) और
  टर्मिनल में **`helix` कमांड लाइन** के साथ। macOS और Linux पर, क्लाउड मॉडल के साथ, उसके
  कमांड का आउटपुट पहले [RTK](https://github.com/rtk-ai/rtk) से होकर जाता है, ताकि कम टोकन खर्च हों; मंज़ूरी कार्ड
  फिर भी कमांड को वैसा ही दिखाता है जैसा वह लिखा गया था। अपने खुद के **सब-एजेंट** (निर्देश, अनुमत टूल, मॉडल)
  परिभाषित करें, दूसरे स्थानीय मॉडल पर भी, जब मशीन की मेमोरी में दोनों समा सकें।
- **ब्राउज़र एक्सटेंशन** (Chrome, Edge, Brave): एक साइड पैनल जो खुले पेज का सारांश देता है, उसके बारे में
  किसी सवाल का जवाब देता है, या चुने गए अंश को समझाता है (राइट-क्लिक, "Ask Helix"), आपके इंस्टेंस के
  मॉडलों और एक रद्द की जा सकने वाली API कुंजी के साथ। पेज केवल तब पढ़ा जाता है जब आप क्लिक करते हैं, और केवल आपके इंस्टेंस को जाता है
  ([`extensions/navigateur`](extensions/navigateur), उसे "Load unpacked" से लोड करें)।
- **कनेक्टर**: मेल, Google Calendar (पढ़ना और लिखना), Google Drive, Slack, Notion और MCP
  सर्वर, एक **मंज़ूरी गेट** के पीछे: जो कुछ भी कुछ बदलता है, वह आपकी
  हरी झंडी के बिना नहीं होता। LinkedIn एक प्रोफ़ाइल जोड़ता है और, दूसरे LinkedIn ऐप के ज़रिए, एक कंपनी Page;
  Palmier Pro, Apple silicon Mac के लिए एक वीडियो एडिटर, एजेंटों को उसकी टाइमलाइन पर संपादन करने देता है जब तक वह
  इंस्टेंस के Mac पर खुला हो। Roblox Studio (macOS, Windows) और Blender (macOS, Windows,
  Linux) एजेंटों को इंस्टेंस की मशीन पर खुले किसी place या 3D सीन को पढ़ने और बनाने देते हैं; कोड
  चलाना, संपादन और जनरेशन हमेशा आपकी मंज़ूरी माँगते हैं। Unreal Engine (5.8 या बाद का) उस MCP सर्वर
  के ज़रिए जुड़ता है जो Epic एडिटर में देता है, एक बार में एक कार्रवाई, हर एक मंज़ूर की गई। एक
  एडमिन अपना खुद का MCP सर्वर भी जोड़ सकता है, मशीन पर कोई प्रोग्राम या कोई पता: उसका हर
  टूल मंज़ूरी माँगता है, सिवाय उनके जिन्हें केवल-पढ़ने वाला चिह्नित किया गया है।
- **शेड्यूल किए गए कार्य**: एक निर्देश और एक लय (हर दिन, सोमवार से शुक्रवार, हफ़्ते का
  या महीने का कोई दिन), आपके टूल के साथ, विंडो बंद होने पर भी, आपके चुने हुए एजेंट द्वारा चलाया जाता है।
- **लंबे काम**: जो काम एक जवाब में पूरा न हो, वह विंडो बंद होने पर भी चरणों में पूरा होने तक बढ़ता है;
  हर चरण में निर्देश शब्दशः दोबारा पढ़ा जाता है और प्रगति सहेजी जाती है। शेड्यूल किए गए कार्य यह भी
  बताते हैं कि पिछली बार से क्या बदला।
- **मॉडलों का बेंचमार्क**: आपकी अपनी मशीन पर हर मॉडल के लिए एक जैसे परीक्षण। गति, तर्क, सचमुच चलाया गया कोड, औज़ार, दस्तावेज़, GSM8K, MMLU और आपके अपने प्रश्न, त्रुटि-सीमा सहित क्रम में।
- **कहीं भी बोलकर लिखें, सुधारें, अनुवाद करें**: एक शॉर्टकट कर्सर की जगह पर बोला हुआ लिखता है, दूसरा किसी भी ऐप में चुने हुए पाठ को सुधारता, अनुवाद करता या उसका सार देता है।
- **आपके कागज़ात**: कोटेशन और इनवॉइस, रसीदों की तस्वीरों से खर्च का ब्योरा, दो दस्तावेज़ों की तुलना, PDF में जानकारी छिपाना, और स्कैन सहेजने वाला निगरानी फ़ोल्डर।
- **बैठकें**: कौन बोल रहा है, कंप्यूटर की आवाज़ (Windows और macOS) और लाइव सबटाइटल।
- **ऑटो मोड और विशेषज्ञ मोड**: Helix हर अनुरोध के लिए उपयुक्त लोकल मॉडल चुनता है; एडमिन साफ़ और विस्तृत जवाब माँग सकता है।
- **आपके फ़ोन पर**: QR कोड से [Android ऐप](https://github.com/medhiclb/HelixAI-mobile/releases) (परीक्षण संस्करण) को अपने कंप्यूटर से जोड़ें और अपनी चैट, Code और स्वीकृतियाँ पाएँ, बीच में किसी ऑनलाइन सेवा के बिना।
- **ऑटोमेशन**: कोई ईमेल या दस्तावेज़ आने पर Helix उसे पढ़ता है, माँगी गई जानकारी निकालता है, उसे सही जगह रखता है और एक तालिका भरता है जिसे Excel में सहेजा जा सकता है। कुछ भी भेजा या हटाया नहीं जाता।
- **स्कैन और फ़ोटो**: स्कैन किए गए PDF और दस्तावेज़ों की फ़ोटो का टेक्स्ट आपके कंप्यूटर पर ही पढ़ा जाता है।
- **दस्तावेज़ का अनुवाद करें**: Word या PowerPoint का सोलह भाषाओं में अनुवाद, लेआउट वैसा ही रहता है।
- **बैकअप**: हर रात आपकी चुनी हुई डिस्क पर एक एन्क्रिप्टेड प्रति, और नए कंप्यूटर पर भी पुनर्स्थापना।
- **कंपनी साइन इन**: Microsoft Entra, Google Workspace, Keycloak, Authentik या आपकी LDAP / Active Directory डायरेक्टरी।
- **डेवलपर API**: अपने नॉलेज बेस किसी अन्य MCP-संगत सहायक के लिए केवल पढ़ने हेतु खोलें।
- **हमेशा चालू रहने वाले एजेंट**: शेड्यूल किए गए मिशन, आने वाले मेल और मैसेजिंग ऐप के जवाब,
  अपने नॉलेज बेस और फ़ोटो के साथ। मिला हुआ ईमेल कम अधिकारों के साथ संभाला जाता है: वेब पर
  एजेंट केवल वही पते खोलता है जो वह पहले देख चुका है।
- **मॉडल ट्रेन करें**: उदाहरण, ट्रेनिंग, मूल मॉडल से तुलना, फिर
  LM Studio में इंस्टॉलेशन (Apple Silicon पर MLX, NVIDIA कार्ड पर Unsloth)।
- **मेरा उपयोग**: हर मॉडल के अनुसार अनुरोध और टोकन, हर इंजन के जवाबों से पढ़े गए; स्थानीय मॉडलों पर
  कोई API शुल्क नहीं, क्लाउड मॉडलों की कीमत आपकी दर से या प्रदाता की प्रकाशित, तारीख सहित कीमत से लगाई जाती है।
- **डेवलपर API**: इंस्टेंस की OpenAI-संगत API (`/v1/models`,
  `/v1/chat/completions`, नॉलेज बेस सहित) के लिए निजी API कुंजियाँ, आपके नाम पर और इससे ज़्यादा कुछ नहीं, तुरंत
  रद्द की जा सकने वाली।
- **मीटिंग**: रिकॉर्ड या इंपोर्ट करें, मशीन पर ट्रांसक्रिप्शन और मिनट्स, मीटिंग बॉट।
- ChatGPT, Claude, Gemini (Google Takeout), Claude Code, Codex और Cursor से अपना इतिहास **इंपोर्ट** करें।
- **टीमें**: खाते, समूह, शेयरिंग, टू-फ़ैक्टर ऑथेंटिकेशन, ऑडिट लॉग, GDPR एक्सपोर्ट, स्टोरेज में
  एन्क्रिप्ट किया गया डेटा। अपना इंस्टेंस लोकल नेटवर्क पर सहकर्मियों के लिए खोलें (एक QR कोड उसे फ़ोन पर खोलता
  है), या उसे Docker के साथ किसी सर्वर पर इंस्टॉल करें।
- **व्हाइट लेबल**: प्रोडक्ट का नाम, लोगो और रंग एक ही कॉन्फ़िगरेशन फ़ाइल से आते हैं।

## सोर्स से बिल्ड करें

ज़रूरी चीज़ें: macOS (Apple Silicon या Intel), Windows 10/11 या Linux (x64), Node.js 22.18 या बाद का और
npm. Node की ज़रूरत केवल बिल्ड और डेवलपमेंट के लिए है: गेटवे अपना TypeScript सीधे चलाता है, और
इंस्टॉल किए गए ऐप को न Node चाहिए, न Python।

```bash
git clone https://github.com/medhiclb/HelixAI
cd HelixAI
npm install
npm run app
```

`npm run app` गेटवे बिल्ड करता है और डेस्कटॉप ऐप खोलता है, जो अपना स्थानीय गेटवे खुद शुरू करता है।
केवल वेब इंटरफ़ेस दो टर्मिनलों में `npm run gateway` और `npm run dev` से चलता है।

```bash
npm run package      # macOS: .dmg and .zip in release/
npx electron-builder --win nsis --x64            # Windows installer (after npm run build)
npx electron-builder --linux AppImage deb --x64  # Linux packages (after npm run build)
npm run typecheck    # interface and gateway
npm run securite     # security checks against a throwaway instance
```

साइनिंग और नोटराइज़ेशन तैयार हैं और केवल Apple सर्टिफ़िकेट का इंतज़ार कर रहे हैं: देखें
[SIGNATURE.md](SIGNATURE.md)।

### कमांड लाइन

डेस्कटॉप ऐप `helix` कमांड के साथ आता है। इसे **सेटिंग्स › ऐप इंस्टॉल करें › CLI** से सेट करें
(Windows पर, इसके बाद नया PowerShell या Command Prompt खोलें), फिर:

```bash
helix connexion          # sign in once with your instance account
helix chat               # a Chat in the terminal
helix chat --outils      # with your connectors, behind the approval gate
helix code               # the coding agent on the current folder
```

### दस्तावेज़ीकरण

तकनीकी दस्तावेज़ीकरण फ़्रेंच में लिखा गया है: [docs/GUIDE.md](docs/GUIDE.md) (गेटवे,
रूट, कनेक्टर, डिप्लॉयमेंट, रीब्रांडिंग), [ARCHITECTURE.md](ARCHITECTURE.md),
[SECURITE.md](SECURITE.md), [SCREENS.md](SCREENS.md) (हर स्क्रीन और वह वास्तव में क्या करती है) और
[PROJET.md](PROJET.md) (इरादे, फ़ैसले, मौजूदा स्थिति)।

## योगदान

योगदान का स्वागत है, किसी टाइपो से लेकर नए कनेक्टर तक।

- [CONTRIBUTING.md](CONTRIBUTING.md) पढ़ें, और अपनी पहली pull request से पहले [CLA](CLA.md) पर
  हस्ताक्षर करें।
- स्किल: अपने काम करने का तरीका (मीटिंग मिनट्स, अनुबंध की समीक्षा, पाठ योजना...) कम्युनिटी
  कैटलॉग में pull request से शेयर करें: देखें [catalogue/CONTRIBUTING.md](catalogue/CONTRIBUTING.md)।
- सवाल और विचार: [Discussions](https://github.com/medhiclb/HelixAI/discussions)।
- बग और फ़ीचर अनुरोध: [Issues](https://github.com/medhiclb/HelixAI/issues), या
  ऐप से: सेटिंग्स › समस्या की रिपोर्ट करें, जो एक issue या ईमेल तैयार करता है जिसे आप खुद देखकर
  भेजते हैं।
- सुरक्षा कमज़ोरियाँ: इन्हें निजी तौर पर रिपोर्ट करें, देखें [SECURITY.md](SECURITY.md)।
- [आचार संहिता](CODE_OF_CONDUCT.md)।

## लाइसेंस

[GNU AGPL-3.0](LICENSE)। आप Helix AI का इस्तेमाल, संशोधन, पुनर्वितरण और बिक्री कर सकते हैं। जो कोई भी
इसे वितरित करता है, या इसे ऑनलाइन सेवा के रूप में देता है, उसे अपने वर्शन का कोड उसी
लाइसेंस के तहत प्रकाशित करना होगा। विवरण [COPYRIGHT.md](COPYRIGHT.md) में।

LM Studio, डिफ़ॉल्ट मॉडल इंजन, एक क्लोज़्ड-सोर्स सॉफ़्टवेयर है जिसकी शर्तें निजी उपयोग
और किसी संगठन के आंतरिक उपयोग की अनुमति देती हैं, दूसरों को दी जाने वाली सेवा की नहीं: दूसरों के लिए
इंस्टेंस होस्ट करने से पहले [PROJET.md § 3.9](PROJET.md) पढ़ें।

## आभार

"मॉडलों की तुलना करें" में मॉडल स्कोर **Epoch AI** से आते हैं,
[Capabilities & benchmarking](https://epoch.ai/benchmarks/use-this-data) (Epoch Capabilities
Index), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) के तहत लाइसेंस प्राप्त, 27 सितंबर 2026 को
प्राप्त किए गए। कीमतें प्रकाशकों के अपने प्राइसिंग पेजों से आती हैं, उसी दिन दर्ज की गईं।

ओपन सोर्स काम के साथ बनाया गया, जिनमें ये भी शामिल हैं:
[OpenCode](https://github.com/anomalyco/opencode),
[RTK](https://github.com/rtk-ai/rtk),
[OpenClaw](https://github.com/openclaw/openclaw),
[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp),
[MLX](https://github.com/ml-explore/mlx),
[Unsloth](https://github.com/unslothai/unsloth),
[Whisper](https://github.com/openai/whisper),
[Qwen](https://github.com/QwenLM),
[LangChain.js](https://github.com/langchain-ai/langchainjs) (टेक्स्ट स्प्लिटर),
[AnythingLLM](https://github.com/Mintplex-Labs/anything-llm) (नॉलेज बेस का डिज़ाइन),
[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill),
[Lume](https://github.com/trycua/cua), [Electron](https://www.electronjs.org),
[React](https://react.dev) और [Vite](https://vite.dev)।

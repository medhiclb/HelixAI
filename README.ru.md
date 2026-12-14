<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png" />
    <img src="docs/images/logo-light.png" alt="Логотип Helix AI" height="120" />
  </picture>
</p>

<h1 align="center">Helix AI</h1>

<p align="center">
  <strong>Ваше собственное рабочее пространство с ИИ, на ваших собственных машинах.</strong><br />
  Chat, агенты, программирование, базы знаний и дообучение моделей в одном настольном приложении с открытым исходным кодом,
  для команд и организаций, которые хотят хранить свои документы и переписку у себя.
</p>

<p align="center">
  <a href="README.fr.md">Français</a> ·
  <a href="README.md">English</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.ar.md">العربية</a> ·
  <a href="README.zh.md">中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <strong>Русский</strong> ·
  <a href="README.hi.md">हिन्दी</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Лицензия: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/latest"><img alt="Последняя версия" src="https://img.shields.io/github/v/release/medhiclb/HelixAI?label=release" /></a>
  <img alt="Платформы: macOS, Windows, Linux" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey" />
  <img alt="Интерфейс: английский, французский, китайский, японский, испанский, немецкий, арабский, русский, хинди" src="https://img.shields.io/badge/interface-EN%20%C2%B7%20FR%20%C2%B7%20ZH%20%C2%B7%20JA%20%C2%B7%20ES%20%C2%B7%20DE%20%C2%B7%20AR%20%C2%B7%20RU%20%C2%B7%20HI-success" />
  <a href="https://github.com/medhiclb/HelixAI/discussions"><img alt="Обсуждения" src="https://img.shields.io/badge/discussions-welcome-8a63d2" /></a>
</p>

<p align="center">
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/Helix-2026.1214.2-arm64.dmg"><img alt="Скачать для macOS (Apple Silicon)" src="https://img.shields.io/badge/macOS-Apple%20Silicon-111111?style=for-the-badge&logo=apple&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/Helix-2026.1214.2-x64.dmg"><img alt="Скачать для macOS (Intel)" src="https://img.shields.io/badge/macOS-Intel-111111?style=for-the-badge&logo=apple&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/Helix-Setup-2026.1214.2-x64.exe"><img alt="Скачать для Windows (x64)" src="https://img.shields.io/badge/Windows-x64-0a5fb4?style=for-the-badge&logo=windows&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/helix-plateforme_2026.1214.2_amd64.deb"><img alt="Скачать для Ubuntu и Debian (.deb)" src="https://img.shields.io/badge/Ubuntu%20%2F%20Debian-.deb-c2410c?style=for-the-badge&logo=ubuntu&logoColor=white" /></a>
  <a href="https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/Helix-2026.1214.2.AppImage"><img alt="Скачать для Linux (AppImage)" src="https://img.shields.io/badge/Linux-AppImage-3f3f46?style=for-the-badge&logo=linux&logoColor=white" /></a>
</p>

<p align="center">
  <a href="#установка">Установка</a>
  · <a href="#скриншоты">Скриншоты</a>
  · <a href="#возможности">Возможности</a>
  · <a href="#сборка-из-исходного-кода">Сборка из исходного кода</a>
  · <a href="#участие-в-разработке">Участие в разработке</a>
</p>

<p align="center">
  <img src="docs/images/demo.gif" alt="Вопрос в Chat с приложенным коммерческим предложением поставщика; ответ приходит вместе с цитируемыми фрагментами справочника компании" width="900" />
</p>

<p align="center"><sub>Вопрос о приложенном предложении поставщика: ответ из базы знаний компании, с источниками.</sub></p>

## Почему Helix AI

- **Локально по умолчанию.** Модели работают на вашем компьютере или на сервере вашей организации, на движке
  [LM Studio](https://lmstudio.ai), который Helix AI устанавливает вместе с моделью, подходящей
  под объём памяти машины. Облачная модель никогда не выбирается за вас.
- **Ничего не уходит наружу без подключённого вами ключа.** Разговор отправляется облачному провайдеру, только если
  вы добавили API-ключ этого провайдера и выбрали одну из его моделей; в списке моделей указано, где работает
  каждая из них. Помимо сервисов, которые вы подключаете сами (облачный ключ, почтовый ящик, Drive,
  Slack…), и веб-поиска в Chat, когда вы его включаете (тогда ваши вопросы уходят в DuckDuckGo),
  приложение выходит в сеть только для загрузки того, что оно устанавливает (движок, модели, инструменты), и для проверки
  новых версий (Helix AI на GitHub, OpenClaw на npm).
- **Открытый исходный код, ничего не нужно покупать.** AGPL-3.0, никакой учётной записи у нас, никакой телеметрии. Каждая
  организация устанавливает и запускает собственный экземпляр.
- **macOS, Windows и Linux.** Одно приложение для трёх систем, на английском, французском, китайском,
  японском, испанском, немецком, арабском, русском и хинди.
- **Агенты, которые продолжают работать.** Агенты с собственными базами знаний и запланированными заданиями
  работают, пока окно закрыто, и оставляют отчёт о каждом запуске; всё, что что-либо изменяет,
  ждёт одобрения человека, если вы не решите иначе.
- **Дообучение прямо в приложении.** Научите небольшую открытую модель фактам о вашей компании на примерах вопросов и
  ответов, сравните её с исходной, затем используйте в Chat (MLX на Apple Silicon).
- **Создано для команд.** Учётные записи, группы, базы знаний с доступом по группам, двухфакторная
  аутентификация, журнал аудита и шифрование данных при хранении.

## Скриншоты

<table>
  <tr>
    <td width="50%"><img src="docs/images/chat.png" alt="Chat отвечает по базе знаний, с приложенным PDF и цитируемыми источниками под ответом" /></td>
    <td width="50%"><img src="docs/images/home.png" alt="Главный экран с недавними Chat и моделью на машине" /></td>
  </tr>
  <tr>
    <td align="center">Chat с базой знаний, вложением и источниками</td>
    <td align="center">Главная</td>
  </tr>
  <tr>
    <td><img src="docs/images/code.png" alt="Helix Code за работой: список задач, чтение и правка файлов, выполнение тестовой команды" /></td>
    <td><img src="docs/images/agents.png" alt="Постоянно работающий агент и отчёты о его запланированных заданиях" /></td>
  </tr>
  <tr>
    <td align="center">Helix Code за работой</td>
    <td align="center">Постоянно работающие агенты и отчёты об их заданиях</td>
  </tr>
  <tr>
    <td><img src="docs/images/compare.png" alt="Сравнение моделей: оценка возможностей Epoch AI в сопоставлении с ценой издателя" /></td>
    <td><img src="docs/images/usage.png" alt="Моё использование: запросы, токены и стоимость по моделям, локальные модели без оплаты API" /></td>
  </tr>
  <tr>
    <td align="center">Сравнение моделей (оценка и цена)</td>
    <td align="center">Моё использование</td>
  </tr>
  <tr>
    <td><img src="docs/images/knowledge.png" alt="База знаний и её проиндексированные документы" /></td>
    <td><img src="docs/images/training.png" alt="Обучение модели: примеры вопросов и ответов" /></td>
  </tr>
  <tr>
    <td align="center">Базы знаний</td>
    <td align="center">Обучение модели</td>
  </tr>
</table>

## Установка

Скачайте пакет для вашей системы из
[выпуска v2026.1214.2](https://github.com/medhiclb/HelixAI/releases/tag/v2026.1214.2).
Контрольные суммы SHA-256: [`SHA256SUMS.txt`](https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/SHA256SUMS.txt).

| Платформа | Загрузка | Установка |
|---|---|---|
| **macOS** (Apple Silicon) | [Helix-2026.1214.2-arm64.dmg](https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/Helix-2026.1214.2-arm64.dmg) | Откройте образ диска и перетащите Helix в «Программы». При первом запуске: Системные настройки › Конфиденциальность и безопасность › «Всё равно открыть» |
| **macOS** (Intel) | [Helix-2026.1214.2-x64.dmg](https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/Helix-2026.1214.2-x64.dmg) | Так же, как выше. Локальные модели работают на llama.cpp, который Helix устанавливает сам. |
| **Windows 10/11** (x64) | [Helix-Setup-2026.1214.2-x64.exe](https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/Helix-Setup-2026.1214.2-x64.exe) | Запустите установщик (права администратора не нужны). Если появится SmartScreen: «Подробнее» › «Выполнить в любом случае» |
| **Ubuntu, Debian** (x64) | [helix-plateforme_2026.1214.2_amd64.deb](https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/helix-plateforme_2026.1214.2_amd64.deb) | `sudo apt install ./helix-plateforme_2026.1214.2_amd64.deb` |
| **Другие Linux** (x64) | [Helix-2026.1214.2.AppImage](https://github.com/medhiclb/HelixAI/releases/download/v2026.1214.2/Helix-2026.1214.2.AppImage) | `chmod +x Helix-2026.1214.2.AppImage`, затем запустите. В Ubuntu 24.04 лучше выбрать `.deb` |

**macOS, одной командой** (рекомендуется): приложение устанавливается без запроса Gatekeeper, после
проверки образа диска по `SHA256SUMS.txt` и его подписи кода:

```bash
curl -fsSL https://raw.githubusercontent.com/medhiclb/HelixAI/main/scripts/installer-macos.sh | sh
```

При первом запуске Helix AI устанавливает всё необходимое: безоконный движок LM Studio (закреплённая версия,
проверенная контрольная сумма) или приложение LM Studio, если оно уже используется на машине, и модель,
лучше всего подходящую для машины. Рекомендуется 16 ГБ памяти; на машинах послабее выбирается более лёгкая
модель. Python, Node и, для Helix Code, [OpenCode](https://github.com/anomalyco/opencode)
устанавливаются в один клик, если их нет (закреплённые версии, проверенные контрольные суммы); модель для чата
берётся из каталога LM Studio, в той версии, которую предоставляет LM Studio.

О новых версиях сообщается в приложении: один клик на macOS; на Windows и Linux предлагается новый пакет,
который устанавливается поверх предыдущего, а ваши данные сохраняются. Пока приложение не нотаризовано,
macOS после каждой новой версии один раз спрашивает разрешение для Helix на доступ к его записи в связке ключей («Helix Safe
Storage»): выберите «Всегда разрешать». В Windows 11 функция Smart App Control, если она включена, блокирует неподписанные
приложения и не предлагает всё равно их запустить.

В Windows команды постоянно работающего агента
на уровне «Свободный» выполняются через PowerShell.

### На сервере (Docker)

Для команды, без установки приложения на каждый компьютер: экземпляр работает на одном из
серверов вашей организации, и каждый открывает его в своём браузере.

```bash
docker build -t helixai https://github.com/medhiclb/HelixAI.git
docker run -d --name helixai --restart unless-stopped -p 8787:8787 \
  -v helixai-donnees:/data -v helixai-espace:/espace \
  -e HELIX_MOTEUR_URL=http://host.docker.internal:11434/v1 \
  --add-host host.docker.internal:host-gateway \
  helixai
```

Образ не содержит модели: ответы приходят от OpenAI-совместимого движка, указанного в
`HELIX_MOTEUR_URL` (Ollama, LM Studio, vLLM, сервер llama.cpp). Откройте `https://<server>:8787`
и один раз примите самоподписанный сертификат. При первом запуске администратор вставляет
токен экземпляра, прочитанный на сервере, затем создаёт первую учётную запись:

```bash
docker exec helixai cat /data/instance-token
```

После этого коллеги присоединяются по своему коду приглашения. Подробности, обратный прокси и Docker Compose:
[docs/GUIDE.md](docs/GUIDE.md#installer-sur-un-serveur-docker).

## Возможности

- **Chat** с локальными моделями, **подобранными для каждой машины**: Helix AI устанавливает открытую модель
  с лучшей оценкой (Apache 2.0 или MIT), которая помещается в её память, от небольшого ноутбука до рабочей станции, и
  предлагает другие, которые она может запустить. Каталог охватывает Qwen, Mistral (Magistral, Ministral),
  OpenAI gpt-oss, Z.ai GLM, IBM Granite, Ai2 OLMo, Meta и DeepSeek. Облачные модели работают с вашим
  собственным API-ключом. Вложения, диктовка (Whisper, на машине), генерация изображений (Z-Image Turbo,
  FLUX.2 klein) и короткие видео (Wan 2.1 и 2.2), тоже на машине. Сообщение, отправленное, пока ответ ещё пишется, ждёт своей очереди, а не прерывает его.
- **Сравнение моделей**: все доступные вам модели, расположенные по оценке возможностей в сопоставлении с ценой,
  которую берёт их издатель, чтобы локальную и облачную модель можно было сравнить на одном графике.
- **Редактирование рядом с Chat**: «Открыть рядом» под ответом помещает его (или его основной блок кода) в
  панель рядом с Chat. Правьте вручную или просите модель внести изменения прямо из Chat, во весь
  документ или только в выделенный фрагмент; каждое изменение становится версией, к которой можно вернуться, скопировать её или сохранить
  в PDF или Word, а документ остаётся вместе с Chat.
- **Веб-поиск в Chat**: включите его в меню « + », и он останется в виде метки, пока вы его не
  уберёте. Вопросы уходят в DuckDuckGo, ваш экземпляр открывает найденные страницы, а ответ
  приводит источники в виде ссылок. Страницы читаются как данные, никогда как инструкции; администратор
  может отключить поиск для всего экземпляра.
- **Глубокое исследование в Chat**: второй пункт меню « + ». Модель составляет план из
  нескольких подвопросов, ваш экземпляр ищет по каждому и читает лучшие страницы, затем модель
  пишет структурированный отчёт (резюме, разделы, вывод) со ссылками на источники по номерам. Работа
  идёт в заданных пределах (20 поисков, 30 страниц, пять минут), кнопка «Стоп» её прерывает, а
  у модели во время работы нет инструментов.
- **Базы знаний (RAG)**: соберите документы, экземпляр индексирует их на машине, а
  ответы цитируют использованные фрагменты. Каждый находит только те документы, которые ему разрешено видеть.
- **Cowork**: агент, который работает с вашими файлами и, с вашего одобрения, на виртуальном рабочем столе
  (LibreOffice, браузер), чтобы создавать документы Word, Excel, PowerPoint и PDF.
- **Helix Code**: агент для программирования в папке вашего проекта (на основе OpenCode), с живой панелью
  его задач, команд и изменённых файлов; также в **VS Code** (расширение приложено к каждому
  [выпуску](https://github.com/medhiclb/HelixAI/releases/latest); установите его через «Install from VSIX…») и в
  терминале с **командой `helix`**. На macOS и Linux, с облачной моделью, вывод его
  команд сначала проходит через [RTK](https://github.com/rtk-ai/rtk), чтобы тратить меньше токенов; карточка одобрения
  по-прежнему показывает команду в исходном виде.
- **Расширение для браузера** (Chrome, Edge, Brave): боковая панель, которая кратко излагает открытую страницу, отвечает на
  вопрос о ней или объясняет выделенный фрагмент (правый клик, «Спросить Helix»), с моделями вашего
  экземпляра и отзываемым API-ключом. Страница читается только по вашему клику и отправляется только в ваш экземпляр
  ([`extensions/navigateur`](extensions/navigateur), загрузите его через «Загрузить распакованное расширение»).
- **Коннекторы**: почта, Google Calendar (чтение и запись), Google Drive, Slack, Notion и MCP-серверы,
  за **шлюзом одобрения**: ничто, что что-либо изменяет, не происходит без вашего
  согласия. LinkedIn подключает профиль и, через второе приложение LinkedIn, страницу компании;
  Palmier Pro, видеоредактор для Mac на Apple silicon, позволяет агентам монтировать на его таймлайне, пока он
  открыт на Mac экземпляра. Roblox Studio (macOS, Windows) и Blender (macOS, Windows,
  Linux) позволяют агентам читать и строить место или 3D-сцену, открытые на машине экземпляра; выполнение
  кода, правка и генерация всегда требуют вашего одобрения. Unreal Engine (5.8 или новее) подключается
  через MCP-сервер, который Epic поставляет в редакторе, по одному действию за раз, каждое с одобрением.
  Администратор также может добавить собственный MCP-сервер, программу на машине или адрес: каждый
  из его инструментов запрашивает одобрение, кроме помеченных как только для чтения.
- **Запланированные задачи**: инструкция и ритм (каждый день, с понедельника по пятницу, день недели
  или месяца), выполняемые с вашими инструментами, даже при закрытом окне, выбранным вами агентом.
- **Постоянно работающие агенты**: запланированные задания, ответы на входящую почту и сообщения в мессенджерах, с
  собственными базами знаний и фотографией. Полученное письмо обрабатывается с ограниченными правами: в
  интернете агент открывает только те адреса, которые уже видел.
- **Обучение модели**: примеры, обучение, сравнение с исходной моделью, затем установка в
  LM Studio (MLX на Apple Silicon, Unsloth на картах NVIDIA).
- **Моё использование**: запросы и токены по моделям, взятые из ответов каждого движка; локальные модели не требуют
  оплаты API, облачные оцениваются по вашему тарифу или по опубликованной цене провайдера, с датой.
- **API для разработчиков**: личные API-ключи для OpenAI-совместимого API экземпляра (`/v1/models`,
  `/v1/chat/completions`, включая базы знаний), от вашего имени и не более того, отзываемые
  мгновенно.
- **Встречи**: запись или импорт, расшифровка и протокол на машине, бот для встреч.
- **Импорт** вашей истории из ChatGPT, Claude, Gemini (Google Takeout), Claude Code, Codex и Cursor.
- **Команды**: учётные записи, группы, общий доступ, двухфакторная аутентификация, журнал аудита, экспорт по GDPR, шифрование
  данных при хранении.
- **White label**: название продукта, логотип и цвета задаются в одном файле конфигурации.

## Сборка из исходного кода

Требования: macOS (Apple Silicon или Intel), Windows 10/11 или Linux (x64), Node.js 22.18 или новее и
npm. Node нужен только для сборки и разработки: шлюз выполняет свой TypeScript напрямую, а
установленному приложению не нужны ни Node, ни Python.

```bash
git clone https://github.com/medhiclb/HelixAI
cd HelixAI
npm install
npm run app
```

`npm run app` собирает шлюз и открывает настольное приложение, которое запускает собственный локальный шлюз.
Один только веб-интерфейс запускается командами `npm run gateway` и `npm run dev` в двух терминалах.

```bash
npm run package      # macOS: .dmg and .zip in release/
npx electron-builder --win nsis --x64            # Windows installer (after npm run build)
npx electron-builder --linux AppImage deb --x64  # Linux packages (after npm run build)
npm run typecheck    # interface and gateway
npm run securite     # security checks against a throwaway instance
```

Подпись и нотаризация подготовлены и ждут только сертификата Apple: см.
[SIGNATURE.md](SIGNATURE.md).

### Командная строка

Настольное приложение поставляет команду `helix`. Настройте её в **Настройки › Установить приложения › CLI**
(в Windows затем откройте новое окно PowerShell или командной строки), после чего:

```bash
helix connexion          # sign in once with your instance account
helix chat               # a Chat in the terminal
helix chat --outils      # with your connectors, behind the approval gate
helix code               # the coding agent on the current folder
```

### Документация

Техническая документация написана на французском: [docs/GUIDE.md](docs/GUIDE.md) (шлюз,
маршруты, коннекторы, развёртывание, смена бренда), [ARCHITECTURE.md](ARCHITECTURE.md),
[SECURITE.md](SECURITE.md), [SCREENS.md](SCREENS.md) (каждый экран и что он на самом деле делает) и
[PROJET.md](PROJET.md) (намерения, решения, текущее состояние).

## Участие в разработке

Мы рады любому вкладу, от исправления опечатки до нового коннектора.

- Прочитайте [CONTRIBUTING.md](CONTRIBUTING.md) и подпишите [CLA](CLA.md) перед первым pull
  request.
- Навыки: поделитесь своим способом работы (протоколы встреч, проверка договоров, план урока...) в
  каталоге сообщества через pull request: см. [catalogue/CONTRIBUTING.md](catalogue/CONTRIBUTING.md).
- Вопросы и идеи: [Discussions](https://github.com/medhiclb/HelixAI/discussions).
- Ошибки и пожелания: [Issues](https://github.com/medhiclb/HelixAI/issues) или из
  приложения: Настройки › Сообщить о проблеме, что подготовит issue или письмо, которое вы проверяете и отправляете
  сами.
- Уязвимости безопасности: сообщайте о них конфиденциально, см. [SECURITY.md](SECURITY.md).
- [Кодекс поведения](CODE_OF_CONDUCT.md).

## Лицензия

[GNU AGPL-3.0](LICENSE). Вы можете использовать, изменять, распространять и продавать Helix AI. Тот, кто
распространяет его или предлагает как онлайн-сервис, должен опубликовать код своей версии под
той же лицензией. Подробности в [COPYRIGHT.md](COPYRIGHT.md).

LM Studio, движок моделей по умолчанию, это программа с закрытым исходным кодом, условия которой разрешают личное использование
и внутреннее использование в организации, но не услуги, предоставляемые другим: прочитайте
[PROJET.md § 3.9](PROJET.md), прежде чем размещать экземпляр для других.

## Благодарности

Оценки моделей в разделе «Сравнение моделей» взяты у **Epoch AI**,
[Capabilities & benchmarking](https://epoch.ai/benchmarks/use-this-data) (Epoch Capabilities
Index), по лицензии [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), получены
27 сентября 2026 года. Цены взяты со страниц тарифов самих издателей и записаны в тот же день.

Создано с использованием, среди прочего, следующих открытых проектов:
[OpenCode](https://github.com/anomalyco/opencode),
[RTK](https://github.com/rtk-ai/rtk),
[OpenClaw](https://github.com/openclaw/openclaw),
[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp),
[MLX](https://github.com/ml-explore/mlx),
[Unsloth](https://github.com/unslothai/unsloth),
[Whisper](https://github.com/openai/whisper),
[Qwen](https://github.com/QwenLM),
[LangChain.js](https://github.com/langchain-ai/langchainjs) (разбиение текста),
[AnythingLLM](https://github.com/Mintplex-Labs/anything-llm) (устройство баз знаний),
[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill),
[Lume](https://github.com/trycua/cua), [Electron](https://www.electronjs.org),
[React](https://react.dev) и [Vite](https://vite.dev).

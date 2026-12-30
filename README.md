# Slashtype for the Browser and Thunderbird


> **New Year 2027 offer (through January 31, 2027):** [Slashtype Personal Lifetime is **$19 once**](https://slashtype.co/deal/newyear?utm_source=github) instead of $39 (code `NEWYEAR27` applied automatically) — unlimited snippets across up to 5 Mac & Windows computers, no subscription. Teams: **$99/yr flat** for up to 10 computers ([Team Starter](https://slashtype.co/pricing?plan=team_starter_year&utm_source=github#plans)).

> **Try live in your browser (zero install):** test `/keyword` expansion with Tab-filled `[blanks]` in the [Slashtype Playground](https://slashtype.co/playground?utm_source=github-browser-ext&utm_medium=readme&utm_campaign=browser-tryout), or drop your TextExpander / Raycast / Alfred / Espanso file into the [local browser importer](https://slashtype.co/import-snippets?utm_source=github-browser-ext&utm_medium=readme&utm_campaign=browser-tryout).

- **Live on Google Workspace Marketplace (Gmail Add-on):** [Slashtype for Gmail](https://workspace.google.com/marketplace/app/slashtype_text_expander_and_canned_respo/531809974917) — 1-click canned responses in Gmail web & mobile, **compose-only permission (cannot read your mail)**, 20 free snippets with your Google account, 29 languages, synced to Mac, Windows & phones ([slashtype.co/gmail](https://slashtype.co/gmail?utm_source=github-readme)).
- **Live on Intercom App Store (NEW, 30 Dec 2026):** [Slashtype: Text Expander for Intercom Inbox](https://www.intercom.com/app-store/apps/slashtype-text-expander-snippets) — 20 workspace replies free with no account, auto-fills `{contact.first_name}` & `{admin.name}`, syncs with Team Starter ($99/yr flat, 10 seats) or Team ($240/yr flat, 25 seats) · [Guide & Privacy](https://slashtype.co/intercom) · [18 Free Intercom Macros](https://github.com/founden-bot/team-snippet-packs/blob/main/intercom-support-macros.md)

[Slashtype](https://slashtype.co/browser-extension?utm_source=github) turns a short `/keyword` into your full text in any text box on the web: web mail, help desks, CRMs, chat, forms. `{date}`, `{time}`, `{clipboard}`, `{cursor}` and `{uuid}` fill themselves in.

**Snippets with blanks (from 1.7.0):** write what changes each time in square brackets, like `Dear [name], see you on [day].` When the snippet goes in, the first one is selected: type over it, and Tab goes to the next. After the last one, Tab puts the cursor at the end of the snippet.

From version 1.3.0 it works the moment you add it, without an account: up to 20 snippets stay in your browser and nothing is sent. Type two characters of a keyword and the matching snippets appear by the cursor. Connect a free Slashtype library when you want the same snippets in your other browsers and in every app on your Mac or Windows PC.

It speaks 29 languages (`src/_locales`), right to left in Arabic and Hebrew, and works with input methods such as those for Korean, Japanese and Chinese. A wording that is off in your language? A correction to its `messages.json` is welcome.

## Official Store Installs

- **Microsoft Edge Add-ons:** [Install Slashtype on Edge](https://microsoftedge.microsoft.com/addons/detail/lpmliicfbpblhgjpckomlainmdkkcbbp)
- **Firefox Add-ons (AMO):** [Install Slashtype on Firefox](https://addons.mozilla.org/addon/slashtype-text-expander/)
- **Thunderbird Add-ons:** [Slashtype for Thunderbird](https://addons.thunderbird.net/thunderbird/addon/slashtype/)
- **macOS Native App (works inside Chrome, Arc, Brave, Safari, Terminal, VS Code & Slack - no Chrome extension needed):**
  - [Download notarized Mac app (.dmg)](https://slashtype.co/download/Slashtype.dmg?utm_source=github)
  - [Compare Setapp (3 Macs) and direct (5 Macs)](https://slashtype.co/setapp?utm_source=github-slashtype-browser-extension&utm_medium=readme&utm_campaign=mac-editions)
  - Homebrew: `brew install --cask founden-bot/slashtype/slashtype`
- **Raycast & Alfred:** [Official Raycast Store Extension](https://www.raycast.com/slashtype/slashtype) · [Official Alfred 5 Workflow](https://github.com/founden-bot/alfred-slashtype)

## Slashtype for Thunderbird

[Try 12 support replies in English or German, or check a Quicktext export locally](THUNDERBIRD.md). Includes a count-only check for the command line and local AI assistants.

The same snippets while you write an email in Thunderbird 140 or later, on Windows, Mac and Linux. Free for 20 snippets without an account.

- **Install:** in Thunderbird open **Add-ons and Themes**, search for **Slashtype** and add it. Its page: [Thunderbird Add-ons](https://addons.thunderbird.net/thunderbird/addon/slashtype/). More on [slashtype.co/thunderbird](https://slashtype.co/thunderbird?utm_source=github).
- **Moving from Quicktext?** In version 1.8.2 or later, choose **Import from Quicktext** on the welcome page or under the Slashtype button in a new message. Select a Quicktext JSON or XML export and check the plain text before saving. From version 1.8.3, the preview highlights fields you fill with Tab. Check any remaining tags before selecting those replies. Only the replies you choose are kept. Extra replies wait in Thunderbird until you connect a library with room and sync. [Get the file and see the steps](https://slashtype.co/quicktext-alternative?utm_source=github-browser-ext&utm_medium=readme&utm_campaign=quicktext).
- **Source** in `thunderbird/` matches the installable file. It includes readable JavaScript compiled from the same TypeScript that reads Quicktext files on our site. The original source for those parts is in `thunderbird-source/`. To reproduce them, make TypeScript available to Node (the 1.8.5 build used TypeScript 5.9.3), run `node thunderbird-source/build.cjs`, then zip the contents of `thunderbird/` with its manifest at the root. No additional libraries are bundled.
- It works only in the message you are writing. Mail you read is never touched, except to save a text you selected and right-clicked.

In Thunderbird, version 1.8.5 turns a Quicktext question or name on a line of its own into a field again (1.8.4 left its tag in the text). From version 1.8.4 a keyword without a sign, such as `pt`, waits for the end of the word: it never goes off inside "ptosis", and `Pt` gives its text a capital. Version 1.8.3 also keeps saved shortcuts working during the first sync. The Chromium build below uses the same batching code as Thunderbird. Its source tag is `github-slashtype-browser-extension`.

## Load Unpacked in Chrome, Brave, Arc, or Chromium (Windows / Linux)

If you are switching from **Text Blaze**, **Magical**, or **TextExpander** on Windows or Linux Chrome/Brave:

1. Clone this repository (`git clone https://github.com/founden-bot/slashtype-browser-extension.git`).
2. Open `chrome://extensions` (or `brave://extensions`), enable **Developer mode**, click **Load unpacked**, and select the `src/` folder.
3. The welcome page opens: type `/thanks` in its box, then make your own snippet. To bring snippets from another app (from version 1.8.0), choose its export file at [slashtype.co/import-snippets](https://slashtype.co/import-snippets?utm_source=github) in the same browser and press Add: Text Blaze, TextExpander CSV, Raycast JSON, Alfred `.alfredsnippets`, Espanso YAML and aText CSV all work, without an account. The file is read in that tab and nothing is uploaded.

> **On macOS?** You don't need any browser extension in Chrome, Arc, Brave, or Safari - the native Swift Mac app expands `/keywords` system-wide across every browser and desktop app with zero browser memory overhead.

## Privacy & Permissions

- Reads at most 128 characters just before your cursor, inside the browser and only to see whether they hold one of your keywords, and compares them with the snippets in the browser's own extension storage.
- After it put in a snippet with blanks, it looks for the next blank in that same box when you press Tab, until the last one is filled in. What you type there is neither kept nor sent.
- The toolbar window shows how much it typed for you today: counted in your browser, never sent.
- Never reads password or email fields, never stores or sends what you type, and answers only real key presses, so a web page cannot trigger a snippet by itself.
- Without a library it sends nothing. Connected to one, it talks only to `slashtype.co` over HTTPS with a key that can read and add snippets, which you can turn off anytime.
- Full security model: [slashtype.co/security](https://slashtype.co/security?utm_source=github)

## Pricing

- **Free:** up to 20 snippets, in your browser without an account, or in a free library that also types them in every app on one Mac or Windows PC.
- **Personal:** **$39 once for life** (or $24 a year, or $3 a month) for as many snippets as you like on up to 5 computers, Mac and Windows mixed, and in the browsers you connect. For up to 3 Macs, the Mac app is also sold on [Setapp](https://slashtype.co/setapp?utm_source=github-slashtype-browser-extension&utm_medium=readme&utm_campaign=mac-editions).
- **Team:** **$240 a year** (or $29 a month), one price for up to 25 computers. See [slashtype.co/pricing](https://slashtype.co/pricing?utm_source=github).

## Coming from Magical or Text Blaze

Read on their own pages on 27 December 2026. We make Slashtype, so the last line says what it does not do.

- **Magical:** its text expander is still in the Chrome Web Store (200,000 users, last updated on 9 December 2026). The company's own website now sells AI agents for healthcare operations: its front page no longer mentions the text expander, and its pricing page leads back to that front page. [What to compare](https://slashtype.co/magical-alternative-mac?utm_source=github)
- **Text Blaze:** a subscription, $2.99 a month billed yearly for one person and $6.99 a month per person for a business, with forms and rules. [What to compare](https://slashtype.co/text-blaze-alternative?utm_source=github)
- **Slashtype:** $39 once. In Edge and Firefox it is this extension. In Chrome it works through the Mac or Windows app, which types in every other app too.
- **What Slashtype does not do:** formatted text, pictures, forms with rules, or filling in a contact's details from the page you are on. If you rely on those, stay with one that has them.

## Free Tools for Switchers

- [Free Local Snippet Format Converter](https://slashtype.co/snippet-converter?utm_source=github) (TextExpander CSV, Raycast JSON, Alfred `.alfredsnippets`, Espanso YAML, aText, macOS `.plist`)
- [Text Blaze alternative](https://slashtype.co/text-blaze-alternative?utm_source=github) · [Magical Alternative for Mac](https://slashtype.co/magical-alternative-mac?utm_source=github) · [TextExpander Alternative](https://slashtype.co/textexpander-alternative?utm_source=github)

## License

MIT

## Pair with Slashtype for macOS (Native Swift Desktop App)

Use this extension alongside **Slashtype** on macOS (Apple Silicon + Intel, macOS 13+, notarized) to sync one snippet library across up to 5 Macs ($39 once for life, no subscription) or up to 25 team Macs ($240/year flat):

- **Direct DMG:** [Slashtype.dmg](https://slashtype.co/download/Slashtype.dmg?utm_source=github-slashtype-browser-extension)
- **Homebrew Cask:** `brew install --cask founden-bot/slashtype/slashtype`
- **Setapp:** [slashtype.co/setapp](https://slashtype.co/setapp?utm_source=github-slashtype-browser-extension&utm_medium=readme&utm_campaign=mac-editions)
- **Localized TextExpander Switcher Guides:** [English](https://slashtype.co/textexpander-alternative) | [Deutsch](https://slashtype.co/de/textexpander-alternative-mac) | [Français](https://slashtype.co/fr/alternative-textexpander-mac) | [Español](https://slashtype.co/es/alternativa-textexpander-mac) | [Nederlands](https://slashtype.co/nl/textexpander-alternatief-mac) | [日本語](https://slashtype.co/ja/textexpander-mac)

## Sync Across Every Device, IDE & Team Inbox

One Slashtype library ($0 free for 20 snippets, **$39 once for life** on up to 5 computers, or **$240/year flat** for 25-computer teams) syncs across:
- **Desktop & Launchers:** [Mac](https://slashtype.co) | [Windows](https://slashtype.co/windows) | [Raycast](https://www.raycast.com/slashtype/slashtype) | [Alfred](https://github.com/founden-bot/alfred-slashtype)
- **Browsers & Editors:** [Edge & Firefox](https://slashtype.co/browser-extension) | [VS Code, Cursor & Windsurf (.vsix)](https://github.com/founden-bot/slashtype-vscode)
- **Team Tools:** [Slack](https://slashtype.co/slack) | [Zendesk](https://slashtype.co/zendesk) | [Crisp](https://slashtype.co/crisp) | [Intercom](https://slashtype.co/intercom) | [LiveChat](https://slashtype.co/livechat) | [Front](https://slashtype.co/front) | [Help Scout](https://slashtype.co/helpscout) | [Missive](https://slashtype.co/missive) | [Pipedrive](https://slashtype.co/pipedrive) | [Trello](https://slashtype.co/trello) | [Gmail](https://slashtype.co/gmail) | [Outlook](https://slashtype.co/outlook)

## Sync Across Every Editor, Browser & Desktop

One Slashtype library ($39 once for up to 5 computers, or $240/year flat for 25-computer teams) syncs across [macOS](https://slashtype.co), [Windows](https://slashtype.co/windows), [Edge & Firefox](https://slashtype.co/browser-extension), [VS Code / Cursor / Windsurf](https://marketplace.visualstudio.com/items?itemName=slashtype.slashtype), [JetBrains IDEs](https://slashtype.co/jetbrains), [Sublime Text](https://slashtype.co/sublime), [Neovim](https://slashtype.co/neovim), [Emacs](https://slashtype.co/emacs), [Slack](https://slashtype.co/slack), [Zendesk](https://slashtype.co/zendesk), and [Intercom](https://slashtype.co/intercom).

## Local-Only Browser EHR & Clinical Charting (Zero Account Required)

From **v1.3.0+** (and **Tab-through `[blanks]` from v1.7.0**), the Slashtype browser extension works without an account and keeps up to 20 templates strictly inside your browser's local storage with zero network requests:

- Works inside browser EHRs (**SimplePractice, JaneApp, TherapyNotes, Practice Better, Elation, Athenahealth**), Gmail, Outlook, Front, and Pipedrive.
- Reads at most 128 characters before the cursor locally in your browser only to match your keywords; never stores or sends what you type.
- **20 zero-PHI clinical charting dot-phrases & interactive Tab-through sandbox:** [slashtype.co/clinical-notes-text-expander-mac](https://slashtype.co/clinical-notes-text-expander-mac?utm_source=github-slashtype-browser-extension)
- **HIPAA / BAA note:** Slashtype does not sign BAAs. Never place patient names or PHI inside snippets; store blank structural shells only.

## 2027 Renewal Comparison & Interactive 20-Snippet Role Packs

- **TextExpander vs Raycast Pro vs Slashtype (2027):** https://slashtype.co/textexpander-vs-raycast-snippets
- **Technical Recruiters & Hiring (20 messages):** https://slashtype.co/recruiting-text-expander-mac
- **Executive Assistants & Chiefs of Staff (20 templates):** https://slashtype.co/executive-assistant-text-expander-mac
- **Multilingual Customer Success (20 templates, EN/DE/FR/ES/NL/JA):** https://slashtype.co/multilingual-customer-success-text-expander-mac

### Localized Guides (日本語 · 한국어 · Deutsch · Français · Español · Nederlands)

- **日本語:** [PhraseExpress代替](https://slashtype.co/ja/phraseexpress-alternative?utm_source=github-slashtype-browser-extension) · [Text Blaze代替](https://slashtype.co/ja/text-blaze-alternative?utm_source=github-slashtype-browser-extension) · [TextExpander代替](https://slashtype.co/ja/textexpander-mac?utm_source=github-slashtype-browser-extension)
- **한국어:** [TextExpander 대안](https://slashtype.co/ko/textexpander-alternative-mac?utm_source=github-slashtype-browser-extension) · [Windows 상용구 입력기](https://slashtype.co/ko/windows-text-expander?utm_source=github-slashtype-browser-extension)
- **Europe:** [DE Text Blaze](https://slashtype.co/de/text-blaze-alternative?utm_source=github-slashtype-browser-extension) · [FR PhraseExpress](https://slashtype.co/fr/alternative-phraseexpress?utm_source=github-slashtype-browser-extension) · [ES PhraseExpress](https://slashtype.co/es/alternativa-phraseexpress?utm_source=github-slashtype-browser-extension) · [NL PhraseExpress](https://slashtype.co/nl/phraseexpress-alternatief?utm_source=github-slashtype-browser-extension)

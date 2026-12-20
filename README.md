# Slashtype for the Browser (Edge, Firefox & Chromium)

[Slashtype](https://slashtype.co/browser-extension?utm_source=github) is a native Swift macOS text expander and companion browser extension that keeps one cloud-synced snippet library across every computer you use. Type `/keyword` in Gmail, Zendesk, Intercom, HubSpot, Salesforce, LinkedIn, Slack web, or any text box and get your full snippet instantly — with `{date}`, `{time}`, `{clipboard}`, `{cursor}`, and `{uuid}` placeholders.

## Official Store Installs

- **Microsoft Edge Add-ons:** [Install Slashtype on Edge](https://microsoftedge.microsoft.com/addons/detail/lpmliicfbpblhgjpckomlainmdkkcbbp)
- **Firefox Add-ons (AMO):** [Install Slashtype on Firefox](https://addons.mozilla.org/addon/slashtype-text-expander/)
- **macOS Native App (works inside Chrome, Arc, Brave, Safari, Terminal, VS Code & Slack — no Chrome extension needed):**
  - [Download notarized Mac app (.dmg)](https://slashtype.co/download/Slashtype.dmg?utm_source=github)
  - [Compare Setapp (3 Macs) and direct (5 Macs)](https://slashtype.co/setapp?utm_source=github-slashtype-browser-extension&utm_medium=readme&utm_campaign=mac-editions)
  - Homebrew: `brew install --cask founden-bot/slashtype/slashtype`
- **Raycast & Alfred:** [Official Raycast Store Extension](https://www.raycast.com/slashtype/slashtype) · [Official Alfred 5 Workflow](https://github.com/founden-bot/alfred-slashtype)

## Load Unpacked in Chrome, Brave, Arc, or Chromium (Windows / Linux)

If you are switching from **Text Blaze**, **Magical**, or **TextExpander** on Windows or Linux Chrome/Brave:

1. Clone this repository (`git clone https://github.com/founden-bot/slashtype-browser-extension.git`).
2. Open `chrome://extensions` (or `brave://extensions`), enable **Developer mode**, click **Load unpacked**, and select the `src/` folder.
3. Click the Slashtype toolbar icon to connect your free library (20 snippets, no card) or import your existing TextExpander CSV, Raycast JSON, Alfred `.alfredsnippets`, Espanso YAML, or aText CSV at [slashtype.co/app/import](https://slashtype.co/app/import?utm_source=github).

> **On macOS?** You don't need any browser extension in Chrome, Arc, Brave, or Safari — the native Swift Mac app expands `/keywords` system-wide across every browser and desktop app with zero browser memory overhead.

## Privacy & Permissions

- Reads only the few characters immediately before your cursor to match saved `/keywords` locally against `browser.storage.local`.
- Never reads `<input type="password">` or `email` fields, never stores or transmits keystrokes, and talks only to `slashtype.co` over HTTPS using a read+add-only key you can revoke anytime.
- Full security model: [slashtype.co/security](https://slashtype.co/security?utm_source=github)

## Pricing

- **Free:** Up to 20 snippets on 1 Mac + unlimited browser extensions, no trial timer.
- **Personal:** **$39 once for life** (no subscription; or $24/yr / $3/mo) for unlimited snippets across up to 5 Macs. For up to 3 Macs, you can also buy the app separately on [Setapp](https://slashtype.co/setapp?utm_source=github-slashtype-browser-extension&utm_medium=readme&utm_campaign=mac-editions).
- **Team:** **$240/year flat** (or $29/mo) for up to 25 team Macs, zero per-seat fees. See [slashtype.co/pricing](https://slashtype.co/pricing?utm_source=github).

## Free Tools for Switchers

- [Free Local Snippet Format Converter](https://slashtype.co/snippet-converter?utm_source=github) (TextExpander CSV, Raycast JSON, Alfred `.alfredsnippets`, Espanso YAML, aText, macOS `.plist`)
- [Text Blaze Alternative for Mac](https://slashtype.co/text-blaze-alternative?utm_source=github) · [Magical Alternative for Mac](https://slashtype.co/magical-alternative-mac?utm_source=github) · [TextExpander Alternative](https://slashtype.co/textexpander-alternative?utm_source=github)

## License

MIT

## Pair with Slashtype for macOS (Native Swift Desktop App)

Use this extension alongside **Slashtype** on macOS (Apple Silicon + Intel, macOS 13+, notarized) to sync one snippet library across up to 5 Macs ($39 once for life, no subscription) or up to 25 team Macs ($240/year flat):

- **Direct DMG:** [Slashtype.dmg](https://slashtype.co/download/Slashtype.dmg?utm_source=github-slashtype-browser-extension)
- **Homebrew Cask:** `brew install --cask founden-bot/slashtype/slashtype`
- **Setapp:** [slashtype.co/setapp](https://slashtype.co/setapp?utm_source=github-slashtype-browser-extension&utm_medium=readme&utm_campaign=mac-editions)
- **Localized TextExpander Switcher Guides:** [English](https://slashtype.co/textexpander-alternative) | [Deutsch](https://slashtype.co/de/textexpander-alternative-mac) | [Français](https://slashtype.co/fr/alternative-textexpander-mac) | [Español](https://slashtype.co/es/alternativa-textexpander-mac) | [Nederlands](https://slashtype.co/nl/textexpander-alternatief-mac) | [日本語](https://slashtype.co/ja/textexpander-mac)

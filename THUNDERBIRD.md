# Using Quicktext replies in Thunderbird with Slashtype

[Deutsch](THUNDERBIRD.de.md)

Want to reuse plain-text replies in Thunderbird and a browser help desk? Test a single reply in an unsent draft before moving a library. Slashtype reads a Quicktext export locally. You can leave Quicktext installed and keep your original file.

## Try it with 12 support replies

1. In Thunderbird 140 or later, open **Add-ons and Themes**, search for **Slashtype**, and check that you have [version 1.8.3 or newer](https://addons.thunderbird.net/thunderbird/addon/slashtype/).
2. Save the [English replies](https://github.com/founden-bot/slashtype-browser-extension/releases/download/thunderbird-1.8.2/support-en.json) or [deutsche Antworten](https://github.com/founden-bot/slashtype-browser-extension/releases/download/thunderbird-1.8.2/support-de.json). The files use the same shortcuts, so choose one language. Both are free to edit and use at work.
3. On the welcome page or under the Slashtype button in a new message, choose **Import from Quicktext**. Pick the JSON file. Open a row to read it, select the replies you want, then choose **Save selected replies**.
4. Type `/steps` in the message body. The English version asks what the customer clicked and what they expected. Try `/nextcheck` to fill in a deadline. Use Tab to move through the blanks. Check every time, commitment and link before sending.

| When you need to… | Try |
| --- | --- |
| Reproduce an issue | `/steps` · `/when` · `/scope` |
| Ask for a cropped screenshot or app details | `/screen` · `/version` |
| Help with a missing email or reset | `/lostmail` · `/noreset` |
| Clarify whether two charges actually posted | `/billcheck` |
| Set the next update or offer a temporary option | `/nextcheck` · `/workaround` |
| Change shifts or check a fix | `/handoff` · `/retest` |

## Use your own Quicktext library

In Quicktext Manager, open **Storage Locations**, choose the storage and export a copy. Choose that JSON or an older Quicktext XML file instead of the sample. The preview shows the shortcut it will use. A template with no shortcut gets one from its name. For example, “Payment reminder” becomes `/payment-reminder`. A conflicting saved shortcut stays as it was.

For example, `Hi [[TO=firstname]], your case [[INPUT=Case number]] is [[INPUT=Status|select|open;resolved]].` becomes `Hi [first name], your case [Case number] is [Status].` In the draft, type a name, press Tab, type a number, press Tab again and type the status. Sender details and selected text also become manual fields. Each occurrence is filled separately.

The preview highlights fields. Replies that still show double brackets start unchecked in the Thunderbird add-on. Inspect them before selecting them. Tags inside words may stay literal.

| What your reply uses | What to check in Slashtype 1.8.3 |
| --- | --- |
| Plain text or HTML | The text comes over. Check spacing and links. Formatting is lost. |
| Recipient details and questions | Type the name or answer and press Tab for the next field. Type choices manually. Defaults and menus stay in Quicktext. |
| Clipboard, date or time | Check what will appear in a draft. A clipboard placeholder can insert sensitive text. |
| Subjects or attached files | Add them manually or keep these templates in Quicktext. |
| Scripts or fetching files | These templates are skipped. Keep them in Quicktext. |

The file stays on your computer. Up to 20 replies work locally without an account. The three examples use three of those places until you replace them. You can keep a smaller selection, or let extra replies wait locally. Connecting a library syncs selected replies to Slashtype. When there is room, sync again. [Personal and team options](https://slashtype.co/pricing?utm_source=github-thunderbird&utm_medium=guide&utm_campaign=quicktext) include Personal at $39 once for unlimited snippets. You can also use the sample files offline without buying anything.

## Check a large export before you move it

The optional [Quicktext import check](skills/check-quicktext-import/SKILL.md) runs with Node.js. It uses the same reader as the add-on and prints counts only. You can run it directly from the repository root, even with no internet connection.

```sh
node skills/check-quicktext-import/scripts/check.mjs skills/check-quicktext-import/assets/support-en.json 3
```

Replace the file path with your local export. The final number means how many of the 20 places are taken, including examples you intend to keep. Omit it if you only want the file counts. The add-on itself checks collisions with your existing replies. A file can contain up to 1,000 replies and 1,000,000 bytes.

For a local assistant that supports Agent Skills, copy the complete `skills/check-quicktext-import` directory to its skills folder. Ask “How many of my exported Quicktext replies fit if I keep the three examples?” Give a local file path only. For a remote assistant, use the local command yourself and share only counts you are comfortable disclosing.

For help, [open an issue](https://github.com/founden-bot/slashtype-browser-extension/issues) with your Thunderbird version, add-on version, operating system and a made-up example. Keep real exports, customer emails and logins private.

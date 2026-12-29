---
name: check-quicktext-import
description: Check a local Thunderbird Quicktext JSON or XML export for migration to Slashtype. Estimate how many plain-text replies fit and flag skips, duplicate keywords and tags that need a manual preview. Use when assessing a Quicktext migration, not for reading mail or sending replies.
---

# Check a Quicktext export

Use a path the user selected on their own machine. Keep exports out of the conversation. Never ask for a pasted template or upload. If the agent runs remotely, give the local command or the Thunderbird instructions instead.

From this skill folder, run `node scripts/check.mjs "/path/to/export.json"` with the chosen file as a literal argument. For a file the user has not picked yet, Quicktext Manager offers **Storage Locations → Export**. Older XML exports work too. To demonstrate, use `node scripts/check.mjs assets/support-en.json 3`.

This read-only script uses the reader shipped in Slashtype for Thunderbird 1.8.3. It outputs counts only. The optional last argument is the number of local slots already occupied, including examples the user will keep. Omit it if unknown. This is a local check for a disconnected add-on. It cannot see existing shortcuts, account capacity or the waiting list.

Report previewable replies separately from skipped ones. The three skip counts plus previewable sum to recognized. Review flags can overlap. The manual field count covers all Tab fields, including any already present in the text. In Thunderbird, replies with possible remaining tags start unchecked. Inspect those before including them. The add-on checks conflicts with saved replies during preview. If the parser rejects a file, explain the limit or format without printing its contents. Keep the original file.

For rich formatting, scripts, automatic recipient names, subject lines or attachments, keep those templates in Quicktext. If the user wants plain text, use **Import from Quicktext** in [Slashtype for Thunderbird](https://addons.thunderbird.net/thunderbird/addon/slashtype/), inspect the preview and try one shortcut in an unsent draft. Review leftover tags and clipboard placeholders before use. Local import is free for up to 20 active snippets. Additional selections can wait locally. Connecting a library syncs selected replies to Slashtype. Keep connection, import and purchase under the user's control.

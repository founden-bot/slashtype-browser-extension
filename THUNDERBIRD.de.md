# Quicktext-Vorlagen in Thunderbird mit Slashtype nutzen

[English](THUNDERBIRD.md)

Probiere zuerst eine Antwort in einem Entwurf aus. Du kannst Quicktext installiert lassen. Slashtype liest eine Kopie deines Exports und verändert die Originaldatei nicht.

## Zwölf Antworten für den Kundensupport

1. Öffne in Thunderbird ab Version 140 **Add-ons und Themes**. Suche nach [Slashtype](https://addons.thunderbird.net/de/thunderbird/addon/slashtype/) und installiere Version 1.8.3 oder neuer.
2. Lade die [deutschen Antworten](https://github.com/founden-bot/slashtype-browser-extension/releases/download/thunderbird-1.8.2/support-de.json) herunter. Die [englischen Antworten](https://github.com/founden-bot/slashtype-browser-extension/releases/download/thunderbird-1.8.2/support-en.json) haben dieselben Kürzel. Wähle eine Sprache.
3. Klicke auf der Willkommensseite oder beim Schreiben einer neuen Nachricht unter **Slashtype** auf **Aus Quicktext importieren**. Öffne die JSON-Datei. Klicke auf eine Antwort, um ihren Text zu prüfen. Markiere die gewünschten Antworten und klicke auf **Auswahl speichern**.
4. Tippe `/steps` in den Nachrichtentext. Die Antwort fragt, welche Schritte dem Fehler vorausgingen und welches Ergebnis die Person erwartet hat.

| Anliegen | Kürzel |
| --- | --- |
| Schritte, Zeitpunkt und Umfang eines Fehlers klären | `/steps`, `/when`, `/scope` |
| Um ein Bildschirmfoto oder die Versionsnummer bitten | `/screen`, `/version` |
| Fehlende E-Mail oder fehlenden Link zum Zurücksetzen klären | `/lostmail`, `/noreset` |
| Nach einer möglichen Doppelbuchung fragen | `/billcheck` |
| Nächste Rückmeldung oder Zwischenlösung anbieten | `/nextcheck`, `/workaround` |
| Einen Fall übergeben oder eine Korrektur testen lassen | `/handoff`, `/retest` |

Prüfe vor dem Senden alle Zusagen und Termine. Mit der Tabulatortaste springst du zum nächsten Feld in eckigen Klammern.

## Eigene Vorlagen übernehmen

Exportiere in Quicktext eine Kopie deiner Vorlagen. Wähle beim Import die JSON-Datei oder eine ältere XML-Datei anstelle der Beispieldatei aus. Slashtype zeigt vor dem Speichern das jeweilige Kürzel an. Ein bereits belegtes Kürzel bleibt unverändert.

Aus `Hallo [[TO=firstname]], deine Anfrage [[INPUT=Nummer]] ist [[INPUT=Status]].` wird `Hallo [first name], deine Anfrage [Nummer] ist [Status].` Tippe den Namen ein und springe mit der Tabulatortaste zur Nummer und zum Status. Werte aus Auswahllisten gibst du selbst ein. Die Vorschau hebt die Felder hervor. Antworten mit doppelten eckigen Klammern sind zunächst nicht ausgewählt. Prüfe sie vor dem Speichern.

Slashtype übernimmt den reinen Text. Prüfe bei HTML-Vorlagen die Abstände und Links. Für Formatierungen, automatisch eingefügte Empfängernamen, Betreffzeilen und Anhänge kannst du weiter Quicktext nutzen. Vorlagen, die Skripte ausführen oder Dateien nachladen, überspringt Slashtype.

Ohne Konto kannst du 20 Antworten kostenlos in Thunderbird nutzen. Die drei Beispiele zählen mit, solange du sie behältst. Mit **Unveränderte Beispiele ersetzen** gibst du ihre Plätze frei. Weitere ausgewählte Antworten warten auf deinem Computer. Wenn du eine Bibliothek verbindest, werden die ausgewählten Antworten synchronisiert, soweit Platz ist. Die Datei selbst bleibt auf deinem Computer.

[Anleitung und Preise auf Deutsch](https://slashtype.co/de/thunderbird-textbausteine?utm_source=github-thunderbird&utm_medium=guide&utm_campaign=quicktext)

Bei Problemen helfen die Versionen von Thunderbird und Slashtype, das Betriebssystem und ein frei erfundenes Beispiel in einer [Fehlermeldung](https://github.com/founden-bot/slashtype-browser-extension/issues). Bitte veröffentliche keine echten E-Mails, Zugangsdaten oder Exportdateien.

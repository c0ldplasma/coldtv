# ColdTV auf einem Samsung-Fernseher installieren

ColdTV gibt es nicht im Samsung-Store. Deshalb installierst du es einmal vom Computer aus, danach aktualisiert es sich
selbst.

**Du brauchst**

- einen Samsung-Fernseher ab Baujahr 2018
- einen Computer (Windows, Mac oder Linux) im selben Netzwerk wie der Fernseher
- ein Samsung-Konto
- die Datei [`ColdTV.wgt`](https://github.com/c0ldplasma/coldtv/releases/latest/download/ColdTV.wgt)

Das Ganze dauert etwa 15 Minuten.

## 1. IP-Adresse deines Computers herausfinden

Der Fernseher fragt im nächsten Schritt danach. Sie sieht zum Beispiel so aus: `192.168.178.20`.

- **Windows:** Einstellungen → Netzwerk und Internet → Eigenschaften deines Netzwerks → IPv4-Adresse
- **Mac:** Systemeinstellungen → WLAN → Details … neben deinem Netzwerk → IP-Adresse

## 2. Entwicklermodus am Fernseher einschalten

1. Drücke **Home** und öffne **Apps**.
2. Tippe **1 2 3 4 5**. Hat deine Fernbedienung keine Zifferntasten, drücke zuerst die Taste **123**. Passiert nichts, geh in
   Apps nach unten zu den **App-Einstellungen** und tippe es dort.
3. Schalte im Fenster, das sich öffnet, den **Entwicklermodus** (Developer mode) ein, gib bei **Host PC IP** die IP-Adresse
   deines Computers ein und drücke **OK**.
4. **Zieh den Stecker des Fernsehers für 30 Sekunden.** Ausschalten mit der Fernbedienung reicht nicht.

## 3. ColdTV installieren

1. Lade **Apps2Samsung** von der [Download-Seite](https://github.com/Apps2Samsung/Apps2Samsung/releases/latest) und öffne es:
   für Windows die `win-x64.msi`, für den Mac die `macos-arm64.dmg` (Apple-Chip) oder `macos-x64.dmg` (Intel). Das ist ein
   kostenloses Open-Source-Programm von anderen Entwicklern.
2. Es sollte deinen Fernseher finden. Wenn nicht, wähle im Menü **⋯** den Punkt **Add TV by IP…**.
3. Wähle **Install a file…** und dann `ColdTV.wgt`.
4. Melde dich mit deinem Samsung-Konto an, wenn du danach gefragt wirst. Samsung erstellt dann ein Zertifikat für deinen
   Fernseher. Das braucht jede App, die so installiert wird.

## 4. Anmelden

Öffne ColdTV am Fernseher, scanne den Code mit dem Handy und bestätige die Anmeldung bei Twitch.

## Wenn etwas nicht klappt

| Problem | Was hilft |
| --- | --- |
| Der Fernseher wird nicht gefunden oder lehnt die Verbindung ab | Prüfe, ob beide im selben Netzwerk sind und am Fernseher noch die IP-Adresse deines Computers steht. Zieh den Stecker des Fernsehers für zwei Minuten. |
| Am Fernseher steht die falsche IP-Adresse | Tippe in Apps noch einmal 1 2 3 4 5, ändere sie und zieh den Stecker. |
| Windows blockiert Apps2Samsung, ohne dass du es öffnen kannst | Das ist die „Intelligente App-Steuerung“ (Smart App Control). Schalte sie dafür nicht aus, sondern nimm einen anderen Computer. |
| „Author certificate not match“ | Entferne ColdTV vom Fernseher und installiere es noch einmal. Danach musst du dich neu anmelden. |
| Bei der Samsung-Anmeldung steht „Access denied“ | Öffne den Anmelde-Link in einem anderen Browser als Firefox. |

# Private Kalender einblenden (Google, iCloud, Outlook …)

Unter **Kalender → Meine Kalender → „+ Kalender verbinden“** lassen sich private Kalender in den TechDesk-Kalender
einblenden. Dann stehen dienstliche und private Termine in einem Kalender (Kalender, Startseite „Nächste 14 Tage“).

## So funktioniert es

- **Nur lesen.** TechDesk ändert oder löscht nie etwas im Original-Kalender. Termine aus verbundenen Kalendern lassen sich in
  TechDesk ansehen, aber nicht bearbeiten. Geändert wird im Original, beim nächsten Abgleich übernimmt TechDesk die Änderung.
- **Kein TechDesk-Server.** Die App holt die Termine direkt vom Gerät aus und speichert sie nur dort (IndexedDB).
- **Zeitraum:** 3 Monate zurück bis gut ein Jahr voraus. Serientermine (Geburtstage, Training …) werden einzeln aufgelöst.
- **Abgleich:** beim Öffnen von Kalender oder Startseite automatisch, höchstens alle 30 Minuten, oder per „↻ Abgleichen“.
- Jeder Kalender bekommt eine eigene Farbe und lässt sich mit „anzeigen“ aus- und einblenden.
- Private Termine zählen **nicht** als Urlaub oder Arbeitszeit und werden beim „Export .ics“ nicht mit exportiert.

## Drei Wege

| Weg | Für | Hinweis |
|---|---|---|
| **Google Kalender** | privates Google-Konto | Anmeldung bei Google, Kalender auswählen. Braucht einmalig eine Client-ID (siehe unten). |
| **Kalender-Abo (Link)** | iCloud (öffentlicher Kalender), Outlook.com (veröffentlichter Kalender), Nextcloud … | Funktioniert nur, wenn der Anbieter den direkten Abruf aus Web-Apps erlaubt (CORS). Sonst zeigt TechDesk einen Hinweis. Googles „Privatadresse im iCal-Format“ erlaubt das **nicht** – dafür den Weg „Google Kalender“ nehmen. |
| **ICS-Datei** | alles andere | Kalender als .ics exportieren und auswählen. Zum Aktualisieren eine neue Datei wählen. |

## Google: Client-ID einrichten (einmalig)

Google verlangt für den Zugriff auf Kalender eine eigene „OAuth-Client-ID“. Sie ist kein Geheimnis (öffentlicher Client),
ein Passwort oder Schlüssel wird nicht gebraucht.

1. <https://console.cloud.google.com> öffnen, oben **Neues Projekt** anlegen, z. B. `TechDesk`.
2. **APIs & Dienste → Bibliothek → „Google Calendar API“ → Aktivieren.**
3. **APIs & Dienste → OAuth-Zustimmungsbildschirm** (bzw. „Google Auth Platform“):
   - Nutzertyp **Extern**, App-Name `TechDesk`, eigene E-Mail als Support- und Entwickler-Kontakt.
   - Bereich (Scope) `https://www.googleapis.com/auth/calendar.readonly` hinzufügen.
   - Status **Testen** lassen und unter **Testnutzer** die privaten Google-Konten eintragen, die TechDesk nutzen (bis zu 100).
     Ohne Google-Prüfung zeigt Google beim Anmelden den Hinweis „Google hat diese App nicht überprüft“ → *Weiter*.
4. **APIs & Dienste → Anmeldedaten → Anmeldedaten erstellen → OAuth-Client-ID**
   - Anwendungstyp **Webanwendung**
   - Autorisierte JavaScript-Quellen: `https://techdesk-service.github.io` (zum Testen zusätzlich `http://localhost:5173`)
   - Weiterleitungs-URIs: keine nötig.
5. Die angezeigte Client-ID (`…apps.googleusercontent.com`) an TechDesk übergeben – eine der beiden Möglichkeiten:
   - **für alle:** im GitHub-Repository unter *Settings → Secrets and variables → Actions → Variables* die Variable
     `VITE_GOOGLE_CLIENT_ID` anlegen. Ab dem nächsten Deploy ist sie fest eingebaut.
   - **nur für dieses Gerät:** im Dialog „Kalender verbinden → Google Kalender“ ins Feld *Google Client-ID* eintragen.

## Datenschutz

- Das Google-Zugriffstoken gilt höchstens eine Stunde und liegt nur im Sitzungsspeicher des Browsers. Nach Ablauf meldet
  sich TechDesk beim nächsten „Abgleichen“ wieder an (meist ohne Rückfrage). „Von Google abmelden“ widerruft es sofort.
- Gespeichert werden nur Titel, Zeit, Ort und Notiz der Termine – auf dem Gerät, nicht bei Multivac.
- Termine verbundener Kalender sind in der **Sicherung** (Backup-Datei) enthalten, damit sie auch auf dem zweiten Gerät da sind.
- Kalender entfernen (✕) löscht alle seine Termine aus TechDesk.

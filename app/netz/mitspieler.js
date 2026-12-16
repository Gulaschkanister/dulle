// Mitspieler-Seite (Spec 010): hält die letzte Sicht und den Tisch, schickt Aktionen. Kein DOM.
// Auch der Gastgeber spielt über diese Klasse (über einen Speicher-Kanal).
import { beweisWeiter } from "./raum.js";
/** So viele Ereignisse je Nachricht beim Abgleich. */
const PAKET = 300;
export class Mitspieler {
    kanal;
    o;
    tisch = null;
    sicht = null;
    platz = null;
    meldung = null;
    hinweis = null;
    /** Wann der Hinweis kam (lokale Uhr): Die Oberfläche blendet ihn nach ein paar Sekunden aus. */
    hinweisSeit = 0;
    verbunden = true;
    letzteSeq = 0;
    halloGesendet = false;
    /** Spec 027: Gastgeber dieser Verbindung, der sich ausgewiesen hat, und ob er zum gemerkten Tisch gehört. */
    ausgewiesen = null;
    vertraut = false;
    /** Spec 021 B: Bestand kommt in Paketen; gesammelt bis zum letzten. */
    bestand = [];
    beiAenderung = null;
    /** Seit wann die Verbindung weg ist (lokale Uhr), sonst null. */
    wegSeit = null;
    wackelt = false;
    constructor(kanal, o = {}) {
        this.kanal = kanal;
        this.o = o;
        this.ausgewiesen = o.gastgeber ?? null;
        // Spec 021 G: Antworten auf die Frage an den Gastgeber gehen an die wartende Prüfung, nicht in den Spielstand.
        kanal.beiNachricht((n) => { if (!beweisWeiter(kanal, n))
            void this.nimm(n); });
        kanal.beiStatus((s) => {
            this.wackelt = s === "wackelt";
            this.verbunden = s !== "zu";
            if (s === "zu" && this.wegSeit === null)
                this.wegSeit = Date.now();
            this.geaendert();
        });
    }
    /** Spec 012: Stand aus einer früheren Verbindung übernehmen (nach Neuladen oder vor der Rückkehr). */
    uebernimmStand(tisch, sicht) {
        if (!this.tisch && tisch)
            this.tisch = tisch;
        if (!this.sicht && sicht)
            this.sicht = sicht;
    }
    async nimm(n) {
        switch (n.t) {
            case "tisch":
                if (!this.halloGesendet && this.o.pruefeGastgeber) {
                    this.halloGesendet = true;
                    if (!await this.o.pruefeGastgeber(n.tisch, this.kanal)) {
                        this.meldung = "Dieser Tisch passt nicht zur Einladung. Bitte den Gastgeber um einen neuen Link.";
                        this.kanal.schliessen();
                        break;
                    }
                    // Die Prüfung hat genau diesen Schlüssel auf dieser Verbindung bestätigt (Spec 021 G).
                    this.ausgewiesen = { tischId: n.tisch.tischId, nummer: n.tisch.nummer ?? 1, schluessel: n.tisch.gastgeberSchluessel };
                    this.halloGesendet = false;
                }
                // Spec 027: Nach der ersten Tisch-Info bleibt der Tisch dieser Verbindung fest. Nennt der Gastgeber später einen anderen
                // Tisch oder Schlüssel, stimmt etwas nicht: Nachricht verwerfen, Verbindung trennen, nichts merken.
                if (this.o.vertraut && this.tisch && this.halloGesendet
                    && (n.tisch.tischId !== this.tisch.tischId || n.tisch.gastgeberSchluessel !== this.tisch.gastgeberSchluessel)) {
                    this.vertraut = false;
                    this.meldung = "Dieser Tisch passt nicht zur Einladung. Bitte den Gastgeber um einen neuen Link.";
                    this.kanal.schliessen();
                    break;
                }
                this.tisch = n.tisch;
                if (n.tisch.ich)
                    this.platz = n.tisch.ich;
                if (!this.halloGesendet) {
                    // Einmal pro Verbindung: mit Token zurück an den alten Platz, sonst nur Hallo.
                    this.halloGesendet = true;
                    // Spec 027: Token und Schlüssel nur an den Gastgeber des eigenen Tischs. Sonst ist man hier ein neuer Gast.
                    this.vertraut = this.o.vertraut ? this.o.vertraut(n.tisch, this.ausgewiesen, this.o.nachfolgerErlaubt === true) : true;
                    if (this.o.version)
                        this.senden({ t: "version", v: this.o.version });
                    if (this.vertraut) {
                        const eigener = await this.o.schluesselFuer?.(n.tisch.tischId);
                        if (eigener)
                            this.senden({ t: "schluessel", s: eigener });
                        const token = this.o.tokenFuer?.(n.tisch.tischId);
                        if (token && !this.platz)
                            this.senden({ t: "hallo", token });
                    }
                }
                if (this.vertraut && this.ausgewiesen)
                    this.o.merkeTisch?.(n.tisch, this.ausgewiesen);
                break;
            case "sitzt":
                this.platz = n.platz;
                this.meldung = null;
                // Spec 027: Das Token eines fremden Tischs überschreibt nie das gemerkte des eigenen.
                if (this.tisch && this.vertraut)
                    this.o.merkeToken?.(n.token, this.tisch, this.ausgewiesen);
                break;
            case "sicht":
                // Fehlt eine Nummer, ist etwas verloren gegangen: Sicht neu anfordern (netz-sicherheit, Regel 4).
                if (this.letzteSeq !== 0 && n.seq !== this.letzteSeq + 1 && n.seq > this.letzteSeq) {
                    this.letzteSeq = n.seq;
                    this.sicht = n.sicht;
                    this.senden({ t: "neu" });
                    break;
                }
                if (n.seq <= this.letzteSeq)
                    break;
                this.letzteSeq = n.seq;
                this.sicht = n.sicht;
                break;
            case "abgelehnt":
                this.meldung = n.grund;
                // Ein älterer Hinweis („bestätigt gleich …“) widerspräche der Ablehnung.
                this.hinweis = null;
                break;
            case "hinweis":
                this.hinweis = n.text;
                this.hinweisSeit = Date.now();
                break;
            case "runde":
                await this.o.uebernimm?.(n.ereignisse);
                break;
            case "bestand": {
                const t = this.tisch;
                if (!t || !this.o.ergaenzung || !Array.isArray(n.ids))
                    break;
                this.bestand.push(...n.ids);
                if (n.weiter)
                    break;
                const ids = new Set(this.bestand);
                this.bestand = [];
                const fehlen = await this.o.ergaenzung(t.rundeId, ids, t.sitzungId);
                // Spec 021 G4: Die letzte Nachricht schließt den Abgleich (auch ohne Ereignisse).
                for (let i = 0; i < fehlen.length || i === 0; i += PAKET) {
                    const teil = fehlen.slice(i, i + PAKET);
                    this.senden({ t: "ergaenzung", ereignisse: teil, ...(i + PAKET >= fehlen.length ? { fertig: true } : {}) });
                }
                break;
            }
            case "uebergabe":
                if (this.tisch)
                    await this.o.uebergabe?.(n.zustand, this.tisch);
                break;
        }
        if (this.tisch && this.platz)
            this.o.merkeStand?.(this.tisch, this.sicht);
        this.geaendert();
    }
    wahl(w) { this.senden({ t: "wahl", wahl: w }); }
    zuruecknehmen() { this.senden({ t: "zuruecknehmen" }); }
    bestaetige(platz) { this.senden({ t: "bestaetige", platz }); }
    /** Spec 025: Gerätewechsel ablehnen bzw. die eigene Bestätigung zurücknehmen. */
    lehneAb(platz) { this.senden({ t: "lehneAb", platz }); }
    bestaetigungZurueck(platz) { this.senden({ t: "bestaetigungZurueck", platz }); }
    /** Tisch verlassen: Verbindung schließen. */
    trennen() { this.kanal.schliessen(); }
    // Wer erneut wählt, sieht die alte Meldung (z. B. „abgelehnt“) nicht mehr (Spec 025).
    waehle(spielerId) { this.meldung = null; this.hinweis = null; this.senden({ t: "platz", spielerId }); }
    neuAmTisch(name) { this.meldung = null; this.senden({ t: "platz", neuerName: name }); }
    /** Spec 017: den eigenen Namen ändern. */
    umbenennen(name) {
        this.meldung = null;
        this.senden({ t: "umbenennen", name });
    }
    /** Spec 038: „Passt“ – einverstanden mit den Regeln dieser Kennung. */
    regelnOk(kennung) { this.meldung = null; this.senden({ t: "regelnOk", kennung }); }
    /** Spec 016: Ein Spiel von Hand eintragen (zwischen zwei Spielen). Der Gastgeber rechnet die Punkte. */
    eintragBeginnt() { this.meldung = null; this.senden({ t: "eintragBeginnt" }); }
    eintragAbbrechen() { this.senden({ t: "eintragAbgebrochen" }); }
    eintragen(eingabe, korrigiere) {
        this.meldung = null;
        this.senden({ t: "eintragen", eingabe, ...(korrigiere !== undefined ? { korrigiere } : {}) });
    }
    /** Eine Ablehnung bleibt sichtbar, bis man das Nächste tut. */
    aktion(a) { this.hinweis = null; this.meldung = null; this.senden({ t: "aktion", aktion: a }); }
    senden(n) {
        this.kanal.senden(n);
    }
    geaendert() {
        this.beiAenderung?.();
    }
}
//# sourceMappingURL=mitspieler.js.map
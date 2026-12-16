// Zustand und Abläufe der Oberfläche (Spec 001). Die Wahrheit liegt im Speicher; nach jeder Änderung
// werden Ereignisse neu geladen, die Projektion neu berechnet und der aktuelle Bildschirm neu gezeichnet.
import { erzeugeEreignis } from "../kern/erzeugen.js";
import { projiziere, zusammenfuehrungenAus } from "../kern/projektion.js";
import { neueUlid } from "../kern/ulid.js";
import { h } from "./dom.js";
export const RUECKGAENGIG_MS = 5000;
const AUSSTEHEND = "dulle.ausstehend";
export class App {
    speicher;
    kennung;
    wurzel;
    routen;
    ereignisse = [];
    projektion = {};
    blatt = null;
    ausstehend = null;
    updateBereit = null;
    hinweisHomeBildschirm = false;
    /** Spec 022 B: Behält der Browser die Daten dauerhaft? (`navigator.storage.persist()`, bei jedem Start neu gefragt) */
    persistenz = "dauerhaft";
    /** Spec 017: Android/Chrome bietet das Installieren an (`beforeinstallprompt`); null, wenn nicht oder schon installiert. */
    installAngebot = null;
    /** Spec 017: Läuft Dulle schon als installierte App (vom Startbildschirm)? */
    alsApp = false;
    meldung = null;
    meldungArt = "fehler";
    /** Nur beim allerersten Zeichnen true: Dann springt der Start direkt in einen offenen Abend. */
    ersteAnsicht = true;
    timer;
    constructor(speicher, 
    /** Spec 028: Geräte-ID je Runde (und die feste aus früheren Fassungen). */
    kennung, wurzel, routen) {
        this.speicher = speicher;
        this.kennung = kennung;
        this.wurzel = wurzel;
        this.routen = routen;
    }
    async start() {
        // Ein beim Schließen noch nicht gespeichertes Spiel wird jetzt gespeichert.
        const rest = leseLokal(AUSSTEHEND);
        if (rest) {
            await this.speicher.fuegeHinzu([rest.ereignis]);
            schreibeLokal(AUSSTEHEND, null);
        }
        await this.ladeNeu();
        addEventListener("hashchange", () => void this.navigiert());
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "hidden")
                void this.festschreiben();
        });
        addEventListener("pagehide", () => void this.festschreiben());
        this.zeichne();
    }
    // ---------- Daten ----------
    async ladeNeu() {
        this.ereignisse = await this.speicher.alle();
        this.projektion = projiziere(this.ereignisse);
    }
    /** Projektion inklusive eines noch nicht gespeicherten Spiels, damit es sofort im Spielblock steht. */
    get sicht() {
        return this.ausstehend ? projiziere([...this.ereignisse, this.ausstehend.ereignis]) : this.projektion;
    }
    runde(id) {
        return this.sicht[id];
    }
    sitzung(id) {
        for (const runde of Object.values(this.sicht)) {
            const sitzung = runde.sitzungen[id];
            if (sitzung)
                return { runde, sitzung };
        }
        return undefined;
    }
    /** Spec 028: Kennung dieses Geräts in der Runde (für neue Ereignisse und als Gastgeber). */
    geraetFuer(rundeId) { return this.kennung.fuer(rundeId); }
    /** Spec 028: Schreibt dieses Gerät mit dieser Kennung (Kennung der Runde oder feste aus alten Ereignissen)? */
    istHier(geraet, rundeId) { return this.kennung.istHier(geraet, rundeId); }
    /** Spec 026: Wizard-Partie mit ihrer Runde. */
    partie(id) {
        for (const runde of Object.values(this.sicht)) {
            const partie = runde.wizard[id];
            if (partie)
                return { runde, partie };
        }
        return undefined;
    }
    /** Spec 026: Laufende Wizard-Partie, die dieses Gerät schreibt (die jüngste). */
    offenePartie(rundeId) {
        return Object.values(this.sicht)
            .filter((r) => rundeId === undefined || r.id === rundeId)
            .flatMap((runde) => Object.values(runde.wizard).filter((p) => !p.beendet && !p.verworfen && this.istHier(p.schreibendesGeraet, runde.id)).map((partie) => ({ runde, partie })))
            .sort((a, b) => (a.partie.id < b.partie.id ? 1 : -1))[0];
    }
    /** Offener Abend; mit nurHier nur einer, den dieses Gerät schreibt (Spec 016: genau ein Gerät schreibt). */
    offeneSitzung(rundeId, nurHier = false, ausserRunde) {
        const kandidaten = Object.values(this.sicht)
            // Ohne bestimmte Runde zählt ein Übungsabend nie als „offener Abend“ (Spec 039: auch nach dem Einspielen einer Sicherung).
            .filter((r) => (rundeId === undefined ? !r.uebung : r.id === rundeId) && r.id !== ausserRunde)
            .flatMap((runde) => Object.values(runde.sitzungen).filter((s) => !s.abgeschlossen && !s.verworfen && (!nurHier || this.istHier(s.schreibendesGeraet, runde.id))).map((sitzung) => ({ runde, sitzung })));
        return kandidaten.sort((a, b) => (a.sitzung.id < b.sitzung.id ? 1 : -1))[0];
    }
    /**
     * Erzeugt und speichert sofort ein Ereignis. Ein noch ausstehendes Spiel wird vorher gespeichert,
     * damit die Reihenfolge (seq) stimmt.
     */
    async speichere(typ, daten, ort) {
        await this.festschreiben();
        const ereignis = this.baue(typ, daten, ort);
        if (!ereignis)
            return null;
        // Spec 028: Eine neu erzeugte Kennung der Runde ist gespeichert, bevor ein Ereignis mit ihr gespeichert wird.
        try {
            await this.kennung.gespeichert();
        }
        catch {
            this.melde("Dulle konnte gerade nichts speichern. Bitte noch einmal versuchen.");
            return null;
        }
        await this.speicher.fuegeHinzu([ereignis]);
        await this.ladeNeu();
        this.zeichne();
        return ereignis;
    }
    /** Baut ein geprüftes Ereignis, ohne es zu speichern. Bei Fehlern erscheint eine Meldung. */
    baue(typ, daten, ort) {
        const runde = this.projektion[ort.runde];
        const sitzung = ort.sitzung ? runde?.sitzungen[ort.sitzung] : undefined;
        const wizard = ort.sitzung ? runde?.wizard[ort.sitzung] : undefined;
        const ergebnis = erzeugeEreignis(typ, daten, {
            rundeId: ort.runde,
            geraet: this.geraetFuer(ort.runde),
            ...(ort.sitzung ? { sitzungId: ort.sitzung } : {}),
            hoechsteSeq: sitzung?.hoechsteSeq ?? wizard?.hoechsteSeq ?? 0,
            runde,
            sitzung,
            wizard,
            zusammenfuehrungen: zusammenfuehrungenAus(this.ereignisse, ort.runde),
        });
        if (!ergebnis.ok) {
            this.melde(ergebnis.fehler[0] ?? "Das ging nicht.");
            return null;
        }
        return ergebnis.wert;
    }
    /** Merkt ein Spiel 5 Sekunden lang vor (Rückgängig), danach wird es gespeichert. */
    async vormerken(ereignis, text, entwurf) {
        await this.festschreiben();
        this.ausstehend = { ereignis, text, entwurf };
        schreibeLokal(AUSSTEHEND, this.ausstehend);
        this.timer = setTimeout(() => void this.festschreiben(), RUECKGAENGIG_MS);
    }
    async festschreiben() {
        clearTimeout(this.timer);
        const ausstehend = this.ausstehend;
        if (!ausstehend)
            return;
        this.ausstehend = null;
        await this.kennung.gespeichert().catch(() => undefined);
        await this.speicher.fuegeHinzu([ausstehend.ereignis]);
        schreibeLokal(AUSSTEHEND, null);
        await this.ladeNeu();
        this.zeichne();
    }
    /** Rückgängig: Das vorgemerkte Spiel wird verworfen, ohne je gespeichert worden zu sein. */
    rueckgaengig() {
        clearTimeout(this.timer);
        const weg = this.ausstehend;
        this.ausstehend = null;
        schreibeLokal(AUSSTEHEND, null);
        return weg;
    }
    // ---------- Oberfläche ----------
    geheZu(pfad) {
        const ziel = `#${pfad}`;
        if (location.hash === ziel)
            this.zeichne();
        else
            location.hash = ziel;
    }
    async navigiert() {
        this.blatt = null;
        // Spec 018 (Erstnutzer): Wer den Abend verlässt, nimmt „Rückgängig“ nicht mit; das vorgemerkte Spiel gilt dann.
        if (this.ausstehend && !location.hash.startsWith("#/abend/"))
            await this.festschreiben();
        // Seitenwechsel (Spec 006): Filzkopf bleibt, Inhalt blendet per CSS ein. Bewusst keine View Transitions:
        // Sie haben WebKit in den Tests abstürzen lassen (siehe CLAUDE.md, Fallstricke).
        this.seitenwechsel = true;
        this.zeichne();
    }
    seitenwechsel = false;
    blattHuelle = null;
    zeigeBlatt(inhalt) {
        this.blatt = inhalt;
        this.zeichne();
        if (inhalt)
            this.wurzel.querySelector(".blatt input, .blatt button")?.focus();
    }
    melde(text, art = "fehler") {
        this.meldung = text;
        this.meldungArt = art;
        this.zeichne();
    }
    zeichne() {
        const fokus = document.activeElement?.dataset["fokus"];
        // Cursor in Textfeldern behalten, damit Live-Vorschauen beim Tippen nicht springen (Spec 020).
        const feld = document.activeElement;
        const auswahl = feld && typeof feld.selectionStart === "number" ? [feld.selectionStart, feld.selectionEnd ?? feld.selectionStart] : null;
        const teile = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
        const ansicht = this.routen(teile)(this, teile);
        const knoten = [ansicht];
        if (this.blatt) {
            // Dieselbe Hülle über das Neuzeichnen hinweg: Sonst startet die Einblend-Animation bei jedem Neuzeichnen neu, und
            // über einem Tisch, der oft neu zeichnet, bleibt das Blatt halb durchsichtig oder unten aus dem Bild (Spec 017).
            if (this.blattHuelle?.inhalt !== this.blatt) {
                this.blattHuelle = {
                    inhalt: this.blatt,
                    el: h("div", { class: "blatt-hintergrund", onclick: (e) => { if (e.target === e.currentTarget)
                            this.zeigeBlatt(null); } }, h("div", { class: "blatt", role: "dialog", "aria-modal": "true" }, this.blatt)),
                };
            }
            knoten.push(this.blattHuelle.el);
        }
        else
            this.blattHuelle = null;
        if (this.ausstehend) {
            knoten.push(h("div", { class: "toast", role: "status" }, h("span", { class: "text" }, this.ausstehend.text), h("button", { "data-fokus": "rueckgaengig", onclick: () => this.rueckgaengigKlick() }, "Rückgängig")));
        }
        else if (this.updateBereit && !teile.includes("eintragen")) {
            const neuLaden = this.updateBereit;
            knoten.push(h("div", { class: "toast", role: "status" }, h("span", { class: "text" }, "Neue Version da"), h("button", { onclick: () => neuLaden() }, "Jetzt neu laden")));
        }
        if (this.seitenwechsel && ansicht instanceof HTMLElement)
            ansicht.classList.add("seitenwechsel");
        this.seitenwechsel = false;
        // Spec 018 (Erstnutzer Runde 3): Knoten, die bleiben (die Hülle eines offenen Blatts), nicht aus- und wieder
        // einhängen. Sonst startet ihre Einblend-Animation bei jedem Neuzeichnen neu, und über einem Tisch, der oft neu
        // zeichnet, bleibt z. B. das Blatt „Stand“ unsichtbar oder halb durchsichtig.
        const bleiben = new Set(knoten);
        for (const k of Array.from(this.wurzel.childNodes))
            if (!bleiben.has(k))
                k.remove();
        let stelle = this.wurzel.firstChild;
        for (const k of knoten) {
            if (k === stelle) {
                stelle = stelle.nextSibling;
                continue;
            }
            this.wurzel.insertBefore(k, stelle);
        }
        // Platz für den Hinweis unten, damit er die Hauptaktion nicht verdeckt.
        this.wurzel.classList.toggle("mit-toast", knoten.some((k) => k instanceof HTMLElement && k.classList.contains("toast")));
        this.ersteAnsicht = false;
        if (fokus) {
            const ziel = this.wurzel.querySelector(`[data-fokus="${fokus}"]`);
            ziel?.focus();
            if (ziel && auswahl)
                try {
                    ziel.setSelectionRange(auswahl[0], auswahl[1]);
                }
                catch { /* Felder ohne Cursor */ }
        }
    }
    /** Wird von Bildschirmen gesetzt, die bei „Rückgängig“ ihren Entwurf zurückhaben wollen. */
    beiRueckgaengig = null;
    rueckgaengigKlick() {
        const weg = this.rueckgaengig();
        if (weg && this.beiRueckgaengig)
            this.beiRueckgaengig(weg);
        else
            this.zeichne();
    }
    neueId() {
        return neueUlid();
    }
}
// ---------- localStorage (nur Einstellungen und Entwürfe, nie Ereignisse dauerhaft) ----------
export function leseLokal(schluessel) {
    try {
        const text = localStorage.getItem(schluessel);
        return text ? JSON.parse(text) : null;
    }
    catch {
        return null;
    }
}
export function schreibeLokal(schluessel, wert) {
    try {
        if (wert === null)
            localStorage.removeItem(schluessel);
        else
            localStorage.setItem(schluessel, JSON.stringify(wert));
    }
    catch {
        // Kein localStorage (z. B. gesperrt): Entwürfe gehen dann beim Schließen verloren, mehr nicht.
    }
}
//# sourceMappingURL=app.js.map
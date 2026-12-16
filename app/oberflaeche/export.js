// Export an die Homepage (Spec 005, 040): Einstellungen, Warteschlange und Stand auf diesem Gerät. Gesendet wird nach
// „Abend abschließen“, auf Knopfdruck und (Spec 040) von selbst beim Öffnen, beim Wechsel in den Vordergrund und bei `online`,
// wenn etwas wartet – höchstens alle 10 Minuten, nie während ein Zug gespeichert wird oder dieses Gerät einen Tisch hält.
// Scheitert es am Netz (unterwegs normal), bleibt es still.
import { exportiereAn, heimnetzErlaubnis, pakete, pruefe, sollAutoSenden, spieleUnter, zielAus, PRUEF_ZEIT_MS, } from "../netz/export.js";
import { FUNKTION_BILD } from "../netz/profilbilder.js";
import { leseLokal } from "./app.js";
import { bilderAbgleichen, bilderFaellig, bilderVergessen, profilbilderAn, setzeBilderStand } from "./profilbilder.js";
import { tisch } from "./tisch.js";
import { zugSpeichertGerade } from "./zugSpeichern.js";
const EINSTELLUNG = "export";
/** Je Adresse die IDs, die der Empfänger bestätigt hat (Gerätezustand, kein Spielzustand). */
const BESTAETIGT = (adresse) => `exportBestaetigt:${adresse}`;
const STAND = (adresse) => `exportStand:${adresse}`;
/** Spec 040: je Adresse der letzte Versuch von selbst, die Sperre nach 401/503 und ob „Empfang prüfen“ schon geklappt hat. */
const AUTO = (adresse) => `exportAuto:${adresse}`;
/** Nur für Tests: anderer Abstand zwischen zwei Versuchen von selbst (ms). */
export const TEST_ABSTAND = "testExportAbstandMs";
let einstellung;
let stand = null;
let auto = { letzterVersuch: null, gesperrt: null, bestaetigt: false };
let heimnetz = "unbekannt";
let laeuft = false;
export function exportEinstellung() { return einstellung; }
export function exportStand() { return stand; }
export function exportLaeuft() { return laeuft; }
export function exportAuto() { return auto; }
export function exportHeimnetz() { return heimnetz; }
async function ladeZuAdresse(app) {
    const a = einstellung?.adresse;
    stand = a ? (await app.speicher.einstellung(STAND(a))) ?? null : null;
    auto = (a ? await app.speicher.einstellung(AUTO(a)) : null) ?? { letzterVersuch: null, gesperrt: null, bestaetigt: false };
}
async function speichereAuto(app, neu) {
    if (!einstellung)
        return;
    auto = { ...auto, ...neu };
    await app.speicher.setzeEinstellung(AUTO(einstellung.adresse), auto);
}
/** Sperre aufheben (Prüfer 040): auch die alte Fehlermeldung im Stand, sonst stünde sie unter „Empfang klappt.“ weiter da. */
async function entsperre(app) {
    if (!einstellung)
        return;
    await speichereAuto(app, { gesperrt: null });
    if (stand?.fehler) {
        stand = { ...stand, fehler: null };
        await app.speicher.setzeEinstellung(STAND(einstellung.adresse), stand);
    }
}
export async function ladeExport(app) {
    einstellung = (await app.speicher.einstellung(EINSTELLUNG)) ?? null;
    await ladeZuAdresse(app);
    heimnetz = await heimnetzErlaubnis(navigator.permissions).catch(() => "unbekannt");
}
export async function speichereExport(app, neu) {
    const vorher = einstellung;
    einstellung = neu && neu.adresse.trim() ? { ...neu, adresse: neu.adresse.trim() } : null;
    await app.speicher.setzeEinstellung(EINSTELLUNG, einstellung);
    await ladeZuAdresse(app);
    // Prüfer 041: Adresse geleert oder auf eine andere Homepage geändert – die Bilder der alten gehören nicht mehr hierher.
    if (vorher && vorher.adresse !== einstellung?.adresse)
        await bilderVergessen(app);
    // Spec 040: Nach 401/503 versucht Dulle von selbst nichts mehr – bis Adresse oder Schlüssel geändert werden.
    if (einstellung && vorher && (vorher.adresse !== einstellung.adresse || vorher.schluessel !== einstellung.schluessel) && auto.gesperrt) {
        await entsperre(app);
    }
}
/** Läuft auf diesem Gerät gerade ein Spiel (Gastgeber)? Dann wird auch auf Knopfdruck nicht gesendet (Spec 005). */
export function spielLaeuft() {
    const s = tisch()?.gastgeber?.spiel;
    return !!s && s.phase !== "ende";
}
/** Spec 040: Hält dieses Gerät einen Tisch (Gastgeber)? Dann sendet es nicht von selbst; die Verbindungen haben Vorrang. */
function gastgeberTisch() { return tisch()?.rolle === "gastgeber"; }
/** „Empfang prüfen“ (Nutzergeste): Danach darf Dulle still senden, auch wenn der Browser das Heimnetz sonst erst erfragt. */
export async function verbindungPruefen(app) {
    if (!einstellung)
        return "Bitte zuerst Adresse und Schlüssel eintragen.";
    const r = await pruefe(einstellung);
    heimnetz = await heimnetzErlaubnis(navigator.permissions).catch(() => "unbekannt");
    if (r.ok) {
        await speichereAuto(app, { bestaetigt: true });
        await entsperre(app);
        // Spec 041: Nach „Empfang prüfen“ gleich die Profilbilder holen, wenn die Homepage sie anbietet.
        setzeBilderStand({ angeboten: r.funktionen.includes(FUNKTION_BILD) });
        if (profilbilderAn() && r.funktionen.includes(FUNKTION_BILD) && !tisch())
            void bilderAbgleichen(app, einstellung);
    }
    else if (r.art === "schluessel" || r.art === "nichtEingerichtet" || r.art === "keineSpiele")
        await speichereAuto(app, { gesperrt: r.art });
    return r.ok ? null : r.meldung;
}
/** Alles senden, was die Seite noch nicht bestätigt hat. Ohne Einstellung: nichts (null). */
export async function exportJetzt(app, still = false) {
    if (!einstellung || laeuft || spielLaeuft())
        return null;
    const ziel = einstellung;
    laeuft = true;
    app.zeichne();
    try {
        const bisher = new Set((await app.speicher.einstellung(BESTAETIGT(ziel.adresse))) ?? []);
        const r = await exportiereAn(ziel, app.ereignisse, bisher);
        if (!r)
            return null;
        for (const id of r.angenommen)
            bisher.add(id);
        await app.speicher.setzeEinstellung(BESTAETIGT(ziel.adresse), [...bisher]);
        // Wurde die Adresse während des Sendens geändert, gehören Stand und Sperre nicht zur jetzt eingetragenen (Prüfer 040).
        const gleich = einstellung?.adresse === ziel.adresse;
        const alt = gleich ? stand : await app.speicher.einstellung(STAND(ziel.adresse));
        // Still (Spec 040): Ein Netzfehler unterwegs ist kein Fehler, den man sehen muss; der Stand bleibt, wie er war.
        const zeigeFehler = !r.ok && !(still && r.art === "netz");
        const neu = {
            zuletzt: r.ok || r.angenommen.length ? new Date().toISOString() : alt?.zuletzt ?? null,
            gesendet: bisher.size, wartend: r.wartend, spiele: spieleUnter(app.ereignisse, [...bisher]),
            fehler: r.ok ? null : zeigeFehler ? r.meldung : still ? alt?.fehler ?? null : null,
        };
        await app.speicher.setzeEinstellung(STAND(ziel.adresse), neu);
        if (gleich) {
            stand = neu;
            if (!r.ok && (r.art === "schluessel" || r.art === "nichtEingerichtet"))
                await speichereAuto(app, { gesperrt: r.art });
            // Prüfer 040: Klappt ein Senden (z. B. „Jetzt senden“ nach dem Einrichten auf der Homepage), ist die Sperre vorbei.
            if (r.ok && auto.gesperrt)
                await speichereAuto(app, { gesperrt: null });
        }
        return { ...neu, angenommen: r.angenommen, art: r.ok ? null : r.art };
    }
    finally {
        laeuft = false;
        app.zeichne();
    }
}
/** Spec 040: leise Meldung nach dem Senden, nur bei Handlungsbedarf oder wenn wirklich etwas angenommen wurde. */
function meldeNach(app, s) {
    if (!s)
        return;
    if (s.art === "schluessel" || s.art === "nichtEingerichtet") {
        app.melde(s.fehler, "info");
        return;
    }
    // Eine Erfolgsmeldung verdrängt nie eine andere Meldung (UI-Prüfung 040).
    if (s.angenommen.length === 0 || app.meldung)
        return;
    const spiele = spieleUnter(app.ereignisse, s.angenommen);
    app.melde(`An die Homepage gesendet: ${spiele > 0 ? (spiele === 1 ? "1 Spiel" : `${spiele} Spiele`) : (s.angenommen.length === 1 ? "1 Eintrag" : `${s.angenommen.length} Einträge`)}`, "info");
}
/** Wie viele Ereignisse warten (ohne Übungsrunden). */
async function wartend(app) {
    if (!einstellung)
        return 0;
    const bisher = new Set((await app.speicher.einstellung(BESTAETIGT(einstellung.adresse))) ?? []);
    return pakete(app.ereignisse, bisher).reduce((s, p) => s + p.ereignisse.length, 0);
}
let autoLaeuft = false;
/**
 * Spec 040: Senden von selbst (Start, Vordergrund, online). Erst ein kurzer Verbindungstest (5 s), dann die Pakete.
 * Netzfehler: still. 401/503: einmal eine leise Meldung, danach keine Versuche von selbst bis zur Änderung.
 */
export async function autoSenden(app) {
    if (autoLaeuft)
        return;
    autoLaeuft = true;
    try {
        if (einstellung === undefined)
            await ladeExport(app);
        else
            heimnetz = await heimnetzErlaubnis(navigator.permissions).catch(() => "unbekannt");
        if (!einstellung)
            return;
        const abstand = leseLokal(TEST_ABSTAND);
        const lage = {
            auto: einstellung.auto, ziel: zielAus(einstellung.adresse) !== null, wartend: await wartend(app), jetzt: Date.now(),
            letzterVersuch: auto.letzterVersuch, ...(typeof abstand === "number" ? { abstandMs: abstand } : {}),
            gesperrt: auto.gesperrt !== null, laeuft, zugSpeichert: zugSpeichertGerade(), gastgeberTisch: gastgeberTisch(),
            heimnetz, bestaetigt: auto.bestaetigt,
        };
        const senden = sollAutoSenden(lage);
        // Spec 041: Profilbilder bei denselben Anlässen, mit eigenem Abstand und nie, solange ein Tisch offen ist.
        const bilder = zielAus(einstellung.adresse)?.info != null && bilderFaellig({
            ziel: true, gesperrt: lage.gesperrt, tischOffen: tisch() !== null, heimnetz, bestaetigt: auto.bestaetigt, jetzt: lage.jetzt,
            ...(typeof abstand === "number" ? { abstandMs: abstand } : {}),
        });
        if (!senden && !bilder)
            return;
        if (senden)
            await speichereAuto(app, { letzterVersuch: lage.jetzt });
        // Prüfer 041: Auch die Bilder merken sich den Versuch vor der Probe – sonst fragte jeder Vordergrund neu, wenn die Probe am
        // Netz scheitert oder die Homepage keine Bilder anbietet.
        if (bilder)
            setzeBilderStand({ letzterVersuch: lage.jetzt });
        const adresse = einstellung.adresse;
        const probe = await pruefe(einstellung, fetch, PRUEF_ZEIT_MS);
        // Adresse während der Probe geändert: Ergebnis gehört nicht zur neuen Adresse (Prüfer 040).
        if (!einstellung || einstellung.adresse !== adresse)
            return;
        if (!probe.ok) {
            if (probe.art === "netz")
                return;
            if (probe.art === "schluessel" || probe.art === "nichtEingerichtet" || probe.art === "keineSpiele") {
                await speichereAuto(app, { gesperrt: probe.art });
                stand = { zuletzt: stand?.zuletzt ?? null, gesendet: stand?.gesendet ?? 0, wartend: lage.wartend, fehler: probe.meldung };
                await app.speicher.setzeEinstellung(STAND(einstellung.adresse), stand);
                // Spec 041 AK2: Beim Abgleich der Bilder allein keine Meldung, nur der Stand – außer das Senden von selbst ist an: Dann
                // steht durch die Sperre auch der Export, und das sagt Spec 040 einmal leise (Prüfer 041).
                if (probe.art !== "keineSpiele" && (senden || einstellung.auto))
                    app.melde(probe.meldung, "info");
                app.zeichne();
            }
            return;
        }
        setzeBilderStand({ angeboten: probe.funktionen.includes(FUNKTION_BILD) });
        // Zwischen Probe und Senden kann ein Tisch eröffnet worden sein.
        if (senden && !gastgeberTisch() && !zugSpeichertGerade())
            meldeNach(app, await exportJetzt(app, true));
        if (bilder && probe.funktionen.includes(FUNKTION_BILD) && !tisch() && einstellung?.adresse === adresse) {
            const r = await bilderAbgleichen(app, einstellung, lage.jetzt);
            // 401/503 beim Holen der Bilder: sperren wie beim Senden; eine Meldung nur, wenn dadurch auch das Senden von selbst steht.
            if (r && !r.ok && (r.art === "schluessel" || r.art === "nichtEingerichtet") && einstellung?.adresse === adresse) {
                await speichereAuto(app, { gesperrt: r.art });
                // Auch der Export-Stand sagt es (Prüfer 041), sonst stünde in den Einstellungen nur die Bilderzeile.
                stand = { zuletzt: stand?.zuletzt ?? null, gesendet: stand?.gesendet ?? 0, wartend: stand?.wartend ?? lage.wartend, fehler: r.meldung, ...(stand?.spiele != null ? { spiele: stand.spiele } : {}) };
                await app.speicher.setzeEinstellung(STAND(adresse), stand);
                if (einstellung.auto)
                    app.melde(r.meldung, "info");
                app.zeichne();
            }
        }
    }
    catch {
        // Spec 040: Senden von selbst stört nie.
    }
    finally {
        autoLaeuft = false;
    }
}
/** Spec 040: Auslöser anmelden – beim Öffnen, beim Wechsel in den Vordergrund und wenn das Netz zurück ist. */
export function exportAusloeserAnmelden(app) {
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible")
        void autoSenden(app); });
    addEventListener("online", () => void autoSenden(app));
    void autoSenden(app);
}
/** Nach „Abend abschließen“: senden, wenn eingeschaltet. Netzfehler still, sonst eine leise Meldung (Spec 040). */
export async function nachAbschluss(app) {
    if (einstellung === undefined)
        await ladeExport(app);
    if (!einstellung?.auto || auto.gesperrt)
        return;
    const s = await exportJetzt(app, true);
    if (s?.art === "anderes")
        app.melde(`An die Homepage: ${s.fehler}`, "info");
    else
        meldeNach(app, s);
}
//# sourceMappingURL=export.js.map
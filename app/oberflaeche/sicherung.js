// Sichern und Laden als Datei, Sicherungserinnerung (Spec 003).
// Der Sicherungsstand gilt nur für dieses Gerät und liegt deshalb in localStorage, nicht im Ereignisprotokoll.
import { dateiname, exportiere } from "../kern/austausch.js";
import { leseLokal, schreibeLokal } from "./app.js";
import { datumKurz, h, heute } from "./dom.js";
import { speicherWackelt } from "../speicher/persistenz.js";
const GESICHERT = (rundeId) => `dulle.gesichert.${rundeId}`;
/** Spec 022 A: Was als Spiel zählt – eingetragen, live gespielt (`spielBeendet`) oder eine Wizard-Runde. */
const SPIEL = new Set(["spielEingetragen", "spielBeendet", "wizardRunde"]);
/** Spiele und Abschlüsse, die seit der letzten Sicherung dazugekommen sind. */
export function ungesichert(app, rundeId) {
    const stand = leseLokal(GESICHERT(rundeId));
    const neu = app.ereignisse.filter((e) => e.runde === rundeId && (!stand || e.id > stand.bisId));
    return {
        spiele: neu.filter((e) => SPIEL.has(e.typ)).length,
        abschluesse: neu.filter((e) => e.typ === "sitzungAbgeschlossen").length,
        zuletzt: stand?.datum ?? null,
    };
}
const spieleText = (n) => `${n} ${n === 1 ? "Spiel" : "Spiele"}`;
/** Exportiert die Runde: Teilen-Menü mit Datei, wo möglich, sonst Download. */
export async function sichern(app, r) {
    await app.festschreiben();
    const datei = exportiere(r.id, app.ereignisse);
    const name = dateiname(datei);
    const inhalt = JSON.stringify(datei, null, 1);
    const file = new File([inhalt], name, { type: "application/json" });
    try {
        if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: name });
        }
        else {
            const url = URL.createObjectURL(file);
            const a = h("a", { href: url, download: name, style: "display: none" });
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10_000);
        }
    }
    catch (fehler) {
        // Teilen abgebrochen: nichts als gesichert markieren.
        if (fehler.name !== "AbortError")
            app.melde("Die Datei konnte nicht erstellt werden.");
        return;
    }
    const bisId = datei.ereignisse.reduce((m, e) => (e.id > m ? e.id : m), "");
    schreibeLokal(GESICHERT(r.id), { bisId, datum: heute() });
    app.melde(`Gesichert als ${name}`, "info");
}
/** Knopf „Datei laden“ mit verstecktem Dateifeld. */
export function ladenKnopf(app, text = "Aus Datei laden", klasse = "knopf") {
    const feld = h("input", {
        type: "file", accept: ".json,application/json", style: "display: none", "aria-label": "Sicherungsdatei wählen",
        onchange: async (e) => {
            const input = e.target;
            const datei = input.files?.[0];
            input.value = "";
            if (datei)
                await laden(app, await datei.text());
        },
    });
    return h("span", { style: "display: contents" }, h("button", { class: klasse, "data-fokus": "datei-laden", onclick: () => feld.click() }, text), feld);
}
export async function laden(app, text) {
    const antwort = await app.speicher.importiere(text);
    if (!antwort.ok)
        return app.melde(antwort.meldung);
    await app.ladeNeu();
    let rundeId;
    try {
        rundeId = JSON.parse(text).runde?.id;
    }
    catch { /* schon geprüft */ }
    const teile = [`${antwort.neu} ${antwort.neu === 1 ? "neuer Eintrag" : "neue Einträge"} übernommen, ${antwort.vorhanden} waren schon da.`];
    if (antwort.konflikte > 0)
        teile.push(`${antwort.konflikte} widersprüchliche Einträge: bitte die markierten Spiele prüfen.`);
    if (antwort.unbekannteTypen > 0)
        teile.push(`${antwort.unbekannteTypen} Einträge stammen aus einer neueren Version und werden noch nicht angezeigt.`);
    app.melde(teile.join(" "), "info");
    if (rundeId && !location.hash.startsWith(`#/runde/${rundeId}`) && app.runde(rundeId))
        app.geheZu(`/runde/${rundeId}`);
}
/** Bereich „Sicherung“ auf der Runden-Seite. */
export function sicherungsBereich(app, r) {
    const { spiele, abschluesse, zuletzt } = ungesichert(app, r.id);
    const offen = spiele > 0 || abschluesse > 0;
    const warnen = offen && speicherWackelt(app);
    const was = spiele > 0 ? spieleText(spiele) : "Abschluss";
    const zeile = zuletzt
        ? `Zuletzt gesichert: ${datumKurz(zuletzt)}${offen ? ` · ${was} seitdem` : " · alles gesichert"}`
        : offen ? `Noch nie gesichert · ${was}` : "Noch nichts zu sichern.";
    return h("section", { class: "gruppe", "aria-labelledby": "sicherung-titel" }, h("h2", { id: "sicherung-titel" }, "Sicherung"), h("p", { class: "leise", style: `margin: 0${warnen ? "; color: var(--warning)" : ""}`, "data-sicherung": "" }, zeile, warnen ? (app.hinweisHomeBildschirm ? " · Im Browser ohne Home-Bildschirm kann das iPhone die Daten nach 7 Tagen löschen." : " · Speicher kann vom Browser gelöscht werden.") : ""), h("div", { class: "gruppe", style: "gap: 8px" }, h("button", { class: "knopf", "data-fokus": "sichern", onclick: () => void sichern(app, r) }, "Als Datei sichern"), ladenKnopf(app)));
}
/** Ruhige Erinnerung nach dem Abschluss. Blockiert nichts. */
export function erinnerung(app, r) {
    const { spiele, abschluesse } = ungesichert(app, r.id);
    if (spiele === 0 && abschluesse === 0)
        return null;
    return h("div", { class: `hinweis${speicherWackelt(app) ? "" : " info"}`, role: "note" }, h("div", { style: "flex-grow: 1" }, spiele > 0 ? `${spieleText(spiele)} noch nicht gesichert` : "Abschluss noch nicht gesichert"), h("button", { class: "knopf text", style: "min-height: 0", onclick: () => void sichern(app, r) }, "Jetzt sichern"));
}
// ---------- Spec 022 A: Nach „Abend abschließen“ einmal fragen ----------
/**
 * Gleich nach dem Abschluss: Ist etwas ungesichert, fragt das Gerät einmal, ob es die Runde als Datei sichert. Nach dem Abschluss,
 * damit die Datei auch den Endstand enthält und danach keine Erinnerung mehr kommt (UI-Spezialist, Erstnutzer).
 */
export function nachAbschlussFragen(app, rundeId) {
    const r = app.runde(rundeId);
    if (!r)
        return;
    const { spiele, abschluesse } = ungesichert(app, r.id);
    if (spiele === 0 && abschluesse === 0)
        return;
    app.zeigeBlatt(h("div", { class: "gruppe", "data-runde-sichern": "" }, h("div", { class: "blatt-kopf" }, h("h2", {}, "Runde sichern?")), h("p", { class: "leise", style: "margin: 0" }, "Der Abend ist abgeschlossen. Als Datei aufheben, falls dieses Handy verloren geht. Die Datei enthält die ganze Runde."), h("div", { class: "raster-2" }, h("button", { class: "knopf haupt", "data-fokus": "runde-sichern", onclick: async () => { app.zeigeBlatt(null); await sichern(app, r); } }, "Als Datei sichern"), h("button", { class: "knopf", "data-fokus": "runde-sichern-spaeter", onclick: () => app.zeigeBlatt(null) }, "Später"))));
}
//# sourceMappingURL=sicherung.js.map
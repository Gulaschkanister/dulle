// Spec 019 H: Details zur Fehlersuche unter Verbindungsmeldungen, „Fehlerbericht kopieren“ und „So funktioniert die
// Verbindung“. Zeigt nur Einordnungen, nie Adressen, Schlüssel oder IDs.
import { h } from "./dom.js";
import { fehlerberichtText, geraeteArt } from "../netz/diagnose.js";
import { netzTesten, netzText } from "../netz/netztest.js";
/** Ergebnis des Netztests („läuft“ während des Tests); gilt für einen Anlass (siehe detailsBlock). */
let netz = null;
/** Kopieren: Rückmeldung oder der Text zum Markieren, wenn die Zwischenablage nicht geht. */
let kopiert = null;
/** Wofür die Details gerade gelten; ein neuer Anlass beginnt frisch (Prüfer, Runde 2). */
let anlass = null;
export function netzStarten(app) {
    if (netz !== null)
        return;
    netz = "laeuft";
    // Sofort neu zeichnen: „wird getestet …“ und der gesperrte Knopf sollen gleich zu sehen sein (UI-Spezialist, Runde 3).
    queueMicrotask(() => app.zeichne());
    void netzTesten().then((art) => { netz = art; app.zeichne(); });
}
export function netzZeile() {
    return ["Dein Netz", netz === null ? "noch nicht getestet" : netz === "laeuft" ? "wird getestet …" : netzText(netz)];
}
export const jaNein = (b) => (b ? "ja" : "nein");
/** Aufklappbare Details mit Netztest (startet beim Aufklappen) und „Fehlerbericht kopieren“. */
export function detailsBlock(app, rolle, meldung, zeilen) {
    // Zahlen (z. B. „2-mal“) ändern den Anlass nicht.
    const neu = `${rolle}|${(meldung ?? "").replace(/\d+/g, "#")}`;
    if (anlass !== neu) {
        anlass = neu;
        netz = null;
        kopiert = null;
    }
    const alle = [...zeilen, netzZeile()];
    const kopieren = async () => {
        const text = fehlerberichtText(rolle, meldung, alle, new Date(), geraeteArt(navigator.userAgent));
        try {
            await navigator.clipboard.writeText(text);
            kopiert = { ok: true, text };
        }
        catch {
            kopiert = { ok: false, text };
        }
        app.zeichne();
    };
    return h("details", { class: "gruppe", "data-details-verbindung": "", ontoggle: (e) => { if (e.target.open)
            netzStarten(app); }, ...(netz !== null || kopiert ? { open: true } : {}) }, h("summary", {}, "Details"), h("dl", { class: "diagnose" }, alle.map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])), 
    // Erst nach dem Netztest, sonst fehlt das Ergebnis im Bericht (UI-Spezialist, Runde 2).
    h("button", { class: "knopf", "data-fokus": "fehlerbericht", disabled: netz === null || netz === "laeuft", onclick: () => void kopieren() }, "Fehlerbericht kopieren"), kopiert?.ok ? h("p", { class: "leise", role: "status" }, "Kopiert. Du kannst ihn jetzt z. B. per Nachricht weitergeben.") : null, kopiert && !kopiert.ok ? h("textarea", { readonly: true, rows: 8, "aria-label": "Fehlerbericht" }, kopiert.text) : null, soFunktioniertEs());
}
/** Kurz erklärt, in vier Schritten (ausführlich: doku/verbindungen.md). */
export function soFunktioniertEs() {
    return h("details", { class: "gruppe", "data-so-funktioniert": "" }, h("summary", {}, "So funktioniert die Verbindung"), h("ol", { class: "leise so-funktioniert" }, h("li", {}, "Der Link enthält einen geheimen Schlüssel. Er bleibt auf den Handys."), h("li", {}, "Über Vermittler im Internet finden sich die Handys und tauschen verschlüsselt ein Verbindungsangebot aus."), h("li", {}, "Dann verbinden sie sich direkt. Manche Netze (oft Mobilfunk) lassen das nicht zu – dann hilft ein TURN-Server beim Gastgeber, der weiterleitet, oder alle ins selbe WLAN bzw. über einen Handy-Hotspot."), h("li", {}, "Die Spieldaten laufen verschlüsselt direkt zwischen den Handys. Jeder sieht nur seine eigenen Karten.")));
}
//# sourceMappingURL=verbindungsHilfe.js.map
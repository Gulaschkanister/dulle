// Spec 021 A: Jede Nachricht an den Gastgeber wird am Eingang gegen eine feste Form geprüft (Typen, erlaubte Werte,
// Längen, keine fremden Felder). Was nicht passt, lehnt der Gastgeber nur dem Absender ab; sein Zustand bleibt gleich.
// Kein DOM.
import { SOLOARTEN } from "../kern/spiel/stich.js";
/** Antwort an den Absender, wenn eine Nachricht nicht die erwartete Form hat (andere App-Version, kaputte Nachricht). */
export const UNVERSTANDEN = "Diese Aktion verstehe ich nicht. Vielleicht eine andere App-Version – lade die App neu.";
/** Höchstzahl Ereignisse je Abgleich-Nachricht (Spec 021 B, wie Spec 030). */
export const MAX_ERGAENZUNG = 5000;
const KARTE = /^(kreuz|pik|herz|karo)-(A|10|K|D|B|9)-[ab]$/;
/** Spieler-IDs: wie sie die App anlegt (`sp-…`, ULIDs, Testdaten); nie mit Sonderzeichen. */
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const TOKEN = /^[0-9a-f]{32}$/;
/** Öffentlicher Schlüssel (SPKI, base64url) – P-256 hat 91 Byte, also 122 Zeichen. */
const SCHLUESSEL = /^[A-Za-z0-9_-]{100,200}$/;
const WAHLEN = new Set(["ki", "warten", "ersatz", "neuGeben", "beenden"]);
const VORBEHALTE = new Set(["gesund", "vorbehalt", "hochzeit", "solo", "armut"]);
const KLAERUNGEN = new Set(["fremder", "fehl", "trumpf"]);
const STUFEN = new Set(["ansage", "k90", "k60", "k30", "schwarz"]);
const SOLO = new Set(SOLOARTEN);
const istObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
/** Nur diese Felder (Pflicht und optional), keine weiteren. */
function nurFelder(o, pflicht, optional = []) {
    for (const k of pflicht)
        if (!Object.hasOwn(o, k))
            return false;
    return Object.keys(o).every((k) => pflicht.includes(k) || optional.includes(k));
}
const text = (x, max) => typeof x === "string" && x.length <= max;
const optional = (o, k, pruefe) => !Object.hasOwn(o, k) || o[k] === undefined || pruefe(o[k]);
function aktionOk(a) {
    if (!istObj(a))
        return false;
    switch (a["typ"]) {
        case "vorbehalt":
            return nurFelder(a, ["typ", "art"], ["klaerung", "soloart"]) && VORBEHALTE.has(a["art"])
                && optional(a, "klaerung", (k) => KLAERUNGEN.has(k)) && optional(a, "soloart", (k) => SOLO.has(k));
        case "armut": return nurFelder(a, ["typ", "nimmt"]) && typeof a["nimmt"] === "boolean";
        case "rueckgabe":
            return nurFelder(a, ["typ", "karten"]) && Array.isArray(a["karten"]) && a["karten"].length <= 12
                && a["karten"].every((k) => typeof k === "string" && KARTE.test(k));
        case "karte": return nurFelder(a, ["typ", "karte"]) && typeof a["karte"] === "string" && KARTE.test(a["karte"]);
        case "ansage": return nurFelder(a, ["typ", "stufe"]) && STUFEN.has(a["stufe"]);
        default: return false;
    }
}
/** Die Nachricht in fester Form, sonst null. `rolle`/`frage` (Raum-Handschlag) gehören nicht hierher. */
export function pruefeAnGastgeber(n) {
    if (!istObj(n) || typeof n["t"] !== "string")
        return null;
    const ok = (() => {
        switch (n["t"]) {
            case "hallo": return nurFelder(n, ["t"], ["token"]) && optional(n, "token", (x) => typeof x === "string" && TOKEN.test(x));
            case "wahl": return nurFelder(n, ["t", "wahl"]) && WAHLEN.has(n["wahl"]);
            case "zuruecknehmen":
            case "neu":
            case "eintragBeginnt":
            case "eintragAbgebrochen": return nurFelder(n, ["t"]);
            case "bestaetige":
            case "lehneAb":
            case "bestaetigungZurueck": return nurFelder(n, ["t", "platz"]) && [1, 2, 3, 4].includes(n["platz"]);
            case "platz":
                return nurFelder(n, ["t"], ["spielerId", "neuerName"]) && optional(n, "spielerId", (x) => typeof x === "string" && ID.test(x))
                    && optional(n, "neuerName", (x) => text(x, 200));
            case "aktion": return nurFelder(n, ["t", "aktion"]) && aktionOk(n["aktion"]);
            case "version": return nurFelder(n, ["t", "v"]) && text(n["v"], 64);
            case "ergaenzung":
                // Die einzelnen Ereignisse prüft der Abgleich (Form, Typ, Runde); hier nur Liste und Länge.
                return nurFelder(n, ["t", "ereignisse"], ["fertig"]) && Array.isArray(n["ereignisse"]) && n["ereignisse"].length <= MAX_ERGAENZUNG
                    && optional(n, "fertig", (x) => typeof x === "boolean");
            case "eintragen":
                // `eingabe` prüft istEintrag beim Eintragen; hier nur, dass sie ein Objekt ist.
                return nurFelder(n, ["t", "eingabe"], ["korrigiere"]) && istObj(n["eingabe"])
                    && optional(n, "korrigiere", (x) => Number.isInteger(x) && x >= 1 && x <= 10_000);
            case "umbenennen": return nurFelder(n, ["t", "name"]) && text(n["name"], 200);
            case "regelnOk": return nurFelder(n, ["t", "kennung"]) && typeof n["kennung"] === "string" && /^[0-9a-f]{16}$/.test(n["kennung"]);
            case "schluessel": return nurFelder(n, ["t", "s"]) && typeof n["s"] === "string" && SCHLUESSEL.test(n["s"]);
            default: return false;
        }
    })();
    return ok ? n : null;
}
/** Spieler-ID für Nachschlagen in Projektionen: nie Eigenschaften des Objekt-Prototyps (`__proto__`, `toString`). */
export function hatSpieler(spieler, id) {
    return !!spieler && Object.hasOwn(spieler, id);
}
//# sourceMappingURL=eingang.js.map
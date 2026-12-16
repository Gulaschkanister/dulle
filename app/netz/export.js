// Export an die Homepage (Spec 005, 040, daten/schnittstelle.md). Optional und vom Spiel getrennt: Ohne Adresse passiert
// nichts, Fehler stören nie das Spiel. Dasselbe JSON wie der Datei-Export, in Paketen, idempotent über die Ereignis-ID.
// Spec 040: Basisadresse der Homepage (Dulle hängt die Wege an), Funktionen über GET /api/v1, Senden von selbst.
// Kein DOM; fetch und navigator.permissions kommen von außen (Tests).
import { exportiere } from "../kern/austausch.js";
export const PAKET = 500;
/** Spec 040: Die Homepage nimmt höchstens 5 MB je Paket (sonst 413); mit Abstand darunter. */
export const PAKET_BYTES = 4_500_000;
export const ZEITLIMIT_MS = 15_000;
/** Spec 040: Verbindungstest beim Senden von selbst. Unterwegs zeigt der Name ins Leere, also kurz. */
export const PRUEF_ZEIT_MS = 5_000;
/** Spec 040: Senden von selbst höchstens so oft. */
export const AUTO_ABSTAND_MS = 10 * 60_000;
export const EXPORT_PFAD = "/api/v1/quellen/dulle/export";
export const INFO_PFAD = "/api/v1";
export const FUNKTION_EXPORT = "dulle.export";
export const MELDUNG_SCHLUESSEL = "Die Homepage hat den Schlüssel abgelehnt. In den Einstellungen prüfen.";
export const MELDUNG_NICHT_EINGERICHTET = "Auf der Homepage ist noch kein Schlüssel eingerichtet.";
export const MELDUNG_KEINE_SPIELE = "Diese Homepage nimmt keine Spiele an.";
/**
 * Nur HTTPS; für Entwicklung und Tests auch http://localhost bzw. 127.0.0.1. Spec 040: ohne Anmeldedaten, `?` oder `#`
 * in der Adresse (der Schlüssel gehört in sein eigenes Feld, nicht in die Adresse).
 */
export function pruefeAdresse(text) {
    let url;
    try {
        url = new URL(text.trim());
    }
    catch {
        return "Das ist keine Adresse. Sie beginnt mit https://";
    }
    const sicher = url.protocol === "https:" || (url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"));
    if (!sicher)
        return "Nur sichere Adressen (https://), damit Schlüssel und Spiele nicht mitgelesen werden.";
    if (url.username || url.password || url.search || url.hash)
        return "Bitte nur die Adresse eintragen, ohne Anmeldedaten, „?“ oder „#“.";
    return null;
}
/**
 * Spec 040: Ohne Pfad (nur `/`) ist es die Basisadresse der Homepage; Dulle hängt die Wege an. Mit Pfad ist es wie bisher die
 * volle Export-Adresse (Spec 005), dann gibt es keine Funktionsabfrage. Ungültige Adresse: null.
 */
export function zielAus(adresse) {
    if (pruefeAdresse(adresse))
        return null;
    const url = new URL(adresse.trim());
    if (url.pathname === "/" || url.pathname === "")
        return { export: url.origin + EXPORT_PFAD, info: url.origin + INFO_PFAD };
    return { export: url.href, info: null };
}
/**
 * Spec 039: Übungsrunden – angelegt mit `uebung: true` oder später markiert (`rundeGeaendert`, das zuletzt geschriebene gilt).
 * Sie gehen nie an die Homepage.
 */
export function uebungsRunden(alle) {
    const stand = new Map();
    for (const e of alle) {
        const d = e.daten;
        const wert = e.typ === "rundeAngelegt" ? (d?.uebung === true ? true : null) : e.typ === "rundeGeaendert" ? d?.uebung === true : null;
        if (wert === null)
            continue;
        const vorher = stand.get(e.runde);
        if (!vorher || e.zeit >= vorher.zeit)
            stand.set(e.runde, { zeit: e.zeit, uebung: wert });
    }
    return new Set([...stand].filter(([, s]) => s.uebung).map(([id]) => id));
}
const kodierer = new TextEncoder();
const bytes = (x) => kodierer.encode(JSON.stringify(x)).length;
/**
 * Alle noch nicht bestätigten Ereignisse, je Runde, in Paketen zu höchstens `groesse` Ereignissen und (Spec 040) höchstens
 * `maxBytes` Bytes JSON. Ein einzelnes Ereignis über der Grenze bekommt ein eigenes Paket. Übungsrunden nie (Spec 039).
 */
export function pakete(alle, bestaetigt, groesse = PAKET, maxBytes = PAKET_BYTES) {
    const uebung = uebungsRunden(alle);
    const runden = [...new Set(alle.map((e) => e.runde))].filter((id) => !uebung.has(id)).sort();
    const ergebnis = [];
    for (const rundeId of runden) {
        const datei = exportiere(rundeId, alle);
        const offen = datei.ereignisse.filter((e) => !bestaetigt.has(e.id));
        const rahmen = bytes({ ...datei, ereignisse: [] });
        let teil = [];
        let summe = rahmen;
        for (const e of offen) {
            const b = bytes(e) + 1;
            if (teil.length > 0 && (teil.length >= groesse || summe + b > maxBytes)) {
                ergebnis.push({ ...datei, ereignisse: teil });
                teil = [];
                summe = rahmen;
            }
            teil.push(e);
            summe += b;
        }
        if (teil.length > 0)
            ergebnis.push({ ...datei, ereignisse: teil });
    }
    return ergebnis;
}
/** Spec 040: Wie viele Spiele unter den angenommenen Ereignissen sind (für „An die Homepage gesendet: 3 Spiele“). */
export function spieleUnter(alle, ids) {
    const menge = new Set(ids);
    return alle.filter((e) => menge.has(e.id) && (e.typ === "spielEingetragen" || e.typ === "spielBeendet" || e.typ === "wizardRunde")).length;
}
/** Aus der Antwort zählt nur `angenommen`: eine Liste von IDs, die wirklich gesendet wurden. Alles andere wird ignoriert. */
export function angenommenAus(antwort, gesendet) {
    const liste = antwort?.angenommen;
    if (!Array.isArray(liste))
        return [];
    return liste.filter((x) => typeof x === "string" && gesendet.has(x));
}
export function fehlerFuer(status) {
    if (status === 401)
        return { ok: false, art: "schluessel", meldung: MELDUNG_SCHLUESSEL };
    if (status === 503)
        return { ok: false, art: "nichtEingerichtet", meldung: MELDUNG_NICHT_EINGERICHTET };
    if (status === 403)
        return { ok: false, art: "anderes", meldung: "Die Homepage verweigert den Zugriff. Stimmt die Adresse? (403)" };
    if (status === 413)
        return { ok: false, art: "anderes", meldung: "Die Homepage nimmt so viel auf einmal nicht an. (413)" };
    if (status >= 300 && status < 400)
        return { ok: false, art: "anderes", meldung: "Die Homepage leitet weiter. Bitte die genaue Adresse eintragen." };
    return { ok: false, art: "anderes", meldung: `Die Homepage meldet einen Fehler (${status}). Später noch einmal.` };
}
/** Eine Anfrage mit Schlüssel an genau diese Adresse; keine Weiterleitung, Zeitlimit. Liest nur JSON. */
export async function anfrage(adresse, schluessel, init, ms, holen) {
    let antwort;
    try {
        antwort = await holen(adresse, {
            method: init.method,
            headers: { ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${schluessel}` },
            ...(init.body !== undefined ? { body: init.body } : {}),
            // Keine Weiterleitung an andere Hosts: Der Schlüssel geht nur an diese Adresse.
            redirect: "manual",
            signal: AbortSignal.timeout(ms),
        });
    }
    catch (f) {
        const name = f.name;
        return { ok: false, art: "netz", meldung: name === "TimeoutError" || name === "AbortError" ? "Die Homepage antwortet nicht rechtzeitig. Später noch einmal." : "Die Homepage antwortet nicht. Später noch einmal." };
    }
    if (antwort.type === "opaqueredirect" || (antwort.status >= 300 && antwort.status < 400))
        return fehlerFuer(302);
    if (!antwort.ok)
        return fehlerFuer(antwort.status);
    try {
        return { ok: true, antwort: await antwort.json() };
    }
    catch {
        return { ok: true, antwort: null };
    }
}
function sende(ziel, datei, holen, ms = ZEITLIMIT_MS) {
    const z = zielAus(ziel.adresse);
    if (!z)
        return Promise.resolve({ ok: false, art: "anderes", meldung: pruefeAdresse(ziel.adresse) ?? "Ungültige Adresse." });
    return anfrage(z.export, ziel.schluessel, { method: "POST", body: JSON.stringify(datei) }, ms, holen);
}
/**
 * Spec 040: Die Funktionen der Homepage aus `GET /api/v1`. Gelesen wird nur `funktionen`: eine Liste von Namen (auch als
 * Objekte mit `name` oder `id`) oder ein Objekt, dessen Schlüssel mit wahrem Wert gelten. Alles andere ergibt eine leere Liste.
 */
export function funktionenAus(antwort) {
    const f = antwort?.funktionen;
    if (Array.isArray(f)) {
        return f.map((x) => (typeof x === "string" ? x : typeof x === "object" && x ? (x.name ?? x.id) : null))
            .filter((x) => typeof x === "string");
    }
    if (f && typeof f === "object")
        return Object.entries(f).filter(([, v]) => !!v).map(([k]) => k);
    return [];
}
/**
 * Verbindung prüfen. Basisadresse (Spec 040): `GET /api/v1` mit Schlüssel, `dulle.export` muss dabei sein. Volle Export-Adresse
 * (Spec 005): leere Ereignisliste, erwartet 200 mit `angenommen`.
 */
export async function pruefe(ziel, holen = fetch, ms = ZEITLIMIT_MS) {
    const fehler = pruefeAdresse(ziel.adresse);
    if (fehler)
        return { ok: false, art: "anderes", meldung: fehler };
    const z = zielAus(ziel.adresse);
    if (z.info) {
        const r = await anfrage(z.info, ziel.schluessel, { method: "GET" }, ms, holen);
        if (!r.ok)
            return r;
        const funktionen = funktionenAus(r.antwort);
        if (!funktionen.includes(FUNKTION_EXPORT))
            return { ok: false, art: "keineSpiele", meldung: MELDUNG_KEINE_SPIELE };
        return { ok: true, funktionen };
    }
    const r = await sende(ziel, { format: "doppelkopf-export", v: 1, runde: { id: "", name: "" }, ereignisse: [] }, holen, ms);
    if (!r.ok)
        return r;
    return Array.isArray(r.antwort?.angenommen)
        ? { ok: true, funktionen: [FUNKTION_EXPORT] }
        : { ok: false, art: "anderes", meldung: "Die Homepage antwortet, aber anders als erwartet." };
}
/** Wie `pruefe`, für die Oberfläche: null, wenn es klappt, sonst die Meldung. */
export async function pruefeVerbindung(ziel, holen = fetch) {
    const r = await pruefe(ziel, holen);
    return r.ok ? null : r.meldung;
}
export async function heimnetzErlaubnis(rechte) {
    if (!rechte)
        return "unbekannt";
    for (const name of ["local-network", "local-network-access"]) {
        try {
            const s = await rechte.query({ name });
            return s.state === "granted" ? "erlaubt" : s.state === "denied" ? "verweigert" : "fragen";
        }
        catch { /* Name unbekannt: den nächsten versuchen */ }
    }
    return "unbekannt";
}
/** Spec 040 AK1: Wann Dulle von selbst sendet. */
export function sollAutoSenden(l) {
    if (!l.auto || !l.ziel || l.wartend <= 0 || l.gesperrt || l.laeuft || l.zugSpeichert || l.gastgeberTisch)
        return false;
    if (l.heimnetz === "verweigert")
        return false;
    if (l.heimnetz === "fragen" && !l.bestaetigt)
        return false;
    return l.letzterVersuch === null || l.jetzt - l.letzterVersuch >= (l.abstandMs ?? AUTO_ABSTAND_MS);
}
/**
 * Sendet alles, was das Ziel noch nicht bestätigt hat. Beim ersten Fehler hört es auf (keine Wiederholung in Schleife);
 * Bestätigtes bleibt bestätigt.
 */
export async function exportiereAn(ziel, alle, bestaetigt, holen = fetch) {
    if (!ziel || !ziel.adresse)
        return null;
    const fehler = pruefeAdresse(ziel.adresse);
    const liste = pakete(alle, bestaetigt);
    const wartendGesamt = liste.reduce((s, p) => s + p.ereignisse.length, 0);
    if (fehler)
        return { ok: false, meldung: fehler, art: "anderes", angenommen: [], wartend: wartendGesamt };
    const angenommen = [];
    let gesendet = 0;
    for (const paket of liste) {
        const r = await sende(ziel, paket, holen);
        if (!r.ok)
            return { ok: false, meldung: r.meldung, art: r.art, angenommen, wartend: wartendGesamt - angenommen.length };
        gesendet += paket.ereignisse.length;
        angenommen.push(...angenommenAus(r.antwort, new Set(paket.ereignisse.map((e) => e.id))));
    }
    return { ok: true, gesendet, angenommen, wartend: wartendGesamt - angenommen.length };
}
//# sourceMappingURL=export.js.map
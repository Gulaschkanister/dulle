// Spec 041: Profilbilder von der Homepage. Dulle fragt die verknüpften Spieler ab und lädt ein Bild nur, wenn sich seine
// `bildVersion` geändert hat. Die Zuordnung Spieler → Profil macht der Nutzer auf der Homepage, Dulle ordnet nichts zu.
// Bilder bleiben auf diesem Gerät: nie in Ereignissen, im Datei-Export oder in Nachrichten an andere Geräte.
// Kein DOM; fetch und die Ablage kommen von außen (Tests).
import { anfrage, fehlerFuer, sollAutoSenden, zielAus, ZEITLIMIT_MS } from "./export.js";
export const FUNKTION_BILD = "profile.bild";
export const SPIELER_PFAD = "/api/v1/quellen/dulle/spieler?status=verknuepft";
/** Spec 041: höchstens 200 kB je Bild; die Homepage prüft das nicht, nur Dulle. */
export const BILD_MAX_BYTES = 200 * 1024;
/** Schutz vor einer Antwort, die das Gerät mit Einträgen füllt. Eine Runde hat ein paar Dutzend Spieler. */
export const MAX_EINTRAEGE = 500;
/** Breite fürs Gerät: 96 px, auf Geräten mit hoher Pixeldichte 192 (scharf auch in der 96-px-Profilansicht). */
export function bildBreite(pixeldichte) { return pixeldichte >= 1.5 ? 192 : 96; }
/**
 * Spec 041: Wann Dulle die Bilder von selbst abgleicht – bei denselben Anlässen und Grenzen wie das Senden (Spec 040):
 * Schalter an, gültige Basisadresse, nicht gesperrt (401/503), Heimnetz erlaubt oder einmal bestätigt, höchstens alle 10 min.
 * Zusätzlich nie, solange auf diesem Gerät ein Tisch offen ist (Gastgeber oder Gast).
 */
export function sollBilderAbgleichen(l) {
    return sollAutoSenden({
        auto: l.an, ziel: l.ziel, wartend: 1, jetzt: l.jetzt, letzterVersuch: l.letzterAbgleich, gesperrt: l.gesperrt, laeuft: false,
        zugSpeichert: false, gastgeberTisch: l.tischOffen, heimnetz: l.heimnetz, bestaetigt: l.bestaetigt,
        ...(l.abstandMs !== undefined ? { abstandMs: l.abstandMs } : {}),
    });
}
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const VERSION = /^[A-Za-z0-9_-]{1,64}$/;
/**
 * Liest `{ daten: [...] }` von `GET …/spieler?status=verknuepft`. Einträge mit falscher Form werden übersprungen; ohne
 * `profil` oder ohne lesbares Bild gilt `bildVersion: null` (Bild löschen). Keine Liste: null (Antwort nicht verstanden).
 */
export function zuordnungAus(antwort) {
    const daten = antwort?.daten;
    if (!Array.isArray(daten))
        return null;
    const liste = [];
    for (const d of daten.slice(0, MAX_EINTRAEGE)) {
        const e = d;
        if (!e || typeof e.spielerId !== "string" || !ID.test(e.spielerId) || typeof e.rundeId !== "string" || !ID.test(e.rundeId))
            continue;
        const p = e.profil;
        const bildUrl = typeof p?.bildUrl === "string" && p.bildUrl.length <= 512 ? p.bildUrl : null;
        const bildVersion = typeof p?.bildVersion === "string" && VERSION.test(p.bildVersion) ? p.bildVersion : null;
        liste.push({ rundeId: e.rundeId, spielerId: e.spielerId, bildUrl: bildVersion ? bildUrl : null, bildVersion: bildUrl ? bildVersion : null });
    }
    return liste;
}
/**
 * Spec 041 (Sicherheit): `bildUrl` ist ein Pfad ohne Host. Aufgelöst wird gegen die Basisadresse, erst danach wird die
 * Herkunft verglichen: Eine andere Herkunft (auch über `//host/…`) wird verworfen, ebenso `?` oder `#` im Pfad. Der Schlüssel
 * geht nur an die eingetragene Herkunft.
 */
export function bildAdresse(bildUrl, basis, breite) {
    let basisUrl;
    let url;
    try {
        basisUrl = new URL(basis);
        url = new URL(bildUrl, basisUrl);
    }
    catch {
        return null;
    }
    if (url.origin !== basisUrl.origin || url.username || url.password || url.search || url.hash)
        return null;
    if (!url.pathname.startsWith("/api/v1/"))
        return null;
    url.searchParams.set("breite", String(breite));
    return url.href;
}
/** Prüft ein geladenes Bild: nur WebP (Kopfzeile und die Bytes „RIFF…WEBP“), höchstens 200 kB. */
export async function istErlaubtesBild(art, bild) {
    if (!art || !/^image\/webp\s*(;|$)/i.test(art.trim()))
        return false;
    if (bild.size < 12 || bild.size > BILD_MAX_BYTES)
        return false;
    const kopf = new Uint8Array(await bild.slice(0, 12).arrayBuffer());
    const text = (von, bis) => String.fromCharCode(...kopf.slice(von, bis));
    return text(0, 4) === "RIFF" && text(8, 12) === "WEBP";
}
/** Ein Bild mit Schlüssel holen (ein `<img src>` sendet keinen). Keine Weiterleitung, Zeitlimit, Größe vorab begrenzt. */
async function holeBild(adresse, schluessel, ms, holen) {
    let antwort;
    try {
        antwort = await holen(adresse, {
            method: "GET", headers: { Authorization: `Bearer ${schluessel}` }, redirect: "manual", signal: AbortSignal.timeout(ms),
            // Die Adresse trägt keine Version, die Homepage erlaubt einen Tag Cache. Geholt wird nur bei neuer bildVersion, also
            // nie aus dem Cache und nichts in den Cache: So liefert ein Bildwechsel das neue Bild, und „Bilder löschen“ lässt keine
            // Kopie im Browser-Cache zurück (Sicherheit 041).
            cache: "no-store",
        });
    }
    catch {
        return { ok: false, art: "netz", meldung: "Die Homepage antwortet nicht. Später noch einmal." };
    }
    if (antwort.status === 404)
        return { art: "weg" };
    if (antwort.type === "opaqueredirect" || (antwort.status >= 300 && antwort.status < 400))
        return fehlerFuer(302);
    if (!antwort.ok)
        return fehlerFuer(antwort.status);
    const laenge = Number(antwort.headers.get("Content-Length") ?? "0");
    if (laenge > BILD_MAX_BYTES) {
        void antwort.body?.cancel().catch(() => { });
        return { art: "verworfen" };
    }
    let bild;
    try {
        bild = await leseHoechstens(antwort, BILD_MAX_BYTES);
    }
    catch {
        return { ok: false, art: "netz", meldung: "Die Homepage antwortet nicht. Später noch einmal." };
    }
    if (!bild)
        return { art: "verworfen" };
    return (await istErlaubtesBild(antwort.headers.get("Content-Type"), bild)) ? { art: "bild", bild } : { art: "verworfen" };
}
/** Liest den Inhalt, bricht aber ab, sobald er größer als `grenze` wird (auch ohne Content-Length). Zu groß: null. */
async function leseHoechstens(antwort, grenze) {
    if (!antwort.body) {
        const b = await antwort.blob();
        return b.size > grenze ? null : b;
    }
    const leser = antwort.body.getReader();
    const teile = [];
    let summe = 0;
    for (;;) {
        const { done, value } = await leser.read();
        if (done)
            break;
        summe += value.byteLength;
        if (summe > grenze) {
            void leser.cancel().catch(() => { });
            return null;
        }
        teile.push(value);
    }
    return new Blob(teile);
}
/**
 * Spec 041 AK1: Abgleich der Bilder mit der Homepage.
 * - Ein Bild wird nur geladen, wenn sich seine `bildVersion` gegenüber dem gespeicherten geändert hat.
 * - `bildVersion: null`, 404 oder nicht mehr verknüpft: Bild löschen (Initiale).
 * - Fremde Herkunft, falscher Typ, über 200 kB: verworfen (nichts gespeichert, ein älteres Bild bleibt).
 * - Nur Spieler, die dieses Gerät kennt (`bekannt`); fremde IDs werden ignoriert.
 * - 401/503 beim Holen: Abbruch mit dem Fehler (der Aufrufer sperrt wie beim Senden).
 */
export async function gleicheBilderAb(ziel, ablage, bekannt, breite, holen = fetch, ms = ZEITLIMIT_MS) {
    const zaehler = { geladen: 0, geloescht: 0, verworfen: 0 };
    const z = zielAus(ziel.adresse);
    if (!z?.info)
        return { ok: false, art: "anderes", meldung: "Profilbilder gibt es nur, wenn die Adresse der Homepage ohne Pfad eingetragen ist.", ...zaehler };
    const basis = new URL(z.info).origin;
    const r = await anfrage(basis + SPIELER_PFAD, ziel.schluessel, { method: "GET" }, ms, holen);
    if (!r.ok)
        return { ...r, ...zaehler };
    const zuordnung = zuordnungAus(r.antwort);
    if (!zuordnung)
        return { ok: false, art: "anderes", meldung: "Die Homepage liefert die Spieler nicht wie erwartet. Adresse der Homepage prüfen.", ...zaehler };
    // Je Spieler zählt ein Eintrag mit Bild vor einem ohne (derselbe Spieler kann in mehreren Runden stehen).
    const soll = new Map();
    for (const e of zuordnung) {
        if (!bekannt.has(e.spielerId))
            continue;
        const vorher = soll.get(e.spielerId);
        if (!vorher || (!vorher.bildVersion && e.bildVersion))
            soll.set(e.spielerId, e);
    }
    const da = await ablage.versionen();
    for (const spielerId of da.keys()) {
        if (!soll.get(spielerId)?.bildVersion) {
            await ablage.loesche(spielerId);
            zaehler.geloescht++;
        }
    }
    for (const e of soll.values()) {
        if (!e.bildVersion || !e.bildUrl || da.get(e.spielerId) === e.bildVersion)
            continue;
        const adresse = bildAdresse(e.bildUrl, basis, breite);
        if (!adresse) {
            zaehler.verworfen++;
            continue;
        }
        const b = await holeBild(adresse, ziel.schluessel, ms, holen);
        if (b.art === "bild") {
            await ablage.lege(e.spielerId, e.bildVersion, b.bild);
            zaehler.geladen++;
        }
        else if (b.art === "weg") {
            if (da.has(e.spielerId)) {
                await ablage.loesche(e.spielerId);
                zaehler.geloescht++;
            }
        }
        else if (b.art === "verworfen")
            zaehler.verworfen++;
        else if (b.art === "schluessel" || b.art === "nichtEingerichtet" || b.art === "netz")
            return { ...b, ...zaehler };
        // Sonstiger Fehler bei einem Bild: das nächste versuchen, dieses beim nächsten Abgleich wieder.
    }
    return { ok: true, ...zaehler, zuordnung };
}
//# sourceMappingURL=profilbilder.js.map
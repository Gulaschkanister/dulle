// Spec 041: Profilbilder von der Homepage – nur zur Anzeige auf diesem Gerät. Die Bilder liegen als Bytes in einer eigenen
// IndexedDB (src/speicher/bilder.ts, beim Lesen wieder Blobs) und werden über `URL.createObjectURL` gezeigt. Ohne Bild bleibt alles wie bisher (nur der Name).
import { bildBreite, gleicheBilderAb, sollBilderAbgleichen } from "../netz/profilbilder.js";
import { BilderSpeicher } from "../speicher/bilder.js";
import { leseLokal, schreibeLokal } from "./app.js";
import { h } from "./dom.js";
/** Schalter „Profilbilder von der Homepage“ (Standard an). */
export const BILDER_AN = "dulle.profilbilder";
/**
 * Stand des Abgleichs (Gerätezustand): wann zuletzt versucht, wann zuletzt geklappt, letzter Fehler, ob die Homepage Bilder
 * anbietet (`profile.bild`, null: noch nicht gefragt) und ob eben von Hand gelöscht wurde (für den Satz in den Einstellungen).
 */
const STAND = "dulle.profilbilder.stand";
const LEER = { letzterVersuch: null, zuletzt: null, fehler: null, angeboten: null, geloescht: false };
let speicher = null;
let urls = new Map();
let laeuft = false;
/** Zählt „Bilder löschen“: Ein Abgleich, der währenddessen lief, legt danach nichts mehr ab (Prüfer 041). */
let loeschungen = 0;
export function profilbilderAn() { return leseLokal(BILDER_AN) ?? true; }
export function bilderStand() { return { ...LEER, ...(leseLokal(STAND) ?? {}) }; }
export function bilderAnzahl() { return urls.size; }
export function setzeBilderStand(neu) { schreibeLokal(STAND, { ...bilderStand(), ...neu }); }
async function ablage() {
    if (!speicher)
        speicher = await BilderSpeicher.oeffne().catch(() => null);
    return speicher;
}
/** Gespeicherte Bilder in Adressen für `<img>` umwandeln; alte Adressen freigeben. */
async function ladeUrls() {
    const s = await ablage();
    const alle = s ? await s.alle().catch(() => []) : [];
    for (const u of urls.values())
        URL.revokeObjectURL(u);
    urls = new Map(alle.map((b) => [b.spielerId, URL.createObjectURL(b.bild)]));
}
/** Beim Start: gespeicherte Bilder zeigen, auch offline (AK4). */
export async function ladeProfilbilder(app) {
    if (!profilbilderAn())
        return;
    await ladeUrls();
    if (urls.size > 0)
        app.zeichne();
}
/**
 * Avatar-Kreis mit dem Bild eines Spielers oder null (dann bleibt es beim Namen). Das Bild ist Schmuck neben dem Namen und
 * hat deshalb kein eigenes `alt`. `mini`: 24 px im Spielblock, `klein`: 32 px am Tisch und im Spieler-Chip, `liste`: 40 px in der Rangliste, `gross`: 96 px im Profil.
 */
export function avatar(spielerId, groesse = "liste") {
    const src = spielerId && profilbilderAn() ? urls.get(spielerId) : undefined;
    if (!src)
        return null;
    return h("img", { class: `avatar ${groesse}`, src, alt: "", "aria-hidden": "true", decoding: "async", "data-avatar": spielerId });
}
/** Spieler, die dieses Gerät kennt: Nur für sie werden Bilder geladen. */
function bekannteSpieler(app) {
    const ids = new Set();
    for (const e of app.ereignisse)
        if (e.typ === "spielerAngelegt")
            ids.add(e.daten.spielerId);
    return ids;
}
/** Spec 041: Ist ein Abgleich von selbst fällig? (gleiche Anlässe und Grenzen wie das Senden, Spec 040) */
export function bilderFaellig(l) {
    return sollBilderAbgleichen({ ...l, an: profilbilderAn(), letzterAbgleich: bilderStand().letzterVersuch });
}
/** Abgleich mit der Homepage. Netzfehler bleiben still; der Stand merkt sich den letzten anderen Fehler (AK2: keine Meldung). */
export async function bilderAbgleichen(app, ziel, jetzt = Date.now()) {
    if (laeuft || !profilbilderAn())
        return null;
    const s = await ablage();
    if (!s)
        return null;
    laeuft = true;
    setzeBilderStand({ letzterVersuch: jetzt });
    const vorher = loeschungen;
    try {
        const r = await gleicheBilderAb(ziel, s, bekannteSpieler(app), bildBreite(globalThis.devicePixelRatio ?? 1));
        // Schalter aus oder „Bilder löschen“ während des Abgleichs: Was eben kam, wieder weg.
        if (!profilbilderAn() || loeschungen !== vorher) {
            await s.leere();
            await ladeUrls();
            app.zeichne();
            return r;
        }
        if (r.ok)
            setzeBilderStand({ zuletzt: new Date(jetzt).toISOString(), fehler: null, ...(r.geladen > 0 ? { geloescht: false } : {}) });
        else if (r.art !== "netz")
            setzeBilderStand({ fehler: r.meldung });
        if (r.geladen + r.geloescht > 0 || urls.size === 0) {
            await ladeUrls();
            app.zeichne();
        }
        return r;
    }
    catch {
        return null;
    }
    finally {
        laeuft = false;
    }
}
/**
 * „Bilder löschen“ (AK4): alle Bilder dieses Geräts weg. Bleibt der Schalter an, kommen sie beim nächsten Abgleich wieder
 * (frühestens nach dem Abstand von 10 Minuten); das sagt der Stand in den Einstellungen.
 */
export async function bilderLoeschen(app, vonHand = true) {
    loeschungen++;
    const s = await ablage();
    await s?.leere();
    await ladeUrls();
    setzeBilderStand({ zuletzt: null, fehler: null, geloescht: vonHand });
    app.zeichne();
}
/** Prüfer 041: Adresse der Homepage geleert oder geändert – die Bilder der alten Homepage gehören nicht mehr hierher. */
export async function bilderVergessen(app) {
    await bilderLoeschen(app, false);
    setzeBilderStand({ ...LEER });
}
/** Schalter: Aus löscht die Bilder (sie sind Fotos von Personen), an holt sie gleich beim nächsten Anlass wieder. */
export async function setzeProfilbilder(app, an) {
    schreibeLokal(BILDER_AN, an);
    if (!an) {
        await bilderLoeschen(app, false);
        return;
    }
    setzeBilderStand({ letzterVersuch: null, geloescht: false });
    app.zeichne();
}
//# sourceMappingURL=profilbilder.js.map
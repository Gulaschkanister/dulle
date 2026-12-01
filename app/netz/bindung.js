// Spec 027: Rückkehr-Token und Geräteschlüssel gehen nur an den Gastgeber des eigenen Tischs.
// Ein Gerät merkt sich je Tisch, wem er gehört (Schlüssel des Gastgebers, Gastgeber-Nummer, Schlüssel der Plätze), und
// schickt Token und Schlüssel nur an einen Gastgeber, der sich gerade mit einem dazu passenden Schlüssel ausgewiesen hat.
import { istRaum } from "./raum.js";
/**
 * Was ein Gerät über einen Tisch festhält (ohne Token). Die Tisch-Info kommt von außen: nur Texte, höchstens vier Plätze.
 * Die Nummer kommt aus dem Ausweis (`nummer`), nicht aus der Tisch-Info.
 */
export function bindungAus(ti, nummer) {
    if (typeof ti.gastgeberSchluessel !== "string" || !ti.gastgeberSchluessel || !Number.isInteger(nummer))
        return null;
    const plaetze = Array.isArray(ti.plaetze) ? ti.plaetze.slice(0, 4) : [];
    return {
        gastgeberSchluessel: ti.gastgeberSchluessel,
        nummer,
        ...(istRaum(ti.raum) ? { raum: { id: ti.raum.id, passwort: ti.raum.passwort } } : {}),
        plaetzeSchluessel: plaetze.flatMap((p) => {
            const x = p;
            return x && !x.ki && typeof x.schluessel === "string" && x.schluessel.length > 0 && x.schluessel.length <= 200 ? [x.schluessel] : [];
        }),
    };
}
/** Passt die Tisch-Info zum Ausweis dieser Verbindung (gleiche Tisch-ID, gleicher Schlüssel)? */
export function passtZumAusweis(g, ti) {
    return !!g && g.tischId === ti.tischId && typeof ti.gastgeberSchluessel === "string" && ti.gastgeberSchluessel === g.schluessel;
}
/**
 * Gehört der Gastgeber, der sich ausgewiesen hat (`g`), zu diesem Tisch?
 * - Ohne Ausweis nie: Ein Schlüssel, der nur in der Tisch-Info steht, zählt nicht.
 * - Die Tisch-Info muss zum Ausweis passen (gleiche Tisch-ID, gleicher Schlüssel).
 * - Ohne frühere Bindung (erstes Mal an diesem Tisch): ja.
 * - Sonst der bekannte Gastgeber mit gleicher oder höherer Nummer.
 * - Ein Platz dieses Tischs mit höherer Nummer (Nachfolger nach einer Übernahme) nur, wenn `nachfolger` gilt: auf der stillen
 *   Rückkehr im Raum des Tischs, wo der bekannte Gastgeber Vorrang hat (Spec 021). Über einen fremden Link oder QR-Code nie –
 *   sonst könnte jemand, der selbst am Tisch sitzt, mit seinem Platz-Schlüssel und höherer Nummer Tokens einsammeln.
 */
export function gehoertZumTisch(b, g, ti, nachfolger = false) {
    if (!passtZumAusweis(g, ti))
        return false;
    if (!b)
        return true;
    if (g.schluessel === b.gastgeberSchluessel && g.nummer >= b.nummer)
        return true;
    return nachfolger && g.nummer > b.nummer && b.plaetzeSchluessel.includes(g.schluessel);
}
/**
 * Die Bausteine für den Mitspieler: prüfen, Token lesen, Tisch und Token merken. Gemerkt wird nur mit dem Ausweis der
 * Verbindung (Tisch-ID, Schlüssel und Nummer daraus); eine Tisch-Info, die nicht zum Ausweis passt, ändert nichts.
 */
export function tokenAblage(s) {
    return {
        vertraut: (ti, g, nachfolger = false) => gehoertZumTisch(s.lies(ti.tischId), g, ti, nachfolger),
        tokenFuer: (tischId) => s.lies(tischId)?.token,
        /** Neuer Stand des Tischs (nur von einem vertrauten Gastgeber): Schlüssel und Nummer nachführen, Token behalten. */
        merkeTisch: (ti, g) => {
            if (!passtZumAusweis(g, ti))
                return;
            const b = bindungAus(ti, g.nummer);
            if (!b)
                return;
            const token = s.lies(g.tischId)?.token;
            s.schreib(g.tischId, token ? { ...b, token } : b);
        },
        merkeToken: (token, ti, g) => {
            if (!passtZumAusweis(g, ti))
                return;
            const b = bindungAus(ti, g.nummer);
            if (b)
                s.schreib(g.tischId, { ...b, token });
        },
    };
}
/**
 * Spec 027: Die stille Rückkehr folgt nur der Bindung (geschrieben nur mit passendem Ausweis), nie dem zuletzt gesehenen Tisch:
 * Raum, bekannter Gastgeber, Nummer und Plätze kommen von hier. Ohne Bindung mit Raum gibt es keine stille Rückkehr.
 */
export function rueckkehrAus(b, tischId) {
    if (!b?.raum)
        return null;
    return {
        raum: b.raum,
        tisch: {
            tischId, nummer: b.nummer, gastgeberSchluessel: b.gastgeberSchluessel,
            plaetze: b.plaetzeSchluessel.map((schluessel) => ({ schluessel })),
        },
    };
}
/** Prüft eine gespeicherte Bindung (aus `localStorage`): sonst gilt sie als nicht vorhanden. */
export function istBindung(x) {
    const b = x;
    return !!b && typeof b.gastgeberSchluessel === "string" && Number.isInteger(b.nummer) && Array.isArray(b.plaetzeSchluessel)
        && b.plaetzeSchluessel.every((k) => typeof k === "string") && (b.token === undefined || typeof b.token === "string")
        && (b.raum === undefined || istRaum(b.raum));
}
/**
 * Spec 027: Wohin geht die stille Rückkehr? Nur dorthin, wo die Bindung des zuletzt gesehenen Tischs hinzeigt. Von der letzten
 * Tisch-Info zählt nur die Tisch-ID (zum Nachschlagen); Raum, Schlüssel, Nummer und Plätze darin werden nie benutzt.
 */
export function rueckkehrZiel(lies, letzterTisch) {
    return letzterTisch ? rueckkehrAus(lies(letzterTisch.tischId), letzterTisch.tischId) : null;
}
//# sourceMappingURL=bindung.js.map
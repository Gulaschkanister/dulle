// Spec 021 G1/G2: Geräteschlüssel und Nachweis des Gastgebers. Jedes Gerät hat ein eigenes Schlüsselpaar (ECDSA P-256,
// WebCrypto); der private Teil ist nicht exportierbar und verlässt das Gerät nie. Der Fingerabdruck des öffentlichen
// Schlüssels steht im Einladungslink. Kein fremder Dienst, kein DOM.
const ALG = { name: "ECDSA", namedCurve: "P-256" };
const SIGNATUR = { name: "ECDSA", hash: "SHA-256" };
function b64url(b) {
    let s = "";
    for (const x of b)
        s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function ausB64url(t) {
    const s = atob(t.replace(/-/g, "+").replace(/_/g, "/"));
    const b = new Uint8Array(new ArrayBuffer(s.length));
    for (let i = 0; i < s.length; i++)
        b[i] = s.charCodeAt(i);
    return b;
}
/** Neues Schlüsselpaar; der private Teil ist nicht exportierbar. */
export async function neuerGeraeteschluessel() {
    const paar = await crypto.subtle.generateKey(ALG, false, ["sign", "verify"]);
    const spki = new Uint8Array(await crypto.subtle.exportKey("spki", paar.publicKey));
    return { privat: paar.privateKey, oeffentlich: b64url(spki) };
}
/** Fingerabdruck eines öffentlichen Schlüssels: SHA-256 der SPKI-Bytes, base64url (43 Zeichen). */
export async function fingerabdruck(oeffentlich) {
    return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", ausB64url(oeffentlich))));
}
export const FINGERABDRUCK = /^[A-Za-z0-9_-]{43}$/;
/**
 * Was der Gastgeber signiert: Zweck, Tisch, Gastgeber-Nummer, eigener Schlüssel, die Zufallszahl des Fragenden und dessen
 * Kennung im Raum, wie der Gastgeber sie sieht. Die Kennung bindet die Antwort an diese eine Verbindung: Reicht jemand
 * Frage und Antwort weiter, unterschreibt der Gastgeber die Kennung des Weiterreichenden, und der Gast verwirft sie.
 */
export function rollenDaten(tischId, nummer, schluessel, nonce, fragender) {
    return `dulle-gastgeber-v2|${tischId}|${nummer}|${schluessel}|${nonce}|${fragender}`;
}
export async function signiere(privat, daten) {
    return b64url(new Uint8Array(await crypto.subtle.sign(SIGNATUR, privat, new TextEncoder().encode(daten))));
}
/** Prüft eine Signatur; jeder Fehler (kaputter Schlüssel, falsche Länge) gilt als „nicht gültig“. */
export async function pruefeSignatur(oeffentlich, daten, signatur) {
    try {
        const schluessel = await crypto.subtle.importKey("spki", ausB64url(oeffentlich), ALG, false, ["verify"]);
        return await crypto.subtle.verify(SIGNATUR, schluessel, ausB64url(signatur), new TextEncoder().encode(daten));
    }
    catch {
        return false;
    }
}
/** Zufallszahl für die Frage an den Gastgeber (128 Bit, base64url). */
export function neueNonce() {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return b64url(b);
}
/** So lange bleibt ein Schlüssel eines nicht mehr benutzten Tischs liegen. */
export const SCHLUESSEL_HALTEN_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * Schlüssel für einen Tisch: vorhanden (dann bleibt er gleich, auch nach Neuladen) oder neu. Räumt dabei Schlüssel auf,
 * die SCHLUESSEL_HALTEN_MS nicht benutzt wurden. Gibt die neue Ablage zurück (der Aufrufer speichert sie).
 */
export async function schluesselFuerTisch(ablage, tischId, jetzt, neu = neuerGeraeteschluessel) {
    const naechste = {};
    // Als eigene Eigenschaft setzen: Eine Tisch-ID wie „__proto__“ darf den Prototyp nicht verändern.
    const setze = (id, wert) => Object.defineProperty(naechste, id, { value: wert, enumerable: true, writable: true, configurable: true });
    // Beschädigte Einträge (ohne Zeit) überspringen statt zu scheitern.
    for (const [id, e] of Object.entries(ablage ?? {}))
        if (typeof e?.zuletzt === "number" && jetzt - e.zuletzt < SCHLUESSEL_HALTEN_MS)
            setze(id, e);
    const vorhanden = Object.hasOwn(naechste, tischId) ? naechste[tischId].schluessel : null;
    const schluessel = vorhanden && vorhanden.privat && typeof vorhanden.oeffentlich === "string" ? vorhanden : await neu();
    setze(tischId, { schluessel, zuletzt: jetzt });
    return { ablage: naechste, schluessel };
}
/** Schlüssel eines geschlossenen Tischs vergessen. */
export function schluesselVergessen(ablage, tischId) {
    const { [tischId]: _weg, ...rest } = ablage;
    void _weg;
    return rest;
}
//# sourceMappingURL=schluessel.js.map
// Spec 019 C/E: TURN-Eintrag dieses Geräts. Ohne DOM, damit es sich ohne Browser prüfen lässt.
/** Höchstens so viele Adressen. */
export const TURN_MAX = 5;
/** Nur `turn:`/`turns:`, keine Leerzeichen, vernünftige Länge. */
export function turnAdresseGueltig(a) {
    return a.length <= 200 && /^turns?:\S+$/.test(a);
}
/** Eintrag als ICE-Server für Trystero; nur gültige Adressen, höchstens TURN_MAX. Ohne gültige Adresse: null. */
export function turnAusEintrag(e) {
    const urls = (Array.isArray(e?.urls) ? e.urls : e?.urls ? [e.urls] : []).filter((u) => typeof u === "string" && turnAdresseGueltig(u)).slice(0, TURN_MAX);
    if (urls.length === 0)
        return null;
    return { urls, ...(e?.username ? { username: e.username } : {}), ...(e?.credential ? { credential: e.credential } : {}) };
}
/**
 * Spec 019 F: Braucht das neue Gastgeber-Gerät nach Übergabe/Übernahme den Hinweis „kein TURN“? Ja, wenn mindestens ein
 * Mensch am Tisch über den Link (Internet) verbunden war – auch das neue Gastgeber-Gerät selbst, denn dann müssen die
 * anderen es über Netzgrenzen erreichen – und hier kein TURN eingetragen ist. Sitzen alle per QR im selben Netz, gibt es
 * keinen Hinweis (auch wenn der Tisch still einen Raum geöffnet hat).
 */
export function ohneTurnHinweisNoetig(plaetze, _ich, mitTurn) {
    return !mitTurn && plaetze.some((p) => !!p.spielerId && !p.ki && !!p.ueberInternet);
}
//# sourceMappingURL=turn.js.map
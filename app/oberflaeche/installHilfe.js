// Spec 042: Leichter installieren, weniger Browserleiste. Reine Entscheidungen ohne DOM (testbar mit fester Uhr und festem Gerät).
/** Welches Gerät? iPadOS meldet sich als Mac, hat aber Touch. */
export function geraetVon(ua, beruehrungspunkte = 0) {
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && beruehrungspunkte > 1))
        return "iphone";
    if (/Android/.test(ua))
        return "android";
    return "pc";
}
export function androidBrowserVon(ua) {
    if (/SamsungBrowser/.test(ua))
        return "samsung";
    if (/Firefox/.test(ua))
        return "firefox";
    return "chrome";
}
/** „Später“ auf der Startseite gilt 14 Tage. */
export const SPAETER_MS = 14 * 24 * 60 * 60 * 1000;
/**
 * Steht der Hinweis auf der Startseite? `weg` ist der gespeicherte Zeitpunkt von „Später“ (ms). Der alte Wert `true` (bis
 * Spec 042: für immer weg) gilt als „Später“ von eben – er wird beim Lesen durch den Zeitpunkt ersetzt.
 */
export function startHinweisZeigen(weg, jetzt) {
    if (typeof weg !== "number" || !Number.isFinite(weg))
        return weg !== true;
    return jetzt - weg >= SPAETER_MS || jetzt < weg;
}
/**
 * Hinweis am iPhone-Tisch zwischen zwei Spielen: einmal je Abend. Gezeigt wird er im ersten Spielende des Abends und bleibt
 * dort stehen, bis das nächste Spiel beginnt. `gemerkt`: gespeichert `{ abend, spielNr }` vom ersten Zeigen.
 */
export function tischHinweisZeigen(gemerkt, abend, spielNr) {
    if (typeof gemerkt !== "object" || gemerkt === null)
        return true;
    const g = gemerkt;
    return g.abend !== abend || g.spielNr === spielNr;
}
//# sourceMappingURL=installHilfe.js.map
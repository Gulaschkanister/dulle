// Spec 031: Was ein gescannter QR-Code ist. Rein, ohne DOM: Text des Codes und Adresse der App hinein, Ziel heraus.
// Angenommen werden nur Einladungen von Dulle (Link über das Internet, QR-Tausch, Rückkehr-QR) und nur von der eigenen
// Adresse der App; fremde Links öffnet Dulle nie.
const KEINE = "Das ist keine Dulle-Einladung.";
const FREMD = "Diese Einladung gehört zu einer anderen Adresse. Öffne sie dort oder bitte den Gastgeber um eine neue Einladung.";
/** Teil, der Dulle-Pfade erkennt: `#/raum/<id>/<passwort>[/<fp>]` oder `#/beitreten/<code>[/<fp>]`. */
const RAUM = /^#\/raum\/([A-Za-z0-9_-]{16,64})\/([A-Za-z0-9_-]{16,64})(?:\/([A-Za-z0-9_-]{20,64}))?$/;
const BEITRETEN = /^#\/beitreten\/([^/#?\s]{1,6000})(?:\/([A-Za-z0-9_-]{20,64}))?$/;
/** Adresse ohne Anker und ohne `index.html`, zum Vergleich. */
function basis(u) {
    return `${u.origin}${u.pathname.replace(/index\.html$/, "")}`;
}
/**
 * @param text Inhalt des QR-Codes
 * @param eigeneAdresse `location.href` der App (bestimmt, welche Links „eigene“ sind)
 */
export function einladungAusScan(text, eigeneAdresse) {
    const roh = text.trim();
    if (roh.length === 0 || roh.length > 8000)
        return { ok: false, meldung: KEINE };
    let anker;
    if (roh.startsWith("#")) {
        anker = roh;
    }
    else {
        let u;
        try {
            u = new URL(roh);
        }
        catch {
            return { ok: false, meldung: KEINE };
        }
        if (u.protocol !== "https:" && u.protocol !== "http:")
            return { ok: false, meldung: KEINE };
        if (!u.hash.startsWith("#/raum/") && !u.hash.startsWith("#/beitreten/"))
            return { ok: false, meldung: KEINE };
        let eigen;
        try {
            eigen = new URL(eigeneAdresse);
        }
        catch {
            return { ok: false, meldung: FREMD };
        }
        if (basis(u) !== basis(eigen))
            return { ok: false, meldung: FREMD };
        anker = u.hash;
    }
    const raum = RAUM.exec(anker);
    if (raum)
        return { ok: true, art: "raum", pfad: anker.slice(1) };
    const beitreten = BEITRETEN.exec(anker);
    if (beitreten)
        return { ok: true, art: "beitreten", pfad: anker.slice(1) };
    return { ok: false, meldung: KEINE };
}
//# sourceMappingURL=einladungScan.js.map
// Schutz vor Datenverlust (Spec 000): Safari löscht Website-Speicher nach 7 Tagen ohne Nutzung,
// Home-Bildschirm-Apps sind davon ausgenommen. Die Oberfläche (Spec 001/003) zeigt den Hinweis.
/** Fragt dauerhaften Speicher an. Muss bei jedem Start erneut passieren. */
export async function bittePersistenz(speicher) {
    if (!speicher?.persist)
        return "nicht-verfuegbar";
    try {
        if (await speicher.persisted())
            return "dauerhaft";
        return (await speicher.persist()) ? "dauerhaft" : "abgelehnt";
    }
    catch {
        return "nicht-verfuegbar";
    }
}
/** Läuft die App im iPhone/iPad-Browser statt als Home-Bildschirm-App? Dann droht die 7-Tage-Löschung. */
export function brauchtHomeBildschirmHinweis(u) {
    const ios = /iPhone|iPad|iPod/.test(u.userAgent) || (/Macintosh/.test(u.userAgent) && u.maxTouchPoints > 1);
    const alsApp = u.standalone === true || u.displayModeStandalone;
    return ios && !alsApp;
}
/** Spec 022 B: Zeile in den Einstellungen, Abschnitt „Sicherung“. */
export function speicherText(status) {
    return status === "dauerhaft" ? "Speicher: dauerhaft" : "Speicher: kann vom Browser gelöscht werden. Sichere deine Runden regelmäßig: in der Runde „Als Datei sichern“.";
}
/** Spec 022 B: Erinnerung ans Sichern als Warnung – auf dem iPhone im Browser oder wenn der Speicher nicht dauerhaft ist. */
export function speicherWackelt(u) {
    return u.hinweisHomeBildschirm || u.persistenz !== "dauerhaft";
}
//# sourceMappingURL=persistenz.js.map
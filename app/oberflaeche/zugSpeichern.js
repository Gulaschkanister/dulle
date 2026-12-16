/**
 * Zugangsschutz (Spec 022, Runde 2): Ob der Tisch im Arbeitsspeicher gemerkt wird, entscheidet der Zustand des Gastgebers
 * nach dem Schreiben, nicht der aktive Tisch der Oberfläche. Der wird beim Schließen erst geleert, nachdem die
 * Einstellung auf null steht – ein Zug, der gerade schreibt, sähe ihn noch und ließe den Tisch wieder aufleben.
 * In IndexedDB gewinnt das spätere Null-Schreiben ohnehin (Transaktionen über denselben Store laufen der Reihe nach).
 */
export function zugSpeichern(o) {
    return async (neu, zustand) => {
        laufend++;
        try {
            if (!zustand) {
                await o.speicher.fuegeHinzu(neu);
                return;
            }
            const tisch = o.tisch(zustand);
            await o.speicher.fuegeHinzu(neu, { name: o.name, wert: tisch });
            if (o.lebt())
                o.merke(tisch);
        }
        finally {
            laufend--;
        }
    };
}
let laufend = 0;
/** Spec 040: Speichert gerade ein Zug? Dann sendet Dulle nicht von selbst an die Homepage. */
export function zugSpeichertGerade() { return laufend > 0; }
//# sourceMappingURL=zugSpeichern.js.map
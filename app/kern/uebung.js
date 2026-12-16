// Spec 039: Übung je Stärke (nur in der Übungsrunde, keine Kennzahl je Spieler im Katalog). Ein Spiel zählt zu der Stärke, mit der alle
// KI-Plätze darin spielten; spielten sie verschieden, zu „gemischt“.
import { staerkeImSpiel } from "./projektion.js";
const PLAETZE = [1, 2, 3, 4];
/** Spiele, gewonnene Spiele und Punkte des Menschen am Übungstisch, je Stärke der KI. */
export function uebungJeStaerke(runde) {
    const ergebnis = {};
    if (!runde.uebung)
        return ergebnis;
    const ziel = (id) => runde.spieler[id]?.zusammengefuehrtIn ?? id;
    for (const s of Object.values(runde.sitzungen)) {
        if (s.verworfen)
            continue;
        const mensch = s.plaetze.find((p) => p.art === "mensch");
        if (!mensch || mensch.art !== "mensch")
            continue;
        const ich = ziel(mensch.spielerId);
        for (const sp of s.spiele) {
            if (sp.verworfen)
                continue;
            const staerken = new Set(PLAETZE.map((p) => staerkeImSpiel(s, p, sp.nr)).filter((x) => x !== null));
            const gruppe = staerken.size === 1 ? [...staerken][0] : "gemischt";
            const b = (ergebnis[gruppe] ??= { spiele: 0, gewonnen: 0, punkte: 0 });
            b.spiele++;
            if (sp.daten.gewinner.map(ziel).includes(ich))
                b.gewonnen++;
            for (const [id, p] of Object.entries(sp.daten.punkte))
                if (ziel(id) === ich)
                    b.punkte += p;
        }
    }
    return ergebnis;
}
//# sourceMappingURL=uebung.js.map
import { SOLONAME } from "../spiel/anzeige.js";
import { hatGewonnen, istSolo, spieleVon } from "./spiele.js";
/** Sortierung nach Namen wie in daten/kennzahlen.md beschrieben: deutsch, Groß-/Kleinschreibung zählt nicht (Basis-Vergleich). */
const DEUTSCH = new Intl.Collator("de", { sensitivity: "base" });
/** Art eines Solos: `soloart`, sonst aus der Spielart (Hochzeit ohne Partner, Stilles Solo), sonst unbekannt (""). */
function artVon(d) {
    if (d.soloart)
        return d.soloart;
    if (d.spielart === "hochzeit")
        return "hochzeitAllein";
    // Der Rechner speichert die Stille Hochzeit als Spielart „stillesSolo“, die Spielengine als Soloart „stilleHochzeit“: eine Art.
    if (d.spielart === "stillesSolo")
        return "stilleHochzeit";
    return "";
}
/** Name einer Soloart, auch für Arten außerhalb der Spielengine. */
function name(art) {
    if (art === "stilleHochzeit")
        return "Stille Hochzeit";
    if (art === "hochzeitAllein")
        return "Hochzeit-Solo";
    return Object.hasOwn(SOLONAME, art) ? SOLONAME[art] : "Soloart unbekannt";
}
/**
 * Spec 044: eigene Soli je Soloart (gespielt, gewonnen, Punkte), häufigste zuerst, bei Gleichstand nach Name (deutsche Sortierung).
 * Hochzeit ohne Partner („Hochzeit-Solo“) und Stille Hochzeit zählen als eigene Art; Soli ohne bekannte Art als „Soloart unbekannt“.
 */
export const soloJeArt = {
    id: "solo-je-art",
    titel: "Solo je Art",
    braucht: ["spielart", "soloart", "re", "gewinner", "punkte"],
    nurMitDaten: true,
    berechne(spiele, id) {
        const eigene = spieleVon(spiele, id);
        const soli = eigene.filter((s) => istSolo(s) && s.daten.re?.[0] === id);
        if (soli.length === 0)
            return null;
        const je = new Map();
        for (const s of soli) {
            const art = artVon(s.daten);
            const w = je.get(art) ?? { art, name: name(art), gespielt: 0, gewonnen: 0, punkte: 0 };
            w.gespielt++;
            if (hatGewonnen(s, id))
                w.gewonnen++;
            w.punkte += s.daten.punkte[id] ?? 0;
            je.set(art, w);
        }
        const wert = [...je.values()].sort((a, b) => b.gespielt - a.gespielt || DEUTSCH.compare(a.name, b.name));
        return { wert, basis: eigene.length };
    },
    // Eine Zeile je Art (die Oberfläche bricht bei \n um), damit die Liste ohne Aufklappen lesbar bleibt.
    format: (w) => w.map((x) => `${x.name} ${x.gewonnen} von ${x.gespielt}`).join("\n"),
    hinweis: () => "gewonnen von gespielt",
};
//# sourceMappingURL=soloJeArt.js.map
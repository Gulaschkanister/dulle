import { kenntAnsagen, parteiVon, prozent, spieleVon } from "./spiele.js";
/** Spec 044: In wie vielen Spielen hat die eigene Partei angesagt (Re/Kontra oder Absage)? Rechner und live. */
export const ansagequote = {
    id: "ansagequote",
    titel: "Ansagequote der Partei",
    braucht: ["ansagen", "re"],
    nurMitDaten: true,
    berechne(spiele, id) {
        const bekannt = spieleVon(spiele, id).filter(kenntAnsagen);
        if (bekannt.length === 0)
            return null;
        const angesagt = bekannt.filter((s) => s.daten.ansagen.some((a) => a.partei === parteiVon(s, id))).length;
        return { wert: { angesagt, spiele: bekannt.length }, basis: bekannt.length };
    },
    format: (w) => prozent(w.angesagt, w.spiele),
    hinweis: (w) => `in ${w.angesagt} ${w.angesagt === 1 ? "Spiel" : "Spielen"} hat die eigene Partei angesagt`,
};
//# sourceMappingURL=ansagequote.js.map
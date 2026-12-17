import { hatGewonnen, kenntAnsagen, parteiVon, spieleVon } from "./spiele.js";
/** Spec 044: Spiele, in denen nur die Gegenpartei angesagt hatte, und wie viele davon der Spieler trotzdem gewann. */
export const gegenDieAnsage = {
    id: "gegen-die-ansage",
    titel: "Gegen die Ansage gewonnen",
    braucht: ["ansagen", "re", "gewinner"],
    nurMitDaten: true,
    berechne(spiele, id) {
        const bekannt = spieleVon(spiele, id).filter(kenntAnsagen);
        if (bekannt.length === 0)
            return null;
        const gegen = bekannt.filter((s) => {
            const meine = parteiVon(s, id);
            return s.daten.ansagen.some((a) => a.partei !== meine) && !s.daten.ansagen.some((a) => a.partei === meine);
        });
        return { wert: { gewonnen: gegen.filter((s) => hatGewonnen(s, id)).length, spiele: gegen.length }, basis: bekannt.length };
    },
    format: (w) => (w.spiele === 0 ? "nie gegen eine Ansage" : `${w.gewonnen} von ${w.spiele}`),
};
//# sourceMappingURL=gegenDieAnsage.js.map
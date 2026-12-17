import { hatGewonnen, spieleVon } from "./spiele.js";
/**
 * Spec 044: Armut-Spiele, in denen der Spieler auf der Re-Seite war (arm oder mitgenommen), davon gewonnen. Wer arm war, ist nur
 * bei live gespielten Spielen bekannt (`armer`); daraus kommt der Zusatz „selbst arm“.
 */
export const armut = {
    id: "armut",
    titel: "Armut",
    braucht: ["vorbehalt", "re", "gewinner"],
    nurMitDaten: true,
    berechne(spiele, id) {
        const eigene = spieleVon(spiele, id);
        const meine = eigene.filter((s) => s.daten.vorbehalt === "armut" && s.daten.re?.includes(id));
        if (meine.length === 0)
            return null;
        const arm = meine.filter((s) => s.armer === id);
        return {
            wert: { gespielt: meine.length, gewonnen: meine.filter((s) => hatGewonnen(s, id)).length, arm: arm.length, armGewonnen: arm.filter((s) => hatGewonnen(s, id)).length },
            basis: eigene.length,
        };
    },
    format: (w) => `${w.gewonnen} von ${w.gespielt}`,
    hinweis: (w) => `als Re gewonnen${w.arm > 0 ? ` · selbst arm ${w.arm}-mal, ${w.armGewonnen} gewonnen` : ""}`,
};
//# sourceMappingURL=armut.js.map
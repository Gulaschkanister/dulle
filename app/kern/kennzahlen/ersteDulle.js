import { hatDulle, SOLOARTEN } from "../spiel/stich.js";
import { kartenArt, spieleVon } from "./spiele.js";
/**
 * Ist die Herz-10 in diesem Spiel eine Dulle (also Trumpf)? Normalspiel, Hochzeit, Armut, Stille Hochzeit (Karo-Solo) und die
 * DDV-Farbsoli ja; Damen-, Buben-, Fleischlos-, Königssolo, Köhler und reine Farbsoli nein (`hatDulle`, Spec 037). Unbekannte Soloart:
 * nicht zählen.
 */
export function mitDulle(s) {
    const { spielart, soloart } = s.daten;
    if (spielart === "normal" || spielart === "hochzeit")
        return true;
    if (soloart === "stilleHochzeit" || spielart === "stillesSolo")
        return true;
    if (!soloart || !SOLOARTEN.includes(soloart))
        return false;
    return hatDulle({ trumpf: soloart });
}
/** Spec 044: In welchem Stich spielt der Spieler seine erste Dulle? Mittel über live gespielte Spiele mit Dulle, in denen er eine spielte. */
export const ersteDulle = {
    id: "erste-dulle",
    titel: "Erste Dulle gespielt",
    braucht: ["stiche", "spielart", "soloart"],
    nurMitDaten: true,
    berechne(spiele, id) {
        const live = spieleVon(spiele, id).filter((s) => s.stiche && mitDulle(s));
        if (live.length === 0)
            return null;
        const stiche = [];
        for (const s of live) {
            const i = s.stiche.findIndex((st) => st.karten.some((k) => k.wer === id && kartenArt(k.karte) === "herz-10"));
            if (i >= 0)
                stiche.push(i + 1);
        }
        if (stiche.length === 0)
            return null;
        return { wert: { mittel: stiche.reduce((a, b) => a + b, 0) / stiche.length, spiele: stiche.length }, basis: live.length };
    },
    format: (w) => `Stich ${w.mittel.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`,
    hinweis: (w) => `im Mittel · ${w.spiele} ${w.spiele === 1 ? "Spiel" : "Spiele"} mit eigener Dulle`,
};
//# sourceMappingURL=ersteDulle.js.map
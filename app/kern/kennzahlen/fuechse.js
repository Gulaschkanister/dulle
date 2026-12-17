import { istSolo, kartenArt, parteiVon, spieleVon } from "./spiele.js";
/**
 * Spec 044: Füchse (Karo-Ass) aus live gespielten Stichen, nur in Spielen mit Parteien (kein Solo), wie die Sonderpunkte der
 * Spielengine: gefangen = Fuchs eines Gegners im eigenen Stich, verloren = eigener Fuchs im Stich eines Gegners.
 */
export const fuechse = {
    id: "fuechse",
    titel: "Füchse gefangen / verloren",
    braucht: ["stiche", "re"],
    nurMitDaten: true,
    berechne(spiele, id) {
        const live = spieleVon(spiele, id).filter((s) => s.stiche && !istSolo(s) && parteiVon(s, id));
        if (live.length === 0)
            return null;
        let gefangen = 0;
        let verloren = 0;
        for (const s of live) {
            for (const st of s.stiche) {
                for (const k of st.karten) {
                    if (kartenArt(k.karte) !== "karo-A" || parteiVon(s, k.wer) === parteiVon(s, st.gewinner))
                        continue;
                    if (st.gewinner === id)
                        gefangen++;
                    if (k.wer === id)
                        verloren++;
                }
            }
        }
        return { wert: { gefangen, verloren }, basis: live.length };
    },
    format: (w) => `${w.gefangen} / ${w.verloren}`,
};
//# sourceMappingURL=fuechse.js.map
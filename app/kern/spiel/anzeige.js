// Texte zur Spielart am Tisch (Spec 023, 024 C). Ohne DOM, damit sie sich ohne Browser prüfen lassen.
import { farbName } from "../kartensatz.js";
import { istSoloSpiel } from "../wertung.js";
export const SOLONAME = { damen: "Damen", buben: "Buben", fleischlos: "Fleischlos", kreuz: "Kreuz", pik: "Pik", herz: "Herz", karo: "Karo" };
/** Mehrzahl eines Wertnamens aus dem Kartensatz: „Dame“ → „Damen“, „Bube“ → „Buben“, „Ober“ bleibt „Ober“. */
function mehrzahl(name) {
    return name.endsWith("e") ? `${name}n` : name;
}
/** Name der Soloart mit den Namen des Kartensatzes, z. B. „Damen“, „Ober“, „Eichel“, „Fleischlos“. */
export function soloartName(art, satz) {
    if (!satz)
        return SOLONAME[art];
    if (art === "damen")
        return mehrzahl(satz.werte.D.name);
    if (art === "buben")
        return mehrzahl(satz.werte.B.name);
    if (art === "fleischlos")
        return SOLONAME.fleischlos;
    return farbName(art, satz);
}
/** Spec 023 C: die Trumpfregel als kurzer Satz. */
export function trumpfText(art, satz) {
    if (art === "hochzeit")
        return "Trumpf wie im Normalspiel";
    if (art === "fleischlos")
        return "Kein Trumpf";
    if (art === "damen" || art === "buben")
        return `Trumpf: nur ${soloartName(art, satz)}`;
    // Farbsolo (2.3.5): Die Herz 10 bleibt höchster Trumpf; beim Herz-Solo gehört sie ohnehin zur Trumpffarbe.
    const herz10 = art === "herz" ? "" : `${satz ? farbName("herz", satz) : "Herz"} ${satz?.werte["10"].kurz ?? "10"}, `;
    return `Trumpf: ${herz10}${soloartName("damen", satz)}, ${soloartName("buben", satz)} und ${soloartName(art, satz)}`;
}
/** Wer spielt gerade ein Solo, und welches? Hochzeit ohne Partner zählt als Solo (Spec 024 C). Sonst null. */
export function soloImSpiel(s) {
    if (s.phase !== "spiel" && s.phase !== "ende")
        return null;
    if (s.spieltyp === "solo" && s.solo)
        return { solist: s.solo.solist, art: s.solo.soloart };
    if (s.spieltyp === "hochzeit" && s.hochzeit?.allein)
        return { solist: s.hochzeit.hochzeiter, art: "hochzeit" };
    return null;
}
/** Kurzer Name des Solos: „Damen-Solo“, „Eichel-Solo“, „Hochzeit-Solo“. */
export function soloTitel(art, satz) {
    if (art === "hochzeit")
        return "Hochzeit-Solo";
    if (art === "stilleHochzeit")
        return "Solo (stille Hochzeit)";
    return `${soloartName(art, satz)}-Solo`;
}
/**
 * Kurzer Text für die Kopfzeile am Tisch. Bewusst kurz (Handy quer): „Damen-Solo (Ben)“, „Hochzeit (Ben)“,
 * „Hochzeit-Solo (Ben)“ für die Hochzeit ohne Partner (zählt als Solo, Spec 024 C).
 */
export function spielartText(s, name, satz) {
    switch (s.spieltyp) {
        case "hochzeit": return s.hochzeit.allein ? `Hochzeit-Solo (${name(s.hochzeit.hochzeiter)})` : `Hochzeit (${name(s.hochzeit.hochzeiter)})`;
        case "stilleHochzeit": return "Stille Hochzeit";
        case "solo": return `${soloTitel(s.solo.soloart, satz)} (${name(s.solo.solist)})`;
        case "armut": return `Armut (${name(s.armut.armer)}${s.armut.partner ? ` + ${name(s.armut.partner)}` : ""})`;
        default: return s.phase === "vorbehalt" || s.phase === "vorbehaltArt" ? "Vorbehalte" : "Normalspiel";
    }
}
/** Spec 024 A: Bei einer Hochzeit vor der Klärung gibt es keine Ansagen; das sagt die Statuszeile. */
export function ansageWartetAufKlaerung(s) {
    return s.phase === "spiel" && s.spieltyp === "hochzeit" && !!s.hochzeit && s.hochzeit.partner === null && !s.hochzeit.allein;
}
/** Spec 023 A: die Ansage, sobald das Solo feststeht. */
export function soloAnsage(solo, ich, name, satz) {
    const titel = solo.art === "hochzeit"
        ? (solo.solist === ich ? "Du spielst allein (Hochzeit-Solo)" : `${name(solo.solist)} spielt allein (Hochzeit-Solo)`)
        : (solo.solist === ich ? `Du spielst ein ${soloTitel(solo.art, satz)}` : `${name(solo.solist)} spielt ein ${soloTitel(solo.art, satz)}`);
    return { titel, trumpf: trumpfText(solo.art, satz) };
}
/** Spec 023 B: Parteischild statt Re/Kontra. */
export function soloParteiText(solo, ich, name) {
    return solo.solist === ich ? "Du spielst Solo" : `Gegen ${name(solo.solist)} (Solo)`;
}
/** Spec 023 D: Überschrift am Spielende, wenn ein Solo gespielt wurde; sonst null. Neutral formuliert („das Solo“). */
export function soloEndeTitel(d, meineId, nameVon, satz) {
    if (!istSoloSpiel(d) || !d.re?.[0])
        return null;
    const solist = d.re[0];
    const gewonnen = d.gewinner.includes(solist);
    const art = d.spielart === "hochzeit" ? "hochzeit" : d.soloart === "stilleHochzeit" ? "stilleHochzeit" : d.soloart;
    const titel = art ? soloTitel(art, satz) : "Solo";
    return solist === meineId
        ? `Du ${gewonnen ? "gewinnst" : "verlierst"} das ${titel}`
        : `${nameVon(solist)} ${gewonnen ? "gewinnt" : "verliert"} das ${titel}`;
}
//# sourceMappingURL=anzeige.js.map
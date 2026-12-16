// Texte zur Spielart am Tisch (Spec 023, 024 C). Ohne DOM, damit sie sich ohne Browser prüfen lassen.
import { farbName } from "../kartensatz.js";
import { istSoloSpiel } from "../wertung.js";
import { REINE_FARBSOLI, trumpfReihenfolge } from "./stich.js";
export const SOLONAME = {
    damen: "Damen", buben: "Buben", fleischlos: "Fleischlos", kreuz: "Kreuz", pik: "Pik", herz: "Herz", karo: "Karo",
    kreuzRein: "Reines Kreuz", pikRein: "Reines Pik", herzRein: "Reines Herz", karoRein: "Reines Karo", koenige: "Könige", koehler: "Köhler",
};
/** Spec 037: Spaßsoli (nur mit Schalter im Profil). */
export function istSpassSolo(art) {
    return Object.hasOwn(REINE_FARBSOLI, art) || art === "koenige" || art === "koehler";
}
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
    if (art === "fleischlos" || art === "koehler")
        return SOLONAME[art];
    if (art === "koenige")
        return satz.werte.K.name === "König" ? "Könige" : mehrzahl(satz.werte.K.name);
    const rein = Object.hasOwn(REINE_FARBSOLI, art) ? REINE_FARBSOLI[art] : undefined;
    if (rein)
        return `Reines ${farbName(rein, satz)}`;
    return farbName(art, satz);
}
/** Spec 023 C, 037: die Trumpfregel als kurzer Satz. */
export function trumpfText(art, satz) {
    if (art === "hochzeit" || art === "karo")
        return "Trumpf wie im Normalspiel.";
    if (art === "fleischlos")
        return "Kein Trumpf.";
    if (art === "damen" || art === "buben")
        return `Nur ${soloartName(art, satz)} sind Trumpf.`;
    if (art === "koenige")
        return `Nur ${soloartName("koenige", satz)} sind Trumpf.`;
    if (art === "koehler")
        return `${soloartName("koenige", satz)}, ${soloartName("damen", satz)} und ${soloartName("buben", satz)} sind Trumpf.`;
    const rein = Object.hasOwn(REINE_FARBSOLI, art) ? REINE_FARBSOLI[art] : undefined;
    if (rein)
        return `Nur ${satz ? farbName(rein, satz) : SOLONAME[rein]} ist Trumpf.`;
    // DDV-Farbsolo (2.3.5): Trumpf wie im Normalspiel, die gewählte Farbe ersetzt Karo.
    return `Trumpf wie im Normalspiel – nur ${soloartName(art, satz)} statt ${satz ? farbName("karo", satz) : "Karo"}.`;
}
/** Spec 037: ganz kurz, was Trumpf ist – zweite Zeile der Solo-Knöpfe, wenn Spaßsoli zur Wahl stehen („Kreuz“ vs. „Reines Kreuz“). */
export function trumpfKurz(art, satz) {
    if (art === "fleischlos")
        return "kein Trumpf";
    if (art === "damen" || art === "buben" || art === "koenige")
        return `nur ${soloartName(art, satz)}`;
    if (art === "koehler")
        return `${soloartName("koenige", satz)} bis ${soloartName("buben", satz)}`;
    if (art === "karo")
        return "wie Normalspiel";
    const rein = Object.hasOwn(REINE_FARBSOLI, art) ? REINE_FARBSOLI[art] : undefined;
    if (rein)
        return `nur ${satz ? farbName(rein, satz) : SOLONAME[rein]}`;
    return `statt ${satz ? farbName("karo", satz) : "Karo"}`;
}
/**
 * Spec 037: Trumpfreihe von hoch nach niedrig, in beschriftete Gruppen geteilt (z. B. „Dulle“, „Damen“, „Buben“, „Kreuz statt Karo“).
 * Die Reihenfolge kommt aus der Trumpfordnung der Engine. Karten ohne Kopie-Kennung („herz-10“).
 */
export function trumpfReihe(art, mitNeunen, satz, schweinchen = false) {
    const trumpf = art === "hochzeit" ? "normal" : art;
    // Gemeldetes Schweinchen (Spec 014): Die Karo-Asse stehen über der Dulle – nur im Normalspiel und Karo-Solo, wie in der Engine.
    const mitSchwein = schweinchen && (trumpf === "normal" || trumpf === "karo");
    const ddvFarbe = trumpf === "kreuz" || trumpf === "pik" || trumpf === "herz";
    const titel = (id) => {
        const [farbe, wert] = id.split("-");
        if (mitSchwein && id === "karo-A")
            return "Schweinchen";
        if (id === "herz-10" && !Object.hasOwn(REINE_FARBSOLI, trumpf))
            return "Dulle";
        if (Object.hasOwn(REINE_FARBSOLI, trumpf))
            return satz ? farbName(farbe, satz) : SOLONAME[farbe];
        if (wert === "D")
            return soloartName("damen", satz);
        if (wert === "B")
            return soloartName("buben", satz);
        if (wert === "K" && (trumpf === "koenige" || trumpf === "koehler"))
            return soloartName("koenige", satz);
        const name = satz ? farbName(farbe, satz) : SOLONAME[farbe];
        return ddvFarbe ? `${name} statt ${satz ? farbName("karo", satz) : "Karo"}` : name;
    };
    const gruppen = [];
    for (const id of trumpfReihenfolge({ trumpf, schweinchen: mitSchwein })) {
        if (!mitNeunen && id.endsWith("-9"))
            continue;
        const t = titel(id);
        const letzte = gruppen.at(-1);
        if (letzte?.titel === t)
            letzte.karten.push(id);
        else
            gruppen.push({ titel: t, karten: [id] });
    }
    return gruppen;
}
/** Spec 037: Hinweis zur zweiten Dulle unter der Reihe, wenn es eine Dulle gibt und das Profil sie stechen lässt. */
export function dulleHinweis(reihe, zweite) {
    if (zweite === "nie" || !reihe.some((g) => g.titel === "Dulle"))
        return null;
    return zweite === "immer" ? "Die zweite Dulle sticht die erste." : "Die zweite Dulle sticht die erste, nur nicht im letzten Stich.";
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
/** Spec 037: Solo mit Artikel im Satz – „ein Damen-Solo“, „ein reines Herz-Solo“, „einen Köhler“; bestimmt „das …“/„den Köhler“. */
export function soloMitArtikel(art, bestimmt, satz) {
    if (art === "koehler")
        return bestimmt ? "den Köhler" : "einen Köhler";
    const titel = soloTitel(art, satz);
    if (art !== "hochzeit" && art !== "stilleHochzeit" && Object.hasOwn(REINE_FARBSOLI, art)) {
        const rest = titel.replace(/^Reines /, "");
        return bestimmt ? `das reine ${rest}` : `ein reines ${rest}`;
    }
    return `${bestimmt ? "das" : "ein"} ${titel}`;
}
/** Kurzer Name des Solos: „Damen-Solo“, „Eichel-Solo“, „Hochzeit-Solo“. */
export function soloTitel(art, satz) {
    if (art === "hochzeit")
        return "Hochzeit-Solo";
    if (art === "stilleHochzeit")
        return "Solo (stille Hochzeit)";
    if (art === "koenige")
        return "Königssolo";
    if (art === "koehler")
        return "Köhler";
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
        // Spec 037: reine Farbsoli kurz wie im Vorbehalt („Reines Herz (Ben)“), sonst wird die Kopfzeile quer zu lang.
        case "solo": return `${Object.hasOwn(REINE_FARBSOLI, s.solo.soloart) ? soloartName(s.solo.soloart, satz) : soloTitel(s.solo.soloart, satz)} (${name(s.solo.solist)})`;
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
        : (solo.solist === ich ? `Du spielst ${soloMitArtikel(solo.art, false, satz)}` : `${name(solo.solist)} spielt ${soloMitArtikel(solo.art, false, satz)}`);
    return { titel, trumpf: trumpfText(solo.art, satz) };
}
const ALLE = [1, 2, 3, 4];
/** „Ben“, „Ben und Mara“, „Ben, Mara und Anna“. */
function aufzaehlung(namen) {
    return namen.length <= 1 ? namen.join("") : `${namen.slice(0, -1).join(", ")} und ${namen.at(-1)}`;
}
/** Spec 023 B, 036 B: Parteischild im Solo. Solist: „Du spielst Solo · allein gegen drei“, sonst „Du, Ben, Mara gegen Anna“. */
export function soloParteiText(solo, ich, name) {
    if (solo.solist === ich)
        return "Du spielst Solo · allein gegen drei";
    const mit = ALLE.filter((p) => p !== ich && p !== solo.solist).map(name);
    return `Du, ${mit.join(", ")} gegen ${name(solo.solist)}`;
}
/**
 * Spec 036 (Nachtrag 2026-12-09): Partei eines Platzes aus meiner Sicht – öffentlich bekannt oder sicher abgeleitet, sonst null.
 * Sicher heißt: auch eine mögliche stille Hochzeit ändert nichts. Im Normalspiel gibt es höchstens zwei Re: Sind zwei Re bekannt
 * (ich mitgezählt), sind die anderen Kontra. Sind drei Kontra bekannt (zwei, wenn ich Re bin – dann gibt es keine stille
 * Hochzeit), ist der Rest Re. Der Hochzeiter einer stillen Hochzeit
 * weiß, dass alle anderen Kontra sind.
 */
export function parteiVon(s, p) {
    if (s.phase === "vorbehalt" || s.phase === "vorbehaltArt")
        return null;
    if (p === s.ich)
        return s.eigenePartei;
    const bekannt = s.bekanntePartei[p];
    if (bekannt)
        return bekannt;
    if (!s.eigenePartei)
        return null;
    if (s.spieltyp === "stilleHochzeit")
        return "kontra";
    if (s.spieltyp !== "normal")
        return null;
    const alle = ALLE.map((q) => (q === s.ich ? s.eigenePartei : s.bekanntePartei[q]) ?? null);
    if (alle.filter((x) => x === "re").length === 2)
        return "kontra";
    // Bin ich Re (eine Kreuz-Dame), gibt es keine stille Hochzeit: Dann reichen auch zwei bekannte Kontra.
    if (alle.filter((x) => x === "kontra").length === (s.eigenePartei === "re" ? 2 : 3))
        return "re";
    return null;
}
export function seiteVon(s, p) {
    if (p === s.ich)
        return null;
    const meine = parteiVon(s, s.ich);
    const seine = parteiVon(s, p);
    if (!meine || !seine)
        return null;
    return meine === seine ? "mit" : "gegen";
}
/** Spec 036: Wer bekanntermaßen mit mir spielt, in Platzreihenfolge. */
export function mitspielerVon(s) {
    return ALLE.filter((p) => seiteVon(s, p) === "mit");
}
/** Spec 036 B: Parteischild ohne Solo: „Du spielst Re“, sobald der Partner bekannt ist „Du spielst Re · mit Ben“. */
export function parteiText(s, name) {
    if (!s.eigenePartei || s.phase === "vorbehalt" || s.phase === "vorbehaltArt")
        return null;
    const mit = mitspielerVon(s);
    return `Du spielst ${s.eigenePartei === "re" ? "Re" : "Kontra"}${mit.length ? ` · mit ${aufzaehlung(mit.map(name))}` : ""}`;
}
/** Spec 023 D: Überschrift am Spielende, wenn ein Solo gespielt wurde; sonst null. Neutral formuliert („das Solo“). */
export function soloEndeTitel(d, meineId, nameVon, satz) {
    if (!istSoloSpiel(d) || !d.re?.[0])
        return null;
    const solist = d.re[0];
    const gewonnen = d.gewinner.includes(solist);
    const art = d.spielart === "hochzeit" ? "hochzeit" : d.soloart === "stilleHochzeit" ? "stilleHochzeit" : d.soloart;
    const titel = art ? soloMitArtikel(art, true, satz) : "das Solo";
    return solist === meineId
        ? `Du ${gewonnen ? "gewinnst" : "verlierst"} ${titel}`
        : `${nameVon(solist)} ${gewonnen ? "gewinnt" : "verliert"} ${titel}`;
}
/**
 * Spec 029: Zahl und Augen der eigenen Stiche, nur aus der eigenen Sicht. `augen` ist null, wenn das Regelprofil das Zählen
 * nicht erlaubt (DDV-TSR 5.3.8: Nachzählen der Augen beendet im Turnier das Spiel).
 */
export function eigeneStiche(s, augenZeigen) {
    const meine = s.stiche.filter((st) => st.gewinner === s.ich);
    return { stiche: meine.length, augen: augenZeigen ? meine.reduce((n, st) => n + st.augen, 0) : null };
}
//# sourceMappingURL=anzeige.js.map
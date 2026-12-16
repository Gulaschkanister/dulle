// Regelprofile (Spec 002): mitgelieferte Vorlagen und die Beschreibung aller Schalter.
// Inhalte nach .claude/skills/doppelkopf-regeln/varianten.md
export const SCHALTER = [
    { schluessel: "mitNeunen", name: "Mit Neunen", gruppe: "Karten und Trumpf", art: "jaNein", wirktImSchreiber: false },
    { schluessel: "zweiteDulle", name: "Zweite Dulle schlägt die erste", gruppe: "Karten und Trumpf", art: "wahl", wirktImSchreiber: false,
        optionen: [{ wert: "nie", text: "nie" }, { wert: "immer", text: "immer" }, { wert: "ausserLetzterStich", text: "außer im letzten Stich" }] },
    { schluessel: "schweinchen", name: "Schweinchen", gruppe: "Karten und Trumpf", art: "jaNein", wirktImSchreiber: false },
    // Spec 043: Untervarianten (varianten.md Z. 26; Hochzeit-Solo als Tischregel nach Wunsch des Nutzers 2026-12-10).
    { schluessel: "schweinchenMeldung", name: "Schweinchen zeigen", gruppe: "Karten und Trumpf", art: "wahl", wirktImSchreiber: false, nurWenn: "schweinchen",
        optionen: [{ wert: "still", text: "mit dem ersten Fuchs" }, { wert: "offen", text: "vor dem ersten Stich" }] },
    { schluessel: "schweinchenHochzeitSolo", name: "Schweinchen bei Hochzeit ohne Partner", gruppe: "Karten und Trumpf", art: "wahl", wirktImSchreiber: false, nurWenn: "schweinchen",
        optionen: [{ wert: "mit", text: "gilt weiter" }, { wert: "ohne", text: "ab dem 4. Stich nicht mehr" }] },
    { schluessel: "hochzeitKlaerung", name: "Hochzeit: Partner wird", gruppe: "Vorbehalte", art: "wahl", wirktImSchreiber: false,
        optionen: [{ wert: "fremder", text: "erster Fremder" }, { wert: "fehl", text: "erster Fehl" }, { wert: "trumpf", text: "erster Trumpf" }, { wert: "waehlt", text: "Hochzeiter sagt an" }] },
    { schluessel: "armut", name: "Armut erlaubt", gruppe: "Vorbehalte", art: "jaNein", wirktImSchreiber: true },
    { schluessel: "armutGrenze", name: "Armut bis … Trumpf", gruppe: "Vorbehalte", art: "wahl", wirktImSchreiber: false, nurWenn: "armut",
        optionen: [{ wert: 2, text: "2" }, { wert: 3, text: "3" }] },
    { schluessel: "armutFuechseZaehlen", name: "Armut: Füchse zählen als Trumpf", gruppe: "Vorbehalte", art: "jaNein", wirktImSchreiber: false, nurWenn: "armut" },
    // Spec 024 D (Simon 2026-11-21): Armut ist keine DDV-Regel; beide Fälle sind Tischregeln.
    { schluessel: "armutMitHochzeit", name: "Armut trotz beider Kreuz-Damen", gruppe: "Vorbehalte", art: "jaNein", wirktImSchreiber: false, nurWenn: "armut" },
    { schluessel: "armutOhneTrumpf", name: "Armut: wer gar keinen Trumpf hat", gruppe: "Vorbehalte", art: "wahl", wirktImSchreiber: false, nurWenn: "armut",
        optionen: [{ wert: "neuGeben", text: "neu mischen" }, { wert: "armut", text: "Armut ohne Tausch" }] },
    { schluessel: "soli", name: "Soli", gruppe: "Vorbehalte", art: "menge", wirktImSchreiber: false,
        optionen: [{ wert: "damen", text: "Damen" }, { wert: "buben", text: "Buben" }, { wert: "fleischlos", text: "Fleischlos" }, { wert: "kreuz", text: "Kreuz" }, { wert: "pik", text: "Pik" }, { wert: "herz", text: "Herz" }, { wert: "karo", text: "Karo" }] },
    // Spec 037: Spaßsoli, Standard aus (Quellen in varianten.md).
    { schluessel: "soloRein", name: "Reines Farbsolo", gruppe: "Vorbehalte", art: "jaNein", wirktImSchreiber: true,
        spass: "Nur die gewählte Farbe ist Trumpf, vom Ass abwärts. Dulle, Damen und Buben sind dabei normale Farbkarten." },
    { schluessel: "soloKoenige", name: "Königssolo", gruppe: "Vorbehalte", art: "jaNein", wirktImSchreiber: true,
        spass: "Nur Könige sind Trumpf, Kreuz vor Pik, Herz, Karo. Bei 5 Königen wird dann nicht neu gemischt: Wer sie hat, kann Königssolo spielen." },
    { schluessel: "soloKoehler", name: "Köhler", gruppe: "Vorbehalte", art: "jaNein", wirktImSchreiber: true,
        spass: "Könige, Damen und Buben sind Trumpf, der Kreuz-König ist der höchste." },
    { schluessel: "soloAufspiel", name: "Im Solo spielt aus", gruppe: "Vorbehalte", art: "wahl", wirktImSchreiber: false,
        optionen: [{ wert: "vorhand", text: "die Vorhand" }, { wert: "solist", text: "der Solist" }] },
    { schluessel: "schmeissenKoenige", name: "Neu mischen ab … Königen", gruppe: "Vorbehalte", art: "wahl", wirktImSchreiber: false,
        optionen: [{ wert: null, text: "nie" }, { wert: 5, text: "5" }, { wert: 6, text: "6" }] },
    { schluessel: "pflichtsolo", name: "Pflichtsolo", gruppe: "Vorbehalte", art: "jaNein", wirktImSchreiber: false },
    { schluessel: "ansagenErlaubt", name: "Ansagen erlaubt", gruppe: "Ansagen", art: "jaNein", wirktImSchreiber: true },
    // Spec 029: Tischregel, ob der Tisch die Augen der eigenen Stiche zeigt (DDV-TSR 5.3.8: im Turnier verboten).
    { schluessel: "augenEigeneStiche", name: "Augen der eigenen Stiche zeigen", gruppe: "Stiche", art: "jaNein", wirktImSchreiber: false },
    { schluessel: "sonderpunkte", name: "Sonderpunkte", gruppe: "Wertung", art: "menge", wirktImSchreiber: true,
        optionen: [{ wert: "fuchs", text: "Fuchs" }, { wert: "doppelkopf", text: "Doppelkopf" }, { wert: "karlchen", text: "Karlchen" }, { wert: "gegenDieAlten", text: "Gegen die Alten" }] },
    { schluessel: "bock", name: "Bockrunden (von Hand)", gruppe: "Wertung", art: "jaNein", wirktImSchreiber: true },
    { schluessel: "hochzeitPraemie", name: "Hochzeitsprämie für den Hochzeiter", gruppe: "Wertung", art: "wahl", wirktImSchreiber: true,
        optionen: [{ wert: null, text: "keine" }, { wert: 3, text: "3" }, { wert: 5, text: "5" }, { wert: 10, text: "10" }] },
    { schluessel: "soloFaktor", name: "Solo zählt", gruppe: "Wertung", art: "wahl", wirktImSchreiber: true,
        optionen: [{ wert: 3, text: "3-fach" }, { wert: 2, text: "2-fach" }, { wert: 1, text: "einfach" }] },
    { schluessel: "punktwert", name: "Punktwert", gruppe: "Abrechnung", art: "wahl", wirktImSchreiber: true,
        optionen: [{ wert: null, text: "ohne Geld" }, { wert: 1, text: "1 ct" }, { wert: 2, text: "2 ct" }, { wert: 5, text: "5 ct" }, { wert: 10, text: "10 ct" }] },
];
const ALLE_SONDERPUNKTE = ["fuchs", "doppelkopf", "karlchen", "gegenDieAlten"];
export const DDV_TURNIER = {
    id: "ddv-turnier", name: "DDV-Turnier", version: 1,
    schalter: {
        mitNeunen: true, zweiteDulle: "nie", schweinchen: false, schweinchenMeldung: "still", schweinchenHochzeitSolo: "mit", hochzeitKlaerung: "fremder", armut: false, armutGrenze: 3, armutFuechseZaehlen: false, armutMitHochzeit: false, armutOhneTrumpf: "neuGeben",
        soli: ["damen", "buben", "fleischlos", "kreuz", "pik", "herz", "karo"], soloRein: false, soloKoenige: false, soloKoehler: false, soloAufspiel: "vorhand", schmeissenKoenige: null, pflichtsolo: true,
        ansagenErlaubt: true, augenEigeneStiche: false, sonderpunkte: ALLE_SONDERPUNKTE, bock: false, hochzeitPraemie: null, soloFaktor: 3, punktwert: null,
    },
};
export const UNSERE_RUNDE = {
    // Spec 018: angezeigt als „Hausregeln“ (die Kennung bleibt; „Unsere Runde“ stieß mit Rundennamen zusammen).
    id: "unsere-runde", name: "Hausregeln", version: 6,
    schalter: { ...DDV_TURNIER.schalter, mitNeunen: false, zweiteDulle: "ausserLetzterStich", hochzeitKlaerung: "waehlt", armut: true, armutGrenze: 2, armutFuechseZaehlen: true, soloAufspiel: "solist", schmeissenKoenige: 5, pflichtsolo: false, hochzeitPraemie: 5, augenEigeneStiche: true },
};
export const KNEIPE_KLASSISCH = {
    id: "kneipe-klassisch", name: "Kneipe klassisch", version: 1,
    schalter: { ...DDV_TURNIER.schalter, zweiteDulle: "ausserLetzterStich", armut: true, schmeissenKoenige: 5, pflichtsolo: false, bock: true },
};
export const SCHARFES_BLATT = {
    id: "scharfes-blatt", name: "Scharfes Blatt", version: 1,
    schalter: { ...KNEIPE_KLASSISCH.schalter, mitNeunen: false, schweinchen: true },
};
export const EINSTEIGER = {
    id: "einsteiger", name: "Einsteiger", version: 1,
    schalter: { ...DDV_TURNIER.schalter, pflichtsolo: false, ansagenErlaubt: false },
};
export const VORLAGEN = [UNSERE_RUNDE, DDV_TURNIER, KNEIPE_KLASSISCH, SCHARFES_BLATT, EINSTEIGER];
export function istVorlage(profil) {
    return VORLAGEN.some((v) => v.id === profil.id);
}
export function soloFaktor(profil) {
    const wert = profil.schalter["soloFaktor"];
    return typeof wert === "number" && wert > 0 ? wert : 3;
}
export function bockErlaubt(profil) {
    return profil.schalter["bock"] === true;
}
export function armutErlaubt(profil) {
    const armut = profil.schalter["armut"];
    // Spec-001-Profile speicherten Armut als Objekt { erlaubt, hoechstensTrumpf }.
    return armut === true || (typeof armut === "object" && armut !== null && armut.erlaubt === true);
}
export function ansagenErlaubt(profil) {
    return profil.schalter["ansagenErlaubt"] !== false;
}
export function sonderpunkteErlaubt(profil) {
    const liste = profil.schalter["sonderpunkte"];
    return Array.isArray(liste) ? liste : ALLE_SONDERPUNKTE;
}
/** Prämie für den Hochzeiter (Spec 007), sonst null. */
export function hochzeitPraemie(profil) {
    const wert = profil.schalter["hochzeitPraemie"];
    return typeof wert === "number" && wert > 0 ? wert : null;
}
/** Wie der Partner einer Hochzeit bestimmt wird. null = der Hochzeiter sagt es an (Spec 008). */
export function hochzeitKlaerung(profil) {
    const wert = profil.schalter["hochzeitKlaerung"];
    if (wert === "waehlt")
        return null;
    return wert === "fehl" || wert === "trumpf" ? wert : "fremder";
}
export function zweiteDulle(profil) {
    const wert = profil.schalter["zweiteDulle"];
    return wert === "immer" || wert === "ausserLetzterStich" ? wert : "nie";
}
export function mitNeunen(profil) {
    return profil.schalter["mitNeunen"] !== false;
}
/** Ab wie vielen Königen automatisch neu gemischt wird, sonst null. Spec 037: Mit Königssolo wird nie neu gemischt. */
export function neuMischenAbKoenigen(profil) {
    if (profil.schalter["soloKoenige"] === true)
        return null;
    const wert = profil.schalter["schmeissenKoenige"];
    return typeof wert === "number" && wert > 0 ? wert : null;
}
const ALLE_SOLI = ["damen", "buben", "fleischlos", "kreuz", "pik", "herz", "karo"];
/** Erlaubte Soloarten (Spec 014). Ohne Schalter: alle. Spec 037: dazu die eingeschalteten Spaßsoli. */
export function soliErlaubt(profil) {
    const liste = profil.schalter["soli"];
    const grund = Array.isArray(liste) ? ALLE_SOLI.filter((x) => liste.includes(x)) : [...ALLE_SOLI];
    const s = profil.schalter;
    return [...grund,
        ...(s["soloRein"] === true ? ["kreuzRein", "pikRein", "herzRein", "karoRein"] : []),
        ...(s["soloKoenige"] === true ? ["koenige"] : []),
        ...(s["soloKoehler"] === true ? ["koehler"] : [])];
}
export function soloAufspiel(profil) {
    return profil.schalter["soloAufspiel"] === "solist" ? "solist" : "vorhand";
}
/** Spec 024 D: Darf jemand mit beiden Kreuz-Damen Armut ansagen? Ohne Schalter: nein. */
export function armutMitHochzeit(profil) {
    return profil.schalter["armutMitHochzeit"] === true;
}
/** Spec 024 D: Gar kein Trumpf – neu geben (Standard) oder Armut mit 0 Karten. */
export function armutOhneTrumpf(profil) {
    return profil.schalter["armutOhneTrumpf"] === "armut" ? "armut" : "neuGeben";
}
/** Armut: höchstens so viele Trumpf, und ob die Füchse mitzählen (Spec 014). */
export function armutRegel(profil) {
    const g = profil.schalter["armutGrenze"];
    return { grenze: typeof g === "number" ? g : 3, fuechse: profil.schalter["armutFuechseZaehlen"] === true };
}
export function schweinchenAn(profil) {
    return profil.schalter["schweinchen"] === true;
}
/** Spec 043: Wird das Schweinchen gleich allen gezeigt (offen)? Ohne Schalter: still. */
export function schweinchenOffenGemeldet(profil) {
    return profil.schalter["schweinchenMeldung"] === "offen";
}
/** Spec 043: Gilt das Schweinchen weiter, wenn die Hochzeit ohne Partner bleibt? Ohne Schalter: ja. */
export function schweinchenImHochzeitSolo(profil) {
    return profil.schalter["schweinchenHochzeitSolo"] !== "ohne";
}
/** Spec 029: Augen der eigenen Stiche am Tisch zeigen? Ohne Schalter oder mit unbekanntem Wert: nein (wie im Turnier). */
export function augenEigeneStiche(profil) {
    return profil.schalter["augenEigeneStiche"] === true;
}
export function punktwertCent(profil) {
    const wert = profil.schalter["punktwert"];
    return typeof wert === "number" && wert > 0 ? wert : null;
}
function gleich(a, b) {
    if (Array.isArray(a) && Array.isArray(b))
        return a.length === b.length && a.every((x) => b.includes(x));
    return a === b || (a == null && b == null);
}
export function schalterText(s, wert) {
    if (s.art === "jaNein")
        return wert === true ? "ja" : "nein";
    if (s.art === "menge") {
        const liste = Array.isArray(wert) ? wert : [];
        return liste.length === 0 ? "keine" : (s.optionen ?? []).filter((o) => liste.includes(o.wert)).map((o) => o.text).join(", ");
    }
    return (s.optionen ?? []).find((o) => gleich(o.wert, wert))?.text ?? String(wert ?? "–");
}
/** Abweichungen von DDV als kurze Texte, z. B. „ohne Neunen“, „Zweite Dulle schlägt die erste: immer“. */
export function abweichungenVonDdv(profil) {
    return SCHALTER.filter((s) => !gleich(normal(s.schluessel, profil.schalter[s.schluessel]), DDV_TURNIER.schalter[s.schluessel]))
        // Spec 037: Bei Königssolo wirkt „Neu mischen ab … Königen“ nicht – keine Abweichung nennen, die nicht gilt.
        .filter((s) => !(s.schluessel === "schmeissenKoenige" && profil.schalter.soloKoenige === true))
        .map((s) => (s.art === "jaNein" ? `${s.name}: ${schalterText(s, profil.schalter[s.schluessel])}` : `${s.name}: ${schalterText(s, profil.schalter[s.schluessel])}`));
}
/** Gleicht ältere Schalterformen an (Spec 001: Armut als Objekt; Spec 024/029: fehlende neue Schlüssel = Standard). */
function normal(schluessel, wert) {
    if (schluessel === "armut" && typeof wert === "object" && wert !== null)
        return wert.erlaubt === true;
    if (wert === undefined && schluessel in NEUE_STANDARDS)
        return NEUE_STANDARDS[schluessel];
    return wert;
}
/** Spec 024: Schalter, die nach dem Speichern älterer Profile dazukamen, mit ihren Standardwerten. */
const NEUE_STANDARDS = { armutMitHochzeit: false, armutOhneTrumpf: "neuGeben", augenEigeneStiche: false, soloRein: false, soloKoenige: false, soloKoehler: false,
    schweinchenMeldung: "still", schweinchenHochzeitSolo: "mit" };
/** Spec 024: Schalter eines (womöglich alten) Profils, ergänzt um fehlende neue Schlüssel – für Anzeige und Regel-Editor. */
export function vollstaendig(profil) {
    const schalter = { ...profil.schalter };
    for (const [k, v] of Object.entries(NEUE_STANDARDS))
        if (!(k in schalter))
            schalter[k] = v;
    if (typeof schalter["armut"] === "object" && schalter["armut"] !== null)
        schalter["armut"] = schalter["armut"].erlaubt === true;
    return { ...profil, schalter };
}
// ---------- Spec 038: Regeln für heute ----------
const zahlWort = (n) => ({ 1: "einfach", 2: "zweifach", 3: "dreifach" }[n] ?? `${n}-fach`);
const liste = (s, wert) => {
    const w = Array.isArray(wert) ? wert : [];
    return (s.optionen ?? []).filter((o) => w.includes(o.wert)).map((o) => o.text).join(", ");
};
/**
 * Ein Schalter mit seinem Wert als kurzer Satz in Alltagssprache (kleingeschrieben, ohne Punkt), z. B. „ohne Neunen
 * (40 Karten)“. Jeder Schalter und jeder Wert hat einen Satz (AK5).
 */
export function regelSatz(schluessel, roh, profil) {
    const wert = normal(schluessel, roh);
    const s = SCHALTER.find((x) => x.schluessel === schluessel);
    const ja = wert === true;
    switch (schluessel) {
        case "mitNeunen": return wert === false ? "ohne Neunen (40 Karten)" : "mit Neunen (48 Karten)";
        case "zweiteDulle": return wert === "immer" ? "die zweite Dulle sticht die erste"
            : wert === "ausserLetzterStich" ? "die zweite Dulle sticht die erste, außer im letzten Stich" : "die erste Dulle sticht die zweite";
        case "schweinchen": {
            // Spec 043: Gilt es bei Hochzeit ohne Partner weiter (Standard), ist nur das angesagte Solo ausgenommen.
            const hochzeitSolo = normal("schweinchenHochzeitSolo", profil?.schalter["schweinchenHochzeitSolo"]) !== "ohne";
            return ja ? `mit Schweinchen (beide Karo-Asse sind höchster Trumpf, ${hochzeitSolo ? "nicht in angesagten Soli" : "nicht im Solo"})` : "ohne Schweinchen";
        }
        case "schweinchenMeldung": return wert === "offen" ? "das Schweinchen wird vor dem ersten Stich allen gezeigt"
            : "das Schweinchen bleibt geheim, bis sein Besitzer den ersten Fuchs spielt";
        case "schweinchenHochzeitSolo": return wert === "ohne" ? "findet die Hochzeit keinen Partner, gilt das Schweinchen ab dem 4. Stich nicht mehr"
            : "findet die Hochzeit keinen Partner, gilt das Schweinchen weiter";
        case "hochzeitKlaerung": return wert === "waehlt" ? "Hochzeit: Der Hochzeiter sagt an, welcher Stich den Partner bestimmt"
            : wert === "fehl" ? "Hochzeit: Partner wird, wer den ersten Fehl-Stich macht"
                : wert === "trumpf" ? "Hochzeit: Partner wird, wer den ersten Trumpf-Stich macht" : "Hochzeit: Partner wird, wer den ersten fremden Stich macht";
        case "armut": return ja ? "Armut erlaubt" : "keine Armut";
        case "armutGrenze": return `Armut bis ${typeof wert === "number" ? wert : 3} Trumpf`;
        case "armutFuechseZaehlen": return ja ? "bei Armut zählen Füchse als Trumpf" : "bei Armut zählen Füchse nicht als Trumpf";
        case "armutMitHochzeit": return ja ? "Armut auch mit beiden Kreuz-Damen" : "keine Armut mit beiden Kreuz-Damen";
        case "armutOhneTrumpf": return wert === "armut" ? "wer gar keinen Trumpf hat, spielt Armut ohne Tausch" : "wer gar keinen Trumpf hat, lässt neu mischen";
        case "soli": {
            const n = Array.isArray(wert) ? wert.length : ALLE_SOLI.length;
            return n >= ALLE_SOLI.length ? "alle üblichen Soli erlaubt" : n === 0 ? "keine Soli" : `Soli nur: ${liste(s, wert)}`;
        }
        case "soloRein": return ja ? "reines Farbsolo erlaubt (nur die Farbe ist Trumpf)" : "kein reines Farbsolo";
        case "soloKoenige": return ja ? "Königssolo erlaubt (nur Könige sind Trumpf; kein Neumischen wegen Königen)" : "kein Königssolo";
        case "soloKoehler": return ja ? "Köhler erlaubt (Könige, Damen und Buben sind Trumpf)" : "kein Köhler";
        case "soloAufspiel": return wert === "solist" ? "im Solo spielt der Solist aus" : "im Solo spielt die Vorhand aus";
        case "schmeissenKoenige": return typeof wert === "number" ? `ab ${wert} Königen wird neu gemischt` : "bei vielen Königen wird nicht neu gemischt";
        case "pflichtsolo": return ja ? "jeder muss pro Spielrunde ein Pflichtsolo spielen" : "ohne Pflichtsolo";
        case "ansagenErlaubt": return wert === false ? "keine Ansagen (kein Re, kein Kontra)" : "Ansagen erlaubt (Re, Kontra, keine 90 …)";
        case "augenEigeneStiche": return ja ? "die Augen der eigenen Stiche werden angezeigt" : "die Augen der eigenen Stiche bleiben verdeckt";
        case "sonderpunkte": {
            const n = Array.isArray(wert) ? wert.length : ALLE_SONDERPUNKTE.length;
            return n >= ALLE_SONDERPUNKTE.length ? "alle Sonderpunkte (Fuchs, Doppelkopf, Karlchen, Gegen die Alten)" : n === 0 ? "keine Sonderpunkte" : `Sonderpunkte nur: ${liste(s, wert)}`;
        }
        case "bock": return ja ? "Bockrunden (von Hand)" : "keine Bockrunden";
        case "hochzeitPraemie": return typeof wert === "number" && wert > 0 ? `${wert} Punkte Prämie für den Hochzeiter` : "keine Hochzeitsprämie";
        case "soloFaktor": return `ein Solo zählt ${zahlWort(typeof wert === "number" && wert > 0 ? wert : 3)}`;
        case "punktwert": return typeof wert === "number" && wert > 0 ? `${wert} ct pro Punkt` : "ohne Geld";
        default: return s ? `${s.name}: ${schalterText(s, wert)}` : schluessel;
    }
}
/** Wirkt der Schalter in diesem Profil? (Armut-Schalter nur bei Armut, „Neu mischen ab Königen“ nicht bei Königssolo.) */
function wirkt(s, profil) {
    if (s.nurWenn && normal(s.nurWenn, profil.schalter[s.nurWenn]) !== true)
        return false;
    return !(s.schluessel === "schmeissenKoenige" && profil.schalter["soloKoenige"] === true);
}
/**
 * Spec 038: Die Zeilen der Karte „Regeln für heute“: jede Abweichung von DDV als Satz. Mit `vorher` (dem Profil, dem der
 * Gast schon zugestimmt hatte) sind geänderte Zeilen `neu`; auch eine Regel, die wieder wie DDV ist, steht dann da.
 */
export function regelZeilen(profil, vorher) {
    return SCHALTER.flatMap((s) => {
        const wert = normal(s.schluessel, profil.schalter[s.schluessel]);
        const an = wirkt(s, profil);
        // Spec 043: Unterschalter des Schweinchens nur mit vom Standard abweichendem Wert (der Standard steckt im Schweinchen-Satz:
        // „nicht in angesagten Soli“ – also auch im Hochzeit-Solo). Sonst passt die Wartestube des Gastes nicht mehr ohne Scrollen.
        const abweichend = an && !gleich(wert, DDV_TURNIER.schalter[s.schluessel]);
        const warAn = vorher ? wirkt(s, vorher) : false;
        // Spec 043: Ein Unterschalter des Schweinchens, der nur mit dem Schweinchen an- oder ausgeht, zählt dabei als Standard –
        // neu ist er nur, wenn sich sein wirksamer Wert ändert (der Schweinchen-Satz selbst steht dann schon als „neu“ da).
        const wirksam = (p, aktiv) => aktiv ? normal(s.schluessel, p.schalter[s.schluessel]) : DDV_TURNIER.schalter[s.schluessel];
        const geaendert = !!vorher && (s.nurWenn === "schweinchen"
            ? !gleich(wirksam(profil, an), wirksam(vorher, warAn))
            : an !== warAn || (an && !gleich(wert, normal(s.schluessel, vorher.schalter[s.schluessel]))));
        if (!abweichend && !(geaendert && an))
            return [];
        return [{ schluessel: s.schluessel, text: regelSatz(s.schluessel, wert, profil), neu: geaendert, abweichend }];
    });
}
/** Schalter, die nach Spec 038 (Kennung) dazukamen, mit ihrem Standard. */
const KENNUNG_NUR_ABWEICHEND = { schweinchenMeldung: "still", schweinchenHochzeitSolo: "mit" };
/** Spec 038: Kennung eines Profils (Name und alle Schalter). Gleiche Regeln, gleiche Kennung; kein Geheimnis. */
export function profilKennung(profil) {
    const v = vollstaendig(profil);
    // Spec 043: Später dazugekommene Schalter zählen nur, wenn sie vom Standard abweichen – sonst änderte sich die Kennung
    // jedes bestehenden Profils, und jeder Gast müsste dieselben Regeln noch einmal mit „Passt“ bestätigen.
    for (const [k, standard] of Object.entries(KENNUNG_NUR_ABWEICHEND))
        if (gleich(v.schalter[k], standard))
            delete v.schalter[k];
    const sortiert = (x) => Array.isArray(x) ? [...x].map(sortiert).sort()
        : typeof x === "object" && x !== null ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortiert(x[k])])) : x;
    const text = JSON.stringify(sortiert({ id: v.id, name: v.name, schalter: v.schalter }));
    let a = 0x811c9dc5, b = 0x01000193;
    for (let i = 0; i < text.length; i++) {
        a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
        b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) >>> 0;
    }
    return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
//# sourceMappingURL=profile.js.map
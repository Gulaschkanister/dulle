// Wizard als Schreiber (Spec 026): Wertung nach der Grundregel, Partie aus Ereignissen, Kennzahlen.
// Quelle der Regeln: Wikipedia „Wizard (Spiel)“, Abschnitte „Spielverlauf“, „Bewertung und Buchführung“, „Spiel-Ende“.
// Reiner Kern ohne DOM.
/** 60 Karten im Spiel. */
export const WIZARD_KARTEN = 60;
export const WIZARD_MIN_SPIELER = 3;
export const WIZARD_MAX_SPIELER = 6;
/** Rundenzahl einer Partie: 60 ÷ Spieler (3 → 20, 4 → 15, 5 → 12, 6 → 10). */
export function wizardRunden(spielerZahl) {
    return Math.floor(WIZARD_KARTEN / spielerZahl);
}
/** Punkte eines Spielers: richtig 20 + 10 je Stich, sonst −10 je Stich Abweichung. */
export function wizardPunkte(ansage, stiche) {
    return ansage === stiche ? 20 + 10 * stiche : -10 * Math.abs(ansage - stiche);
}
/**
 * Wertung einer Runde nach der Grundregel. Reine Funktion; Hausregeln kommen später als Schalter dazu.
 * Spieler ohne Ansage oder ohne Stichzahl bekommen keinen Eintrag.
 */
export function wertungWizard(ansagen, stiche) {
    const punkte = {};
    for (const [id, ansage] of Object.entries(ansagen)) {
        const s = stiche[id];
        if (s !== undefined)
            punkte[id] = wizardPunkte(ansage, s);
    }
    return punkte;
}
/** Wer gibt in Runde `nr`? Der Geber wechselt reihum in Sitzreihenfolge. */
export function wizardGeber(spieler, ersterGeber, nr) {
    return spieler[(ersterGeber + nr - 1) % spieler.length];
}
/**
 * Prüft die Eingabe einer Runde (Spec 026 C). Liefert Hinweise für die Oberfläche, leer heißt gültig.
 * `nurAnsagen`: im ersten Schritt gibt es noch keine Stiche.
 */
export function pruefeWizardRunde(spieler, karten, ansagen, stiche) {
    const fehler = [];
    const zahl = (w) => typeof w === "number" && Number.isInteger(w) && w >= 0 && w <= karten;
    if (spieler.some((id) => !zahl(ansagen[id])))
        fehler.push(`Jede Ansage liegt zwischen 0 und ${karten}.`);
    if (Object.keys(ansagen).some((id) => !spieler.includes(id)))
        fehler.push("Eine Ansage gehört zu keinem Spieler der Partie.");
    if (stiche) {
        if (spieler.some((id) => !zahl(stiche[id])))
            fehler.push(`Jede Stichzahl liegt zwischen 0 und ${karten}.`);
        else if (Object.keys(stiche).some((id) => !spieler.includes(id)))
            fehler.push("Eine Stichzahl gehört zu keinem Spieler der Partie.");
        else {
            const summe = spieler.reduce((s, id) => s + stiche[id], 0);
            if (summe < karten)
                fehler.push(karten - summe === 1 ? "Es fehlt 1 Stich." : `Es fehlen ${karten - summe} Stiche.`);
            if (summe > karten)
                fehler.push(`${summe - karten} ${summe - karten === 1 ? "Stich" : "Stiche"} zu viel: Spiel ${karten} hat ${karten} ${karten === 1 ? "Stich" : "Stiche"}.`);
        }
    }
    return fehler;
}
/** Nur die Spieler der Partie: Fremde Schlüssel aus eingelesenen Ereignissen zählen nicht. */
function nurPartie(spieler, werte) {
    const ergebnis = {};
    for (const id of spieler)
        if (Object.hasOwn(werte, id))
            ergebnis[id] = werte[id];
    return ergebnis;
}
/** Baut eine Partie aus ihren (nach seq sortierten, ausgewerteten) Ereignissen. Ohne Beginn: undefined. */
export function projiziereWizardPartie(id, sortiert, aufloesen = (x) => x) {
    let partie;
    let abgeschlossen = false;
    const runden = new Map();
    for (const e of sortiert) {
        if (e.typ === "wizardPartieBegonnen") {
            if (partie)
                continue;
            const d = e.daten;
            partie = {
                id, datum: d.datum, spieler: d.spieler, ersterGeber: d.ersterGeber, rundenZahl: wizardRunden(d.spieler.length),
                runden: [], summen: {}, naechsteNr: 1, beendet: false, vorzeitig: false, verworfen: false,
                schreibendesGeraet: e.geraet, hoechsteSeq: 0, widerspruechlich: false,
            };
            continue;
        }
        if (!partie)
            continue;
        if (e.typ === "wizardAngesagt") {
            const d = e.daten;
            if (!runden.has(d.nr))
                partie.angesagt = { nr: d.nr, ansagen: nurPartie(partie.spieler, d.ansagen) };
        }
        else if (e.typ === "wizardRunde" || e.typ === "wizardRundeKorrigiert") {
            const d = e.daten;
            if (d.nr < 1 || d.nr > partie.rundenZahl)
                continue;
            const vorher = runden.get(d.nr);
            if (e.typ === "wizardRundeKorrigiert" && !vorher)
                continue;
            const ansagen = nurPartie(partie.spieler, d.ansagen);
            const stiche = nurPartie(partie.spieler, d.stiche);
            runden.set(d.nr, {
                nr: d.nr, karten: d.nr, geber: wizardGeber(partie.spieler, partie.ersterGeber, d.nr), ansagen, stiche,
                punkte: wertungWizard(ansagen, stiche), korrigiert: e.typ === "wizardRundeKorrigiert" || (vorher?.korrigiert ?? false),
            });
            if (partie.angesagt?.nr === d.nr)
                delete partie.angesagt;
        }
        else if (e.typ === "sitzungUebernommen") {
            partie.schreibendesGeraet = e.geraet;
        }
        else if (e.typ === "sitzungAbgeschlossen") {
            abgeschlossen = true;
        }
        else if (e.typ === "sitzungWiederaufgenommen") {
            abgeschlossen = false;
        }
        else if (e.typ === "sitzungVerworfen") {
            partie.verworfen = e.daten.verworfen;
        }
    }
    if (!partie)
        return undefined;
    const seqs = sortiert.map((e) => e.seq ?? 0);
    partie.hoechsteSeq = seqs.reduce((a, b) => Math.max(a, b), 0);
    partie.widerspruechlich = new Set(seqs).size !== seqs.length;
    partie.runden = [...runden.values()].sort((a, b) => a.nr - b.nr);
    // Lücken sind nach einem Abgleich möglich; das nächste Spiel ist das erste fehlende.
    let naechste = 1;
    while (runden.has(naechste))
        naechste++;
    partie.naechsteNr = naechste;
    const alle = naechste > partie.rundenZahl;
    partie.beendet = alle || abgeschlossen;
    partie.vorzeitig = !alle && abgeschlossen;
    if (partie.beendet)
        delete partie.angesagt;
    for (const r of partie.runden) {
        for (const [sid, p] of Object.entries(r.punkte)) {
            const ziel = aufloesen(sid);
            partie.summen[ziel] = (partie.summen[ziel] ?? 0) + p;
        }
    }
    for (const sid of partie.spieler) {
        const ziel = aufloesen(sid);
        partie.summen[ziel] ??= 0;
    }
    return partie;
}
/** Rangfolge nach Summe; Gleichstand teilt sich den Rang. */
export function wizardRangfolge(partie) {
    const liste = Object.entries(partie.summen).map(([spielerId, punkte]) => ({ spielerId, punkte })).sort((a, b) => b.punkte - a.punkte);
    return liste.map((x) => ({ ...x, rang: 1 + liste.filter((y) => y.punkte > x.punkte).length }));
}
/** Zählt die Partie für Siege, Durchschnitt und Höchstwert? Nur ganz gespielte, nicht verworfene. */
export function wizardGewertet(p) {
    return p.beendet && !p.vorzeitig && !p.verworfen;
}
export function wizardKennzahlen(partien, spielerId, aufloesen = (x) => x) {
    const k = { spielerId, partien: 0, siege: 0, schnitt: null, hoechste: null, runden: 0, getroffen: 0, trefferquote: null, siegeJeSpielerzahl: {} };
    const summen = [];
    for (const p of partien) {
        if (p.verworfen)
            continue;
        const eigene = p.spieler.filter((s) => aufloesen(s) === spielerId);
        if (eigene.length === 0)
            continue;
        for (const r of p.runden) {
            for (const s of eigene) {
                if (r.ansagen[s] === undefined || r.stiche[s] === undefined)
                    continue;
                k.runden++;
                if (r.ansagen[s] === r.stiche[s])
                    k.getroffen++;
            }
        }
        if (!wizardGewertet(p))
            continue;
        k.partien++;
        const summe = p.summen[spielerId] ?? 0;
        summen.push(summe);
        const sieg = wizardRangfolge(p).some((x) => x.spielerId === spielerId && x.rang === 1);
        if (sieg)
            k.siege++;
        const je = (k.siegeJeSpielerzahl[p.spieler.length] ??= { partien: 0, siege: 0 });
        je.partien++;
        if (sieg)
            je.siege++;
    }
    if (summen.length > 0) {
        k.schnitt = summen.reduce((a, b) => a + b, 0) / summen.length;
        k.hoechste = summen.reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY);
    }
    if (k.runden > 0)
        k.trefferquote = k.getroffen / k.runden;
    return k;
}
//# sourceMappingURL=wizard.js.map
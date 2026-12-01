// Bezugsprüfung (Spec 000, Stufe 2): gegen die Projektion. Gilt nur beim Erzeugen auf dem eigenen
// Gerät, nicht beim Import – dort dürfen Bezüge später nachkommen.
import { platzSchluessel } from "./typen.js";
import { pruefeWizardRunde, wizardGeber } from "./wizard.js";
export function pruefeBezug(typ, daten, k) {
    const d = daten;
    if (typ === "rundeAngelegt")
        return [];
    const runde = k.runde;
    if (!runde)
        return ["Die Runde gibt es auf diesem Gerät nicht."];
    const spielerDa = (id) => typeof id === "string" && runde.spieler[id] !== undefined;
    switch (typ) {
        case "rundeUmbenannt":
        case "spielerAngelegt":
        case "profilGespeichert":
            return [];
        case "spielerUmbenannt":
        case "spielerAusgeblendet":
            return spielerDa(d["spielerId"]) ? [] : ["Diesen Spieler gibt es in der Runde nicht."];
        case "profileZusammengefuehrt": {
            const von = d["von"];
            const nach = d["nach"];
            if (!spielerDa(von) || !spielerDa(nach))
                return ["Beide Profile müssen zur Runde gehören."];
            // Zyklus: Führt der Weg von „nach“ über aktive Zusammenführungen zurück zu „von“?
            const kante = new Map();
            for (const z of k.zusammenfuehrungen?.values() ?? [])
                if (!z.aufgehoben)
                    kante.set(z.von, z.nach);
            if (kante.has(von))
                return [`${runde.spieler[von]?.name ?? von} ist bereits mit einem anderen Profil zusammengeführt.`];
            const besucht = new Set();
            for (let x = nach; x !== undefined && !besucht.has(x); x = kante.get(x)) {
                if (x === von)
                    return ["Das würde einen Kreis ergeben: Die Profile sind schon in umgekehrter Richtung zusammengeführt."];
                besucht.add(x);
            }
            return [];
        }
        case "zusammenfuehrungAufgehoben": {
            const z = k.zusammenfuehrungen?.get(d["zusammenfuehrung"]);
            if (!z)
                return ["Diese Zusammenführung gibt es nicht."];
            return z.aufgehoben ? ["Diese Zusammenführung ist schon aufgehoben."] : [];
        }
        case "sitzungBegonnen":
            return [...menschenDa(d["plaetze"], spielerDa), ...(runde.spiel === "wizard" ? ["In dieser Runde wird Wizard gespielt."] : [])];
        case "wizardPartieBegonnen":
            return [
                ...(d["spieler"].every(spielerDa) ? [] : ["Ein Spieler der Partie gehört nicht zur Runde."]),
                ...(runde.spiel === "wizard" ? [] : ["In dieser Runde wird Doppelkopf gespielt."]),
            ];
        case "wizardAngesagt":
        case "wizardRunde":
        case "wizardRundeKorrigiert":
            return wizardBezug(typ, d, k.wizard);
        default:
            break;
    }
    // Spec 026: Eine Wizard-Partie wird wie ein Abend weitergeschrieben, vorzeitig beendet, wieder aufgenommen oder verworfen.
    if (k.wizard) {
        const p = k.wizard;
        if (typ === "sitzungUebernommen" || typ === "sitzungVerworfen")
            return [];
        if (typ === "sitzungAbgeschlossen") {
            if (p.beendet)
                return ["Die Partie ist schon zu Ende."];
            return p.runden.length === 0 ? ["Noch kein Spiel eingetragen. Verwirf die Partie stattdessen."] : [];
        }
        if (typ === "sitzungWiederaufgenommen")
            return p.vorzeitig ? [] : ["Nur eine vorzeitig beendete Partie lässt sich wieder aufnehmen."];
    }
    // Alles Weitere gehört zu einer Sitzung.
    const sitzung = k.sitzung;
    if (!sitzung)
        return ["Diesen Abend gibt es auf diesem Gerät nicht."];
    const offen = () => (sitzung.abgeschlossen ? ["Der Abend ist abgeschlossen. Nimm ihn erst wieder auf, um etwas einzutragen."] : []);
    const nr = d["nr"];
    const spielDa = sitzung.spiele.some((s) => s.nr === nr);
    switch (typ) {
        case "plaetzeGeaendert": {
            const plaetze = d["plaetze"];
            const ki = sitzung.modus === "schreiber" && plaetze.some((p) => p.art === "ki") ? ["Im Schreiber sitzen nur Menschen am Tisch."] : [];
            return [...offen(), ...menschenDa(plaetze, spielerDa), ...ki];
        }
        case "profilGeaendert":
            return offen();
        case "sitzungAbgeschlossen":
            return sitzung.abgeschlossen ? ["Der Abend ist schon abgeschlossen."] : [];
        case "sitzungWiederaufgenommen":
            return sitzung.abgeschlossen ? [] : ["Der Abend ist noch offen."];
        case "spielEingetragen": {
            const fehler = [...offen()];
            if (nr !== sitzung.naechsteNr)
                fehler.push(`Als Nächstes ist Spiel ${sitzung.naechsteNr} dran, nicht ${nr}.`);
            fehler.push(...punkteZumTisch(d["punkte"], sitzung.plaetze));
            return fehler;
        }
        case "spielKorrigiert":
            return spielDa ? punkteZumTisch(d["punkte"], sitzung.plaetze) : [`Spiel ${nr} gibt es nicht.`];
        case "spielVerworfen":
            return spielDa ? [] : [`Spiel ${nr} gibt es nicht.`];
        case "spielNeuGegeben":
            return [...offen(), ...(nr === sitzung.naechsteNr ? [] : [`Neu gegeben werden kann nur Spiel ${sitzung.naechsteNr}.`])];
        default:
            return [];
    }
}
function wizardBezug(typ, d, p) {
    if (!p)
        return ["Diese Partie gibt es auf diesem Gerät nicht."];
    if (p.verworfen)
        return ["Die Partie ist verworfen. Mach sie erst wieder gültig."];
    const nr = d["nr"];
    const da = p.runden.some((r) => r.nr === nr);
    const fehler = [];
    if (typ === "wizardRundeKorrigiert") {
        if (!da)
            fehler.push(`Spiel ${nr} gibt es noch nicht.`);
    }
    else if (p.beendet) {
        fehler.push("Die Partie ist schon zu Ende.");
    }
    else if (nr !== p.naechsteNr) {
        fehler.push(`Als Nächstes ist Spiel ${p.naechsteNr} dran, nicht ${nr}.`);
    }
    if (typ !== "wizardAngesagt" && d["geber"] !== wizardGeber(p.spieler, p.ersterGeber, nr))
        fehler.push("Der Geber passt nicht zur Sitzreihenfolge.");
    const stiche = typ === "wizardAngesagt" ? undefined : d["stiche"];
    fehler.push(...pruefeWizardRunde(p.spieler, nr, d["ansagen"], stiche));
    return fehler;
}
function menschenDa(plaetze, spielerDa) {
    return plaetze.every((p) => p.art === "ki" || spielerDa(p.spielerId)) ? [] : ["Am Tisch sitzt ein Spieler, den es in der Runde nicht gibt."];
}
function punkteZumTisch(punkte, plaetze) {
    const amTisch = plaetze.map(platzSchluessel).sort();
    const inPunkten = Object.keys(punkte).sort();
    return amTisch.join() === inPunkten.join() ? [] : ["Die Punkte passen nicht zu den Spielern, die gerade am Tisch sitzen."];
}
//# sourceMappingURL=bezug.js.map
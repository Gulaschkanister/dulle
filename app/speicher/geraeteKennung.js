// Spec 028: Geräte-ID je Runde. Ein Handy schreibt in jeder Runde unter einer eigenen, zufälligen Kennung, damit niemand
// am Tisch erkennt, dass zwei Runden vom selben Gerät stammen. Innerhalb einer Runde bleibt sie gleich (schreibendes Gerät,
// Übernahme). Die feste Kennung früherer Fassungen gilt weiter als „dieses Gerät“ (alte Ereignisse).
import { neueUlid } from "../kern/ulid.js";
export const GERAET_JE_RUNDE = "geraetJeRunde";
export class GeraeteKennung {
    fest;
    speicher;
    jeRunde = {};
    gemerkt = Promise.resolve();
    /** `fest`: die Kennung aus `geraetId()` (einmal je Installation), für Ereignisse vor Spec 028. */
    constructor(fest, speicher) {
        this.fest = fest;
        this.speicher = speicher;
    }
    async lade() {
        const gespeichert = await this.speicher.einstellung(GERAET_JE_RUNDE);
        if (gespeichert && typeof gespeichert === "object") {
            for (const [runde, id] of Object.entries(gespeichert))
                if (typeof id === "string" && id.startsWith("g-"))
                    this.jeRunde[runde] = id;
        }
    }
    /** Kennung dieses Geräts in der Runde; beim ersten Mal neu erzeugt und gemerkt. */
    fuer(rundeId) {
        const da = Object.hasOwn(this.jeRunde, rundeId) ? this.jeRunde[rundeId] : undefined;
        if (da)
            return da;
        const neu = `g-${neueUlid()}`;
        this.jeRunde = { ...this.jeRunde, [rundeId]: neu };
        const stand = this.jeRunde;
        // Ein früherer Fehler hält das Merken nicht auf: Jeder Versuch schreibt den ganzen Stand.
        this.gemerkt = this.gemerkt.catch(() => undefined).then(() => this.speicher.setzeEinstellung(GERAET_JE_RUNDE, stand));
        return neu;
    }
    /**
     * Wartet, bis neu erzeugte Kennungen gespeichert sind (vor dem Schreiben eines Ereignisses). Schlug das Merken fehl, wirft
     * es: Ein Ereignis mit einer Kennung, die nach dem Neustart unbekannt wäre, soll nicht gespeichert werden.
     */
    gespeichert() {
        // Schlug das letzte Merken fehl, wird es mit dem aktuellen Stand erneut versucht (sonst bliebe das Speichern hängen).
        this.gemerkt = this.gemerkt.catch(() => this.speicher.setzeEinstellung(GERAET_JE_RUNDE, this.jeRunde));
        return this.gemerkt;
    }
    /** Ist `geraet` dieses Gerät – in dieser Runde oder (alte Ereignisse) mit der festen Kennung? */
    istHier(geraet, rundeId) {
        return geraet === this.fest || (Object.hasOwn(this.jeRunde, rundeId) && this.jeRunde[rundeId] === geraet);
    }
}
/**
 * Spec 021 C mit Spec 028: Ist der gespeicherte Tisch dieses Geräts überholt? Ja, wenn für den Abend ein anderes Gerät mit
 * höherer Gastgeber-Nummer übernommen hat. „Anderes Gerät“ heißt: weder die Kennung der Runde noch die feste Kennung.
 */
export function tischUeberholt(ereignisse, sitzungId, nummer, istHier) {
    return ereignisse.some((e) => e.typ === "gastgeberGewechselt" && e.sitzung === sitzungId
        && (e.daten.nummer ?? 0) > nummer && !istHier(e.daten.nach ?? ""));
}
//# sourceMappingURL=geraeteKennung.js.map
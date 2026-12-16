// Spec 039: KI-Stärken. Locker, Normal und Stark sehen wie jeder Mensch nur die Sicht ihres Platzes. Der Seher kennt alle
// Karten und spielt nur beim Üben (keine anderen Menschen am Tisch); das prüft der Gastgeber, nicht diese Datei.
// Erlaubte Importe (Test `ki.test.ts`): Typ `Sicht`, Kartenhilfen, Profil-Schalter, Typen, die KI-Dateien.
import { IM_BETRIEB, kiZugGut } from "./gut.js";
/** Am Tisch mit anderen Menschen. */
export const STAERKEN_TISCH = ["locker", "normal", "stark"];
/** Allein beim Üben. */
export const STAERKEN_UEBEN = ["locker", "normal", "stark", "seher"];
export function istStaerke(x) {
    return x === "locker" || x === "normal" || x === "stark" || x === "seher";
}
/** Alte Ereignisse und Zustände ohne Feld spielen „Normal“. */
export function staerkeVon(x) {
    return istStaerke(x) ? x : "normal";
}
/**
 * Absichtliche Fehler: In diesem Anteil der Züge spielt die KI eine zufällige erlaubte Karte statt der besten. Locker etwa jeder
 * vierte, Normal etwa jeder zehnte Zug (Spec 039: mehr Rechnung allein machte die KI kaum messbar stärker, deshalb ist Stark
 * die beste Rechnung ohne Fehler und Normal liegt darunter).
 */
export const FEHLER = { locker: 0.25, normal: 0.1, stark: 0, seher: 0 };
/** Rechnung je Stärke (Budget in ms, im Zeittest geprüft: Locker/Normal ≤ 400 ms, Stark/Seher ≤ 2 s). */
export const EINSTELLUNG = {
    locker: { proben: 40, budgetMs: 150, ohneSolo: true, schwelle: { ansage: 0.95, absage: 0.99 } },
    normal: { ...IM_BETRIEB },
    stark: { proben: 4000, budgetMs: 1700, besserZuEnde: true, gewichten: 0.5, schwelle: { absage: 0.97 } },
    seher: { proben: 1, budgetMs: 1700 },
};
/** Der nächste Zug in dieser Stärke, oder null, wenn die KI gerade nichts zu tun hat. */
export function kiZugMitStaerke(s, profil, staerke, o) {
    const art = staerke === "seher" && !o.haende ? "stark" : staerke;
    const optionen = {
        ...EINSTELLUNG[art], ...o.einstellung, zufall: o.zufall,
        ...(o.jetzt ? { jetzt: o.jetzt } : {}),
        ...(art === "seher" && o.haende ? { haende: o.haende } : {}),
    };
    const zug = kiZugGut(s, profil, optionen);
    if (FEHLER[art] > 0 && zug?.typ === "karte" && s.erlaubteKarten.length > 1 && o.zufall() < FEHLER[art]) {
        return { typ: "karte", karte: s.erlaubteKarten[Math.floor(o.zufall() * s.erlaubteKarten.length)] };
    }
    return zug;
}
//# sourceMappingURL=staerke.js.map
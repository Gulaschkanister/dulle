// Runde: Spieler und vergangene Abende, Hauptaktion „Abend beginnen“ (Mockup „Schreiber · Runde“). Spec 016: danach die
// Wahl, ob live in der App oder mit echten Karten gespielt wird; beides ist derselbe Abend.
import { leseLokal, schreibeLokal } from "../app.js";
import { filzkopf, homeHinweis, kopf, meldung, spielerAnlegenBlatt, spielerBlatt, spielerName } from "../bausteine.js";
import { datumKurz, h, punkteText } from "../dom.js";
import { avatar } from "../profilbilder.js";
import { sicherungsBereich } from "../sicherung.js";
import { wizardRangfolge } from "../../kern/wizard.js";
let ausgeblendeteZeigen = false;
let verworfeneZeigen = false;
/** Spec 018: Nach „Runde anlegen“ öffnet die Runde einmal das Blatt „Wie spielt ihr?“. */
export const WIE_SPIELT_IHR = "dulle.wieSpieltIhr";
export function runde(app, teile) {
    const rundeId = teile[1] ?? "";
    const r = app.runde(rundeId);
    if (!r)
        return h("div", { class: "seite" }, kopf("Runde nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    if (leseLokal(WIE_SPIELT_IHR) === r.id) {
        schreibeLokal(WIE_SPIELT_IHR, null);
        queueMicrotask(() => app.zeigeBlatt(abendBeginnenBlatt(app, r.id)));
    }
    const spieler = Object.values(r.spieler).filter((s) => !s.zusammengefuehrtIn).sort((a, b) => a.name.localeCompare(b.name, "de"));
    const sichtbar = spieler.filter((s) => !s.ausgeblendet || ausgeblendeteZeigen);
    const anzahlAusgeblendet = spieler.filter((s) => s.ausgeblendet).length;
    const wizard = r.spiel === "wizard";
    const abende = Object.values(r.sitzungen).filter((s) => !s.verworfen).sort((a, b) => (a.id < b.id ? 1 : -1));
    const offen = app.offeneSitzung(r.id, true);
    const offenePartie = wizard ? app.offenePartie(r.id) : undefined;
    return h("div", { class: "seite" }, filzkopf(r.name, wizard ? "Runde · Wizard" : "Runde", { motiv: true, aktionen: [h("a", { class: "knopf", href: "#/", "data-fokus": "startseite" }, "Startseite"), h("a", { class: "knopf", href: `#/runde/${r.id}/statistik`, "data-fokus": "statistik" }, "Statistik")] }), homeHinweis(app), meldung(app), h("section", { class: "gruppe", "aria-labelledby": "spieler-titel" }, h("h2", { id: "spieler-titel" }, "Spieler"), h("div", { class: "chips" }, sichtbar.map((s) => h("button", {
        class: `chip${s.ausgeblendet ? " ausgeblendet" : ""}${avatar(s.id) ? " mit-avatar" : ""}`, "data-fokus": `spieler-${s.id}`, "aria-haspopup": "dialog",
        onclick: () => app.zeigeBlatt(spielerBlatt(app, r, s.id, true)),
    }, avatar(s.id, "klein"), s.name)), h("button", { class: "chip neu", "data-fokus": "spieler-anlegen", onclick: () => app.zeigeBlatt(spielerAnlegenBlatt(app, r)) }, "+ Spieler anlegen")), h("div", { class: "leise" }, spieler.length > 0 ? "Antippen zum Umbenennen, für Statistik oder Ausblenden" : `Lege die Spieler eurer Runde an, mindestens ${wizard ? "drei" : "vier"}.`, anzahlAusgeblendet > 0
        ? [" · ", h("button", { class: "knopf text leise", style: "min-height: 0", onclick: () => { ausgeblendeteZeigen = !ausgeblendeteZeigen; app.zeichne(); } }, ausgeblendeteZeigen ? "ausgeblendete verbergen" : `${anzahlAusgeblendet} ausgeblendet`)]
        : null)), wizard ? partienBereich(app, r) : h("section", { class: "gruppe", "aria-labelledby": "abende-titel" }, h("h2", { id: "abende-titel" }, "Abende"), abende.length === 0
        ? h("p", { class: "leise" }, "Noch keine Abende.")
        : h("div", { class: "liste" }, abende.map((s) => {
            const gueltig = s.spiele.filter((sp) => !sp.verworfen).length;
            const bester = Object.entries(s.summen).sort((a, b) => b[1] - a[1])[0];
            return h("a", { href: `#/abend/${s.id}` }, h("span", { style: "width: 92px; font-weight: 600" }, datumKurz(s.datum)), h("span", { class: "leise", style: "flex-grow: 1" }, `${gueltig} ${gueltig === 1 ? "Spiel" : "Spiele"}${s.abgeschlossen ? "" : " · läuft"}`), bester ? [h("span", { class: "leise" }, spielerName(r, bester[0])), h("span", { class: "zahl", style: "width: 40px; text-align: right; font-weight: 600" }, punkteText(bester[1], true))] : null);
        }))), sicherungsBereich(app, r), h("div", { class: "dehnen" }), wizard
        ? offenePartie
            ? h("a", { class: "knopf haupt", href: `#/partie/${offenePartie.partie.id}`, "data-fokus": "partie" }, "Partie fortsetzen")
            : h("a", { class: "knopf haupt", href: `#/runde/${r.id}/partie-beginnen`, "data-fokus": "partie" }, "Partie beginnen")
        : offen
            ? h("a", { class: "knopf haupt", href: `#/abend/${offen.sitzung.id}`, "data-fokus": "abend" }, "Abend fortsetzen")
            : h("button", { class: "knopf haupt", "data-fokus": "abend", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(abendBeginnenBlatt(app, r.id)) }, "Abend beginnen"));
}
/** Spec 026: Partien einer Wizard-Runde, die jüngste oben. */
function partienBereich(app, r) {
    const verworfen = Object.values(r.wizard).filter((p) => p.verworfen).length;
    const partien = Object.values(r.wizard).filter((p) => !p.verworfen || verworfeneZeigen).sort((a, b) => (a.id < b.id ? 1 : -1));
    return h("section", { class: "gruppe", "aria-labelledby": "partien-titel" }, h("h2", { id: "partien-titel" }, "Partien"), partien.length === 0
        ? h("p", { class: "leise" }, "Noch keine Partie.")
        : h("div", { class: "liste" }, partien.map((p) => {
            const rang = p.beendet && !p.verworfen ? wizardRangfolge(p) : [];
            const vorn = rang.filter((x) => x.rang === 1);
            const status = p.verworfen ? "verworfen" : p.beendet ? (p.vorzeitig ? "vorzeitig beendet" : "beendet") : `Spiel ${p.naechsteNr} von ${p.rundenZahl} · läuft`;
            return h("a", { href: `#/partie/${p.id}` }, h("span", { style: "width: 92px; font-weight: 600" }, datumKurz(p.datum)), h("span", { class: "leise", style: "flex-grow: 1" }, p.beendet || p.verworfen ? `${p.spieler.length} Spieler · ${status}` : status), vorn.length > 0 ? [
                // Bei Gleichstand vorn kein einzelner Name (sonst sieht es aus, als hätte einer gewonnen).
                h("span", { class: "leise" }, vorn.length === 1 ? spielerName(r, vorn[0].spielerId) : "gleichauf"),
                h("span", { class: "zahl", style: "width: 48px; text-align: right; font-weight: 600" }, punkteText(vorn[0].punkte, true)),
            ] : null);
        })), verworfen > 0 ? h("button", {
        class: "knopf text leise", style: "min-height: 0; align-self: flex-start", "data-fokus": "verworfene",
        onclick: () => { verworfeneZeigen = !verworfeneZeigen; app.zeichne(); },
    }, verworfeneZeigen ? "verworfene verbergen" : `${verworfen} verworfen`) : null);
}
/** Spec 016: zwei gleichrangige Wege in denselben Abend. Spec 026: Bei Wizard gibt es nur „Partie beginnen“. */
export function abendBeginnenBlatt(app, rundeId, andere) {
    if (app.runde(rundeId)?.spiel === "wizard") {
        return h("div", { class: "gruppe" }, h("h2", { id: "beginnen-titel" }, `Wizard mit „${app.runde(rundeId)?.name ?? ""}“`), h("p", { class: "leise", style: "margin: 0" }, "Mit echten Karten, einer trägt Ansagen und Stiche ein."), h("a", { class: "knopf haupt", href: `#/runde/${rundeId}/partie-beginnen`, "data-fokus": "weg-wizard", onclick: () => app.zeigeBlatt(null) }, "Partie beginnen"), andere ? h("button", { class: "knopf text", "data-fokus": "andere-runde", onclick: andere }, `Andere Runde als „${app.runde(rundeId)?.name ?? ""}“`) : null, h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
    }
    const weg = (href, fokus, titel, text) => h("a", { href, "data-fokus": fokus, onclick: () => app.zeigeBlatt(null) }, h("span", { class: "eintrag-text" }, h("span", { class: "eintrag-titel" }, titel), h("span", { class: "leise" }, text)));
    return h("div", { class: "gruppe" }, h("h2", { id: "beginnen-titel" }, "Wie spielt ihr?"), h("nav", { class: "liste", "aria-labelledby": "beginnen-titel" }, weg(`#/runde/${rundeId}/am-handy`, "weg-live", "Live spielen", "Karten in der App, jeder am eigenen Handy"), weg(`#/runde/${rundeId}/abend-beginnen`, "weg-echt", "Mit echten Karten", "Einer trägt die Spiele ein")), h("p", { class: "leise", style: "margin: 0" }, "Wechseln geht jederzeit im selben Abend."), 
    // Spec 017: Von der Startseite mit mehreren Runden: die zuletzt gespielte steht hier, eine andere ist einen Tipp entfernt.
    andere ? h("button", { class: "knopf text", "data-fokus": "andere-runde", onclick: andere }, `Andere Runde als „${app.runde(rundeId)?.name ?? ""}“`) : null, h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
//# sourceMappingURL=runde.js.map
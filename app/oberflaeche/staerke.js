// Spec 039: KI-Stärken wählen – beim Üben („Wie stark?“), am Tisch („Wie stark spielt die KI auf Platz N?“) und im Menü
// („Stärke ändern“, ab dem nächsten Spiel). Mockup: Artboards 5a und 5b.
import { STAERKEN_TISCH, STAERKEN_UEBEN } from "../kern/ki/staerke.js";
import { uebungJeStaerke } from "../kern/uebung.js";
import { leseLokal, schreibeLokal } from "./app.js";
import { h } from "./dom.js";
import { exportEinstellung } from "./export.js";
import { abweichungenText, merkeProfil, regelnWahlBlatt, zuletztGenutzt } from "./regeln.js";
import { letzteUebenStaerken, UEBEN, UEBEN_STAERKE, ueben } from "./tisch.js";
import { vollbildAn, vollbildSinnvoll } from "./vollbild.js";
export const STAERKE_NAME = { locker: "Locker", normal: "Solide", stark: "Stark", seher: "Seher" };
/** Ein Satz je Stärke (Mockup 5a). Ehrlich: Stark sieht nur die eigenen Karten, fehlerfrei ist nur der Seher. */
export const STAERKE_TEXT = {
    locker: "Macht Fehler, sagt selten an. Zum Lernen.",
    normal: "Zählt Karten, greift ab und zu daneben.",
    stark: "Spielt so gut es geht, rechnet länger. Sieht nur die eigenen Karten.",
    seher: "Kennt alle Karten – auch deine. Kaum zu schlagen. Nur beim Üben.",
};
/** „KI · Stark“ – so steht ein KI-Platz in Platzliste und am Tisch. */
export function kiText(staerke) {
    return `KI · ${STAERKE_NAME[staerke ?? "normal"]}`;
}
const UEBEN_PLAETZE = [2, 3, 4];
/** Stärke als großer Wahlknopf mit Satz darunter (Üben). */
function staerkeKnopf(st, gewaehlt, waehlen) {
    return h("button", {
        class: `wahl staerke-wahl${st === "seher" ? " seher" : ""}`, role: "radio", "aria-checked": String(gewaehlt), "data-staerke": st,
        onclick: waehlen,
    }, h("span", { class: "staerke-name" }, STAERKE_NAME[st]), h("span", { class: "leise" }, STAERKE_TEXT[st]));
}
/** Kleine Wahl in einer Reihe (je Platz, am Tisch, im Menü). */
function staerkeChips(staerken, aktuell, label, waehlen, fokus) {
    return h("div", { class: "chips staerke-chips", role: "radiogroup", "aria-label": label }, staerken.map((st) => h("button", {
        class: `wahl${st === "seher" ? " seher" : ""}`, role: "radio", "aria-checked": String(st === aktuell), "data-fokus": `${fokus}-${st}`, "data-staerke": st,
        onclick: () => waehlen(st),
    }, STAERKE_NAME[st])));
}
// ---------- Üben ----------
let uebenWahl = null;
/** Spec 039: „Gegen die KI üben“ – erst die Stärke wählen (zuletzt gewählte vorausgewählt), dann „Los geht's“. */
export function uebenBlatt(app) {
    const vorher = letzteUebenStaerken();
    uebenWahl = { staerken: { ...vorher }, einzeln: new Set(Object.values(vorher)).size > 1, profil: null };
    const inhalt = h("div", { class: "gruppe", "data-ueben-blatt": "" });
    const zeichne = () => {
        const w = uebenWahl;
        const runde = app.runde(leseLokal(UEBEN) ?? "");
        const profil = w.profil ?? zuletztGenutzt(runde);
        const alle = new Set(Object.values(w.staerken)).size === 1 ? w.staerken[2] : null;
        const bilanz = runde ? uebungJeStaerke(runde) : {};
        inhalt.replaceChildren(h("div", { class: "blatt-kopf" }, h("h2", { id: "ueben-titel" }, "Wie stark?"), h("button", { class: "knopf text", "data-fokus": "ueben-abbrechen", onclick: () => app.zeigeBlatt(null) }, "Abbrechen")), ...(w.einzeln
            ? UEBEN_PLAETZE.map((p) => h("div", { class: "gruppe staerke-platz" }, h("span", { class: "staerke-platz-name" }, `KI ${p}`), staerkeChips(STAERKEN_UEBEN, w.staerken[p], `Stärke der KI ${p}`, (st) => { w.staerken[p] = st; zeichne(); }, `staerke-${p}`)))
            : [h("div", { class: "staerke-liste", role: "radiogroup", "aria-labelledby": "ueben-titel" }, STAERKEN_UEBEN.map((st) => staerkeKnopf(st, alle === st, () => { w.staerken = { 2: st, 3: st, 4: st }; zeichne(); })))]), h("button", {
            class: "knopf text", "data-fokus": "staerke-einzeln", "aria-expanded": String(w.einzeln),
            onclick: () => { w.einzeln = !w.einzeln; if (!w.einzeln) {
                const st = alle ?? w.staerken[2];
                w.staerken = { 2: st, 3: st, 4: st };
            } zeichne(); },
        }, w.einzeln ? "Eine Stärke für alle" : "Stärke je Platz einzeln wählen"), 
        // Gleich unter der Wahl, damit „Los geht's“ ohne Scrollen erreichbar ist (Tipp-Budget 2).
        h("button", {
            class: "knopf haupt", "data-fokus": "los-gehts",
            onclick: async () => {
                if (vollbildSinnvoll(app.alsApp))
                    vollbildAn();
                if (runde && w.profil)
                    merkeProfil(runde.id, w.profil);
                app.zeigeBlatt(null);
                const f = await ueben(app, { ...w.staerken });
                if (f)
                    app.melde(f);
                else
                    app.geheZu("/tisch");
            },
        }, "Los geht's"), h("p", { class: "hinweis info", role: "note", style: "margin: 0" }, 
        // Erstnutzer 040: Die Homepage nur nennen, wenn eine eingetragen ist.
        `Übungsspiele zählen nicht zu deinen Runden${exportEinstellung() ? " und gehen nie an deine Homepage" : ""}. Was du geübt hast, siehst du nur hier.`), ...(bilanzTabelle(bilanz) ? [bilanzTabelle(bilanz)] : []), h("div", { class: "zeile" }, h("span", { class: "leise", style: "flex-grow: 1" }, `Regeln: ${profil.name}`), runde ? h("button", {
            class: "knopf text", "data-fokus": "ueben-regeln",
            onclick: () => app.zeigeBlatt(regelnWahlBlatt(app, runde, profil, "Regeln beim Üben", (p) => { w.profil = p; app.zeigeBlatt(inhalt); zeichne(); })),
        }, "Ändern") : null), h("p", { class: "leise", style: "margin: 0" }, abweichungenText(profil)));
    };
    zeichne();
    return inhalt;
}
const GRUPPEN = ["locker", "normal", "stark", "seher", "gemischt"];
/** Spec 039: kleine Übersicht je Stärke – Spiele, gewonnen, Punkte. Nur, wenn schon geübt wurde. */
function bilanzTabelle(b) {
    const zeilen = GRUPPEN.filter((g) => b[g]);
    if (zeilen.length === 0)
        return null;
    const vz = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
    return h("table", { class: "uebung-bilanz", "data-uebung-bilanz": "" }, h("caption", {}, "Bisher geübt"), h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Gegen"), h("th", { scope: "col" }, "Spiele"), h("th", { scope: "col" }, "Gewonnen"), h("th", { scope: "col" }, "Punkte"))), h("tbody", {}, zeilen.map((g) => {
        const x = b[g];
        return h("tr", { "data-gruppe": g }, h("th", { scope: "row" }, g === "gemischt" ? "Gemischt" : STAERKE_NAME[g]), h("td", {}, String(x.spiele)), h("td", {}, String(x.gewonnen)), h("td", {}, vz(x.punkte)));
    })));
}
// ---------- Am Tisch: KI-Platz besetzen ----------
/** Spec 039: „Mit KI besetzen“ fragt die Stärke (Mockup 5b). Den Seher gibt es hier nie. */
export function kiPlatzBlatt(app, g, platz) {
    let wahl = "normal";
    const inhalt = h("div", { class: "gruppe", "data-ki-platz-blatt": "" });
    const zeichne = () => inhalt.replaceChildren(h("div", { class: "blatt-kopf" }, h("h2", { id: "ki-staerke-titel" }, `Wie stark spielt die KI auf Platz ${platz}?`), h("button", { class: "knopf text", "data-fokus": "ki-abbrechen", onclick: () => app.zeigeBlatt(null) }, "Abbrechen")), staerkeChips(STAERKEN_TISCH, wahl, `Stärke der KI auf Platz ${platz}`, (st) => { wahl = st; zeichne(); }, "ki-staerke"), h("p", { class: "leise", style: "margin: 0" }, "Jede KI sieht nur ihre eigenen Karten."), h("p", { class: "leise", style: "margin: 0" }, "Springt die KI für jemanden ein, der weg ist, spielt sie „Solide“."), h("button", {
        class: "knopf haupt", "data-fokus": "ki-fertig",
        onclick: () => { const f = g.setzeKi(platz, wahl); app.zeigeBlatt(null); if (f)
            app.melde(f); app.zeichne(); },
    }, "Fertig"));
    zeichne();
    return inhalt;
}
// ---------- Menü beim Üben: Stärke ändern ----------
/** Spec 039: Stärke beim Üben ändern; gilt ab dem nächsten Spiel. */
export function staerkeAendernBlatt(app, g) {
    const inhalt = h("div", { class: "gruppe", "data-staerke-aendern": "" });
    const kiPlaetze = g.zustand.plaetze.filter((s) => s.ki === "platz").map((s) => s.platz);
    // Gezeigt wird die Stärke, die ab dem nächsten Spiel gilt (gewählt, aber noch nicht im Spiel).
    const gewaehlt = new Map(kiPlaetze.map((p) => [p, g.naechsteStaerke(p)]));
    const zeichne = () => inhalt.replaceChildren(
    // Jede Wahl gilt sofort (ab dem nächsten Spiel); „Fertig“ oben, damit es quer ohne Scrollen erreichbar ist.
    h("div", { class: "blatt-kopf" }, h("h2", {}, "Stärke ändern"), h("button", { class: "knopf text", "data-fokus": "staerke-fertig", onclick: () => app.zeigeBlatt(null) }, "Fertig")), h("p", { class: "leise", style: "margin: 0" }, "Gilt ab dem nächsten Spiel."), ...kiPlaetze.map((p) => h("div", { class: "gruppe staerke-platz" }, h("span", { class: "staerke-platz-name" }, `KI ${p}`), staerkeChips(g.seherErlaubt() ? STAERKEN_UEBEN : STAERKEN_TISCH, gewaehlt.get(p), `Stärke der KI ${p}`, (st) => {
        gewaehlt.set(p, st);
        zeichne();
        void g.setzeStaerke(p, st).then((f) => {
            if (f)
                app.melde(f);
            // Beim nächsten „Gegen die KI üben“ ist diese Wahl vorausgewählt.
            else if (p !== 1)
                schreibeLokal(UEBEN_STAERKE, { ...letzteUebenStaerken(), [p]: st });
            app.zeichne();
        });
    }, `aendern-${p}`))));
    zeichne();
    return inhalt;
}
//# sourceMappingURL=staerke.js.map
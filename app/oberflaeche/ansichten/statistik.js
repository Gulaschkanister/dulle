// Statistik der Runde und Spielerprofil (Spec 004, Mockup „Profil und Statistik“).
// Alle Werte kommen aus dem Kennzahlen-Katalog im Kern; hier wird nur angezeigt.
import { basisText, KENNZAHLEN, punkteVerlauf, spieleVon, statSpiele } from "../../kern/kennzahlen/index.js";
import { gewinnquote } from "../../kern/kennzahlen/gewinnquote.js";
import { punkteGesamt } from "../../kern/kennzahlen/punkteGesamt.js";
import { zusammenfuehrungenAus } from "../../kern/projektion.js";
import { leseLokal, schreibeLokal } from "../app.js";
import { filzkopf, kopf, meldung, spielerBlatt, spielerName } from "../bausteine.js";
import { datumKurz, h, heute } from "../dom.js";
import { avatar } from "../profilbilder.js";
import { ungesichert } from "../sicherung.js";
import { wizardKennzahlen } from "../../kern/wizard.js";
const ZEITRAUM = (rundeId) => `dulle.zeitraum.${rundeId}`;
const ZEITRAEUME = [["alle", "alle Abende"], ["jahr", "dieses Jahr"], ["letzte10", "letzte 10 Abende"]];
/** Spec 013: Spiele mit KI mitzählen (Standard: ja). */
const MIT_KI = (rundeId) => `dulle.statistik.mitKi.${rundeId}`;
const mitKiVon = (rundeId) => leseLokal(MIT_KI(rundeId)) ?? true;
/** Schalter nur, wenn es in der Runde überhaupt Spiele mit KI gibt. */
function kiSchalter(app, r) {
    if (!Object.values(r.sitzungen).some((s) => !s.verworfen && s.mitKi.length > 0))
        return null;
    const an = mitKiVon(r.id);
    return h("div", { class: "chips" }, h("button", {
        class: "wahl", "aria-pressed": String(an), "data-fokus": "mit-ki",
        onclick: () => { schreibeLokal(MIT_KI(r.id), !an); app.zeichne(); },
    }, "Spiele mit KI mitzählen"));
}
function zeitraumVon(rundeId) {
    const z = leseLokal(ZEITRAUM(rundeId));
    return z && ZEITRAEUME.some(([id]) => id === z) ? z : "alle";
}
function ueberblick(spiele) {
    const abende = new Set(spiele.map((s) => s.sitzungId)).size;
    if (spiele.length === 0)
        return "Noch keine Spiele in diesem Zeitraum.";
    const von = spiele[0].datum;
    const bis = spiele.at(-1).datum;
    return `${abende} ${abende === 1 ? "Abend" : "Abende"} · ${spiele.length} ${spiele.length === 1 ? "Spiel" : "Spiele"} · ${von === bis ? datumKurz(von) : `${datumKurz(von)} bis ${datumKurz(bis)}`}`;
}
/** #/runde/<id>/statistik */
export function statistik(app, teile) {
    const r = app.runde(teile[1] ?? "");
    if (!r)
        return h("div", { class: "seite" }, kopf("Runde nicht gefunden", null));
    if (r.spiel === "wizard")
        return wizardStatistik(app, r);
    const zeitraum = zeitraumVon(r.id);
    const spiele = statSpiele(r, zeitraum, heute(), mitKiVon(r.id));
    const name = (id) => spielerName(r, id);
    const zeilen = Object.values(r.spieler).filter((s) => !s.zusammengefuehrtIn)
        .map((s) => {
        const eigene = spieleVon(spiele, s.id);
        const punkte = punkteGesamt.berechne(spiele, s.id)?.wert ?? 0;
        const quote = gewinnquote.berechne(spiele, s.id);
        return { id: s.id, punkte, spiele: eigene.length, abende: new Set(eigene.map((x) => x.sitzungId)).size, quote };
    })
        .filter((z) => z.spiele > 0)
        .sort((a, b) => b.punkte - a.punkte || name(a.id).localeCompare(name(b.id), "de"));
    // Spec 041: Hat jemand ein Bild, bekommen alle Zeilen den Platz dafür (Namen bleiben bündig).
    const mitBildern = zeilen.some((z) => avatar(z.id) !== null);
    return h("div", { class: "seite" }, filzkopf("Statistik", r.name, { rechts: h("a", { class: "knopf", href: `#/runde/${r.id}` }, "Zur Runde") }), meldung(app), h("div", { class: "chips", role: "group", "aria-label": "Zeitraum" }, ZEITRAEUME.map(([id, text]) => h("button", {
        class: "wahl", "aria-pressed": String(zeitraum === id), "data-fokus": `zeitraum-${id}`,
        onclick: () => { schreibeLokal(ZEITRAUM(r.id), id); app.zeichne(); },
    }, text))), kiSchalter(app, r), h("p", { class: "leise", style: "margin: 0", "data-ueberblick": "" }, ueberblick(spiele)), zeilen.length === 0 ? null : h("section", { class: "karte", "aria-labelledby": "rangliste-titel" }, h("h2", { id: "rangliste-titel" }, "Rangliste"), h("div", { class: "endstand", role: "list" }, zeilen.map((z, i) => h("a", {
        class: "endstand-zeile", role: "listitem", href: `#/runde/${r.id}/spieler/${z.id}`, style: "color: inherit; text-decoration: none",
    }, h("span", { class: "platz" }, `${zeilen.findIndex((x) => x.punkte === z.punkte) + 1 || i + 1}.`), mitBildern ? avatar(z.id) ?? h("span", { class: "avatar liste leer", "aria-hidden": "true" }) : null, h("span", { class: "name", style: "display: flex; flex-direction: column" }, h("span", { class: "kuerzen" }, name(z.id)), h("span", { class: "leise", style: "font-size: 13px; font-weight: 400" }, `${z.spiele} ${z.spiele === 1 ? "Spiel" : "Spiele"} · ${z.abende} ${z.abende === 1 ? "Abend" : "Abende"} · ${z.quote ? gewinnquote.format(z.quote.wert) : "–"} gewonnen`)), h("span", { class: `punkte ${z.punkte > 0 ? "plus" : z.punkte < 0 ? "minus" : ""}`, "data-rang": name(z.id) }, punkteGesamt.format(z.punkte)))))));
}
/** #/runde/<id>/spieler/<spielerId> */
export function spielerProfil(app, teile) {
    const r = app.runde(teile[1] ?? "");
    const id = teile[3] ?? "";
    const spieler = r?.spieler[id];
    if (!r || !spieler)
        return h("div", { class: "seite" }, kopf("Spieler nicht gefunden", null));
    if (spieler.zusammengefuehrtIn) {
        queueMicrotask(() => app.geheZu(`/runde/${r.id}/spieler/${spieler.zusammengefuehrtIn}`));
        return h("div", { class: "seite" });
    }
    if (r.spiel === "wizard")
        return wizardProfil(app, r, id);
    const zeitraum = zeitraumVon(r.id);
    const spiele = statSpiele(r, zeitraum, heute(), mitKiVon(r.id));
    const eigene = spieleVon(spiele, id);
    const name = (x) => spielerName(r, x);
    const abende = new Set(eigene.map((s) => s.sitzungId)).size;
    const zeitraumText = ZEITRAEUME.find(([z]) => z === zeitraum)[1];
    const werte = KENNZAHLEN.map((k) => ({ k, e: k.berechne(spiele, id) })).filter(({ k, e }) => e || !k.nurMitDaten);
    const kopfzahlen = werte.filter(({ k, e }) => k.kopf && e);
    const liste = werte.filter(({ k }) => !k.kopf);
    const enthaelt = [...zusammenfuehrungenAus(app.ereignisse, r.id)].filter(([, z]) => !z.aufgehoben && z.nach === id);
    const { spiele: ungesicherte, zuletzt } = ungesichert(app, r.id);
    const bild = avatar(id, "gross");
    const statistikKnopf = h("a", { class: "knopf", href: `#/runde/${r.id}/statistik` }, "Statistik");
    return h("div", { class: "seite" }, filzkopf(spieler.name, `${r.name} · ${abende} ${abende === 1 ? "Abend" : "Abende"} · ${eigene.length} ${eigene.length === 1 ? "Spiel" : "Spiele"}${zeitraum === "alle" ? "" : ` · ${zeitraumText}`}`, {
        // Spec 041: Mit Bild (96 px) passt der Knopf nicht mehr rechts daneben; er steht dann in der Knopfzeile darunter.
        ...(bild ? { aktionen: statistikKnopf, bild } : { rechts: statistikKnopf }),
    }), meldung(app), eigene.length === 0
        ? h("p", { class: "leer" }, "Noch keine Spiele in diesem Zeitraum.")
        : [
            h("div", { class: "kopfzahlen" }, kopfzahlen.map(({ k, e }) => h("div", { "data-kennzahl": k.id }, h("div", { class: "kopfzahl" }, k.format(e.wert, name)), h("div", { class: "leise" }, k.id === "geld-bilanz" ? `${k.titel} · ${basisText(e.basis, eigene.length)}` : k.titel)))),
            verlaufBild(punkteVerlauf(spiele, id)),
            h("div", { class: "kennzahlen", role: "list" }, liste.map(({ k, e }) => {
                const text = e ? k.format(e.wert, name) : "–";
                // UI 044 Runde 2: Mehrzeilige Werte (Solo je Art) stehen unter dem Titel, je Zeile Name links und Zahl rechts,
                // damit lange Namen wie „Stille Hochzeit“ im Hochformat nicht mitten in der Zeile umbrechen.
                // Bei „Solo je Art“ immer, auch mit nur einer Art (UI 044 Runde 3: „Stille Hochzeit 1 von 1“ passt nicht in die Spalte).
                const zeilen = text.split("\n");
                const alsListe = !!e && (zeilen.length > 1 || k.id === "solo-je-art");
                return h("div", { class: alsListe ? "kennzahl-zeile mehrzeilig" : "kennzahl-zeile", role: "listitem", "data-kennzahl": k.id }, h("div", { style: "flex-grow: 1; min-width: 0" }, h("div", {}, k.titel), h("div", { class: "leise", style: "font-size: 13px" }, e ? [basisText(e.basis, eigene.length), k.hinweis?.(e.wert) ? ` · ${k.hinweis(e.wert)}` : ""] : "noch keine Daten")), alsListe
                    ? h("div", { class: "kennzahl-wert" }, zeilen.map((z) => {
                        const m = /^(.*) (\d+ von \d+)$/.exec(z);
                        return h("div", { class: "kennzahl-teil" }, m ? [h("span", {}, m[1]), " ", h("span", { class: "zahl" }, m[2])] : z);
                    }))
                    : h("div", { class: "kennzahl-wert" }, text));
            })),
            h("p", { class: "leise", style: "margin: 0; font-size: 13px" }, "Nicht jede Zeile zählt alle Spiele: Ansagen kennen nur Spiele aus dem Rechner und live gespielte, Füchse und Dulle nur live gespielte."),
        ], enthaelt.length > 0
        ? h("div", { class: "gruppe", style: "gap: 4px" }, enthaelt.map(([zid, z]) => h("div", { class: "zeile" }, h("span", { class: "leise", style: "flex-grow: 1" }, `enthält ${name(z.von)}`), h("button", {
            class: "knopf text", style: "min-height: 44px",
            onclick: () => void app.speichere("zusammenfuehrungAufgehoben", { zusammenfuehrung: zid }, { runde: r.id }),
        }, "Aufheben"))))
        : null, h("div", { class: "dehnen" }), h("div", { class: "hinweis info", role: "note" }, h("div", {}, `Auf diesem Gerät: ${spieleVon(statSpiele(r), id).length} Spiele von ${spieler.name}. `, zuletzt ? `Zuletzt gesichert ${datumKurz(zuletzt)}${ungesicherte > 0 ? `, ${ungesicherte} Spiele seitdem` : ""}.` : "Noch nie gesichert.", " Abgleich mit anderen Handys kommt später.")), h("div", { class: "zeile", style: "flex-wrap: wrap; gap: 8px 20px" }, h("button", { class: "knopf text", "data-fokus": "name-aendern", onclick: () => app.zeigeBlatt(spielerBlatt(app, r, id)) }, "Name ändern"), h("button", { class: "knopf text", "data-fokus": "zusammenfuehren", onclick: () => app.zeigeBlatt(zusammenfuehrenBlatt(app, r, id)) }, "Doppeltes Profil zusammenführen")));
}
// ---------- Spec 044: Punkteverlauf ----------
const SVG = "http://www.w3.org/2000/svg";
const vorzeichen = (w) => (w > 0 ? `+${w}` : w < 0 ? `−${-w}` : "0");
/** Linie der Summe nach jedem Abend, erst ab zwei Abenden. Ohne Bibliothek: ein SVG mit Nulllinie und beschriftetem letztem Wert. */
function verlaufBild(verlauf) {
    if (verlauf.length < 2)
        return null;
    const B = 320, H = 120, RAND = 8, RECHTS = 48;
    const werte = [0, ...verlauf.map((v) => v.summe)];
    const min = Math.min(...werte), max = Math.max(...werte);
    const spanne = max - min || 1;
    const x = (i) => RAND + (i * (B - RAND - RECHTS)) / (verlauf.length - 1);
    const y = (w) => RAND + ((max - w) * (H - 2 * RAND)) / spanne;
    const el = (name, attr) => {
        const e = document.createElementNS(SVG, name);
        for (const [k, v] of Object.entries(attr))
            e.setAttribute(k, v);
        return e;
    };
    const svg = el("svg", { viewBox: `0 0 ${B} ${H}`, class: "verlauf-linie", "aria-hidden": "true" });
    svg.append(el("line", { x1: String(RAND), x2: String(B - RECHTS), y1: String(y(0)), y2: String(y(0)), class: "null" }));
    svg.append(el("polyline", { points: verlauf.map((v, i) => `${x(i).toFixed(1)},${y(v.summe).toFixed(1)}`).join(" "), class: "linie" }));
    const letzter = verlauf.at(-1);
    svg.append(el("circle", { cx: x(verlauf.length - 1).toFixed(1), cy: y(letzter.summe).toFixed(1), r: "4", class: "punkt" }));
    const text = `Punkteverlauf über ${verlauf.length} Abende: von ${vorzeichen(verlauf[0].summe)} am ${datumKurz(verlauf[0].datum)} bis ${vorzeichen(letzter.summe)} am ${datumKurz(letzter.datum)}.`;
    return h("figure", { class: "verlauf", role: "img", "aria-label": text, "data-kennzahl": "punkte-verlauf" }, h("figcaption", { class: "zeile" }, h("span", { style: "flex-grow: 1" }, "Punkteverlauf"), h("span", { class: "leise" }, `${verlauf.length} Abende`)), h("div", { class: "verlauf-flaeche" }, svg, h("span", { class: "verlauf-wert", style: `top: ${((y(letzter.summe) / H) * 100).toFixed(1)}%` }, vorzeichen(letzter.summe)), 
    // Die Nulllinie bekommt ihre „0“, außer der letzte Wert steht so nah daran, dass sich beide überdecken würden.
    Math.abs(y(0) - y(letzter.summe)) >= 16
        ? h("span", { class: "verlauf-null leise", style: `top: ${((y(0) / H) * 100).toFixed(1)}%` }, "0")
        : null), h("div", { class: "verlauf-achse leise" }, h("span", {}, datumKurz(verlauf[0].datum)), h("span", {}, datumKurz(letzter.datum))));
}
// ---------- Spec 026: Wizard ----------
const prozent = (q) => (q === null ? "–" : `${Math.round(q * 100)} %`);
const schnittText = (x) => (x === null ? "–" : String(Math.round(x)));
function wizardZahlen(r) {
    const aufloesen = (id) => r.spieler[id]?.zusammengefuehrtIn ?? id;
    const partien = Object.values(r.wizard);
    return Object.values(r.spieler).filter((s) => !s.zusammengefuehrtIn).map((s) => wizardKennzahlen(partien, s.id, aufloesen)).filter((k) => k.runden > 0);
}
/** #/runde/<id>/statistik bei Wizard: Rangliste nach Siegen, dann Durchschnitt. */
function wizardStatistik(app, r) {
    const name = (id) => spielerName(r, id);
    const zeilen = wizardZahlen(r).sort((a, b) => b.siege - a.siege || (b.schnitt ?? -1e9) - (a.schnitt ?? -1e9) || name(a.spielerId).localeCompare(name(b.spielerId), "de"));
    const partien = Object.values(r.wizard).filter((p) => !p.verworfen);
    const beendet = partien.filter((p) => p.beendet).length;
    const laufen = partien.length - beendet;
    // Platz wie die Sortierung: Siege, dann Durchschnitt; nur echte Gleichstände teilen sich einen Platz.
    const gleich = (a, b) => a.siege === b.siege && a.schnitt === b.schnitt;
    const platz = (z) => 1 + zeilen.findIndex((x) => gleich(x, z));
    return h("div", { class: "seite" }, filzkopf("Statistik", `${r.name} · Wizard`, { rechts: h("a", { class: "knopf", href: `#/runde/${r.id}` }, "Zur Runde") }), meldung(app), h("p", { class: "leise", style: "margin: 0", "data-ueberblick": "" }, partien.length === 0 ? "Noch keine Partie."
        : `${beendet} ${beendet === 1 ? "Partie" : "Partien"} beendet${laufen > 0 ? `, ${laufen} ${laufen === 1 ? "läuft" : "laufen"}` : ""}`), zeilen.length === 0 ? null : h("section", { class: "karte", "aria-labelledby": "rangliste-titel" }, h("h2", { id: "rangliste-titel" }, "Rangliste"), h("div", { class: "endstand", role: "list" }, zeilen.map((z) => h("a", {
        class: "endstand-zeile", role: "listitem", href: `#/runde/${r.id}/spieler/${z.spielerId}`, style: "color: inherit; text-decoration: none",
    }, h("span", { class: "platz" }, `${platz(z)}.`), h("span", { class: "name", style: "display: flex; flex-direction: column" }, h("span", { class: "kuerzen" }, name(z.spielerId)), h("span", { class: "leise", style: "font-size: 13px; font-weight: 400" }, `${z.partien} ${z.partien === 1 ? "Partie" : "Partien"} · Ø ${schnittText(z.schnitt)} Punkte · ${prozent(z.trefferquote)} getroffen`)), h("span", { class: "punkte", style: "font-size: 20px", "data-rang": name(z.spielerId) }, `${z.siege} ${z.siege === 1 ? "Sieg" : "Siege"}`))))), h("p", { class: "leise", style: "margin: 0; font-size: 13px" }, "Getroffen: Spiele, in denen die Ansage genau stimmte. Siege, Durchschnitt und Höchstwert zählen nur ganz gespielte Partien."));
}
/** #/runde/<id>/spieler/<spielerId> bei Wizard. */
function wizardProfil(app, r, id) {
    const spieler = r.spieler[id];
    const k = wizardKennzahlen(Object.values(r.wizard).filter((p) => !p.verworfen), id, (x) => r.spieler[x]?.zusammengefuehrtIn ?? x);
    const kachel = (kennung, wert, titel) => h("div", { "data-kennzahl": kennung }, h("div", { class: "kopfzahl" }, wert), h("div", { class: "leise" }, titel));
    const zeile = (kennung, titel, wert, unter) => h("div", { class: "kennzahl-zeile", role: "listitem", "data-kennzahl": kennung }, h("div", { style: "flex-grow: 1; min-width: 0" }, h("div", {}, titel), unter ? h("div", { class: "leise", style: "font-size: 13px" }, unter) : null), h("div", { class: "kennzahl-wert" }, wert));
    const jeZahl = Object.entries(k.siegeJeSpielerzahl).sort(([a], [b]) => Number(a) - Number(b));
    const zu = { "3": "dritt", "4": "viert", "5": "fünft", "6": "sechst" };
    return h("div", { class: "seite" }, filzkopf(spieler.name, `${r.name} · Wizard · ${k.partien} ${k.partien === 1 ? "Partie" : "Partien"}`, {
        rechts: h("a", { class: "knopf", href: `#/runde/${r.id}/statistik` }, "Statistik"),
    }), meldung(app), k.runden === 0 ? h("p", { class: "leer" }, "Noch keine Spiele.") : [
        h("div", { class: "kopfzahlen" }, kachel("wizard-siege", String(k.siege), k.siege === 1 ? "Sieg" : "Siege"), kachel("wizard-treffer", prozent(k.trefferquote), "Ansage getroffen"), kachel("wizard-schnitt", schnittText(k.schnitt), "Ø Punkte je Partie")),
        h("div", { class: "kennzahlen", role: "list" }, zeile("wizard-partien", "Partien beendet", String(k.partien)), zeile("wizard-hoechste", "Höchste Partie", k.hoechste === null ? "–" : String(k.hoechste)), zeile("wizard-getroffen", "Ansage getroffen", `${k.getroffen} von ${k.runden}`, "alle eingetragenen Spiele, auch laufende Partien"), jeZahl.map(([n, x]) => zeile(`wizard-siege-${n}`, `Siege zu ${zu[n] ?? n}`, `${x.siege} von ${x.partien}`))),
    ], h("div", { class: "dehnen" }), h("div", { class: "zeile", style: "flex-wrap: wrap; gap: 8px 20px" }, h("button", { class: "knopf text", "data-fokus": "name-aendern", onclick: () => app.zeigeBlatt(spielerBlatt(app, r, id)) }, "Name ändern"), h("button", { class: "knopf text", "data-fokus": "zusammenfuehren", onclick: () => app.zeigeBlatt(zusammenfuehrenBlatt(app, r, id)) }, "Doppeltes Profil zusammenführen")));
}
function zusammenfuehrenBlatt(app, r, nach) {
    const name = (x) => spielerName(r, x);
    const andere = Object.values(r.spieler).filter((s) => !s.zusammengefuehrtIn && s.id !== nach).sort((a, b) => a.name.localeCompare(b.name, "de"));
    const bestaetigen = (von) => app.zeigeBlatt(h("div", { class: "gruppe" }, h("h2", {}, `„${name(von)}“ in „${name(nach)}“ zusammenführen?`), h("p", { style: "margin: 0" }, `Alle Spiele von ${name(von)} zählen dann für ${name(nach)}. ${name(von)} verschwindet aus den Listen. Das lässt sich im Profil von ${name(nach)} wieder aufheben.`), h("button", {
        class: "knopf haupt",
        onclick: async () => { if (await app.speichere("profileZusammengefuehrt", { von, nach }, { runde: r.id }))
            app.zeigeBlatt(null); },
    }, "Zusammenführen"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen")));
    return h("div", { class: "gruppe" }, h("h2", {}, `Welches Profil ist auch ${name(nach)}?`), andere.length === 0
        ? h("p", { class: "leise" }, "Es gibt keine anderen Spieler in dieser Runde.")
        : h("div", { class: "liste", role: "group", "aria-label": "Doppeltes Profil" }, andere.map((s) => h("button", { class: "wahl", style: "justify-content: flex-start; padding: 0 16px", onclick: () => bestaetigen(s.id) }, s.name))), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
//# sourceMappingURL=statistik.js.map
// Wizard als Schreiber (Spec 026): Partie beginnen, Spielblock mit Endstand, Spiel eintragen in zwei Schritten
// (erst die Ansagen, nach dem Spiel die Stiche). Rechnen tut der Kern (`src/kern/wizard.ts`), hier wird nur angezeigt.
import { pruefeWizardRunde, WIZARD_MAX_SPIELER, WIZARD_MIN_SPIELER, wizardGeber, wizardPunkte, wizardRangfolge, wizardRunden, } from "../../kern/wizard.js";
import { filzkopf, homeHinweis, kopf, kurzNamen, meldung, spielerAnlegenBlatt, spielerName } from "../bausteine.js";
import { datumKurz, h, heute, punkteText } from "../dom.js";
import { spielerWahl, vorhandWahl } from "../sitzwahl.js";
// ---------- Partie beginnen: #/runde/<id>/partie-beginnen ----------
let wahl = { reihe: [], vorhand: 0 };
let wahlFuer = "";
export function partieBeginnen(app, teile) {
    const rundeId = teile[1] ?? "";
    const r = app.runde(rundeId);
    if (!r)
        return h("div", { class: "seite" }, kopf("Runde nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    if (wahlFuer !== rundeId) {
        wahl = { reihe: [], vorhand: 0 };
        wahlFuer = rundeId;
    }
    const aendern = (z) => { wahl = z; app.zeichne(); };
    const n = wahl.reihe.length;
    const genug = n >= WIZARD_MIN_SPIELER;
    const aktive = Object.values(r.spieler).filter((s) => !s.ausgeblendet && !s.zusammengefuehrtIn).length;
    const kurz = kurzNamen(r, wahl.reihe);
    const beginnen = async () => {
        const id = app.neueId();
        const ok = await app.speichere("wizardPartieBegonnen", { datum: heute(), spieler: [...wahl.reihe], ersterGeber: wahl.vorhand }, { runde: r.id, sitzung: id });
        if (ok) {
            wahl = { reihe: [], vorhand: 0 };
            app.geheZu(`/partie/${id}`);
        }
    };
    return h("div", { class: "seite" }, filzkopf("Partie beginnen", `${r.name} · Wizard`, { rechts: h("a", { class: "knopf", href: `#/runde/${r.id}` }, "Abbrechen") }), meldung(app), h("div", { class: "gruppe" }, h("div", { style: "font-size: 14px; font-weight: 600" }, `Spieler im Uhrzeigersinn antippen (${WIZARD_MIN_SPIELER} bis ${WIZARD_MAX_SPIELER})`), spielerWahl(r, wahl, aendern, () => app.zeigeBlatt(spielerAnlegenBlatt(app, r, (id) => {
        if (wahl.reihe.length < WIZARD_MAX_SPIELER)
            wahl = { ...wahl, reihe: [...wahl.reihe, id] };
        app.zeichne();
    })), WIZARD_MAX_SPIELER), h("p", { class: "leise", style: "margin: 0", "aria-live": "polite", "data-partie-umfang": "" }, n === 0 ? "Mit 3 Spielern sind es 20 Spiele, mit 4 sind es 15, mit 5 sind es 12, mit 6 sind es 10."
        : genug ? `${n} Spieler: ${wizardRunden(n)} Spiele, im letzten hat jeder ${wizardRunden(n)} Karten.`
            : `Noch ${WIZARD_MIN_SPIELER - n} Spieler antippen.`), aktive < WIZARD_MIN_SPIELER ? h("p", { class: "leise", style: "margin: 0" }, `Für Wizard braucht es mindestens drei Spieler. Leg die fehlenden mit „+ Spieler anlegen“ an.`) : null), genug ? vorhandWahl(r, wahl, aendern, "Wer gibt im ersten Spiel?") : null, genug ? h("p", { class: "leise", style: "margin: 0" }, `Danach gibt reihum der Nächste im Uhrzeigersinn. ${kurz[wahl.reihe[(wahl.vorhand + 1) % n] ?? ""] ?? ""} sagt im ersten Spiel zuerst an.`) : null, h("div", { class: "dehnen" }), h("button", { class: "knopf haupt", disabled: !genug, "data-fokus": "partie-los", onclick: () => void beginnen() }, genug ? "Partie beginnen" : `Erst ${WIZARD_MIN_SPIELER} Spieler wählen`));
}
// ---------- Spielblock: #/partie/<id> ----------
function klasse(n) {
    return n > 0 ? "plus" : n < 0 ? "minus" : "null";
}
/** Spieler ab dem Platz links vom Geber: In dieser Reihenfolge wird angesagt und ausgespielt. */
function abGeber(p, nr) {
    const g = p.spieler.indexOf(wizardGeber(p.spieler, p.ersterGeber, nr));
    return p.spieler.map((_, i) => p.spieler[(g + 1 + i) % p.spieler.length]);
}
export function partieBlock(app, teile) {
    const gefunden = app.partie(teile[1] ?? "");
    if (!gefunden)
        return h("div", { class: "seite" }, kopf("Partie nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    const { runde: r, partie: p } = gefunden;
    const ids = p.spieler;
    const kurz = kurzNamen(r, ids);
    const hier = app.istHier(p.schreibendesGeraet, r.id);
    const laufend = {};
    const zeilen = p.runden.map((rd) => {
        for (const [id, pk] of Object.entries(rd.punkte))
            laufend[id] = (laufend[id] ?? 0) + pk;
        return h("button", {
            class: `block-zeile wizard${rd.nr === p.runden.at(-1)?.nr ? " zuletzt" : ""}`, style: `--spalten: ${ids.length}`, "data-fokus": `wizard-spiel-${rd.nr}`,
            "aria-label": `Spiel ${rd.nr}, ${spielerName(r, rd.geber)} gab${rd.korrigiert ? ", korrigiert" : ""}: ${ids.map((id) => `${spielerName(r, id)} ${rd.ansagen[id]} angesagt, ${rd.stiche[id]} gemacht, Stand ${laufend[id] ?? 0}`).join("; ")}`,
            onclick: () => app.zeigeBlatt(spielBlatt(app, r, p, rd.nr)),
        }, h("span", {}, rd.nr, rd.korrigiert ? h("small", { class: "wizard-korrigiert" }, " K") : null), ids.map((id) => {
            const stand = laufend[id] ?? 0;
            const getroffen = rd.ansagen[id] === rd.stiche[id];
            return h("span", { class: `${klasse(stand)}${getroffen ? " getroffen" : ""}` }, punkteText(stand), h("small", { class: "wizard-ansage" }, `${rd.geber === id ? "● " : ""}${rd.ansagen[id]}/${rd.stiche[id]}`));
        }), h("span", {}));
    });
    // Angesagt, aber noch nicht gespielt: die Ansagen stehen schon im Block.
    const offen = p.angesagt;
    const offeneZeile = offen ? h("div", { class: "block-zeile wizard offen", style: `--spalten: ${ids.length}`, role: "row", "data-angesagt": "" }, h("span", {}, offen.nr), ids.map((id) => h("span", { class: "null" }, "", h("small", { class: "wizard-ansage" }, `${wizardGeber(ids, p.ersterGeber, offen.nr) === id ? "● " : ""}${offen.ansagen[id] ?? "–"}/–`))), h("span", {})) : null;
    const naechste = p.naechsteNr;
    const geber = p.beendet ? "" : spielerName(r, wizardGeber(ids, p.ersterGeber, naechste));
    const rang = p.beendet ? wizardRangfolge(p) : [];
    return h("div", { class: "seite" }, filzkopf(r.name, `Wizard · ${datumKurz(p.datum)} · ${p.beendet ? "beendet" : `Spiel ${Math.min(naechste, p.rundenZahl)} von ${p.rundenZahl}`}`, {
        motiv: true, mitBlock: !p.beendet,
        aktionen: [h("button", { class: "knopf", "data-fokus": "menue", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(menue(app, r, p)) }, "Menü")],
    }), homeHinweis(app), meldung(app), p.widerspruechlich ? h("div", { class: "hinweis fehler", role: "alert" }, "Zwei Geräte haben diese Partie gleichzeitig beschrieben. Prüfe die Spiele und korrigiere das falsche.") : null, p.verworfen ? h("div", { class: "hinweis fehler", role: "status", "data-verworfen": "" }, "Diese Partie ist verworfen und zählt nicht. Wieder gültig machen geht im Menü.") : null, p.beendet ? h("section", { class: "karte", "aria-labelledby": "endstand-titel", "data-endstand": "" }, h("h2", { id: "endstand-titel" }, "Endstand"), h("p", { style: "margin: 0; font-weight: 600" }, p.vorzeitig ? `Nach Spiel ${p.runden.at(-1)?.nr ?? 0} beendet: ${gewinnerText(r, rang, true)}` : gewinnerText(r, rang)), p.vorzeitig ? h("p", { class: "leise", style: "margin: 0" }, "Vorzeitig beendet, zählt nicht für Siege und Durchschnitt.") : null, h("div", { class: "endstand", role: "list" }, rang.map((x) => h("div", { class: "endstand-zeile", role: "listitem" }, h("span", { class: "platz" }, `${x.rang}.`), h("span", { class: "name kuerzen" }, spielerName(r, x.spielerId)), h("span", { class: `punkte ${klasse(x.punkte)}` }, punkteText(x.punkte, true)))))) : null, h("div", { class: "block-huelle" }, h("div", { class: "block", role: "table", "aria-label": "Spielblock" }, zeilen.length > 0 || offeneZeile ? h("div", { class: "block-legende", role: "caption" }, `Groß: Stand nach dem Spiel · klein: angesagt/gemacht${offen ? " (– noch offen)" : ""} · ● gab${p.runden.some((x) => x.korrigiert) ? " · K korrigiert" : ""} · Zeile antippen zum Korrigieren`) : null, h("div", { class: "block-zeile kopfzeile wizard-kopf", style: `--spalten: ${ids.length}`, role: "row" }, h("span", {}, "Nr"), ids.map((id) => h("span", { title: spielerName(r, id) }, kurz[id])), h("span", {})), zeilen.length === 0 && !offeneZeile ? h("p", { class: "leer", style: "padding: 16px 16px 16px 56px; margin: 0" }, "Noch kein Spiel. Unten auf „Ansagen eintragen“ tippen, sobald alle angesagt haben.") : zeilen, offeneZeile, zeilen.length > 0
        ? h("div", { class: "block-zeile summe wizard-summe", style: `--spalten: ${ids.length}` }, h("span", {}, "Σ"), ids.map((id) => h("span", { "data-summe": id, class: klasse(laufend[id] ?? 0) }, punkteText(laufend[id] ?? 0))), h("span", {}))
        : null)), h("div", { class: "dehnen" }), h("div", { class: "fussleiste" }, p.beendet || p.verworfen
        ? [
            p.vorzeitig && hier && !p.verworfen ? h("button", {
                class: "knopf", "data-fokus": "wiederaufnehmen",
                onclick: () => void app.speichere("sitzungWiederaufgenommen", {}, { runde: r.id, sitzung: p.id }),
            }, "Partie wieder aufnehmen") : null,
            h("a", { class: "knopf haupt", href: `#/runde/${r.id}`, "data-fokus": "zur-runde" }, "Zur Runde"),
        ]
        : hier
            ? [
                h("div", { class: "zeile" }, h("strong", { style: "font: 600 20px var(--family-display)" }, `Spiel ${naechste}`), h("span", { class: "leise" }, `${naechste} ${naechste === 1 ? "Karte" : "Karten"} · ${geber} gibt`)),
                h("a", { class: "knopf haupt", href: `#/partie/${p.id}/eintragen`, "data-fokus": "wizard-eintragen" }, offen ? "Stiche eintragen" : "Ansagen eintragen"),
            ]
            : [
                h("p", { class: "leise", style: "margin: 0" }, "Diese Partie schreibt ein anderes Gerät. Hier siehst du den Stand."),
                h("a", { class: "knopf", href: `#/runde/${r.id}`, "data-fokus": "zur-runde" }, "Zur Runde"),
            ]));
}
function gewinnerText(r, rang, vorne = false) {
    const erste = rang.filter((x) => x.rang === 1).map((x) => spielerName(r, x.spielerId));
    if (erste.length > 2 && erste.length === rang.length)
        return vorne ? "Alle lagen gleichauf." : "Gleichstand: Alle gewinnen.";
    const liste = erste.length === 1 ? erste[0] : `${erste.slice(0, -1).join(", ")} und ${erste.at(-1)}`;
    if (vorne)
        return erste.length === 1 ? `${liste} lag vorn.` : `${liste} lagen gleichauf vorn.`;
    return erste.length === 1 ? `${liste} gewinnt.` : `Gleichstand: ${liste} gewinnen.`;
}
function spielBlatt(app, r, p, nr) {
    const rd = p.runden.find((x) => x.nr === nr);
    const kurz = kurzNamen(r, p.spieler);
    return h("div", { class: "gruppe" }, h("h2", {}, `Spiel ${nr} · ${nr} ${nr === 1 ? "Karte" : "Karten"}${rd.korrigiert ? " · korrigiert" : ""}`), h("p", { class: "leise", style: "margin: 0" }, `${spielerName(r, rd.geber)} gab.`), h("div", { class: "verteilung wizard-verteilung" }, p.spieler.map((id) => h("div", {}, h("span", { class: "name", title: spielerName(r, id) }, kurz[id]), h("span", { class: "wert" }, punkteText(rd.punkte[id] ?? 0, true)), h("span", { class: "leise", style: "font-size: 13px" }, `${rd.ansagen[id]} angesagt, ${rd.stiche[id]} gemacht`)))), app.istHier(p.schreibendesGeraet, r.id)
        ? h("a", { class: "knopf haupt", href: `#/partie/${p.id}/eintragen/${nr}`, "data-fokus": "wizard-korrigieren", onclick: () => app.zeigeBlatt(null) }, "Korrigieren") : null, h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen"));
}
function menue(app, r, p) {
    const hier = app.istHier(p.schreibendesGeraet, r.id);
    return h("div", { class: "gruppe" }, h("h2", {}, "Menü"), !hier && !p.beendet ? [
        h("p", { class: "leise", style: "margin: 0" }, "Schreibt das andere Gerät nicht mehr, zum Beispiel nach einer Sicherung auf ein neues Handy?"),
        h("button", {
            class: "knopf", "data-fokus": "hier-weiterschreiben",
            onclick: async () => {
                app.zeigeBlatt(null);
                if (await app.speichere("sitzungUebernommen", { vonGeraet: p.schreibendesGeraet }, { runde: r.id, sitzung: p.id }))
                    app.melde("Du schreibst diese Partie jetzt hier weiter.", "info");
            },
        }, "Hier weiterschreiben"),
    ] : null, hier && !p.beendet && !p.verworfen && p.runden.length > 0 ? h("button", { class: "knopf", "data-fokus": "partie-beenden", onclick: () => app.zeigeBlatt(beendenBlatt(app, r, p)) }, "Partie vorzeitig beenden …") : null, hier ? h("button", {
        class: `knopf${p.verworfen ? "" : " gefahr"}`, "data-fokus": "partie-verwerfen",
        onclick: () => (p.verworfen ? void verwerfen(app, r, p, false) : app.zeigeBlatt(verwerfenBlatt(app, r, p))),
    }, p.verworfen ? "Wieder gültig machen" : "Partie verwerfen …") : null, h("a", { class: "knopf", href: `#/runde/${r.id}`, onclick: () => app.zeigeBlatt(null) }, "Zur Runde"), h("a", { class: "knopf", href: "#/", onclick: () => app.zeigeBlatt(null) }, "Zur Startseite"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen"));
}
function beendenBlatt(app, r, p) {
    const gespielt = p.runden.length;
    return h("div", { class: "gruppe" }, h("h2", {}, "Partie vorzeitig beenden?"), h("p", { style: "margin: 0" }, `${gespielt} von ${p.rundenZahl} Spielen sind eingetragen. Der Stand bleibt als Endstand stehen, zählt aber nicht für Siege und Durchschnitt. Ihr könnt sie später wieder aufnehmen.`), h("button", {
        class: "knopf haupt", "data-fokus": "beenden-ja",
        onclick: async () => {
            app.zeigeBlatt(null);
            await app.speichere("sitzungAbgeschlossen", { endstand: { ...p.summen } }, { runde: r.id, sitzung: p.id });
        },
    }, "Partie beenden"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
async function verwerfen(app, r, p, ja) {
    app.zeigeBlatt(null);
    if (await app.speichere("sitzungVerworfen", { verworfen: ja, ...(ja ? { grund: "Partie verworfen" } : {}) }, { runde: r.id, sitzung: p.id })) {
        if (ja)
            app.melde("Partie verworfen. Sie steht in der Runde unter „verworfen“; im Menü der Partie lässt sie sich wieder gültig machen.", "info");
    }
}
function verwerfenBlatt(app, r, p) {
    return h("div", { class: "gruppe" }, h("h2", {}, "Partie verwerfen?"), h("p", { style: "margin: 0" }, "Zum Beispiel, wenn die Sitzreihenfolge falsch war. Die Partie zählt dann nicht und verschwindet aus der Runde. Danach könnt ihr eine neue beginnen."), h("button", { class: "knopf gefahr", "data-fokus": "verwerfen-ja", onclick: () => void verwerfen(app, r, p, true) }, "Partie verwerfen"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
let entwurf = null;
export function wizardEintragen(app, teile) {
    const gefunden = app.partie(teile[1] ?? "");
    if (!gefunden)
        return h("div", { class: "seite" }, kopf("Partie nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    const { runde: r, partie: p } = gefunden;
    const korrektur = teile[3] !== undefined ? Number.parseInt(teile[3], 10) : undefined;
    const vorhanden = korrektur !== undefined ? p.runden.find((x) => x.nr === korrektur) : undefined;
    const zurueck = `#/partie/${p.id}`;
    if (!app.istHier(p.schreibendesGeraet, r.id) || p.verworfen) {
        return h("div", { class: "seite" }, kopf(p.verworfen ? "Partie verworfen" : "Hier nicht eintragen", null), h("p", { class: "leise" }, p.verworfen ? "Eine verworfene Partie lässt sich nicht weiterschreiben." : "Diese Partie schreibt ein anderes Gerät. Weiterschreiben geht im Menü des Spielblocks."), h("a", { class: "knopf", href: zurueck }, "Spielblock ansehen"));
    }
    if ((korrektur !== undefined && !vorhanden) || (korrektur === undefined && p.beendet)) {
        return h("div", { class: "seite" }, kopf(p.beendet ? "Partie beendet" : "Spiel nicht gefunden", null), h("a", { class: "knopf", href: zurueck }, "Spielblock ansehen"));
    }
    const nr = vorhanden?.nr ?? p.naechsteNr;
    const schluessel = `${p.id}/${korrektur ?? "neu"}/${nr}`;
    if (entwurf?.schluessel !== schluessel) {
        const null0 = Object.fromEntries(p.spieler.map((id) => [id, 0]));
        const ansagen = vorhanden?.ansagen ?? (p.angesagt?.nr === nr ? p.angesagt.ansagen : null0);
        entwurf = {
            schluessel, schritt: !vorhanden && p.angesagt?.nr === nr ? "stiche" : "ansagen",
            ansagen: { ...ansagen }, stiche: { ...(vorhanden?.stiche ?? ansagen) },
        };
    }
    const e = entwurf;
    const reihe = abGeber(p, nr);
    const geber = wizardGeber(p.spieler, p.ersterGeber, nr);
    const kurz = kurzNamen(r, p.spieler);
    const setze = (feld, id, wert) => { e[feld] = { ...e[feld], [id]: Math.max(0, Math.min(nr, wert)) }; app.zeichne(); };
    const fertig = () => { entwurf = null; app.geheZu(`/partie/${p.id}`); };
    const ort = { runde: r.id, sitzung: p.id };
    const weiter = async () => {
        // Korrektur: Die Ansagen werden erst mit den Stichen gespeichert. Sonst steht der erste Schritt sofort im Block.
        if (!vorhanden && !(await app.speichere("wizardAngesagt", { nr, ansagen: { ...e.ansagen } }, ort)))
            return;
        if (!vorhanden)
            e.stiche = { ...e.ansagen };
        e.schritt = "stiche";
        app.melde(null);
        app.zeichne();
    };
    const speichern = async () => {
        const daten = { nr, geber, ansagen: { ...e.ansagen }, stiche: { ...e.stiche } };
        if (await app.speichere(vorhanden ? "wizardRundeKorrigiert" : "wizardRunde", daten, ort))
            fertig();
    };
    const summeAnsagen = p.spieler.reduce((s, id) => s + (e.ansagen[id] ?? 0), 0);
    const summeStiche = p.spieler.reduce((s, id) => s + (e.stiche[id] ?? 0), 0);
    const fehler = e.schritt === "stiche" ? pruefeWizardRunde(p.spieler, nr, e.ansagen, e.stiche) : [];
    const zaehler = (feld, id) => {
        const name = spielerName(r, id);
        const wert = e[feld][id] ?? 0;
        const was = feld === "ansagen" ? "Ansage" : "Stiche";
        return h("div", { class: "stepper wizard-stepper" }, h("button", { class: "knopf", "aria-label": `${was} von ${name} verringern`, "data-fokus": `${feld}-${id}-minus`, disabled: wert <= 0, onclick: () => setze(feld, id, wert - 1) }, "−"), h("output", { class: "wert", "aria-live": "polite", "aria-label": `${was} von ${name}`, "data-wert": `${feld}-${id}` }, String(wert)), h("button", { class: "knopf", "aria-label": `${was} von ${name} erhöhen`, "data-fokus": `${feld}-${id}-plus`, disabled: wert >= nr, onclick: () => setze(feld, id, wert + 1) }, "+"));
    };
    const zeilen = reihe.map((id) => {
        const a = e.ansagen[id] ?? 0;
        const s = e.stiche[id] ?? 0;
        const pk = wizardPunkte(a, s);
        return h("div", { class: "wizard-zeile", "data-spieler": id }, h("span", { class: "wizard-name" }, h("span", { class: "kuerzen", title: spielerName(r, id) }, kurz[id]), h("span", { class: "leise" }, e.schritt === "stiche" ? `sagte ${a}` : id === geber ? "gibt" : "")), zaehler(e.schritt, id), 
        // Die Punktespalte hält auch im ersten Schritt ihren Platz, damit die Zähler nicht springen.
        e.schritt === "stiche" ? h("span", { class: `wizard-punkte ${klasse(pk)}`, "data-punkte": id }, punkteText(pk, true)) : h("span", { class: "wizard-punkte", "aria-hidden": "true" }));
    });
    const differenz = summeAnsagen - nr;
    return h("div", { class: "seite" }, filzkopf(vorhanden ? `Spiel ${nr} korrigieren` : `Spiel ${nr}`, `${nr} ${nr === 1 ? "Karte" : "Karten"} · ${spielerName(r, geber)} gibt`, {
        rechts: h("a", { class: "knopf", href: zurueck, onclick: () => { entwurf = null; } }, "Abbrechen"),
    }), meldung(app), h("div", { class: "segment schritte", role: "group", "aria-label": "Schritte" }, h("button", { "aria-pressed": String(e.schritt === "ansagen"), "data-fokus": "schritt-ansagen", onclick: () => { e.schritt = "ansagen"; app.zeichne(); } }, "1 · Ansagen"), h("button", { "aria-pressed": String(e.schritt === "stiche"), disabled: e.schritt === "ansagen", "data-fokus": "schritt-stiche" }, "2 · Stiche")), h("p", { class: "leise", style: "margin: 0" }, e.schritt === "ansagen"
        ? "Wie viele Stiche sagt jeder an? Reihenfolge wie am Tisch, links vom Geber zuerst."
        : "Wie viele Stiche hat jeder gemacht? Vorbelegt mit der Ansage, ändere nur, wer daneben lag."), h("div", { class: "wizard-liste", role: "group", "aria-label": e.schritt === "ansagen" ? "Ansagen" : "Stiche" }, zeilen), e.schritt === "ansagen"
        ? h("p", { class: "leise", style: "margin: 0", "aria-live": "polite", "data-ansage-summe": "" }, `Zusammen ${summeAnsagen} angesagt bei ${nr} ${nr === 1 ? "Stich" : "Stichen"}${differenz === 0 ? "." : differenz > 0 ? `: ${differenz} zu viel, es wird gekämpft.` : `: ${-differenz} zu wenig.`}`)
        : h("p", { class: `leise${fehler.length > 0 ? " wizard-fehlt" : ""}`, style: "margin: 0", "aria-live": "polite", "data-stich-summe": "" }, fehler[0] ?? `Zusammen ${summeStiche} ${summeStiche === 1 ? "Stich" : "Stiche"}, passt.`), h("div", { class: "dehnen" }), h("div", { class: "fussleiste" }, e.schritt === "ansagen"
        ? h("button", { class: "knopf haupt", "data-fokus": "wizard-weiter", onclick: () => void weiter() }, "Weiter zu den Stichen")
        : h("button", { class: "knopf haupt", disabled: fehler.length > 0, "data-fokus": "wizard-speichern", onclick: () => void speichern() }, fehler.length > 0 ? sticheKnopf(summeStiche - nr) : vorhanden ? "Korrektur speichern" : "Spiel speichern")));
}
/** Spec 026 (Nachtrag): Der gesperrte Knopf sagt, was zu tun ist; der Grund steht sonst bei sechs Spielern unter der Fußleiste. */
function sticheKnopf(differenz) {
    if (differenz > 0)
        return differenz === 1 ? "1 Stich zu viel" : `${differenz} Stiche zu viel`;
    if (differenz < 0)
        return differenz === -1 ? "Noch 1 Stich verteilen" : `Noch ${-differenz} Stiche verteilen`;
    return "Erst die Stiche verteilen";
}
//# sourceMappingURL=wizard.js.map
// Regelprofile wählen, ansehen und anpassen (Spec 002, Mockup „Regelprofil bearbeiten“).
import { istVorlage, regelSatz, regelZeilen, SCHALTER, schalterText, VORLAGEN, UNSERE_RUNDE, vollstaendig } from "../kern/profile.js";
import { leseLokal, schreibeLokal } from "./app.js";
import { h } from "./dom.js";
const ZULETZT = (rundeId) => `dulle.profil.${rundeId}`;
/** Alle wählbaren Profile einer Runde: eigene zuerst, dann die Vorlagen. */
export function profileDerRunde(runde) {
    return [...Object.values(runde?.profile ?? {}).sort((a, b) => a.name.localeCompare(b.name, "de")), ...VORLAGEN];
}
/** Zuletzt in dieser Runde benutztes Profil, sonst „Unsere Runde“. */
export function zuletztGenutzt(runde) {
    const id = runde ? leseLokal(ZULETZT(runde.id)) : null;
    return profileDerRunde(runde).find((p) => p.id === id) ?? UNSERE_RUNDE;
}
export function merkeProfil(rundeId, profil) {
    schreibeLokal(ZULETZT(rundeId), profil.id);
}
/** Kurzform für Listen (Profilwahl, Abend beginnen): dieselben Sätze wie die Karte „Regeln für heute“ (Spec 038). */
export function abweichungenText(profil) {
    const liste = regelZeilen(profil).map((z) => z.text);
    return liste.length === 0 ? "genau nach DDV-Turnierregeln" : `wie DDV-Turnier, außer: ${liste.join(" · ")}`;
}
/** Blatt: Profil wählen. */
export function regelnWahlBlatt(app, runde, aktuell, titel, waehlen) {
    return h("div", { class: "gruppe" }, h("h2", {}, titel), h("div", { class: "liste", role: "radiogroup", "aria-label": "Regelprofil" }, profileDerRunde(runde).map((p) => h("button", {
        class: "wahl", role: "radio", "aria-checked": String(p.id === aktuell.id),
        style: "justify-content: flex-start; flex-direction: column; align-items: flex-start; padding: 8px 12px; text-align: left; min-height: 56px",
        onclick: () => waehlen(p),
    }, h("span", { style: "font-weight: 600" }, p.name, istVorlage(p) ? "" : " (eigenes)"), h("span", { class: "leise" }, abweichungenText(p))))), h("button", { class: "knopf", onclick: () => app.zeigeBlatt(regelnBearbeitenBlatt(app, runde, aktuell, waehlen)) }, `„${aktuell.name}“ ansehen und anpassen`), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen"));
}
/** Blatt: Profil ansehen und anpassen. Anpassen speichert immer ein eigenes Profil der Runde. */
export function regelnBearbeitenBlatt(app, runde, quelle, gespeichert) {
    // Spec 024: alte Profile mit den Standardwerten neuer Schalter (sonst wäre im Editor nichts gewählt).
    const schalter = structuredClone(vollstaendig(quelle).schalter);
    let name = istVorlage(quelle) ? `${quelle.name} (angepasst)` : quelle.name;
    const inhalt = h("div", { class: "gruppe" });
    const zeichne = () => {
        const entwurf = { ...quelle, schalter };
        const gruppen = [...new Set(SCHALTER.map((s) => s.gruppe))];
        inhalt.replaceChildren(h("h2", {}, quelle.name), h("p", { class: "leise", style: "margin: 0" }, abweichungenText(entwurf)), ...gruppen.map((g) => h("section", { class: "gruppe", "aria-label": g }, h("h3", { style: "font-size: 14px; color: var(--ink-muted); margin-top: 8px" }, g), SCHALTER.filter((s) => s.gruppe === g && (!s.nurWenn || schalter[s.nurWenn] === true)).map((s) => h("div", { class: "gruppe", style: "gap: 4px; padding: 6px 0; border-bottom: 1px solid var(--line)" }, h("div", { class: "zeile" }, h("span", { style: "flex-grow: 1; font-weight: 600" }, s.name, s.spass ? h("span", { class: "spass-schild" }, "Spaß") : null), s.wirktImSchreiber ? null : h("span", { class: "leise", style: "font-size: 13px; white-space: nowrap" }, "wirkt nur beim Live-Spielen")), 
        // Spec 037: Spaßregeln erklären sich mit einem Satz; mit Königssolo wird bei 5 Königen nicht neu gemischt.
        s.spass ? h("p", { class: "leise", style: "margin: 0" }, s.spass) : null, s.schluessel === "schmeissenKoenige" && schalter["soloKoenige"] === true
            ? h("p", { class: "leise", style: "margin: 0", "data-koenige-aus": "" }, "aus, solange Königssolo an ist") : null, s.art === "jaNein"
            ? h("div", { class: "segment", role: "group", "aria-label": s.name }, [true, false].map((w) => h("button", { "aria-pressed": String((schalter[s.schluessel] === true) === w), onclick: () => { schalter[s.schluessel] = w; zeichne(); } }, w ? "ja" : "nein")))
            : s.art === "menge"
                ? h("div", { class: "chips", role: "group", "aria-label": s.name }, (s.optionen ?? []).map((o) => {
                    const liste = Array.isArray(schalter[s.schluessel]) ? schalter[s.schluessel] : [];
                    const an = liste.includes(o.wert);
                    return h("button", { class: "wahl", "aria-pressed": String(an), onclick: () => { schalter[s.schluessel] = an ? liste.filter((x) => x !== o.wert) : [...liste, o.wert]; zeichne(); } }, o.text);
                }))
                : h("div", { class: "segment", role: "group", "aria-label": s.name }, (s.optionen ?? []).map((o) => h("button", {
                    "aria-pressed": String(schalterText(s, schalter[s.schluessel]) === o.text),
                    disabled: s.schluessel === "schmeissenKoenige" && schalter["soloKoenige"] === true,
                    onclick: () => { schalter[s.schluessel] = o.wert; zeichne(); },
                }, o.text))))))), h("label", { for: "profilname" }, "Name des Profils"), h("input", { type: "text", id: "profilname", maxlength: 40, value: name, oninput: (e) => { name = e.target.value; } }), h("button", {
            class: "knopf haupt",
            onclick: async () => {
                const sauber = name.trim() || "Eigene Regeln";
                const profil = istVorlage(quelle)
                    ? { id: app.neueId(), name: sauber, version: 1, schalter }
                    : { id: quelle.id, name: sauber, version: quelle.version + 1, schalter };
                if (await app.speichere("profilGespeichert", { profil }, { runde: runde.id })) {
                    merkeProfil(runde.id, profil);
                    app.zeigeBlatt(null);
                    gespeichert(profil);
                }
            },
        }, "Als eigenes Profil speichern"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
    };
    zeichne();
    return inhalt;
}
// ---------- Spec 038: Regeln für heute ----------
const gross = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** So viele Zeilen zeigt die Karte höchstens (390×844 ohne Scrollen); der Rest steht unter „Alle Regeln ansehen“. */
export const MAX_REGELZEILEN = 6;
/**
 * Karte „Regeln für heute“ (Gastgeber in der Wartestube, Gast vor dem ersten Spiel). `vorher`: Regeln, denen der Gast
 * schon zugestimmt hatte – geänderte Zeilen stehen dann mit „neu:“ vorn. `rechts`: z. B. „Ändern“; `unten`: Satz oder „Passt“.
 */
export function regelnFuerHeuteKarte(app, profil, o = {}) {
    const max = o.max ?? MAX_REGELZEILEN;
    const alle = regelZeilen(profil, o.vorher ?? null);
    // Geänderte Zeilen haben Vorrang und stehen in einem eigenen Block; unter „außer:“ stehen nur echte Abweichungen.
    const neu = alle.filter((z) => z.neu).slice(0, max);
    const rest = alle.filter((z) => !z.neu).slice(0, max - neu.length);
    const weitere = alle.length - neu.length - rest.length;
    const zeile = (z) => h("li", { "data-regel": z.schluessel, ...(z.neu ? { "data-neu": "" } : {}) }, z.neu ? [h("b", { class: "regel-neu" }, "neu: "), gross(z.text), z.abweichend ? "" : " (wie DDV)"] : gross(z.text));
    return h("section", { class: "karte regeln-heute", "aria-labelledby": "regeln-heute-titel", "data-regeln-heute": "" }, h("div", { class: "zeile" }, h("h2", { id: "regeln-heute-titel", class: "regeln-titel" }, "Regeln für heute: ", h("span", { "data-profilname": "" }, profil.name)), o.rechts ?? null), neu.length > 0 ? h("ul", { class: "regel-liste", "data-geaendert": "" }, neu.map(zeile)) : null, !alle.some((z) => z.abweichend)
        ? h("p", { style: "margin: 0" }, "Genau nach DDV-Turnierregeln.")
        : rest.length > 0 ? [
            h("p", { class: "leise", style: "margin: 0" }, neu.length > 0 ? "Sonst wie DDV-Turnier, außer:" : "Wie DDV-Turnier, außer:"),
            h("ul", { class: "regel-liste" }, rest.map(zeile)),
        ] : null, h("button", { class: "knopf text regeln-alle", "data-fokus": "alle-regeln", onclick: () => app.zeigeBlatt(regelnAnsehenBlatt(app, profil)) }, weitere > 0 ? `Alle Regeln ansehen (${weitere} weitere)` : "Alle Regeln ansehen"), ...(o.unten ?? []));
}
/** Spec 038: Alle Regeln eines Profils zum Lesen, nach Gruppen wie im Regel-Editor. Abweichungen von DDV sind fett. */
export function regelnAnsehenBlatt(app, profil) {
    const v = vollstaendig(profil);
    const abweichend = new Set(regelZeilen(profil).map((z) => z.schluessel));
    const gruppen = [...new Set(SCHALTER.map((s) => s.gruppe))];
    return h("div", { class: "gruppe", "data-alle-regeln": "" }, h("div", { class: "blatt-kopf" }, h("h2", {}, `Alle Regeln: ${profil.name}`), h("button", { class: "knopf text", "data-fokus": "alle-regeln-schliessen", onclick: () => app.zeigeBlatt(null) }, "Schließen")), h("p", { class: "leise", style: "margin: 0" }, abweichend.size === 0 ? "Genau nach DDV-Turnierregeln." : "Fett: anders als in den Turnierregeln des Doppelkopf-Verbands (DDV)."), gruppen.map((g) => {
        const zeilen = SCHALTER.filter((s) => s.gruppe === g && (!s.nurWenn || v.schalter[s.nurWenn] === true)
            && !(s.schluessel === "schmeissenKoenige" && v.schalter["soloKoenige"] === true));
        return zeilen.length === 0 ? null : h("section", { "aria-label": g }, h("h3", { style: "font-size: 14px; color: var(--ink-muted); margin: 8px 0 4px" }, g), h("ul", { class: "regel-liste" }, zeilen.map((s) => {
            const text = gross(regelSatz(s.schluessel, v.schalter[s.schluessel], v));
            return h("li", { "data-regel": s.schluessel }, abweichend.has(s.schluessel) ? h("b", {}, text) : text);
        })));
    }));
}
//# sourceMappingURL=regeln.js.map
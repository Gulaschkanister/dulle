// Tisch eröffnen (Spec 010, 030; Mockup „Tisch eröffnen“): eigener Spieler, Regeln, je Platz eine Einladung per QR
// oder ein Link für alle.
import { kiPlatzBlatt, kiText } from "../staerke.js";
import { PLAETZE } from "../../netz/gastgeber.js";
import { leseLokal, schreibeLokal } from "../app.js";
import { filzkopf, kopf, meldung, spielerName } from "../bausteine.js";
import { h } from "../dom.js";
import { qrCode, scanne } from "../qr.js";
import { abweichungenText, merkeProfil, regelnFuerHeuteKarte, regelnWahlBlatt, zuletztGenutzt } from "../regeln.js";
import { beendenBlatt, kommtSelbst } from "./spieltisch.js";
import { appVersion, gastgeberVerbindung } from "../tisch.js";
import { detailsBlock, jaNein } from "../verbindungsHilfe.js";
import { abendBeenden, antwortUebernehmen, direktFehlerBeimGastgeber, einladen, eroeffne, eroeffneFuerAbend, mitEchtenKartenWeiter, ohneTurnNachUebernahme, raumOffen, tisch, tischLink, turnEingetragen } from "../tisch.js";
import { vollbildAn, vollbildSinnvoll } from "../vollbild.js";
const ICH = (rundeId) => `dulle.ich.${rundeId}`;
/** Spec 030: zuletzt gewählter Weg zum Einladen. */
const WEG = "dulle.einladungsweg";
async function teileLink(app, link) {
    try {
        if (typeof navigator.share === "function") {
            await navigator.share({ title: "Doppelkopf", text: "Komm an unseren Tisch:", url: link });
            return;
        }
        await navigator.clipboard.writeText(link);
        app.melde("Link kopiert. Jetzt in die Gruppe einfügen.", "info");
    }
    catch (fehler) {
        if (fehler.name !== "AbortError")
            app.melde("Teilen ging nicht. Den Link oben markieren und kopieren.");
    }
}
let profilWahl = null;
const qrCache = new Map();
const scannerStopp = new Map();
/** QR-Code asynchron einsetzen; dasselbe Element bleibt über Neuzeichnen hinweg erhalten. */
function qrPlatzhalter(text, beschriftung) {
    const fertig = qrCache.get(text);
    if (fertig)
        return fertig;
    const platz = h("div", { class: "qr qr-laedt" }, "QR-Code wird erstellt …");
    void qrCode(text, beschriftung).then((el) => { qrCache.set(text, el); platz.replaceWith(el); });
    return platz;
}
/** Spec 017 (Live-Test): Seit wann wartet dieser Link auf das Internet? Danach gibt es einen Ausweg. */
const linkSeit = new Map();
const LINK_GEDULD_MS = 15_000;
let linkPruefung = null;
let zuletztGezeigt = false;
/** Spec 030: ein Link für den ganzen Tisch, Raum-ID und Passwort nur im `#fragment`. */
function linkKarte(app, hauptsache) {
    const link = tischLink() ?? "";
    const offen = raumOffen();
    if (!linkSeit.has(link)) {
        linkSeit.set(link, Date.now());
        setTimeout(() => { if (!raumOffen() && location.hash.includes("/am-handy"))
            app.zeichne(); }, LINK_GEDULD_MS + 100);
    }
    const zaeh = !offen && Date.now() - linkSeit.get(link) >= LINK_GEDULD_MS;
    // Erreichbarkeit ändert sich ohne eigenes Ereignis: nur hier, im Link-Weg, nachsehen und bei Änderung neu zeichnen
    // (im QR-Weg nie: Neuzeichnen klappt dort „Code als Text“ wieder zu).
    zuletztGezeigt = offen;
    linkPruefung ??= setInterval(() => {
        // Nur solange die Link-Karte im Bild ist; im QR-Weg nie neu zeichnen (dort klappte „Code als Text“ sonst zu).
        if (!location.hash.includes("/am-handy") || !document.querySelector("[data-raum]")) {
            clearInterval(linkPruefung);
            linkPruefung = null;
            return;
        }
        if (raumOffen() !== zuletztGezeigt)
            app.zeichne();
    }, 1000);
    // Spec 017: Der Link als QR-Code: Am Tisch scannt jeder ihn einmal mit der Kamera, ohne Antwort-Code zurück.
    return h("section", { class: "karte einladung", "aria-label": "Einladungslink" }, h("strong", {}, "Ein Link für alle"), h("button", { class: hauptsache ? "knopf haupt" : "knopf", "data-fokus": "link-teilen", onclick: () => void teileLink(app, link) }, "Link teilen"), 
    // Der Link steht sofort fest; wer früh scannt, wartet beim Beitreten kurz, bis der Tisch im Internet erreichbar ist.
    link ? [qrPlatzhalter(link, "QR-Code mit dem Einladungslink"),
        h("p", { class: "leise", style: "margin: 0; text-align: center" }, "Am Tisch: mit der Kamera scannen oder in Dulle „Einladung scannen“.")] : null, h("details", {}, h("summary", {}, "Link als Text"), h("textarea", { readonly: true, rows: 3, id: "tisch-link", "aria-label": "Einladungslink" }, link)), h("p", { class: "leise", style: "margin: 0", role: "status", "data-raum": offen ? "offen" : "zu", "data-mit-turn": gastgeberVerbindung().mitTurn ? "ja" : "nein" }, offen ? "Wer den Link antippt, kommt direkt an den Tisch. Wer ihn hat, kann sich dazusetzen. Gib ihn nur an eure Runde."
        : navigator.onLine ? "Der Tisch wird im Internet erreichbar gemacht …" : "Ohne Internet geht nur der QR-Tausch."), 
    // Spec 021 D: Schläft das Handy des Gastgebers, ist der Raum weg.
    offen ? h("p", { class: "hinweis info", role: "note", style: "margin: 0", "data-wach-hinweis": "" }, "Nach dem Teilen zurück hierher und die App offen lassen, bis alle sitzen. Ist sie im Hintergrund oder der Bildschirm aus, kommen die anderen nicht an den Tisch.") : null, zaeh || !navigator.onLine ? h("div", { class: "hinweis info", role: "note", "data-link-zaeh": "" }, h("span", { style: "flex-grow: 1" }, "Klappt es über das Internet nicht? Im selben WLAN geht es auch ohne."), h("button", { class: "knopf", "data-fokus": "weg-ohne-internet", onclick: () => { schreibeLokal(WEG, "qr"); app.zeichne(); } }, "Ohne Internet (QR)")) : null);
}
/** Spec 016: Was fehlt bis zum Start, statt nur „Starten, sobald alle vier sitzen“. */
function startText(frei, waehlen = 0, perLink = false) {
    if (frei === 0)
        return waehlen === 1 ? "Ein Gast wählt sich noch aus" : "Gäste wählen sich noch aus";
    // Spec 017 (Live-Test): Per Link gibt es keinen Einladen-Knopf je Platz, eingeladen wird über den Link.
    const wie = perLink ? "Link teilen oder mit KI besetzen" : "einladen oder mit KI besetzen";
    return frei === 1 ? `Noch 1 Platz frei: ${wie}` : `Noch ${frei} Plätze frei: ${wie}`;
}
/** Spec 038: „Startet, sobald Mara ‚Passt‘ getippt hat“ (mehrere: „Mara und Ben … haben“), Reihenfolge wie die Plätze. */
export function wartetAufZustimmung(namen) {
    const wer = namen.length <= 1 ? namen[0] ?? "" : `${namen.slice(0, -1).join(", ")} und ${namen[namen.length - 1]}`;
    return `Startet, sobald ${wer} „Passt“ getippt ${namen.length > 1 ? "haben" : "hat"}`;
}
export function tischEroeffnen(app, teile) {
    const r = app.runde(teile[1] ?? "");
    if (!r)
        return h("div", { class: "seite" }, kopf("Runde nicht gefunden", null));
    // Spec 026: Wizard gibt es nur als Schreiber; Doppelkopf-Wege einer Wizard-Runde führen zur Runde.
    if (r.spiel === "wizard") {
        return h("div", { class: "seite" }, kopf("Hier wird Wizard gespielt", r.name), h("p", { class: "leise" }, "Wizard spielt ihr mit echten Karten, Dulle schreibt mit. Live am Handy gibt es nur Doppelkopf."), h("a", { class: "knopf haupt", href: `#/runde/${r.id}` }, "Zur Runde"));
    }
    const t = tisch();
    // Spec 016: `#/runde/<id>/am-handy/<abend>` eröffnet den Tisch für einen offenen Abend (Plätze und Regeln stehen schon).
    const abend = teile[3] ? r.sitzungen[teile[3]] : undefined;
    // ---------- Schritt 1 für einen offenen Abend: nur noch, wer du bist ----------
    if (abend && (!t?.gastgeber || t.gastgeber.sitzungId !== abend.id)) {
        if (abend.abgeschlossen || !app.istHier(abend.schreibendesGeraet, r.id)) {
            return h("div", { class: "seite" }, kopf("Live spielen", `#/abend/${abend.id}`), h("p", {}, "Diesen Abend schreibt ein anderes Gerät oder er ist abgeschlossen. Live weiterspielen geht nur dort."));
        }
        const menschen = abend.plaetze.flatMap((p) => (p.art === "mensch" ? [p.spielerId] : []));
        const gemerkt = leseLokal(ICH(r.id));
        const ich = menschen.length === 1 ? menschen[0] : gemerkt && menschen.includes(gemerkt) ? gemerkt : undefined;
        return h("div", { class: "seite" }, filzkopf("Live spielen", `${r.name} · Spiel ${abend.naechsteNr} wird ausgeteilt`, { rechts: h("a", { class: "knopf", href: `#/abend/${abend.id}` }, "Abbrechen") }), meldung(app), h("section", { class: "gruppe" }, h("h2", { id: "ich-titel" }, "Wer bist du?"), h("div", { class: "raster-2", role: "group", "aria-labelledby": "ich-titel" }, menschen.map((id) => h("button", {
            class: "wahl", "aria-pressed": String(id === ich), "data-fokus": `ich-${id}`,
            onclick: () => { schreibeLokal(ICH(r.id), id); app.zeichne(); },
        }, spielerName(r, id))))), h("div", { class: "karte" }, h("div", { style: "font-weight: 600" }, `Regeln: ${abend.profil.name}`), h("div", { class: "leise" }, "Wie bisher an diesem Abend. Die Plätze bleiben, wie sie sind.")), h("p", { class: "leise", style: "margin: 0" }, "Danach lädst du die anderen ein: per Link (auch als QR-Code zum Scannen) oder ohne Internet per QR-Tausch."), h("div", { class: "dehnen" }), h("button", {
            class: "knopf haupt", disabled: !ich, "data-fokus": "eroeffnen",
            onclick: async () => { const f2 = await eroeffneFuerAbend(app, abend.id, ich); if (f2)
                app.melde(f2); app.zeichne(); },
        }, "Tisch eröffnen"));
    }
    // ---------- Schritt 1: wer bin ich, welche Regeln ----------
    if (!t?.gastgeber || t.rundeId !== r.id) {
        if (profilWahl?.rundeId !== r.id)
            profilWahl = { rundeId: r.id, profil: zuletztGenutzt(r) };
        const profil = profilWahl.profil;
        const spieler = Object.values(r.spieler).filter((s) => !s.ausgeblendet && !s.zusammengefuehrtIn).sort((a, b) => a.name.localeCompare(b.name, "de"));
        // Spec 017 (Live-Test): Steht nur ein Name in der Runde, ist er gleich gewählt.
        const gemerkt = leseLokal(ICH(r.id));
        const ich = gemerkt && spieler.some((s) => s.id === gemerkt) ? gemerkt : spieler.length === 1 ? spieler[0].id : null;
        return h("div", { class: "seite" }, filzkopf("Tisch eröffnen", `${r.name} · du spielst ganz normal mit`, { rechts: h("a", { class: "knopf", href: `#/runde/${r.id}` }, "Abbrechen") }), meldung(app), h("section", { class: "gruppe" }, h("h2", { id: "ich-titel" }, "Wer bist du?"), h("div", { class: "raster-2", role: "group", "aria-labelledby": "ich-titel" }, spieler.map((s) => h("button", {
            class: "wahl", "aria-pressed": String(s.id === ich), "data-fokus": `ich-${s.id}`,
            onclick: () => { schreibeLokal(ICH(r.id), s.id); app.zeichne(); },
        }, s.name)))), h("div", { class: "karte zeile" }, h("div", { style: "flex-grow: 1" }, h("div", { style: "font-weight: 600" }, `Regeln: ${profil.name}`), h("div", { class: "leise" }, abweichungenText(profil))), h("button", {
            class: "knopf",
            onclick: () => app.zeigeBlatt(regelnWahlBlatt(app, r, profil, "Regeln für diesen Tisch", (p) => { profilWahl = { rundeId: r.id, profil: p }; app.zeigeBlatt(null); })),
        }, "Ändern")), h("p", { class: "leise", style: "margin: 0" }, "Danach lädst du ein: per Link (auch als QR-Code zum Scannen) oder ohne Internet per QR-Tausch im selben WLAN."), h("div", { class: "dehnen" }), h("button", {
            class: "knopf haupt", disabled: !ich || !r.spieler[ich], "data-fokus": "eroeffnen",
            onclick: async () => { merkeProfil(r.id, profil); await eroeffne(app, r.id, profil, ich); app.zeichne(); },
        }, ich && r.spieler[ich] ? "Tisch eröffnen" : "Wähle zuerst dich aus"));
    }
    // ---------- Schritt 2: Plätze und Einladungen ----------
    const g = t.gastgeber;
    const z = g.zustand;
    // Spec 017: Mit Internet ist der Link der einfachste Weg; der QR-Tausch bleibt für „ohne Internet“.
    const gemerkterWeg = leseLokal(WEG);
    const weg = gemerkterWeg === "link" || gemerkterWeg === "qr" ? gemerkterWeg : navigator.onLine ? "link" : "qr";
    const name = (id) => (id ? spielerName(r, id) : null);
    const laeuft = g.sitzungId !== null;
    const alleDa = g.alleSitzen() && PLAETZE.every((p) => p === z.eigenerPlatz || g.verbunden(p));
    // Spec 038: Vor dem ersten Spiel wartet der Start, bis alle „Passt“ getippt haben.
    const fehlt = g.fehlendeZustimmung();
    const bereit = alleDa && fehlt.length === 0;
    const info = g.tischInfo(null);
    // Spec 016: Ein Abend, der mit echten Karten begann, hat noch kein Live-Spiel: Wer fehlt, ist noch nicht da, nicht „weg“.
    const schonLive = g.schonLive();
    // Spec 012: verwaiste Plätze (Neuladen, Übernahme, Verbindung weg) und Ersatz.
    const wegListe = PLAETZE.filter((p) => p !== z.eigenerPlatz && info.plaetze[p - 1].zustand === "weg");
    const seit = (zeit) => {
        const sek = Math.max(0, Math.floor((Date.now() - (zeit ?? Date.now())) / 1000));
        return `${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, "0")}`;
    };
    const platzZeile = (p) => {
        const sitz = z.plaetze[p - 1];
        const ich = p === z.eigenerPlatz;
        const verbunden = ich || g.verbunden(p);
        const e = t.einladungen.get(p);
        const ersatz = info.ersatzFuer === p;
        const ki = info.plaetze[p - 1].ki;
        const kommt = !ich && !verbunden && kommtSelbst(info, info.plaetze[p - 1]);
        // Spec 038: Vor dem ersten Spiel zeigt der Platz eines Gasts, ob er den Regeln zugestimmt hat.
        const regeln = !laeuft && !ich && !ki && verbunden && !!sitz.spielerId && !info.plaetze[p - 1].zurueckgeholt ? (g.regelnOk(p) ? "ok" : "offen") : null;
        const status = ich ? "du" : ki === "platz" ? kiText(info.plaetze[p - 1].staerke) : ki === "fuer" ? "KI spielt" : verbunden && sitz.spielerId && !info.plaetze[p - 1].zurueckgeholt ? "verbunden" : verbunden ? "wählt sich aus" : e?.annehmen ? "wartet auf Antwort"
            : ersatz ? "Ersatz gesucht" : kommt ? "kommt über das Internet zurück …" : sitz.spielerId && !schonLive ? "noch nicht da" : sitz.spielerId ? `weg · ${seit(info.plaetze[p - 1].wegSeit)}` : "frei";
        const knopf = ersatz ? "Ersatz einladen" : sitz.spielerId && laeuft && schonLive ? `${name(sitz.spielerId)} zurückholen` : sitz.spielerId && laeuft ? `${name(sitz.spielerId)} einladen` : sitz.spielerId ? "Neu einladen" : "Einladen";
        return h("div", { class: "platz-zeile", "data-platz": p, "data-status": ki === "platz" ? "KI" : status.startsWith("weg") || kommt || status === "noch nicht da" ? "weg" : status, ...(regeln ? { "data-regeln": regeln } : {}) }, h("span", { class: "platz-nr" }, String(p)), h("span", { class: "platz-name" }, name(sitz.spielerId) ?? "Platz frei"), 
        // Spec 018: Am Platz steht „da“ wie in der Ansicht der Mitspieler (data-status bleibt „verbunden“).
        h("span", { class: `platz-status ${verbunden && regeln !== "offen" ? "ok" : ""}` }, regeln === "ok" ? "Regeln ok" : regeln === "offen" ? "liest die Regeln …" : status === "verbunden" ? "da" : status), 
        // Spec 017: Knöpfe gemeinsam; wird es eng, brechen sie unter den Namen um (statt „Platz frei“ zu zerquetschen).
        h("span", { class: "platz-aktionen" }, weg === "qr" && !ich && !kommt && (!verbunden || ki === "fuer") ? h("button", { class: "knopf", "data-fokus": `einladen-${p}`, onclick: () => void einladen(app, p) }, knopf) : null, 
        // Spec 013/016: freier Platz vor dem Start mit KI besetzen (bis zu drei), und wieder freigeben.
        !laeuft && !sitz.spielerId
            ? h("button", { class: "knopf", "data-fokus": `ki-${p}`, "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(kiPlatzBlatt(app, g, p)) }, "Mit KI besetzen") : null, !laeuft && ki === "platz" ? h("button", { class: "knopf text", "data-fokus": `ki-weg-${p}`, onclick: () => { g.entferneKi(p); app.zeichne(); } }, "KI entfernen") : null));
    };
    const einladungKarte = (p) => {
        const e = t.einladungen.get(p);
        if (!e || (g.verbunden(p) && info.plaetze[p - 1].ki !== "fuer"))
            return null;
        const sitz = z.plaetze[p - 1];
        const scanZiel = h("div", { class: "scan-ziel" });
        const feld = h("textarea", { id: `antwort-${p}`, rows: 2, placeholder: "Antwort-Code hier einfügen", "aria-label": `Antwort-Code für Platz ${p}` });
        if (!e.link)
            return h("section", { class: "karte" }, h("strong", {}, `Einladung für Platz ${p}`), e.fehler ? h("p", { class: "hinweis fehler" }, e.fehler) : h("p", { class: "leise" }, "Verbindungsangebot wird erstellt …"));
        return h("section", { class: "karte einladung", "aria-label": `Einladung für Platz ${p}` }, h("strong", {}, `Einladung für Platz ${p}${sitz.spielerId ? ` (${name(sitz.spielerId)})` : ""}`), e.annehmen ? [
            qrPlatzhalter(e.link, `QR-Code mit der Einladung für Platz ${p}`),
            h("p", { class: "leise", style: "margin: 0; text-align: center" }, "Mitspieler scannt diese Einladung mit der Kamera oder in Dulle („Einladung scannen“) und zeigt dir dann seinen Antwort-Code."),
            h("button", {
                class: "knopf haupt", "data-fokus": `scannen-${p}`,
                onclick: async () => {
                    scannerStopp.get(p)?.();
                    scannerStopp.set(p, await scanne(scanZiel, (text) => void antwortUebernehmen(app, p, text), (m) => app.melde(m)));
                },
            }, "Antwort scannen"),
            scanZiel,
            h("details", {}, h("summary", {}, "Code als Text (ohne Kamera)"), h("textarea", { readonly: true, rows: 3, id: `einladung-${p}`, "aria-label": `Einladungs-Link für Platz ${p}` }, e.link), feld, h("button", { class: "knopf", "data-fokus": `uebernehmen-${p}`, onclick: () => void antwortUebernehmen(app, p, feld.value) }, "Antwort übernehmen")),
        ] : h("p", { class: "leise" }, "Antwort übernommen, Verbindung wird aufgebaut …"), e.fehler ? h("p", { class: "hinweis fehler", role: "alert" }, e.fehler) : null);
    };
    return h("div", { class: "seite" }, filzkopf(`${name(z.plaetze[z.eigenerPlatz - 1]?.spielerId ?? null) ?? "Dein"}s Tisch`, `${r.name} · Mitspieler einladen`, {
        rechts: h("a", { class: "knopf", href: `#/runde/${r.id}` }, "Zur Runde"),
    }), meldung(app), verbindungsHinweise(app), 
    // Spec 038: Vor dem ersten Spiel stehen die Regeln oben; ändern setzt alle Zustimmungen zurück.
    // Beim Gastgeber kurz (3 Zeilen): Einladen und Platzliste brauchen den Platz, der Rest steht unter „Alle Regeln ansehen“.
    laeuft ? null : regelnFuerHeuteKarte(app, g.profil, {
        max: 3,
        rechts: h("button", {
            class: "knopf", "data-fokus": "regeln-aendern", "aria-label": "Regeln ändern",
            onclick: () => app.zeigeBlatt(regelnWahlBlatt(app, r, g.profil, "Regeln für heute", (p) => {
                const f = g.aendereProfil(p);
                if (f)
                    app.melde(f);
                else
                    merkeProfil(r.id, p);
                app.zeigeBlatt(null);
                app.zeichne();
            })),
        }, "Ändern"),
    }), h("div", { class: "segment", role: "group", "aria-label": "Einladen" }, [["link", "Per Link (Internet)"], ["qr", "Ohne Internet (QR)"]].map(([id, text]) => h("button", {
        "aria-pressed": String(weg === id), "data-fokus": `weg-${id}`, onclick: () => { schreibeLokal(WEG, id); app.zeichne(); },
    }, text))), weg === "link" ? linkKarte(app, !bereit && !laeuft) : null, h("section", { class: "plaetze", "aria-label": "Plätze am Tisch" }, PLAETZE.map(platzZeile)), 
    // Spec 021 G4: Hinweise an den Gastgeber (z. B. „12 Einträge von Ben übernommen“) stehen hier, bis gespielt wird.
    t?.client?.hinweis ? h("p", { class: "hinweis info", role: "status", style: "margin: 0", "data-gastgeber-hinweis": "" }, t.client.hinweis) : null, 
    // Mehrere weg (z. B. nach eigenem Neuladen): alle Einladungen auf einmal, die QR-Codes stehen untereinander.
    wegListe.filter((p) => !t.einladungen.get(p)?.annehmen).length > 1
        ? h("button", { class: "knopf", "data-fokus": "alle-zurueckholen", onclick: () => { for (const p of wegListe)
                void einladen(app, p); } }, schonLive ? "Alle zurückholen" : "Alle einladen") : null, weg === "qr" ? PLAETZE.map(einladungKarte) : null, h("p", { class: "leise", style: "margin: 0" }, weg === "qr"
        ? "Gespielt wird im Uhrzeigersinn nach Platznummer. Keine Verbindung? Gäste-WLANs blockieren das oft, ein Handy-Hotspot hilft."
        : "Gespielt wird im Uhrzeigersinn nach Platznummer. Wer zuerst kommt, sitzt auf dem ersten freien Platz."), h("div", { class: "dehnen" }), 
    // Spec 016: Kommt einer nicht, geht der Abend mit echten Karten weiter (ohne KI).
    // Spec 035: Sonst beendet der Gastgeber den Abend für alle wie im Menü (die Gäste sehen „Abend beendet“); ist er schon
    // beendet, geht es ohne Rückfrage zur Abrechnung.
    laeuft && !g.spiel && info.beendet
        ? h("button", { class: "knopf haupt", "data-fokus": "zur-abrechnung", onclick: () => abendBeenden(app) }, "Zur Abrechnung")
        : laeuft && !g.spiel && info.eintragenMoeglich
            ? h("button", { class: "knopf", "data-fokus": "doch-echte-karten", onclick: async () => { const f2 = await mitEchtenKartenWeiter(app); if (f2)
                    app.melde(f2); } }, "Doch mit echten Karten")
            : laeuft && !g.spiel
                ? h("button", { class: "knopf", "data-fokus": "abend-beenden", onclick: () => app.zeigeBlatt(beendenBlatt(app, false)) }, "Abend beenden …")
                : null, laeuft && !g.spiel && info.beendet ? null
        : laeuft && !g.spiel
            // Nach einer Übernahme liegt kein Spiel auf dem Tisch: neu geben, sobald alle wieder da sind.
            ? h("button", {
                class: "knopf haupt", disabled: !bereit, "data-fokus": "weiter-spielen",
                onclick: async () => { if (vollbildSinnvoll(app.alsApp))
                    vollbildAn(); await g.naechstesSpiel(); app.geheZu("/tisch"); },
            }, bereit ? "Weiter spielen" : schonLive ? "Weiter, sobald alle wieder da sind" : `Spiel ${r.sitzungen[g.sitzungId]?.naechsteNr ?? ""} austeilen, sobald alle da sind`)
            : laeuft
                ? h("a", { class: "knopf haupt", href: "#/tisch", "data-fokus": "zum-tisch" }, "Zurück an den Tisch")
                : h("button", {
                    // Spec 038 (UI): Der Startknopf bleibt hochkant unten im Bild – er sagt, auf wen gewartet wird.
                    class: "knopf haupt start-fest", disabled: !bereit, "data-fokus": "starten",
                    onclick: async () => { if (vollbildSinnvoll(app.alsApp))
                        vollbildAn(); const f = await g.starte(); if (f)
                        app.melde(f);
                    else
                        app.geheZu("/tisch"); },
                }, bereit ? "Spiel starten" : alleDa ? wartetAufZustimmung(fehlt.map((p) => name(z.plaetze[p - 1].spielerId) ?? `Platz ${p}`)) : startText(PLAETZE.filter((p) => p !== z.eigenerPlatz && !g.verbunden(p)).length, PLAETZE.filter((p) => g.verbunden(p) && !z.plaetze[p - 1].spielerId).length, weg === "link")));
}
/** Spec 019 B und F: Gast kam nicht durch (direkte Verbindung gescheitert); neues Gastgeber-Gerät ohne TURN. */
function verbindungsHinweise(app) {
    const zuTurn = (pruefen) => h("a", { class: "knopf", href: "#/einstellungen/verbindung", "data-fokus": "turn-eintragen" }, pruefen ? "TURN-Eintrag prüfen" : "TURN eintragen");
    const liste = [];
    const fehler = direktFehlerBeimGastgeber();
    if (fehler) {
        const wer = fehler.anzahl === 1 ? "Jemand hat den Link geöffnet, kam aber nicht durch" : `${fehler.anzahl}-mal hat jemand den Link geöffnet und kam nicht durch`;
        const meldung = fehler.mitTurn
            ? `${wer}: Eure Netze lassen keine direkte Verbindung zu, auch nicht über deinen TURN-Server. Prüfe den Eintrag.`
            : `${wer}: Eure Netze lassen keine direkte Verbindung zu. Abhilfe: einen TURN-Server eintragen. Für heute Abend: alle ins selbe WLAN oder über einen Handy-Hotspot.`;
        const v = gastgeberVerbindung();
        liste.push(h("div", { class: "hinweis fehler untereinander", role: "alert", "data-direkt-fehler": "" }, h("span", { style: "flex-grow: 1" }, meldung), zuTurn(fehler.mitTurn)));
        liste.push(detailsBlock(app, "Gastgeber", meldung, [
            ["Vermittler verbunden", v.vermittler ? `${v.vermittler.verbunden} von ${v.vermittler.gesamt}` : "unbekannt"],
            ["Nicht durchgekommen", String(v.fehlschlaege)],
            ["TURN-Server auf diesem Handy", jaNein(turnEingetragen())],
            ["Tisch mit TURN-Server geöffnet", jaNein(v.mitTurn)],
            ["App-Version", appVersion() ?? "unbekannt"],
        ]));
    }
    if (ohneTurnNachUebernahme()) {
        liste.push(h("div", { class: "hinweis info untereinander", role: "note", "data-ohne-turn": "" }, h("span", { style: "flex-grow: 1" }, "Auf diesem Handy ist kein TURN-Server eingetragen. Wer in einem anderen Netz sitzt, kommt nach einer Trennung vielleicht nicht zurück."), zuTurn(false)));
    }
    return liste;
}
//# sourceMappingURL=tischEroeffnen.js.map
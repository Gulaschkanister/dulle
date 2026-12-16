// Wiederkehrende Bausteine der Bildschirme.
import { leseLokal, schreibeLokal } from "./app.js";
import { h } from "./dom.js";
import { androidBrowserVon, geraetVon, startHinweisZeigen } from "./installHilfe.js";
const HINWEIS_EINGEKLAPPT = "dulle.hinweisEingeklappt";
export function kopf(titel, unterzeile, rechts) {
    return h("header", { class: "kopf" }, h("div", { class: "titel" }, h("h1", {}, titel), unterzeile ? h("div", { class: "unterzeile" }, unterzeile) : null), rechts ?? null);
}
const SYM = {
    herz: "M12 21s-7.6-4.7-9.7-9.3C.8 8.3 3 4.4 6.7 4.4c2.2 0 3.8 1.3 5.3 3.3 1.5-2 3.1-3.3 5.3-3.3 3.7 0 5.9 3.9 4.4 7.3C19.6 16.3 12 21 12 21z",
    karo: "M12 2l8.2 10L12 22 3.8 12z",
    kreuz: "M12 2.6a4.2 4.2 0 0 0-3.4 6.7 4.2 4.2 0 1 0 2.6 7.1c-.3 2.2-1.2 3.7-2.7 4.6h7c-1.5-.9-2.4-2.4-2.7-4.6a4.2 4.2 0 1 0 2.6-7.1A4.2 4.2 0 0 0 12 2.6z",
};
function miniKarte(rang, symbol, farbe, x, y, drehung) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const pfad = document.createElementNS("http://www.w3.org/2000/svg", "path");
    pfad.setAttribute("d", symbol);
    pfad.setAttribute("fill", farbe);
    svg.appendChild(pfad);
    return h("div", { class: "mini-karte", style: `left: ${x}px; top: ${y}px; transform: rotate(${drehung}deg)` }, h("span", { style: `color: ${farbe}` }, rang), svg);
}
/** Kartenmotiv im Filzkopf: Kreuz-Dame, Fuchs, Dulle. Rein dekorativ. */
function kartenMotiv() {
    return h("div", { class: "karten-motiv", "aria-hidden": "true" }, miniKarte("D", SYM.kreuz, "#1C1A16", 14, 18, -14), miniKarte("A", SYM.karo, "#C0281F", 48, 8, -2), miniKarte("10", SYM.herz, "#C0281F", 84, 16, 12));
}
/** Filzkopf (Spec 006): Filzfläche, Titel in Fraunces, Knöpfe als Umriss, optional Kartenmotiv. */
export function filzkopf(titel, unterzeile, o = {}) {
    return h("header", { class: `filzkopf${o.motiv ? "" : " schmal"}${o.mitBlock ? " mit-block" : ""}` }, o.motiv ? kartenMotiv() : null, o.bild ?? null, h("div", { class: "titel" }, h("h1", {}, titel), unterzeile ? h("div", { class: "unterzeile" }, unterzeile) : null), o.rechts ? h("div", { class: "rechts" }, o.rechts) : null, o.aktionen ? h("div", { class: "aktionen" }, o.aktionen) : null);
}
/** Dauer eines Bewegungs-Tokens in ms; 0 bei reduzierter Bewegung (tokens.css setzt dann 0ms). */
export function bewegungMs(token) {
    const wert = getComputedStyle(document.documentElement).getPropertyValue(`--motion-${token}`).trim();
    return Number.parseFloat(wert) || 0;
}
/** Zählt eine Zahl in einem Element von `von` auf `bis` hoch (Text, kein Layout). */
export function zaehleHoch(el, von, bis, format) {
    const dauer = bewegungMs("slow");
    if (dauer === 0 || von === bis) {
        el.textContent = format(bis);
        return;
    }
    const start = performance.now();
    const schritt = (jetzt) => {
        const anteil = Math.min(1, (jetzt - start) / dauer);
        const weich = 1 - (1 - anteil) ** 3;
        el.textContent = format(Math.round(von + (bis - von) * weich));
        if (anteil < 1 && el.isConnected)
            requestAnimationFrame(schritt);
    };
    el.textContent = format(von);
    requestAnimationFrame(schritt);
}
/** Spec 017: Kurzanleitung „So geht ein Abend“ (Startseite und Einstellungen › Hilfe). */
export function kurzanleitung(offen) {
    return h("details", { class: "kurzanleitung", ...(offen ? { open: true } : {}) }, h("summary", { "data-fokus": "kurzanleitung" }, "So geht ein Abend"), h("ol", {}, h("li", {}, h("b", {}, "Runde anlegen"), " (einmal): Name und Spieler."), h("li", {}, h("b", {}, "Abend beginnen"), ", live spielen, Tisch eröffnen und den Link teilen."), h("li", {}, "Die anderen öffnen den Link oder tippen auf „Einladung scannen“ und wählen sich aus. Gespielt wird reihum."), h("li", {}, h("b", {}, "Aufhören:"), " Menü › Abend beenden, dann in der Abrechnung „Abend abschließen“ und „Als Datei sichern“. Den Stand gibt es jederzeit unter „Stand“.")));
}
const INSTALL_WEG = "dulle.installHinweisWeg";
const INSTALL_TISCH_WEG = "dulle.installTischWeg";
/** Spec 042: Auf diesem Gerät wurde Dulle installiert (Browser meldete `appinstalled` oder die Zusage). Dann nicht mehr fragen. */
export const INSTALLIERT = "dulle.installiert";
/** Spec 042: Das Gerät, auf dem Dulle gerade läuft. */
export function geraet() {
    return geraetVon(navigator.userAgent, navigator.maxTouchPoints ?? 0);
}
/**
 * Spec 017/042: Hinweis zum Installieren auf der Startseite, schon beim ersten Besuch. „Später“ blendet ihn 14 Tage aus. Am
 * iPhone steht stattdessen der Hinweis gegen die 7-Tage-Löschung (`homeHinweis`), der dasselbe sagt.
 */
export function installHinweis(app) {
    if (app.alsApp || app.hinweisHomeBildschirm || leseLokal(INSTALLIERT))
        return null;
    if (!app.installAngebot && geraet() !== "android")
        return null;
    const weg = leseLokal(INSTALL_WEG);
    if (weg === true)
        schreibeLokal(INSTALL_WEG, Date.now());
    if (!startHinweisZeigen(weg === true ? Date.now() : weg, Date.now()))
        return null;
    return h("div", { class: "hinweis info install-start", role: "note", "data-install": "" }, geraet() === "pc"
        ? h("div", { class: "install-text" }, h("b", {}, "Dulle als App installieren. "), "Startet schneller und läuft ohne Internet.")
        : h("div", { class: "install-text" }, h("b", {}, "Dulle als App auf den Startbildschirm. "), "Ohne Browserleiste, startet schneller und läuft ohne Internet."), h("button", { class: "knopf", "data-fokus": "installieren", onclick: () => { if (app.installAngebot)
            void installieren(app);
        else
            app.zeigeBlatt(installBlatt(app)); } }, "Als App installieren"), h("button", { class: "knopf text leise", "data-fokus": "install-weg", onclick: () => { schreibeLokal(INSTALL_WEG, Date.now()); app.zeichne(); } }, "Später"));
}
/**
 * Spec 042: Kleiner Link für Gäste in der Wartestube (in der Kopfzeile, damit die Wartestube nicht höher wird). Nicht in der
 * installierten App und nicht mehr nach „Später“ für diesen Tisch.
 */
export function installLinkWartestube(app, tischId) {
    if (app.alsApp || leseLokal(INSTALLIERT) || leseLokal(INSTALL_TISCH_WEG) === tischId)
        return null;
    return h("button", {
        class: "kopf-link", "data-fokus": "install-wartestube", "data-install-wartestube": "", "aria-haspopup": app.installAngebot ? null : "dialog",
        onclick: () => { if (app.installAngebot)
            void installieren(app, () => schreibeLokal(INSTALL_TISCH_WEG, tischId));
        else
            app.zeigeBlatt(installBlatt(app, { tischId })); },
    }, "Als App installieren");
}
const SVG_NS = "http://www.w3.org/2000/svg";
function zeichnung(breite, hoehe, pfade, text) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${breite} ${hoehe}`);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "install-bild");
    for (const p of pfade) {
        const el = document.createElementNS(SVG_NS, "path");
        el.setAttribute("d", p.d);
        // Farben als Stil, nicht als Attribut: Nur so gelten die Tokens (var(--…)) auch im dunklen Modus.
        el.style.fill = p.fill ?? "none";
        if (p.stroke) {
            el.style.stroke = p.stroke;
            el.setAttribute("stroke-width", "2");
            el.setAttribute("stroke-linecap", "round");
            el.setAttribute("stroke-linejoin", "round");
        }
        svg.appendChild(el);
    }
    if (text) {
        const el = document.createElementNS(SVG_NS, "text");
        el.setAttribute("x", String(text.x));
        el.setAttribute("y", String(text.y));
        el.setAttribute("fill", "currentColor");
        el.setAttribute("font-size", "13");
        el.textContent = text.t;
        svg.appendChild(el);
    }
    return svg;
}
/** Safari: Leiste unten mit dem Teilen-Symbol (Kasten mit Pfeil nach oben) in der Mitte, hervorgehoben. */
function bildTeilen() {
    return zeichnung(200, 48, [
        { d: "M5 6h190a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4z", fill: "var(--background)", stroke: "var(--line)" },
        { d: "M24 24l-6-6m0 0l-6 6m6-6v14", stroke: "var(--ink-muted)" },
        { d: "M182 18l6 6-6 6", stroke: "var(--ink-muted)" },
        { d: "M84 4h32a4 4 0 0 1 4 4v32a4 4 0 0 1-4 4H84a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z", stroke: "var(--accent)" },
        { d: "M95 22h-3v14h16V22h-3M100 12v16M95 17l5-5 5 5", stroke: "var(--ink)" },
    ]);
}
/** Liste im Teilen-Menü: Zeile „Zum Home-Bildschirm“ mit dem Plus-Kasten. */
function bildHomeBildschirm() {
    return zeichnung(200, 40, [
        { d: "M5 2h190a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z", stroke: "var(--accent)" },
        { d: "M175 11h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2V13a2 2 0 0 1 2-2zM181 15v10M176 20h10", stroke: "var(--ink)" },
    ], { x: 12, y: 25, t: "Zum Home-Bildschirm" });
}
/** Spec 042: Anleitung nur für dieses Gerät, mit Knopf, wenn der Browser das Installieren direkt anbietet. */
function anleitungHier(app, g, amTisch) {
    if (g === "iphone") {
        return h("div", { class: "gruppe", "data-install-hier": "iphone" }, 
        // UI-Prüfung (vor den Schritten, quer sonst erst nach Scrollen sichtbar): Die App kennt den laufenden Tisch nicht (getrennter Speicher). Wer mitten am Abend installiert, spielt hier weiter.
        amTisch ? h("p", { style: "margin: 0", "data-install-heute": "" }, h("b", {}, "Heute spielst du hier im Browser weiter. "), "Ab dem nächsten Abend öffnest du Dulle vom Home-Bildschirm.") : null, h("ol", { class: "install-schritte bilder" }, h("li", {}, h("span", {}, "In Safari auf das Teilen-Symbol tippen – unten, am iPad oben (steht es nicht da, erst auf „…“)."), bildTeilen()), h("li", {}, h("span", {}, "In der Liste „Zum Home-Bildschirm“ wählen, dann „Hinzufügen“."), bildHomeBildschirm())), h("p", { class: "leise", style: "margin: 0", "data-install-daten": "" }, "Spiele, die du hier im Browser gespielt hast, bleiben im Browser. In der App beginnst du neu, oder du überträgst sie mit „Sichern“ und „Wiederherstellen“."));
    }
    if (app.installAngebot) {
        return h("button", { class: "knopf haupt", "data-fokus": "jetzt-installieren", onclick: () => { app.zeigeBlatt(null); void installieren(app); } }, "Jetzt installieren");
    }
    if (g === "android") {
        const b = androidBrowserVon(navigator.userAgent);
        const text = b === "firefox" ? "Menü ⋮, dann „Installieren“."
            : b === "samsung" ? "Menü ☰, dann „Seite hinzufügen zu“ und „Startbildschirm“."
                : "Menü ⋮, dann „App installieren“ oder „Zum Startbildschirm hinzufügen“.";
        return h("p", { style: "margin: 0", "data-install-hier": "android" }, text);
    }
    return h("p", { style: "margin: 0", "data-install-hier": "pc" }, "Symbol „Installieren“ rechts in der Adressleiste (Chrome, Edge, Brave).");
}
/** Spec 017 (Live-Test), 042: Anleitung zum Installieren – erst für dieses Gerät, die übrigen unter „Andere Geräte“. */
export function installAnleitung(app, amTisch = false) {
    const g = geraet();
    return h("div", { class: "gruppe", "data-install-anleitung": "" }, anleitungHier(app, g, amTisch), h("p", { class: "leise", style: "margin: 0" }, "Danach startet Dulle wie eine App, ohne Browserleiste und auch ohne Internet."), h("details", { class: "andere-geraete" }, h("summary", { "data-fokus": "andere-geraete" }, "Andere Geräte"), h("ul", { class: "install-schritte" }, h("li", {}, h("b", {}, "iPhone (Safari): "), "Teilen-Symbol, dann „Zum Home-Bildschirm“."), h("li", {}, h("b", {}, "Android (Chrome, Brave): "), "Menü ⋮, dann „App installieren“ oder „Zum Startbildschirm hinzufügen“."), h("li", {}, h("b", {}, "Android (Firefox): "), "Menü ⋮, dann „Installieren“."), h("li", {}, h("b", {}, "Android (Samsung Internet): "), "Menü ☰, dann „Seite hinzufügen zu“ und „Startbildschirm“."), h("li", {}, h("b", {}, "PC (Chrome, Edge, Brave): "), "Symbol „Installieren“ rechts in der Adressleiste."))));
}
/**
 * `tischId`: aus der Wartestube geöffnet – dann gibt es „An diesem Tisch nicht mehr zeigen“. `amTisch`: aus Wartestube oder
 * Spielende – am iPhone steht dann, dass man heute im Browser weiterspielt.
 */
export function installBlatt(app, o = {}) {
    return h("div", { class: "gruppe" }, h("div", { class: "blatt-kopf" }, h("h2", {}, "Als App installieren"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen")), installAnleitung(app, o.amTisch === true || o.tischId !== undefined), o.tischId ? h("button", { class: "knopf text leise", "data-fokus": "install-spaeter", onclick: () => { schreibeLokal(INSTALL_TISCH_WEG, o.tischId); app.zeigeBlatt(null); } }, "An diesem Tisch nicht mehr zeigen") : null);
}
/** Bietet der Browser das Installieren an, fragt er jetzt. `abgelehnt`: wer es (noch) nicht will, wird hier nicht mehr gefragt. */
export async function installieren(app, abgelehnt) {
    const angebot = app.installAngebot;
    if (!angebot)
        return;
    app.installAngebot = null;
    try {
        const r = await angebot.prompt();
        if (r?.outcome === "dismissed")
            abgelehnt?.();
        if (r?.outcome === "accepted")
            schreibeLokal(INSTALLIERT, true);
    }
    catch { /* abgelehnt oder nicht mehr möglich */ }
    app.zeichne();
}
/** Hinweis gegen die 7-Tage-Löschung in Safari. Bleibt, bis die App vom Home-Bildschirm läuft; einklappbar. */
export function homeHinweis(app) {
    if (!app.hinweisHomeBildschirm)
        return null;
    if (leseLokal(HINWEIS_EINGEKLAPPT)) {
        return h("button", { class: "knopf text leise", "data-fokus": "hinweis-auf", onclick: () => { schreibeLokal(HINWEIS_EINGEKLAPPT, null); app.zeichne(); } }, "Spiele nicht dauerhaft gesichert · Mehr");
    }
    return h("div", { class: "hinweis", role: "note" }, h("div", { style: "flex-grow: 1" }, h("b", {}, "Zum Home-Bildschirm hinzufügen. "), "Sonst kann Safari deine Spiele nach 7 Tagen löschen. Teilen-Symbol, dann „Zum Home-Bildschirm“."), h("button", { class: "knopf text leise", "data-fokus": "hinweis-zu", onclick: () => { schreibeLokal(HINWEIS_EINGEKLAPPT, true); app.zeichne(); } }, "Später"));
}
export function meldung(app) {
    if (!app.meldung)
        return null;
    return h("div", { class: `hinweis ${app.meldungArt}`, role: app.meldungArt === "fehler" ? "alert" : "status" }, h("div", { style: "flex-grow: 1" }, app.meldung), h("button", { class: "knopf text leise", onclick: () => app.melde(null) }, "OK"));
}
export function spielerName(runde, spielerId) {
    if (spielerId.startsWith("ki-"))
        return `KI ${spielerId.slice(3)}`;
    return runde?.spieler[spielerId]?.name ?? "Unbekannt";
}
/**
 * Kurze Namen für enge Spalten. Das erste Wort (vor Leerzeichen oder Bindestrich) bleibt ganz, wenn es
 * höchstens 6 Zeichen hat. Längere werden auf den kürzesten Anfang (4–6 Zeichen) gekürzt, mit dem kein
 * anderer Spieler beginnt, und enden mit Punkt („Anna“, „Anne.“). Geht das nicht, bleibt der volle Name.
 */
export function kurzNamen(runde, ids) {
    const erstes = (id) => {
        const voll = spielerName(runde, id);
        // Spec 018: „KI 3“ und „KI 4“ bleiben ganz, sonst stünde zweimal „KI“ im Spielblock.
        if (id.startsWith("ki-"))
            return voll;
        return voll.split(/[\s-]/)[0] || voll;
    };
    const ergebnis = {};
    for (const id of ids) {
        const wort = erstes(id);
        if (wort.length <= 6) {
            ergebnis[id] = wort;
            continue;
        }
        const andere = ids.filter((x) => x !== id).map((x) => erstes(x).toLowerCase());
        let kurz;
        for (let n = 4; n <= 6 && !kurz; n++) {
            const anfang = wort.slice(0, n).toLowerCase();
            if (!andere.some((a) => a.startsWith(anfang)))
                kurz = `${wort.slice(0, n)}.`;
        }
        ergebnis[id] = kurz ?? spielerName(runde, id);
    }
    return ergebnis;
}
/**
 * Blatt zum Anlegen von Spielern (Spec 006): bleibt nach dem Anlegen offen, Feld wird geleert und behält den
 * Fokus, darunter die gerade angelegten Namen. `nachher` bekommt jede neue ID (z. B. um ihn gleich zu setzen).
 */
export function spielerAnlegenBlatt(app, runde, nachher) {
    const hinweis = h("div", { class: "leise", "aria-live": "polite" });
    const liste = h("div", { class: "chips", "aria-live": "polite" });
    const feld = h("input", {
        type: "text", id: "spielername", maxlength: 24, autocomplete: "off", enterkeyhint: "next", "data-fokus": "spielername",
        oninput: () => {
            const name = feld.value.trim().toLowerCase();
            const doppelt = name !== "" && Object.values(app.runde(runde.id)?.spieler ?? {}).some((s) => s.name.toLowerCase() === name);
            hinweis.textContent = doppelt ? "Diesen Namen gibt es schon. Geht trotzdem, ein Kürzel hilft beim Unterscheiden." : "";
        },
    });
    // Speichern nacheinander, Feld sofort leeren: Wer schnell tippt, verliert sonst den nächsten Namen,
    // weil das Feld erst nach dem Speichern des vorigen geleert würde.
    let kette = Promise.resolve();
    const anlegen = () => {
        const sauber = feld.value.trim();
        if (!sauber)
            return;
        feld.value = "";
        hinweis.textContent = "";
        feld.focus();
        kette = kette.then(async () => {
            const spielerId = app.neueId();
            if (!(await app.speichere("spielerAngelegt", { spielerId, name: sauber }, { runde: runde.id }))) {
                if (!feld.value)
                    feld.value = sauber;
                return;
            }
            liste.appendChild(h("span", { class: "chip neu-dazu" }, sauber));
            nachher?.(spielerId);
        });
    };
    return h("form", { class: "gruppe", onsubmit: (e) => { e.preventDefault(); anlegen(); } }, h("h2", {}, "Spieler anlegen"), h("label", { for: "spielername" }, "Name, dann Enter für den Nächsten"), h("div", { class: "zeile" }, feld, h("button", { type: "submit", class: "knopf", style: "flex: none" }, "Hinzufügen")), hinweis, liste, h("button", { type: "button", class: "knopf haupt", "data-fokus": "spieler-fertig", onclick: () => app.zeigeBlatt(null) }, "Fertig"));
}
/** Blatt für einen vorhandenen Spieler: umbenennen, aus- oder einblenden. */
export function spielerBlatt(app, runde, spielerId, mitStatistik = false) {
    const spieler = runde.spieler[spielerId];
    if (!spieler)
        return h("p", {}, "Diesen Spieler gibt es nicht.");
    let name = spieler.name;
    const umbenennen = async () => {
        const sauber = name.trim();
        if (!sauber || sauber === spieler.name)
            return app.zeigeBlatt(null);
        if (await app.speichere("spielerUmbenannt", { spielerId, name: sauber }, { runde: runde.id }))
            app.zeigeBlatt(null);
    };
    return h("form", { class: "gruppe", onsubmit: (e) => { e.preventDefault(); void umbenennen(); } }, h("h2", {}, spieler.name), h("label", { for: "spielername" }, "Name"), h("input", { type: "text", id: "spielername", maxlength: 24, value: spieler.name, oninput: (e) => { name = e.target.value; } }), h("button", { type: "submit", class: "knopf haupt" }, "Namen speichern"), mitStatistik ? h("a", { class: "knopf", href: `#/runde/${runde.id}/spieler/${spielerId}`, "data-fokus": "statistik-spieler", onclick: () => app.zeigeBlatt(null) }, "Statistik ansehen") : null, h("button", {
        type: "button", class: "knopf",
        onclick: async () => {
            if (await app.speichere("spielerAusgeblendet", { spielerId, ausgeblendet: !spieler.ausgeblendet }, { runde: runde.id }))
                app.zeigeBlatt(null);
        },
    }, spieler.ausgeblendet ? "Wieder einblenden" : "Ausblenden"), h("p", { class: "leise" }, spieler.ausgeblendet
        ? "Ausgeblendete Spieler fehlen in den Auswahllisten. Ihre Spiele bleiben erhalten."
        : "Ausblenden entfernt den Spieler aus den Auswahllisten. Seine Spiele bleiben erhalten."), h("button", { type: "button", class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen"));
}
//# sourceMappingURL=bausteine.js.map
// Beitreten (Spec 010, 030; Mockups „Beitreten“ und „Lobby“): Einladung per QR beantworten oder per Link verbinden,
// sich auswählen.
import { profilKennung } from "../../kern/profile.js";
import { regelnFuerHeuteKarte } from "../regeln.js";
import { filzkopf, kopf, installLinkWartestube } from "../bausteine.js";
import { h } from "../dom.js";
import { qrCode } from "../qr.js";
import { istRaum } from "../../netz/raum.js";
import { FINGERABDRUCK } from "../../netz/schluessel.js";
import { nameBlatt } from "./spieltisch.js";
import { vollbildAn, vollbildSinnvoll } from "../vollbild.js";
import { appVersion, beitreten, beitretenUeberRaum, LINK_UNVOLLSTAENDIG, LINK_VERALTET, schliesseTisch, tisch, turnEingetragen, zurueckkehren } from "../tisch.js";
import { detailsBlock, jaNein } from "../verbindungsHilfe.js";
let auswahl = null;
/** Spec 025: Für wen dieses Gerät zuletzt „Platz nehmen“ getippt hat (der Wartehinweis hängt an der Anfrage, nicht an der Auswahl). */
let angefragt = null;
let neuerName = "";
let qrFuer = null;
/** Spec 021 B: Ein kaputter oder alter Link zeigt eine klare Meldung statt eines Fehlers. */
function linkFehler(text) {
    return h("div", { class: "seite" }, filzkopf("Einladung", text === LINK_VERALTET ? "Dieser Link ist veraltet." : text), h("p", { class: "hinweis fehler", role: "alert" }, text === LINK_VERALTET
        ? "Bitte den Gastgeber um einen neuen Link."
        : "Bitte den ganzen Link aus der Nachricht öffnen."), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
}
export function beitretenAnsicht(app, teile) {
    // #/beitreten/<code>/<fingerabdruck> (Spec 021 G): Der Code ist kodiert und enthält keinen Schrägstrich.
    let code;
    try {
        code = decodeURIComponent(teile[1] ?? "");
    }
    catch {
        return linkFehler(LINK_UNVOLLSTAENDIG);
    }
    if (!code)
        return linkFehler(LINK_UNVOLLSTAENDIG);
    const fp = teile[2] ?? null;
    if (fp !== null && !FINGERABDRUCK.test(fp))
        return linkFehler(LINK_UNVOLLSTAENDIG);
    // Spec 021 AK12: Ein QR-Link ohne Fingerabdruck stammt aus einer älteren Fassung.
    if (fp === null && !tisch())
        return linkFehler(LINK_VERALTET);
    const t = tisch();
    // Spec 012: Wer mit altem Stand ohne Verbindung dasitzt, kehrt über diese Einladung zurück (Antwort am Spieltisch).
    if (t?.rolle === "mitspieler" && t.client && !t.client.verbunden && !t.neu) {
        queueMicrotask(() => { void zurueckkehren(app, code, fp); app.geheZu("/tisch"); });
        return h("div", { class: "seite" }, kopf("Verbinde …", null));
    }
    if (!t || t.rolle !== "mitspieler") {
        queueMicrotask(() => void beitreten(app, code, fp));
        return h("div", { class: "seite" }, kopf("Verbinde …", null));
    }
    return inhalt(app, t);
}
/** #/raum/<id>/<passwort>/<fingerabdruck> (Spec 030, 021 G1): verbinden über den Raum, danach wie nach dem QR-Tausch. */
export function raumAnsicht(app, teile) {
    const raum = { id: teile[1] ?? "", passwort: teile[2] ?? "" };
    const fp = teile[3] ?? "";
    if (!istRaum(raum) || teile.length > 4)
        return linkFehler(LINK_UNVOLLSTAENDIG);
    // Ein Link ohne Fingerabdruck stammt aus einer älteren Fassung: Ihm ist der Gastgeber nicht nachzuweisen.
    if (!fp)
        return linkFehler(LINK_VERALTET);
    if (!FINGERABDRUCK.test(fp))
        return linkFehler(LINK_UNVOLLSTAENDIG);
    const t = tisch();
    if (t?.rolle === "gastgeber") {
        return h("div", { class: "seite" }, filzkopf("Einladung", "Das ist der Link zu deinem eigenen Tisch."), h("a", { class: "knopf haupt", href: "#/tisch" }, "Zurück an den Tisch"));
    }
    // Getrennt mit altem Stand: Die Rückkehr über den Raum läuft am Spieltisch von selbst.
    if (t?.rolle === "mitspieler" && t.client && !t.client.verbunden) {
        queueMicrotask(() => app.geheZu("/tisch"));
        return h("div", { class: "seite" });
    }
    if (!t || t.rolle !== "mitspieler") {
        queueMicrotask(() => void beitretenUeberRaum(app, raum, fp));
        return verbinde(app);
    }
    return inhalt(app, t);
}
/** Verbinden über den Link: Fortschritt und ein Weg zurück. */
function verbinde(app) {
    return h("div", { class: "seite", "aria-busy": "true" }, filzkopf("Einladung", "Verbinde mit dem Tisch …"), h("progress", { class: "laedt", "aria-label": "Verbinde mit dem Tisch" }), h("p", { class: "leise" }, "Über das Internet, direkt zum Handy des Gastgebers. Das dauert ein paar Sekunden."), h("button", { class: "knopf", "data-fokus": "abbrechen", onclick: async () => { await schliesseTisch(app); app.geheZu("/"); } }, "Abbrechen"));
}
function inhalt(app, t) {
    if (t.fehler) {
        return h("div", { class: "seite" }, filzkopf("Einladung", "Das hat nicht geklappt"), h("p", { class: "hinweis fehler", role: "alert" }, t.fehler), 
        // Über den Link: Oft war der Gastgeber nur kurz nicht da. Neu laden versucht es noch einmal.
        t.ueberRaum ? h("button", { class: "knopf haupt", "data-fokus": "nochmal", onclick: () => location.reload() }, "Noch einmal versuchen") : null, h("a", { class: "knopf", href: "#/" }, "Zur Startseite"), 
        // Spec 019 H: Was die Suche gesehen hat, zum Weitergeben an den Gastgeber.
        t.ueberRaum && t.suche ? detailsBlock(app, "Gast", t.fehler, [
            ["Vermittler verbunden", t.suche.vermittler ? `${t.suche.vermittler.verbunden} von ${t.suche.vermittler.gesamt}` : "keiner erreichbar"],
            ["Tisch gefunden", jaNein(t.suche.gefunden)],
            ["Direkte Verbindung", t.suche.direkt ? "gescheitert" : t.suche.gefunden ? "geklappt" : "nicht versucht"],
            ["TURN-Server auf diesem Handy", jaNein(turnEingetragen())],
            ["Wartezeit", `${Math.round(t.suche.dauer / 1000)} s`],
            ["App-Version", appVersion() ?? "unbekannt"],
        ]) : null);
    }
    const c = t.client;
    if (!c || (!c.tisch && !t.antwort)) {
        if (t.ueberRaum)
            return verbinde(app);
        return h("div", { class: "seite", "aria-busy": "true" }, filzkopf("Einladung", "Antwort wird erstellt …"));
    }
    // Sobald es Karten gibt: an den Tisch.
    if (c.sicht && c.platz) {
        queueMicrotask(() => app.geheZu("/tisch"));
        return h("div", { class: "seite" });
    }
    // ---------- Noch nicht verbunden: Antwort zeigen ----------
    if (!c.tisch && t.antwort) {
        if (qrFuer?.code !== t.antwort.code) {
            const platz = h("div", { class: "qr qr-laedt" }, "QR-Code wird erstellt …");
            qrFuer = { code: t.antwort.code, el: platz };
            const fuer = qrFuer;
            void qrCode(t.antwort.code, "Dein Antwort-Code").then((el) => { if (qrFuer === fuer) {
                platz.replaceWith(el);
                fuer.el = el;
            } });
        }
        return h("div", { class: "seite" }, filzkopf("Fast da", "Zeig diesen Code dem Handy, das den Tisch eröffnet hat"), h("section", { class: "karte einladung" }, qrFuer.el, h("p", { class: "leise", style: "margin: 0; text-align: center" }, "Der Gastgeber tippt „Antwort scannen“ und hält sein Handy über diesen Code."), h("details", {}, h("summary", {}, "Code als Text"), h("textarea", { readonly: true, rows: 3, id: "antwort-code", "aria-label": "Dein Antwort-Code" }, t.antwort.code))), h("p", { class: "leise" }, "Verbindung direkt zum Gastgeber, ohne Internet. Ihr müsst im selben WLAN oder Handy-Hotspot sein."));
    }
    const ti = c.tisch;
    if (!ti)
        return h("div", { class: "seite" });
    // Spec 021 B: Die Einladung ist abgelaufen (oder die Verbindung zu), bevor der Gast Platz genommen hat: keine tote
    // Namenswahl, sondern ein klarer Weg weiter.
    if (!c.platz && !c.verbunden) {
        return h("div", { class: "seite" }, filzkopf("Einladung", "Nicht mehr verbunden"), h("p", { class: "hinweis fehler", role: "alert", "data-einladung-zu": "" }, c.meldung ?? "Die Verbindung zum Tisch ist abgerissen."), t.ueberRaum
            ? h("button", { class: "knopf haupt", "data-fokus": "nochmal", onclick: () => location.reload() }, "Noch einmal versuchen")
            : h("p", { class: "leise", style: "margin: 0" }, "Bitte den Gastgeber um eine neue Einladung und scanne sie."), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    }
    // ---------- Verbunden, noch kein Platz: Wer bist du? ----------
    if (!c.platz) {
        // Verwaiste Plätze bleiben wählbar (Stufe 4: neues Gerät, ein anderer bestätigt).
        // Spielt die KI für jemanden (Spec 013), ist sein Platz ebenfalls wählbar: Er übernimmt nach dem laufenden Stich.
        const zurueck = (p) => p.zustand === "weg" || p.ki === "fuer";
        const belegt = new Set(ti.plaetze.filter((p) => !zurueck(p)).map((p) => p.spielerId).filter(Boolean));
        const neu = auswahl === "neu";
        const gewaehlt = ti.spieler.find((s) => s.id === auswahl);
        // Spec 025: Dieses Gerät wartet auf die Bestätigung, dass es wirklich dieser Spieler ist.
        const w = ti.wechsel;
        const wartet = !!w && !!angefragt && ti.plaetze[w.platz - 1]?.spielerId === angefragt && !c.meldung;
        const bestaetiger = w?.bestaetigtVon ? ti.plaetze[w.bestaetigtVon - 1]?.name ?? "Ein Mitspieler" : null;
        return h("div", { class: "seite" }, filzkopf("Dulle", `${ti.gastgeberName} lädt dich an den Tisch ein · ${ti.rundenName}`), c.meldung ? h("p", { class: "hinweis fehler", role: "alert" }, c.meldung) : null, wartet ? h("p", { class: "hinweis info", role: "status", "data-wechsel-wartet": "" }, bestaetiger
            ? `${bestaetiger} hat bestätigt. Gleich spielst du weiter.`
            : "Warte, bis jemand am Tisch bestätigt, dass du es bist.")
            : c.hinweis ? h("p", { class: "hinweis info", role: "status" }, c.hinweis) : null, inAppAnsicht() ? h("div", { class: "hinweis info", role: "note", "data-in-app": "" }, h("span", {}, h("b", {}, "Besser im Browser öffnen. "), "Hier drin reißt die Verbindung ab, sobald du die App wechselst. Über ⋯ oder das Teilen-Symbol „In Safari öffnen“ bzw. „In Chrome öffnen“ wählen.")) : null, ti.ersatzFuer ? h("p", { class: "hinweis info" }, `Gesucht wird ein Ersatz für Platz ${ti.ersatzFuer}. Wähle dich aus oder lege dich neu an.`) : null, h("section", { class: "gruppe" }, h("h2", { id: "wer-titel" }, "Wer bist du?"), h("div", { class: "raster-2", role: "group", "aria-labelledby": "wer-titel" }, ti.spieler.map((s) => h("button", {
            class: "wahl", "aria-pressed": String(auswahl === s.id), disabled: wartet || belegt.has(s.id), "data-fokus": `wer-${s.id}`,
            onclick: () => { auswahl = s.id; app.zeichne(); },
        }, s.name, belegt.has(s.id) ? h("span", { class: "zusatz" }, "sitzt schon") : null)), h("button", { class: "wahl neu", "aria-pressed": String(neu), disabled: wartet, "data-fokus": "wer-neu", onclick: () => { auswahl = "neu"; app.zeichne(); } }, "Mein Name fehlt")), neu ? [
            h("label", { for: "neuer-name" }, "Dein Name am Tisch"),
            h("input", { id: "neuer-name", type: "text", maxlength: 24, value: neuerName, placeholder: "z. B. Jonas", "data-fokus": "neuer-name", oninput: (e) => {
                    neuerName = e.target.value;
                    const knopf = document.querySelector('[data-fokus="platz-nehmen"]');
                    if (knopf) {
                        knopf.disabled = !neuerName.trim();
                        knopf.textContent = neuerName.trim() ? `Als ${neuerName.trim()} Platz nehmen` : "Namen eingeben";
                    }
                } }),
        ] : null), h("div", { class: "dehnen" }), h("button", {
            class: "knopf haupt", disabled: wartet || (!gewaehlt && !(neu && neuerName.trim())), "data-fokus": "platz-nehmen",
            onclick: () => { if (vollbildSinnvoll(app.alsApp))
                vollbildAn(false); angefragt = neu ? null : gewaehlt?.id ?? null; if (neu)
                c.neuAmTisch(neuerName);
            else if (gewaehlt)
                c.waehle(gewaehlt.id); },
        }, wartet ? "Warte auf Bestätigung …" : neu ? (neuerName.trim() ? `Als ${neuerName.trim()} Platz nehmen` : "Namen eingeben") : gewaehlt ? `Als ${gewaehlt.name} Platz nehmen` : "Wähle zuerst dich aus"), h("p", { class: "leise", style: "margin: 0" }, "Kein Konto, keine E-Mail. Dieses Gerät merkt sich deinen Platz an diesem Tisch."), nichtMitspielen(app, c));
    }
    // ---------- Lobby ----------
    // Spec 038: Vor dem ersten Spiel bestätigt jeder Gast die Regeln mit „Passt“. Ein älterer Gastgeber kennt das nicht
    // (`regelnOffen` fehlt): Dann stehen die Regeln nur zum Lesen da.
    const fragen = ti.regelnOffen === true;
    const kennung = profilKennung(ti.profil);
    const ok = fragen && ti.plaetze[c.platz - 1]?.regelnOk === true;
    const vorher = zugestimmt.get(ti.tischId);
    if (ok)
        zugestimmt.set(ti.tischId, { kennung, profil: ti.profil });
    const geaendert = !ok && vorher && vorher.kennung !== kennung ? vorher.profil : null;
    const installLink = installLinkWartestube(app, ti.tischId);
    return h("div", { class: "seite wartestube" }, 
    // Spec 042: Gäste im Browser sehen in der Unterzeile „Als App installieren“ (dort wird die Wartestube nicht höher).
    filzkopf(`${ti.gastgeberName}s Tisch`, [c.verbunden ? "verbunden" : "Verbindung weg", installLink ? " · " : null, installLink]), c.meldung ? h("p", { class: "hinweis fehler", role: "alert" }, c.meldung) : null, regelnFuerHeuteKarte(app, ti.profil, {
        vorher: geaendert,
        // Nach einer Änderung steht der Hinweis in der Karte (statt eines eigenen Kastens: 390×844 ohne Scrollen).
        unten: [geaendert
                ? h("p", { class: "regeln-geaendert", role: "status", "data-regeln-geaendert": "" }, `${ti.gastgeberName} hat die Regeln geändert.`)
                : fragen && !ok ? h("p", { class: "leise", style: "margin: 0" }, `Etwas soll anders sein? Sag es ${ti.gastgeberName} – bis zum ersten Spiel lassen sich die Regeln noch ändern.`) : null],
    }), h("section", { class: "plaetze kompakt", "aria-label": "Plätze am Tisch" }, ti.plaetze.map((p) => h("div", { class: "platz-zeile", "data-platz": p.platz }, h("span", { class: "platz-nr" }, String(p.platz)), h("span", { class: "platz-name" }, p.name ?? "Platz frei", p.platz === c.platz ? h("span", { class: "leise" }, " · du") : null), p.platz === c.platz ? h("button", { class: "knopf text", "data-fokus": "name-aendern", onclick: () => app.zeigeBlatt(nameBlatt(app, c, p.name ?? "")) }, "Name ändern") : null, h("span", { class: `platz-status ${p.verbunden ? "ok" : ""}` }, p.spielerId ? (p.verbunden ? "da" : ti.schonLive === false ? "noch nicht da" : "getrennt") : "frei")))), h("div", { class: "dehnen" }), fragen && !ok && !c.verbunden
        ? h("p", { class: "hinweis info", role: "status", style: "margin: 0" }, "Verbindung weg – „Passt“ geht, sobald du wieder verbunden bist.")
        : fragen && !ok
            ? h("button", {
                class: "knopf haupt", "data-fokus": "passt",
                onclick: () => { zugestimmt.set(ti.tischId, { kennung, profil: ti.profil }); c.regelnOk(kennung); app.zeichne(); },
            }, "Passt")
            : h("p", { class: "hinweis info", role: "status", style: "margin: 0", ...(ok ? { "data-zugestimmt": "" } : {}) }, ok ? `Du hast zugestimmt. ${ti.gastgeberName} startet${ti.plaetze.every((p) => p.spielerId) ? " gleich" : ", sobald alle sitzen"}. Jetzt schon quer halten.`
                : `${ti.gastgeberName} startet, sobald alle Plätze besetzt sind. Jetzt schon quer halten.`), nichtMitspielen(app, c));
}
/** Spec 038: Regeln, denen dieses Gerät je Tisch zugestimmt hat – ändert der Gastgeber sie, stehen die Änderungen mit „neu:“. */
const zugestimmt = new Map();
/**
 * Spec 017: Läuft die Seite in einer App-internen Ansicht (Link aus WhatsApp, Instagram, Facebook …)? Dort trennt der
 * Wechsel in eine andere App die Verbindung, und Wiederverbinden klappt schlechter.
 */
export function inAppAnsicht(ua = navigator.userAgent) {
    return /WhatsApp|FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|; wv\)/.test(ua);
}
/** Spec 017: Ausweg für Gäste vor dem Spiel (falscher Link, will doch nicht mitspielen). */
function nichtMitspielen(app, c) {
    return h("button", { class: "knopf text", "data-fokus": "nicht-mitspielen", onclick: async () => { c.trennen(); await schliesseTisch(app); app.geheZu("/"); } }, "Nicht mitspielen");
}
//# sourceMappingURL=beitreten.js.map
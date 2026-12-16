// Spieltisch (Spec 010, Mockup „Spieltisch“, Handy quer). Zeigt nur die eigene Sicht; jede Aktion geht an den Gastgeber.
import { fingerabdruckAusText } from "../../netz/sdp.js";
import { STAERKE_NAME, staerkeAendernBlatt } from "../staerke.js";
import { farbName } from "../../kern/kartensatz.js";
import { augenEigeneStiche, hochzeitKlaerung, mitNeunen, soliErlaubt, zweiteDulle } from "../../kern/profile.js";
import { vornImStich } from "../../kern/spiel/engine.js";
import { ansageWartetAufKlaerung, dulleHinweis, eigeneStiche, parteiText, parteiVon, seiteVon, soloAnsage, soloartName, trumpfReihe, soloEndeTitel, soloImSpiel, soloParteiText, spielartText, trumpfKurz, trumpfText } from "../../kern/spiel/anzeige.js";
import { karte as karteDaten } from "../../kern/spiel/karten.js";
import { bedienFarbe, stichGewinner } from "../../kern/spiel/stich.js";
import { aufschluesselung, spielAusRechner } from "../../kern/wertung.js";
import { bewegungMs, geraet, installBlatt, kopf } from "../bausteine.js";
import { leseLokal, schreibeLokal } from "../app.js";
import { tischHinweisZeigen } from "../installHilfe.js";
import { h, punkteText } from "../dom.js";
import { avatar } from "../profilbilder.js";
import { karte, kartensatz } from "../karten.js";
import { qrCode, scanne } from "../qr.js";
import { regelnAnsehenBlatt } from "../regeln.js";
import { abendBeenden, darfUebernehmen, fortsetzenAlsMitspieler, mitEchtenKartenWeiter, RAUM_GEDULD_MS, raumOffen, letzterStand, schliesseTisch, tisch, uebergeben, uebernehmen, wachBleiben, zurueckkehren, } from "../tisch.js";
import { istVollbild, querSperren, vollbildAn, vollbildSinnvoll, vollbildZurueck } from "../vollbild.js";
const STUFE_TEXT = { ansage: "", k90: "keine 90", k60: "keine 60", k30: "keine 30", schwarz: "schwarz" };
const LAGE = ["unten", "links", "oben", "rechts"];
// Zustand nur dieser Ansicht (kein Spielzustand): Schritte in Dialogen, Auswahl bei der Armut-Rückgabe, letzter Stich.
/** `partnerWahl`: Spec 037 – mit Spaßsoli fragt die Hochzeit den Partner in einem eigenen Schritt (sonst passt die Abfrage quer nicht). */
let vorbehaltSchritt = { spielNr: 0, wahl: false, klaerung: "fehl" };
let rueckgabe = { spielNr: 0, karten: new Set() };
let letzterStich = null;
let querGesperrt = false;
let qrFuer = null;
let scannerStopp = null;
const WAHL_TEXT = { ki: "KI spielt", warten: "Weiter warten", ersatz: "Ersatz", neuGeben: "Spiel neu geben", beenden: "Abend beenden" };
/** So lange verspricht der Getrennte sich selbst die Rückkehr über das Internet, auch zwischen zwei Versuchen. */
const ZUSAGE_MS = 60_000;
/** Spec 030: Mit Raum und Internet kommt ein Getrennter meist von selbst zurück; die anderen sollen erst einmal nichts tun. */
export function kommtSelbst(ti, p) {
    // Der Gastgeber weiß, ob sein Raum wirklich offen ist; Mitspieler kennen nur den Raum aus der Tisch-Info.
    const raum = tisch()?.rolle === "gastgeber" ? raumOffen() : ti.raum !== null && navigator.onLine;
    return raum && p.zustand === "weg" && p.wegSeit !== null && Date.now() - p.wegSeit < RAUM_GEDULD_MS;
}
/** Minuten:Sekunden seit einem Zeitpunkt (Spec 012, Zähler bei „Verbindung weg“). */
function seit(zeit) {
    const s = Math.max(0, Math.floor((Date.now() - (zeit ?? Date.now())) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export function spieltisch(app) {
    // Nach Neuladen nie leer (Spec 012): der letzte Stand, mit „Verbindung weg“.
    if (!tisch() && letzterStand())
        fortsetzenAlsMitspieler(app);
    const t = tisch();
    const c = t?.client;
    const s = c?.sicht;
    const ti = c?.tisch;
    // Spec 021: Ein Tisch ist da, aber noch keine Sicht (zwischen zwei Spielen, nach einer Übernahme): warten statt
    // „Kein Tisch offen“.
    if (t && c && ti && !s) {
        // Spec 035 (Prüfer): Auch ohne Sicht (z. B. nach einer Übernahme) geht „Abend beendet“ vor „Verbindung wird aufgebaut …“.
        if (ti.beendet && t.rolle === "mitspieler") {
            return h("div", { class: "seite" }, kopf(`${ti.gastgeberName}s Tisch`, null), h("section", { class: "gruppe", "aria-label": "Abend beendet" }, h("h2", {}, "Abend beendet"), h("p", { class: "leise", style: "margin: 0" }, "Alle Spiele bleiben gespeichert."), beendetKnoepfe(app, ti)));
        }
        return h("div", { class: "seite" }, kopf(`${ti.gastgeberName}s Tisch`, c.verbunden ? "Gleich geht es weiter" : "Verbindung wird aufgebaut …"), c.hinweis ? h("p", { class: "hinweis info", role: "status", style: "margin: 0", "data-tisch-hinweis": "" }, c.hinweis) : null, c.meldung ? h("p", { class: "hinweis fehler", role: "alert", style: "margin: 0" }, c.meldung) : null, h("p", { class: "leise", style: "margin: 0" }, c.verbunden ? `Du musst nichts tun. ${ti.gastgeberName} startet das nächste Spiel.` : ti.raum ? "Du kommst gleich über das Internet von selbst zurück." : "Bitte den Gastgeber um eine neue Einladung."), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    }
    if (!t || !c || !s || !ti) {
        return h("div", { class: "seite" }, kopf("Kein Tisch offen", null), h("p", {}, "Eröffne einen Tisch über die Runde oder scanne eine Einladung."), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    }
    void wachBleiben();
    // Spec 017 H: Wer in der Lobby ins Vollbild kam (ohne Sperre), spielt am Tisch quer.
    if (istVollbild() && !querGesperrt) {
        querGesperrt = true;
        querSperren();
    }
    if (!istVollbild())
        querGesperrt = false;
    const satz = kartensatz();
    const name = (p) => ti.plaetze[p - 1]?.name ?? `Platz ${p}`;
    const lage = (p) => LAGE[(p - s.ich + 4) % 4];
    const gesamt = mitNeunen(ti.profil) ? 12 : 10;
    return h("div", { class: "spieltisch", "data-phase": s.phase, "data-ich": s.ich, "data-am-zug": s.amZug === s.ich && s.phase !== "ende" ? "ja" : "nein" }, kopfzeile(app, c, s, ti, gesamt), h("div", { class: "tisch-oval", "aria-hidden": "true" }), [1, 2, 3, 4].filter((p) => p !== s.ich).map((p) => gegner(s, ti, p, lage(p), name)), mitte(app, s, ti, satz, lage, name), status(s, ti, satz, name), soloAnsageBlock(app, s, ti, satz, name), ansageKnopf(app, c, s), hand(app, c, s), ti.beendet && t.rolle === "mitspieler" ? beendetPanel(app, ti, s.phase !== "ende")
        : ti.schreiberWeiter && t.rolle === "mitspieler" ? schreiberWeiterPanel(app, ti)
            : !c.verbunden && t.rolle === "mitspieler" ? verbindungWegPanel(app, t, c, ti, name) : panel(app, c, s, ti, satz, name), c.verbunden && !ti.schreiberWeiter && (c.meldung || hinweisSichtbar(app, c)) ? h("div", { class: "tisch-meldung", role: c.meldung ? "alert" : "status" }, c.meldung ?? c.hinweis) : null, h("div", { class: "hochkant drehen", role: "note" }, h("strong", {}, "Bitte quer halten"), h("span", {}, "Der Spieltisch braucht die Breite.")), 
    // Am PC (Maus) gibt es kein Drehen; zu schmale Fenster schneiden sonst die Hand ab (Designer, Live-Test 2026-11-07).
    h("div", { class: "hochkant breiter", role: "note" }, h("strong", {}, "Fenster breiter ziehen"), h("span", {}, "Der Spieltisch braucht mindestens 700 Pixel Breite."), 
    // Ausweg, falls das Fenster gerade nicht breiter geht (UI-Spezialist).
    h("a", { class: "tisch-knopf", href: "#/", "data-fokus": "zur-startseite" }, "Zur Startseite")));
}
/**
 * Spec 023 A: Ansage, sobald ein Solo feststeht – einmal je Spiel (auch nicht nach Neuladen), 3 s, bis zum Antippen oder
 * bis die erste Karte im Stich liegt (sie soll den Stich nicht verdecken). Bei der Hochzeit ohne Partner liegen schon
 * fertige Stiche, deshalb zählt der Stand beim Erscheinen.
 */
const SOLO_ANSAGE_MS = 3000;
const SOLO_GEZEIGT = "dulle.soloAnsage";
let soloAnsageSeit = null;
const gelegteKarten = (s) => s.stiche.length * 4 + s.stich.length;
function nochOffen(o, s) {
    if (o.selbst)
        return gelegteKarten(s) === o.gelegt || (s.amZug !== s.ich && s.hand.length === o.selbst.hand);
    return Date.now() - o.seit < SOLO_ANSAGE_MS && gelegteKarten(s) <= o.gelegt;
}
/** Antippen der Solo-Spielart in der Kopfzeile zeigt die Ansage samt Trumpfregel noch einmal (Spec 023 C). */
function soloAnsageErneut(app, s) {
    if (!soloAnsageSeit)
        return;
    // Zweiter Tipp auf die Spielart schließt wieder (Hin und Her, Erstnutzer 037).
    if (nochOffen(soloAnsageSeit, s) && soloAnsageSeit.seit > 0) {
        soloAnsageSeit = { schluessel: soloAnsageSeit.schluessel, seit: 0, gelegt: soloAnsageSeit.gelegt };
        app.zeichne();
        return;
    }
    soloAnsageSeit = { ...soloAnsageSeit, seit: Date.now(), gelegt: gelegteKarten(s), selbst: { hand: s.hand.length } };
    app.zeichne();
}
/** Spec 037: Ohne Solo zeigt das Antippen der Spielart die Trumpfreihe des Normalspiels. */
let reiheSeit = null;
function reiheZeigen(app, s, ti) {
    const schluessel = `${ti.tischId}:${s.spielNr}`;
    if (reiheSeit?.schluessel === schluessel && nochOffen(reiheSeit, s)) {
        reiheSeit = null;
        app.zeichne();
        return;
    }
    reiheSeit = { schluessel: `${ti.tischId}:${s.spielNr}`, seit: Date.now(), gelegt: gelegteKarten(s), selbst: { hand: s.hand.length } };
    app.zeichne();
}
/** Spec 037: Trumpfreihe als kleine Karten, in beschrifteten Gruppen von hoch nach niedrig. */
function trumpfReiheKnoten(art, s, ti, satz) {
    const reihe = trumpfReihe(art, mitNeunen(ti.profil), satz, s.schweinchen !== null);
    const hinweis = dulleHinweis(reihe, zweiteDulle(ti.profil));
    return h("div", { class: "trumpf-reihe", "data-trumpf-reihe": "" }, reihe.length === 0 ? null : h("div", { class: "trumpf-gruppen" }, reihe.map((g) => h("div", { class: "trumpf-gruppe", "data-gruppe": g.titel }, h("span", { class: "trumpf-titel" }, g.titel), h("div", { class: "trumpf-karten" }, g.karten.map((k) => karte(`${k}-a`, { groesse: "klein", satz })))))), hinweis ? h("span", { class: "trumpf-hinweis" }, hinweis) : null);
}
function soloAnsageBlock(app, s, ti, satz, name) {
    const solo = soloImSpiel(s);
    if (!solo && s.phase === "spiel" && reiheSeit?.schluessel === `${ti.tischId}:${s.spielNr}` && nochOffen(reiheSeit, s)) {
        return h("div", {
            class: "solo-ansage normal", role: "status", "data-solo-ansage": "",
            onclick: () => { reiheSeit = null; app.zeichne(); },
        }, h("strong", {}, spielartText(s, name, satz)), h("span", {}, "Trumpf, von hoch nach niedrig:"), trumpfReiheKnoten("normal", s, ti, satz));
    }
    if (!solo || s.phase !== "spiel")
        return null;
    const schluessel = `${ti.tischId}:${s.spielNr}`;
    let gezeigt = null;
    try {
        gezeigt = sessionStorage.getItem(SOLO_GEZEIGT);
    }
    catch { /* ohne Speicher: einmal je Seitenaufruf */ }
    if (soloAnsageSeit?.schluessel !== schluessel) {
        // Schon gezeigt (z. B. vor dem Neuladen): nicht noch einmal von selbst, aber per Kopfzeile wieder abrufbar.
        soloAnsageSeit = { schluessel, seit: gezeigt === schluessel ? 0 : Date.now(), gelegt: s.stiche.length * 4 };
        if (gezeigt === schluessel)
            return null;
        try {
            sessionStorage.setItem(SOLO_GEZEIGT, schluessel);
        }
        catch { /* egal */ }
        setTimeout(() => app.zeichne(), SOLO_ANSAGE_MS + 50);
    }
    if (!nochOffen(soloAnsageSeit, s))
        return null;
    const a = soloAnsage(solo, s.ich, name, satz);
    return h("div", {
        class: "solo-ansage", role: "status", "data-solo-ansage": "",
        onclick: () => { if (soloAnsageSeit)
            soloAnsageSeit = { schluessel: soloAnsageSeit.schluessel, seit: 0, gelegt: soloAnsageSeit.gelegt }; app.zeichne(); },
    }, h("strong", {}, a.titel), h("span", {}, a.trumpf), 
    // Spec 043: Im Hochzeit-Solo „ohne“ entfällt das Schweinchen – wer davon wusste, liest es hier.
    solo.art === "hochzeit" && s.schweinchenWeg != null ? h("span", { "data-schweinchen-weg": "" }, "Das Schweinchen gilt nicht mehr.") : null, trumpfReiheKnoten(solo.art, s, ti, satz));
}
/** Hinweise (z. B. „Neu gemischt“) verschwinden nach 5 s von selbst, damit sie keine spätere Frage verdecken. */
const HINWEIS_MS = 5000;
let hinweisUhr = null;
function hinweisSichtbar(app, c) {
    if (!c.hinweis)
        return false;
    const rest = HINWEIS_MS - (Date.now() - c.hinweisSeit);
    if (rest <= 0)
        return false;
    // Ein Timer genügt; neu gezeichnet wird ohnehin oft.
    if (hinweisUhr)
        clearTimeout(hinweisUhr);
    hinweisUhr = setTimeout(() => { hinweisUhr = null; app.zeichne(); }, rest + 50);
    return true;
}
// ---------- Teile ----------
function kopfzeile(app, c, s, ti, gesamt) {
    const stich = Math.min(s.stiche.length + 1, gesamt);
    // Der eigene Platz heißt in der Kopfzeile „du“ (wie „Damen-Solo (du)“).
    const name = (p) => p === s.ich ? "du" : ti.plaetze[p - 1]?.name ?? "";
    const nameOhneDu = (p) => ti.plaetze[p - 1]?.name ?? `Platz ${p}`;
    // Spec 023 B: Ein Solo steht hervorgehoben in der Kopfzeile, und das Parteischild sagt es statt Re/Kontra.
    const solo = soloImSpiel(s);
    // Gastgeber: Wer weg ist, wird von hier zurückgeholt (Stufe 3) oder bekommt einen Ersatz.
    const holen = tisch()?.rolle === "gastgeber"
        ? ti.plaetze.find((p) => ti.ersatzFuer === p.platz || (p.zustand === "weg" && !p.zurueckgeholt && !kommtSelbst(ti, p)) || p.ki === "fuer") : undefined;
    return h("header", { class: "tisch-kopf" }, h("span", { class: "tisch-info" }, `Spiel ${s.spielNr} · `, 
    // Am Spielende gibt es keine Ansage mehr: dort nur hervorgehobener Text, kein Knopf.
    solo && s.phase !== "spiel" ? h("strong", { class: "spielart-solo", "data-spielart-solo": "" }, spielartText(s, name, kartensatz()))
        : solo ? h("button", {
            type: "button", class: "spielart-solo", "data-spielart-solo": "", title: trumpfText(solo.art, kartensatz()),
            "aria-label": `${spielartText(s, name, kartensatz())}, Trumpf zeigen`, onclick: () => soloAnsageErneut(app, s),
        }, spielartText(s, name, kartensatz()))
            // Spec 037: auch ohne Solo zeigt die Spielart beim Antippen die Trumpfreihe.
            : s.phase === "spiel" ? h("button", {
                type: "button", class: "spielart-normal", "data-spielart": "",
                "aria-label": `${spielartText(s, name, kartensatz())}, Trumpf zeigen`, onclick: () => reiheZeigen(app, s, ti),
            }, spielartText(s, name, kartensatz())) : spielartText(s, name, kartensatz()), s.phase === "spiel" ? ` · Stich ${stich} von ${gesamt}` : ""), h("span", { class: "dehnen" }), holen ? h("a", { class: "tisch-knopf hervor", href: `#/runde/${ti.rundeId}/am-handy`, "data-fokus": "zurueckholen" }, ti.ersatzFuer === holen.platz ? "Ersatz einladen" : `${holen.name} zurückholen`) : null, 
    // Spec 036 B: Wer mit wem spielt, ausgeschrieben – die Namen ohne „du“.
    // Nachtrag 036: Der Hochzeiter einer stillen Hochzeit weiß, dass er allein spielt (die anderen sehen ein Normalspiel).
    solo || (s.spieltyp === "stilleHochzeit" && s.phase !== "vorbehalt" && s.phase !== "vorbehaltArt")
        ? h("span", { class: "partei-marke solo", "data-partei-solo": "" }, soloParteiText(solo ?? { solist: s.ich }, s.ich, nameOhneDu))
        : s.eigenePartei && s.phase !== "vorbehalt" && s.phase !== "vorbehaltArt"
            ? h("span", { class: `partei-marke ${s.eigenePartei}`, "data-partei": "" }, parteiText(s, nameOhneDu)) : null, 
    // Spec 017 H: Vollbild, solange die Browserleisten Platz nehmen (Handy im Browser, nicht als App).
    vollbildSinnvoll(app.alsApp) && !istVollbild() ? h("button", { class: "tisch-knopf", "data-fokus": "vollbild", onclick: () => vollbildAn() }, "Vollbild") : null, ti.sitzungId ? h("button", { class: "tisch-knopf", "data-fokus": "stand", onclick: () => app.zeigeBlatt(standBlatt(app, ti)) }, "Stand") : null, h("button", { class: "tisch-knopf", "data-fokus": "menue", onclick: () => app.zeigeBlatt(menue(app, c, ti)) }, "Menü"));
}
function gegner(s, ti, p, wo, name) {
    const stiche = s.stiche.filter((st) => st.gewinner === p).length;
    const ansagen = s.ansagen.filter((a) => a.platz === p);
    const hoechste = ansagen.at(-1);
    const partei = parteiVon(s, p);
    const vb = s.vorbehalte[p];
    const sitz = ti.plaetze[p - 1];
    const warnung = sitz?.ki === "fuer" ? "KI spielt" : ti.ersatzFuer === p ? "Ersatz gesucht"
        : sitz?.zustand === "weg" ? (sitz.zurueckgeholt ? "wird zurückgeholt" : kommtSelbst(ti, sitz) ? "kommt über das Internet zurück …" : ["Verbindung weg", h("span", { class: "trenner" }, " · "), h("span", { class: "zaehler" }, seit(sitz.wegSeit))])
            : sitz?.zustand === "wackelt" ? "Verbindung wackelt" : null;
    const solo = soloImSpiel(s);
    const solist = solo?.solist === p;
    const seite = seiteVon(s, p);
    const ansageText = hoechste ? (hoechste.stufe === "ansage" ? `${hoechste.partei === "re" ? "Re" : "Kontra"} angesagt` : STUFE_TEXT[hoechste.stufe]) : null;
    // Spec 041: Das Bild steht neben dem ganzen Block (Name und Kartenzahl), nicht in der Namenszeile – so wird kein Platz höher
    // und Spec 032 (nichts verdeckt die Karten) bleibt auch auf kleinen Handys erhalten (UI 041).
    const bild = avatar(sitz?.spielerId, "klein");
    return h("div", { class: `gegner ${wo}${s.amZug === p && s.phase !== "ende" ? " am-zug" : ""}${bild ? " mit-avatar" : ""}`, "data-gegner": p }, bild, 
    // Spec 039: KI-Platz mit Stärke („KI 2 · Stark“).
    h("div", { class: "gegner-name" }, name(p), sitz?.ki === "platz" && sitz.staerke ? h("span", { class: "gegner-staerke", "data-staerke": sitz.staerke }, ` · ${STAERKE_NAME[sitz.staerke]}`) : null), h("div", { class: "gegner-info" }, `${s.kartenzahl[p]} ${s.kartenzahl[p] === 1 ? "Karte" : "Karten"}${stiche ? ` · ${stiche} ${stiche === 1 ? "Stich" : "Stiche"}` : ""}`, 
    // Spec 043: Wer das Schweinchen hat, sobald man es weiß (offen gemeldet oder erster Fuchs gefallen).
    s.schweinchen === p && s.phase !== "vorbehalt" && s.phase !== "vorbehaltArt" ? h("span", { "data-schweinchen": "" }, " · Schweinchen") : null), warnung ? h("div", { class: sitz?.ki === "fuer" ? "gegner-ki" : "gegner-warnung", "data-warnung": sitz?.ki === "fuer" ? "ki" : sitz?.zustand ?? "" }, warnung) : null, (s.phase === "vorbehalt" || s.phase === "vorbehaltArt") && vb ? h("div", { class: "gegner-info" }, vb.art === "gesund" ? "gesund" : "Vorbehalt") : null, 
    // Spec 036 A: Am Solisten sagt das Solo-Schild die Seite mit (× wie bei „gegen dich“).
    solist ? h("div", { class: `solo-schild${seite === "gegen" ? " gegen" : ""}`, "data-solo-schild": "" }, seite === "gegen" ? "Solo · gegen dich" : "Solo") : null, 
    // Spec 036 A: „mit dir“ / „gegen dich“, sobald beide Parteien bekannt sind; im Normalspiel mit Re/Kontra (ohne Ansage).
    seite && !solist ? h("div", { class: `seite-marke ${seite}`, "data-seite": seite }, seite === "mit" ? "mit dir" : "gegen dich", !hoechste && partei && !solo ? ` · ${partei === "re" ? "Re" : "Kontra"}` : "") : null, 
    // Die Ansage steht in einer eigenen Zeile darunter (sonst läuft das Schild am Platz rechts über den Rand).
    hoechste ? h("div", { class: `gegner-marke ${hoechste.partei}` }, ansageText)
        : partei && !solist && !seite ? h("div", { class: `gegner-marke ${partei}` }, partei === "re" ? "Re" : "Kontra") : null);
}
function mitte(app, s, ti, satz, lage, name) {
    let karten = s.stich;
    let unterschrift = null;
    // Der fertige Stich bleibt kurz liegen (bei reduzierter Bewegung nicht).
    const fertig = s.stiche.at(-1);
    if (karten.length === 0 && fertig && s.phase !== "vorbehalt") {
        const schluessel = `${s.spielNr}-${s.stiche.length}`;
        const dauer = bewegungMs("slow") > 0 ? 1200 : 0;
        if (letzterStich?.schluessel !== schluessel) {
            letzterStich = { schluessel, seit: Date.now() };
            if (dauer > 0)
                setTimeout(() => app.zeichne(), dauer + 50);
        }
        if (Date.now() - letzterStich.seit < dauer || s.phase === "ende") {
            karten = fertig.karten;
            unterschrift = fertig.gewinner === s.ich ? "Stich an dich" : `Stich an ${name(fertig.gewinner)}`;
        }
    }
    else if (karten.length > 0)
        unterschrift = vornText(s, ti, name);
    // Wer dran ist, hebt Karten an und verdeckt den Text darunter: Er steht dann in der Status-Zeile (UI, Sandbox).
    if (s.phase === "spiel" && s.amZug === s.ich)
        unterschrift = null;
    const drehung = { unten: 0, links: -8, oben: 3, rechts: 8 };
    return h("div", { class: "tisch-mitte", "aria-label": "Stich", role: "group" }, karten.map((g) => h("div", { class: `stich-platz ${lage(g.platz)}` }, karte(g.karte, { groesse: "stich", satz, drehung: drehung[lage(g.platz)] ?? 0 }))), unterschrift ? h("div", { class: "stich-text" }, unterschrift) : null);
}
/** Wer im laufenden Stich vorn liegt. */
function vornText(s, ti, name) {
    // Spec 024 B: dieselbe Rechnung wie die Engine (auch im letzten Stich).
    const vorn = vornImStich(s, ti.profil);
    return vorn === null ? "" : vorn === s.ich ? "Du liegst vorn" : `${name(vorn)} liegt vorn`;
}
function status(s, ti, satz, name) {
    if (s.phase !== "spiel")
        return null;
    const ichDran = s.amZug === s.ich;
    let zusatz = "";
    if (ichDran && s.stich.length > 0) {
        const k = { trumpf: s.solo?.soloart ?? "normal", schweinchen: s.schweinchen !== null };
        const f = bedienFarbe(s.stich[0].karte, k);
        const bedienen = f === "trumpf" ? "Trumpf bedienen" : `${farbName(karteDaten(s.stich[0].karte).farbe, satz)} bedienen`;
        zusatz = `${bedienen} · ${vornText(s, ti, name)}`;
    }
    else if (ichDran)
        zusatz = "Du spielst aus";
    // Spec 024 A: Ansagen kommen bei der Hochzeit erst nach der Klärung – sagen, warum der Knopf fehlt.
    if (ansageWartetAufKlaerung(s))
        zusatz = [zusatz, "Ansagen erst, wenn der Partner feststeht"].filter(Boolean).join(" · ");
    // Spec 029: Augen der eigenen Stiche nur, wenn das Regelprofil es erlaubt (TSR 5.3.8: im Turnier verboten); sonst nur die Zahl.
    const eigene = eigeneStiche(s, augenEigeneStiche(ti.profil));
    // Fehlt der, der am Zug ist, steht das Spiel (Spec 012).
    const fehlt = !ichDran && ti.plaetze[s.amZug - 1]?.zustand === "weg";
    return h("div", { class: "tisch-status" }, h("div", { class: ichDran ? "dran" : "" }, ichDran ? "Du bist dran" : fehlt ? `Warten auf ${name(s.amZug)}` : `${name(s.amZug)} ist dran`), zusatz ? h("div", { class: "leise-hell" }, zusatz) : null, eigene.stiche > 0 ? h("div", { class: "leise-hell", "data-eigene-stiche": "" }, eigeneSticheText(eigene)) : null);
}
/** Spec 029: „Deine Stiche: 3 · 47 Augen“, ohne Erlaubnis im Regelprofil nur „Deine Stiche: 3“. */
function eigeneSticheText(e) {
    return e.augen === null ? `Deine Stiche: ${e.stiche}` : `Deine Stiche: ${e.stiche} · ${e.augen} Augen`;
}
function ansageText(st, s) {
    return st === "ansage" ? `${s.eigenePartei === "re" ? "Re" : "Kontra"} ansagen` : STUFE_TEXT[st];
}
function ansageKnopf(app, c, s) {
    if (s.erlaubteAnsagen.length === 0)
        return null;
    const erste = s.erlaubteAnsagen[0];
    return h("div", { class: "ansage" }, h("button", { class: "tisch-knopf gross", "data-fokus": "ansage", onclick: () => c.aktion({ typ: "ansage", stufe: erste }) }, ansageText(erste, s)), s.erlaubteAnsagen.length > 1 ? h("button", {
        class: "tisch-knopf", "aria-label": "Weitere Ansagen", "data-fokus": "ansage-mehr",
        onclick: () => app.zeigeBlatt(h("div", { class: "gruppe" }, h("h2", {}, "Ansagen"), s.erlaubteAnsagen.map((st) => h("button", { class: "knopf", onclick: () => { app.zeigeBlatt(null); c.aktion({ typ: "ansage", stufe: st }); } }, ansageText(st, s))), h("p", { class: "leise" }, "Übersprungene Stufen zählen mit."), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen"))),
    }, "…") : null);
}
function hand(app, c, s) {
    const ichDran = s.amZug === s.ich && s.phase === "spiel";
    const rueckgeben = s.phase === "armutRueckgabe" && s.armut?.partner === s.ich;
    if (rueckgabe.spielNr !== s.spielNr)
        rueckgabe = { spielNr: s.spielNr, karten: new Set() };
    return h("div", { class: "hand-faecher", role: "group", "aria-label": "Deine Karten" }, s.hand.map((id) => {
        if (rueckgeben) {
            const gewaehlt = rueckgabe.karten.has(id);
            return karte(id, {
                spielbar: gewaehlt, fokus: `karte-${id}`,
                onclick: () => {
                    if (gewaehlt)
                        rueckgabe.karten.delete(id);
                    else if (rueckgabe.karten.size < (s.armut?.anzahl ?? 0))
                        rueckgabe.karten.add(id);
                    app.zeichne();
                },
            });
        }
        const spielbar = ichDran && s.erlaubteKarten.includes(id);
        // Blass nur, was man gerade nicht legen darf. Beim Vorbehalt und wenn andere dran sind, bleibt die Hand gut lesbar.
        return karte(id, { spielbar, gedaempft: ichDran && !spielbar, inaktiv: !spielbar, ...(spielbar ? { onclick: () => { vollbildZurueck(); c.aktion({ typ: "karte", karte: id }); } } : { onclick: () => undefined }) });
    }));
}
// ---------- Dialoge in der Mitte ----------
function panel(app, c, s, ti, satz, name) {
    if (ti.beendet)
        return beendetPanel(app, ti, s.phase !== "ende");
    if (ti.wechsel && ti.wechsel.platz !== s.ich)
        return wechselPanel(c, ti, s.ich, name);
    if (ti.frage && ti.frage.platz !== s.ich)
        return fragePanel(c, s, ti, name);
    if (s.phase === "vorbehalt" || s.phase === "vorbehaltArt")
        return vorbehaltPanel(app, c, s, ti, satz, name);
    if (s.phase === "armutAngebot" && s.armut) {
        const a = s.armut;
        if (s.amZug === s.ich) {
            return h("section", { class: "tisch-panel", "aria-label": "Armut" }, h("h2", {}, `Armut von ${name(a.armer)} nehmen?`), h("p", { class: "leise" }, `${name(a.armer)} gibt ${a.anzahl} ${a.anzahl === 1 ? "Karte" : "Karten"} (alle Trümpfe). Wer nimmt, gibt gleich viele zurück und spielt mit ${name(a.armer)}.`), h("div", { class: "raster-2" }, h("button", { class: "knopf haupt", "data-fokus": "armut-ja", onclick: () => c.aktion({ typ: "armut", nimmt: true }) }, "Nehmen"), h("button", { class: "knopf", "data-fokus": "armut-nein", onclick: () => c.aktion({ typ: "armut", nimmt: false }) }, "Nicht nehmen")));
        }
        return h("section", { class: "tisch-panel", "aria-label": "Armut" }, h("h2", {}, `Armut von ${name(a.armer)}`), h("p", { class: "leise" }, `${ti.plaetze[s.amZug - 1]?.zustand === "weg" ? `Warten auf ${name(s.amZug)}, die Verbindung ist weg.` : `${name(s.amZug)} entscheidet, ob er sie nimmt.`}${a.gefragt.length ? ` Abgelehnt: ${a.gefragt.map(name).join(", ")}.` : ""}`));
    }
    if (s.phase === "armutRueckgabe" && s.armut) {
        const a = s.armut;
        if (a.partner === s.ich) {
            const fehlt = a.anzahl - rueckgabe.karten.size;
            return h("section", { class: "tisch-panel klein", "aria-label": "Rückgabe" }, h("h2", {}, `${a.anzahl} ${a.anzahl === 1 ? "Karte" : "Karten"} an ${name(a.armer)} zurück`), h("p", { class: "leise" }, fehlt > 0 ? `Tippe unten ${fehlt === 1 ? "noch eine Karte" : `noch ${fehlt} Karten`} an. Auch Trumpf ist erlaubt.` : "Fertig ausgewählt."), h("button", { class: "knopf haupt", disabled: fehlt !== 0, "data-fokus": "zurueckgeben", onclick: () => c.aktion({ typ: "rueckgabe", karten: [...rueckgabe.karten] }) }, "Zurückgeben"));
        }
        return h("section", { class: "tisch-panel", "aria-label": "Armut" }, h("h2", {}, `${name(a.partner)} nimmt die Armut`), h("p", { class: "leise" }, "Gleich werden die Karten zurückgegeben."));
    }
    if (s.phase === "ende" && s.ergebnis)
        return endePanel(app, s, ti, name);
    return null;
}
function vorbehaltPanel(app, c, s, ti, satz, name) {
    if (vorbehaltSchritt.spielNr !== s.spielNr)
        vorbehaltSchritt = { spielNr: s.spielNr, wahl: false, klaerung: "fehl" };
    const stand = [1, 2, 3, 4].filter((p) => p !== s.ich).map((p) => {
        const vb = s.vorbehalte[p];
        return `${name(p)}: ${vb ? (vb.art === "gesund" ? "gesund" : "Vorbehalt") : ti.plaetze[p - 1]?.zustand === "weg" ? "weg" : "…"}`;
    });
    const kopfzeile = h("div", { class: "vorbehalt-stand" }, stand.map((x) => h("span", {}, x)));
    if (s.amZug !== s.ich) {
        const mein = s.vorbehalte[s.ich];
        return h("section", { class: "tisch-panel", "aria-label": "Vorbehalte" }, kopfzeile, h("h2", {}, mein ? (mein.art === "gesund" ? "Du bist gesund" : "Du hast einen Vorbehalt gemeldet") : "Vorbehalte"), h("p", { class: "leise" }, ti.plaetze[s.amZug - 1]?.zustand === "weg" ? `Warten auf ${name(s.amZug)}, die Verbindung ist weg.` : `${name(s.amZug)} meldet gerade.`));
    }
    const moeglich = s.moeglicheVorbehalte;
    const zweiteRunde = s.phase === "vorbehaltArt";
    if (!vorbehaltSchritt.wahl && !zweiteRunde) {
        return h("section", { class: "tisch-panel", "aria-label": "Vorbehalte" }, kopfzeile, h("h2", {}, "Hast du einen Vorbehalt?"), h("div", { class: "raster-2" }, h("button", { class: "knopf haupt", "data-fokus": "gesund", onclick: () => c.aktion({ typ: "vorbehalt", art: "gesund" }) }, "Gesund"), h("button", { class: "knopf", "data-fokus": "vorbehalt", disabled: moeglich.length === 0, onclick: () => { vorbehaltSchritt.wahl = true; app.zeichne(); } }, "Vorbehalt")), h("p", { class: "leise erklaerung", style: "margin: 0" }, "Was für ein Vorbehalt, sagst du erst im nächsten Schritt, wie am echten Tisch."));
    }
    const waehltSelbst = hochzeitKlaerung(ti.profil) === null;
    const erlaubt = moeglich.includes("solo") ? soliErlaubt(ti.profil) : [];
    // Spec 037: Mit Spaßsoli in Zeilen – erst die ohne Farbe, dann die Farben, dann die reinen Farben, je Farbe untereinander.
    const viele = erlaubt.length > 8;
    const FARBEN = ["kreuz", "pik", "herz", "karo"];
    const REIN = ["kreuzRein", "pikRein", "herzRein", "karoRein"];
    const solo = viele ? [...erlaubt.filter((a) => !FARBEN.includes(a) && !REIN.includes(a)), ...FARBEN.filter((a) => erlaubt.includes(a)), ...REIN.filter((a) => erlaubt.includes(a))] : erlaubt;
    const zeilenanfang = (a) => viele && (a === solo.find((x) => FARBEN.includes(x)) || a === solo.find((x) => REIN.includes(x)));
    const soloName = (a) => soloartName(a, satz);
    const klaerungText = (k) => k === "fremder" ? "erster Fremder" : k === "fehl" ? "erster Fehl" : "erster Trumpf";
    // Spec 037: Hochzeit mit Partnerwahl als eigener Schritt (nur mit Spaßsoli, siehe unten).
    if (viele && vorbehaltSchritt.partnerWahl && moeglich.includes("hochzeit")) {
        return h("section", { class: "tisch-panel vorbehalt-wahl", "aria-label": "Vorbehalt wählen" }, h("div", { class: "zeile" }, h("div", { class: "vorbehalt-kopf" }, kopfzeile, h("h2", {}, "Hochzeit: Wer wird dein Partner?")), h("button", { class: "knopf text", "data-fokus": "zurueck", onclick: () => { vorbehaltSchritt.partnerWahl = false; app.zeichne(); } }, "Zurück")), h("div", { class: "raster-3", role: "group", "aria-label": "Partner wird" }, ["fremder", "fehl", "trumpf"].map((k) => h("button", {
            class: "knopf", "data-fokus": `klaerung-${k}`, onclick: () => c.aktion({ typ: "vorbehalt", art: "hochzeit", klaerung: k }),
        }, klaerungText(k)))));
    }
    const hochzeitKnopf = () => h("button", {
        class: "knopf", "data-fokus": "hochzeit",
        onclick: () => viele && waehltSelbst ? (vorbehaltSchritt.partnerWahl = true, app.zeichne())
            : c.aktion({ typ: "vorbehalt", art: "hochzeit", ...(waehltSelbst ? { klaerung: vorbehaltSchritt.klaerung } : {}) }),
    }, "Hochzeit");
    const armutKnopf = () => h("button", { class: "knopf", "data-fokus": "armut", onclick: () => c.aktion({ typ: "vorbehalt", art: "armut" }) }, "Armut");
    // Spec 033: Stand und Überschrift neben „Doch gesund“ – so passt die Abfrage mit Hochzeit quer ohne Scrollen.
    // Spec 037: Mit Spaßsoli (drei Reihen Soli) stehen Hochzeit und Armut mit in dieser Zeile – fünf Reihen à 44 px passen quer nicht.
    return h("section", { class: `tisch-panel vorbehalt-wahl${viele ? " viele-soli" : ""}`, "aria-label": "Vorbehalt wählen" }, h("div", { class: "zeile" }, h("div", { class: "vorbehalt-kopf" }, kopfzeile, h("h2", {}, "Welcher Vorbehalt?")), viele && moeglich.includes("hochzeit") ? hochzeitKnopf() : null, viele && moeglich.includes("armut") ? armutKnopf() : null, zweiteRunde ? null : h("button", { class: "knopf text", "data-fokus": "doch-gesund", onclick: () => c.aktion({ typ: "vorbehalt", art: "gesund" }) }, "Doch gesund")), !viele && moeglich.includes("hochzeit") ? h("div", { class: "zeile" }, hochzeitKnopf(), waehltSelbst ? h("div", { class: "chips", role: "group", "aria-label": "Partner wird" }, ["fremder", "fehl", "trumpf"].map((k) => h("button", {
        class: "wahl", "aria-pressed": String(vorbehaltSchritt.klaerung === k), onclick: () => { vorbehaltSchritt.klaerung = k; app.zeichne(); },
    }, klaerungText(k)))) : null) : null, !viele && moeglich.includes("armut") ? armutKnopf() : null, solo.length ? h("div", { class: `solo-raster${viele ? " viele" : ""}`, role: "group", "aria-label": "Solo" }, solo.map((a) => h("button", {
        class: "knopf", "data-fokus": `solo-${a}`, "data-zeilenanfang": zeilenanfang(a) ? "" : null, onclick: () => c.aktion({ typ: "vorbehalt", art: "solo", soloart: a }),
        // Spec 037: Mit Spaßsoli steht der Trumpf klein darunter, damit „Kreuz“ und „Reines Kreuz“ vor dem Tipp unterscheidbar sind.
        "aria-label": viele ? `${soloName(a)} (${trumpfKurz(a, satz)})` : null,
    }, viele ? [h("span", {}, soloName(a)), h("span", { class: "solo-unter", "aria-hidden": "true" }, trumpfKurz(a, satz))] : soloName(a)))) : null, h("p", { class: "leise erklaerung", style: "margin: 0" }, "Die anderen sehen nur „Vorbehalt“. Wer spielt, entscheidet die Rangfolge: Solo vor Armut vor Hochzeit."));
}
/** Spec 016: Ein Spiel von Hand eintragen. Der Gastgeber wartet mit dem Austeilen, bis es eingetragen oder abgebrochen ist. */
function eintragStarten(app, c, ti) {
    c.eintragBeginnt();
    app.zeigeBlatt(null);
    app.geheZu(`/abend/${ti.sitzungId}/eintragen`);
}
/** Mit KI am Tisch gibt es kein Eintragen: Mit echten Karten spielen nur Menschen. */
const nurMenschen = (ti) => ti.plaetze.every((p) => !p.ki);
/** Spec 016: Der Gastgeber schreibt mit echten Karten weiter; die anderen gehen zum Spielblock. */
function schreiberWeiterPanel(app, ti) {
    return h("section", { class: "tisch-panel klein weiter-echt", "aria-label": "Mit echten Karten weiter" }, h("h2", {}, "Weiter mit echten Karten"), h("p", { style: "margin: 0", role: "status" }, `${ti.gastgeberName} schreibt jetzt mit echten Karten weiter. Den Spielblock siehst du jederzeit.`), h("button", {
        class: "knopf haupt", "data-fokus": "zum-spielblock",
        onclick: async () => { const sid = ti.sitzungId; await schliesseTisch(app); app.geheZu(sid ? `/abend/${sid}` : "/"); },
    }, "Spielblock ansehen"));
}
const TISCH_INSTALL = "dulle.installTischHinweis";
/**
 * Spec 042: Am iPhone im Browser (Safari erlaubt kein Vollbild) einmal je Abend zwischen zwei Spielen: „Mehr Platz: als App
 * installieren“. Nie während eines Stichs; im ersten Spielende des Abends, bis das nächste Spiel beginnt.
 */
function mehrPlatzHinweis(app, s, ti) {
    if (app.alsApp || geraet() !== "iphone")
        return null;
    const abend = ti.sitzungId ?? ti.tischId;
    if (!tischHinweisZeigen(leseLokal(TISCH_INSTALL), abend, s.spielNr))
        return null;
    schreibeLokal(TISCH_INSTALL, { abend, spielNr: s.spielNr });
    return h("button", { class: "knopf text", "data-fokus": "mehr-platz", "data-mehr-platz": "", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(installBlatt(app, { amTisch: true })) }, "Mehr Platz: als App installieren");
}
function endePanel(app, s, ti, name) {
    const d = s.ergebnis;
    const ids = ti.plaetze.map((p) => p.spielerId ?? "");
    const nameVon = (id) => name((ids.indexOf(id) + 1));
    const namen = d.gewinner.map(nameVon);
    const aufgezaehlt = namen.length > 1 ? `${namen.slice(0, -1).join(", ")} und ${namen.at(-1)}` : (namen[0] ?? "");
    const meineId = ids[s.ich - 1] ?? "";
    const ich = d.gewinner.includes(meineId);
    const partner = d.gewinner.filter((id) => id !== meineId).map(nameVon);
    const titel = soloEndeTitel(d, meineId, nameVon, kartensatz()) ?? (namen.length === 0 ? "Niemand gewinnt"
        : ich ? (partner.length === 0 ? "Du gewinnst" : `Du gewinnst mit ${partner.join(" und ")}`)
            : d.punkte[meineId] !== undefined ? `Du verlierst gegen ${aufgezaehlt}`
                : `${aufgezaehlt} ${namen.length === 1 ? "gewinnt" : "gewinnen"}`);
    let aufschluss = "";
    const r = spielAusRechner({
        nr: d.nr, vorhand: d.vorhand, amTisch: ids, spielart: d.spielart, re: d.re ?? [], augenRe: d.augenRe ?? 0, ansagen: d.ansagen ?? [], bock: d.bock,
        ...(d.soloart ? { soloart: d.soloart } : {}), ...(d.ohneStich ? { ohneStich: d.ohneStich } : {}), ...(d.vorbehalt ? { vorbehalt: d.vorbehalt } : {}),
        sonderpunkte: d.sonderpunkteArten ?? {},
    }, ti.profil);
    if (r.ok)
        aufschluss = aufschluesselung(r.wertung);
    const praemie = Object.entries(d.praemie ?? {}).map(([id, p]) => `Hochzeitsprämie ${nameVon(id)} +${p}`).join(" · ");
    const gastgeber = tisch()?.gastgeber;
    const c = tisch()?.client;
    const traegtEin = ti.eintragVon !== null ? (ti.eintragVon === ti.ich ? "Du trägst gerade ein Spiel ein." : `${name(ti.eintragVon)} trägt ein Spiel ein …`) : null;
    return h("section", { class: "tisch-panel ende", "aria-label": "Spielende" }, h("div", { class: "zeile" }, h("h2", { style: "flex-grow: 1" }, titel), h("strong", {}, `${d.wert} ${d.wert === 1 ? "Punkt" : "Punkte"}`)), h("p", { class: "leise", style: "margin: 0", "data-aufschluesselung": "" }, [`Re ${d.augenRe} Augen`, aufschluss, praemie].filter(Boolean).join(" · ")), h("div", { class: "verteilung" }, ids.map((id) => h("div", {}, h("span", { class: "name" }, id === meineId ? "du" : nameVon(id)), h("span", { class: "wert", "data-ergebnis": nameVon(id) }, punkteText((d.punkte[id] ?? 0) + (d.praemie?.[id] ?? 0), true)), ti.stand ? h("span", { class: "gesamt", "data-gesamt": nameVon(id) }, `gesamt ${punkteText(ti.stand.summen[id] ?? 0, true)}`) : null))), traegtEin ? h("p", { style: "margin: 0", role: "status", "data-eintrag": "" }, traegtEin) : null, 
    // Der Gastgeber muss nicht ewig warten, z. B. wenn jemand die Eingabe verlassen hat.
    gastgeber
        ? h("button", { class: "knopf haupt", "data-fokus": "naechstes", disabled: ti.eintragVon !== null, onclick: () => { vollbildZurueck(); void gastgeber.naechstesSpiel(); } }, "Nächstes Spiel")
        : h("p", { class: "leise", style: "margin: 0" }, `${ti.gastgeberName} startet das nächste Spiel.`), 
    // Spec 016: statt eines Live-Spiels (oder nachträglich) ein Spiel mit echten Karten eintragen.
    // Quer ist wenig Höhe: die beiden Nebenaktionen in einer Zeile.
    h("div", { class: "zeile", style: "justify-content: center; flex-wrap: wrap" }, 
    // Der Gastgeber muss nicht ewig warten, z. B. wenn jemand die Eingabe verlassen hat.
    gastgeber && ti.eintragVon !== null && ti.eintragVon !== ti.ich
        ? h("button", { class: "knopf", "data-fokus": "trotzdem", onclick: () => gastgeber.eintragFreigeben() }, "Nicht warten, weiter spielen") : null, c && ti.eintragenMoeglich && ti.eintragVon === null
        ? h("button", { class: "knopf", "data-fokus": "eintragen", onclick: () => eintragStarten(app, c, ti) }, "Spiel eintragen") : null, ti.sitzungId ? h("a", { class: "knopf text", href: `#/abend/${ti.sitzungId}` }, "Spielblock ansehen") : null, mehrPlatzHinweis(app, s, ti), 
    // Spec 017: Der natürliche Moment zum Aufhören. Mit Rückfrage, weil es alle betrifft.
    gastgeber && ti.sitzungId ? h("button", { class: "knopf text", "data-fokus": "ende-beenden", onclick: () => { if (nurKi(ti))
            void abendBeenden(app, true);
        else
            app.zeigeBlatt(beendenBlatt(app, false)); } }, nurKi(ti) ? "Üben beenden" : "Abend beenden …") : null));
}
// ---------- Wiederverbinden (Spec 012, Mockup „Verbindung weg“) ----------
/** Gemeinsame Frage, wenn ein Platz verwaist ist: Alle Verbliebenen sehen dasselbe, die erste Wahl gilt. */
function fragePanel(c, s, ti, name) {
    const f = ti.frage;
    const w = ti.wahl;
    const weg = name(f.platz);
    return h("section", { class: "tisch-panel schmal", "aria-label": "Entscheidung", "data-frage": f.platz }, h("h2", {}, `${weg} ist weg · ${seit(ti.plaetze[f.platz - 1]?.wegSeit ?? f.seit)}`), w ? [
        h("p", { style: "margin: 0", role: "status" }, `${w.platz === s.ich ? "Du hast" : `${name(w.platz)} hat`} „${WAHL_TEXT[w.wahl]}“ gewählt. Gilt in ${Math.max(0, Math.ceil((w.bis - Date.now()) / 1000))} s.`),
        w.platz === s.ich ? h("button", { class: "knopf", "data-fokus": "zuruecknehmen", onclick: () => c.zuruecknehmen() }, "Zurücknehmen") : null,
    ] : [
        // Spec 013: Die KI ist der Standard (Konzept), die anderen Wege bleiben gleichwertig daneben.
        h("button", { class: "knopf haupt", "data-fokus": "wahl-ki", onclick: () => c.wahl("ki") }, `KI spielt für ${weg}`),
        h("div", { class: "raster-2" }, h("button", { class: "knopf", "data-fokus": "wahl-warten", onclick: () => c.wahl("warten") }, "Weiter warten"), h("button", { class: "knopf", "data-fokus": "wahl-ersatz", onclick: () => c.wahl("ersatz") }, `Ersatz für ${weg}`), h("button", { class: "knopf", "data-fokus": "wahl-neuGeben", onclick: () => c.wahl("neuGeben") }, "Spiel neu geben"), h("button", { class: "knopf", "data-fokus": "wahl-beenden", onclick: () => c.wahl("beenden") }, "Abend beenden")),
        h("p", { class: "leise", style: "margin: 0" }, "Die erste Wahl gilt, 5 s lang zurücknehmbar."),
    ]);
}
/**
 * Stufe 4 (Spec 012, 025): Ein neues Gerät möchte an einen Platz. Alle sehen die Anfrage. Ein anderer Spieler bestätigt,
 * dann gilt sie nach 10 s; bis dahin kann der Bestätiger zurücknehmen und jeder andere ablehnen. Kommt der Inhaber mit
 * seinem Gerät zurück, verfällt sie.
 */
function wechselPanel(c, ti, ich, name) {
    const w = ti.wechsel;
    const wer = name(w.platz);
    if (w.bestaetigtVon && w.bis) {
        const rest = Math.max(0, Math.ceil((w.bis - Date.now()) / 1000));
        return h("section", { class: "tisch-panel klein", "aria-label": "Neues Gerät", "data-wechsel": "bestaetigt" }, h("h2", {}, `${wer} auf neuem Gerät`), 
        // Nur „… hat bestätigt.“ ist Status; die Sekunden zählen sichtbar mit, ohne jede Sekunde vorgelesen zu werden.
        h("p", { style: "margin: 0" }, h("span", { role: "status" }, `${name(w.bestaetigtVon)} hat bestätigt.`), " ", h("span", { "aria-hidden": "true" }, `In ${rest} s spielt das neue Gerät als ${wer} weiter.`), ` Kommt ${wer} vorher mit dem bisherigen Gerät zurück, bleibt alles beim Alten.`), w.bestaetigtVon === ich
            ? h("button", { class: "knopf", "data-fokus": "wechsel-zurueck", onclick: () => c.bestaetigungZurueck(w.platz) }, "Zurücknehmen")
            : h("button", { class: "knopf", "data-fokus": "wechsel-ablehnen", onclick: () => c.lehneAb(w.platz) }, "Ablehnen"));
    }
    return h("section", { class: "tisch-panel klein", "aria-label": "Neues Gerät", "data-wechsel": "anfrage" }, h("h2", {}, `${wer} auf neuem Gerät?`), h("p", { class: "leise", style: "margin: 0" }, `${wer}s Verbindung ist weg. Ein neues Gerät möchte als ${wer} weiterspielen. Bestätige nur, wenn ${wer} es wirklich in der Hand hat. Das bisherige Gerät verliert dann den Platz.`), h("div", { class: "raster-2" }, h("button", { class: "knopf haupt", "data-fokus": "wechsel-ja", onclick: () => c.bestaetige(w.platz) }, `Ja, das ist ${wer}`), h("button", { class: "knopf", "data-fokus": "wechsel-nein", onclick: () => c.lehneAb(w.platz) }, "Ablehnen")));
}
function beendetPanel(app, ti, unterbrochen) {
    return h("section", { class: "tisch-panel", "aria-label": "Abend beendet" }, h("h2", {}, "Abend beendet"), h("p", { class: "leise", style: "margin: 0" }, unterbrochen ? "Alle abgeschlossenen Spiele bleiben gespeichert. Das unterbrochene Spiel zählt nicht." : "Alle Spiele bleiben gespeichert."), beendetKnoepfe(app, ti));
}
/** „Zur Abrechnung“ (Gastgeber) oder „Spielblock ansehen“ und „Zur Startseite“ (Gäste), mit und ohne Sicht (Spec 035). */
function beendetKnoepfe(app, ti) {
    const gastgeber = tisch()?.rolle === "gastgeber";
    return gastgeber && ti.sitzungId
        ? h("button", { class: "knopf haupt", "data-fokus": "zur-abrechnung", onclick: async () => { await schliesseTisch(app); app.geheZu(`/abend/${ti.sitzungId}/abrechnung`); } }, "Zur Abrechnung")
        : [h("button", { class: "knopf haupt", "data-fokus": "tisch-verlassen", onclick: async () => { tisch()?.client?.trennen(); await schliesseTisch(app); app.geheZu(ti.sitzungId ? `/abend/${ti.sitzungId}` : "/"); } }, "Spielblock ansehen"),
            h("button", { class: "knopf text", "data-fokus": "zur-startseite", onclick: async () => { tisch()?.client?.trennen(); await schliesseTisch(app); app.geheZu("/"); } }, "Zur Startseite")];
}
/** Spec 012, geplant: an wen der Tisch gehen kann (verbunden, Mensch). */
const uebergabeZiele = (ti) => ti.plaetze.filter((p) => p.platz !== ti.ich && p.zustand === "da" && !p.ki);
/** Spec 017 (UI): die Übergabe gebündelt in einem Blatt, damit das Menü kurz bleibt. */
function uebergabeBlatt(app, ti) {
    return h("div", { class: "gruppe" }, h("div", { class: "blatt-kopf" }, h("h2", {}, "Tisch übergeben"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen")), h("p", { class: "leise", style: "margin: 0" }, "Das andere Gerät hält dann die Karten. Du spielst normal weiter."), uebergabeZiele(ti).map((p) => h("button", {
        class: "knopf", "data-fokus": `uebergeben-${p.platz}`,
        onclick: async () => {
            app.zeigeBlatt(null);
            const fehler = await uebergeben(app, p.platz);
            if (fehler)
                app.melde(fehler);
            else
                app.geheZu("/tisch");
        },
    }, `An ${p.name} übergeben`)));
}
/** Spec 017: Nur KI an den anderen Plätzen (Gegen die KI üben). */
const nurKi = (ti) => ti.plaetze.every((p) => p.platz === ti.ich || p.ki);
/** Spec 017: Rückfrage, weil „Abend beenden“ alle betrifft. */
export function beendenBlatt(app, laeuft) {
    return h("div", { class: "gruppe" }, h("h2", {}, "Abend für alle beenden?"), h("p", { class: "leise", style: "margin: 0" }, laeuft
        ? "Das laufende Spiel zählt nicht. Alle anderen Spiele bleiben gespeichert, danach kommt die Abrechnung."
        : "Alle Spiele bleiben gespeichert, danach kommt die Abrechnung."), h("button", { class: "knopf haupt", "data-fokus": "beenden-ja", onclick: async () => { app.zeigeBlatt(null); await abendBeenden(app); } }, "Beenden"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
/** Spec 017: Stand des Abends über dem Tisch (Summen wie im Spielblock), ohne den Tisch zu verlassen. */
function standBlatt(app, ti) {
    const stand = ti.stand;
    const reihe = ti.plaetze.filter((p) => p.spielerId).map((p) => ({ name: p.platz === ti.ich ? `${p.name ?? ""} (du)` : p.name ?? "", wert: stand?.summen[p.spielerId] ?? 0 }))
        .sort((a, b) => b.wert - a.wert);
    return h("div", { class: "gruppe", "aria-label": "Stand des Abends" }, h("div", { class: "blatt-kopf" }, h("h2", {}, "Stand des Abends"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen")), h("p", { class: "leise", style: "margin: 0" }, stand ? `Nach ${stand.spiele} ${stand.spiele === 1 ? "Spiel" : "Spielen"}` : "Noch kein Spiel."), h("div", { class: "stand-liste" }, reihe.map((z) => h("div", { class: "stand-zeile" }, h("span", {}, z.name), h("strong", { "data-stand": z.name }, punkteText(z.wert, true))))), ti.sitzungId ? h("a", { class: "knopf", href: `#/abend/${ti.sitzungId}`, onclick: () => app.zeigeBlatt(null) }, "Spielblock ansehen") : null);
}
/** Spec 017: den eigenen Namen ändern; der Gastgeber trägt ihn ein. */
export function nameBlatt(app, c, jetzt) {
    let wert = jetzt;
    const speichern = () => { const n = wert.trim(); if (!n)
        return; c.umbenennen(n); app.zeigeBlatt(null); };
    return h("form", { class: "gruppe", onsubmit: (e) => { e.preventDefault(); speichern(); } }, h("h2", {}, "Dein Name"), h("label", { for: "eigener-name" }, "So sehen dich die anderen"), h("input", { id: "eigener-name", type: "text", maxlength: 24, value: jetzt, "data-fokus": "eigener-name", oninput: (e) => { wert = e.target.value; } }), h("button", { class: "knopf haupt", type: "submit" }, "Speichern"), h("button", { class: "knopf text", type: "button", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
/** Mitspieler ohne Verbindung: letzter Stand bleibt stehen, darüber der Weg zurück (Stufe 3) und, wenn dran, die Übernahme. */
function verbindungWegPanel(app, t, c, ti, name) {
    const gastgeber = ti.gastgeberName || "dem Gastgeber";
    const neu = t.neu;
    let weg;
    if (neu?.tisch && !neu.platz) {
        // Nach einer Übernahme kennt das neue Gastgeber-Gerät die alten Tokens nicht: sich selbst auswählen.
        const ichId = ti.ich ? ti.plaetze[ti.ich - 1]?.spielerId ?? null : null;
        const frei = neu.tisch.plaetze.some((p) => p.spielerId === ichId && (p.zustand === "weg" || p.ki === "fuer"));
        weg = [
            neu.meldung ?? neu.hinweis ? h("p", { style: "margin: 0", role: "status" }, neu.meldung ?? neu.hinweis) : null,
            ichId && frei
                ? h("button", { class: "knopf haupt", "data-fokus": "als-ich", onclick: () => neu.waehle(ichId) }, `Als ${ti.ich ? name(ti.ich) : ""} weiterspielen`)
                : h("p", { class: "leise", style: "margin: 0" }, "Verbunden, warte auf deinen Platz …"),
        ];
    }
    else if (t.antwort) {
        if (qrFuer?.code !== t.antwort.code) {
            const platz = h("div", { class: "qr qr-laedt" }, "QR-Code wird erstellt …");
            const fuer = { code: t.antwort.code, el: platz };
            qrFuer = fuer;
            void qrCode(t.antwort.code, "Dein Antwort-Code").then((el) => { if (qrFuer === fuer) {
                platz.replaceWith(el);
                fuer.el = el;
            } });
        }
        weg = h("div", { class: "zurueck-qr" }, qrFuer.el, h("div", { class: "spalte" }, h("p", { style: "margin: 0" }, `Zeig diesen Code ${gastgeber}. Dort „Antwort scannen“ tippen.`), h("details", {}, h("summary", {}, "Code als Text"), h("textarea", { readonly: true, rows: 2, "aria-label": "Dein Antwort-Code", id: "antwort-code" }, t.antwort.code))));
    }
    else {
        const scanZiel = h("div", { class: "scan-ziel" });
        const feld = h("textarea", { rows: 2, placeholder: "Einladung hier einfügen", "aria-label": "Einladung als Text", id: "rueckkehr-einladung" });
        weg = [
            // Mit Internet und Raum kommt man von selbst zurück (Spec 030); der QR-Weg ist dann nur der Ausweg.
            h("p", { style: "margin: 0" }, ti.raum && navigator.onLine
                ? `Klappt das nicht, holt dich ${gastgeber} per Einladung zurück:`
                : `Bitte ${gastgeber}, dich zurückzuholen. Dann die Einladung scannen, du bekommst deine Karten zurück.`),
            h("button", {
                class: ti.raum && navigator.onLine ? "knopf" : "knopf haupt", "data-fokus": "einladung-scannen",
                onclick: async () => {
                    scannerStopp?.();
                    scannerStopp = await scanne(scanZiel, (text) => { scannerStopp = null; void zurueckkehren(app, text, fingerabdruckAusText(text)); }, (m) => app.melde(m));
                },
            }, "Einladung scannen"),
            scanZiel,
            h("details", {}, h("summary", {}, "Einladung als Text (ohne Kamera)"), feld, h("button", { class: "knopf", "data-fokus": "einladung-uebernehmen", onclick: () => void zurueckkehren(app, feld.value, fingerabdruckAusText(feld.value)) }, "Übernehmen")),
        ];
    }
    const gastgeberWeg = ti.gastgeberPlatz;
    return h("section", { class: "tisch-panel breit", "aria-label": "Verbindung weg", role: "alert" }, h("h2", {}, `Verbindung zum Tisch weg · ${seit(c.wegSeit)}`), 
    // Mit Internet und Raum kommt man von selbst zurück (Spec 030); das steht oben, der QR-Weg darunter ist der Ausweg.
    // Die Zusage gilt nur, solange die Trennung frisch ist; danach ehrlich sagen, dass es hakt (es wird weiter versucht).
    ti.raum && navigator.onLine && (c.wegSeit === null || Date.now() - c.wegSeit < ZUSAGE_MS)
        ? h("p", { style: "margin: 0", role: "status", "data-raum-versuch": "" }, "Du kommst gleich über das Internet von selbst zurück, mit deinen Karten …")
        : ti.raum && navigator.onLine ? h("p", { style: "margin: 0", role: "status", "data-raum-versuch": "haengt" }, "Über das Internet hat es noch nicht geklappt. Es wird weiter versucht.")
            : ti.raum ? h("p", { style: "margin: 0", role: "status", "data-raum-versuch": "offline" }, "Kein Internet. Hol dir unten eine neue Einladung vom Gastgeber.") : null, t.fehler ? h("p", { class: "hinweis fehler", style: "margin: 0" }, t.fehler) : null, weg, darfUebernehmen() ? h("div", { class: "uebernahme" }, h("p", { style: "margin: 0" }, `Ist ${name(gastgeberWeg)}s Handy ganz weg? Dann übernimmt dein Handy den Tisch. Das laufende Spiel wird neu gegeben.`), h("button", {
        class: "knopf", "data-fokus": "tisch-uebernehmen",
        onclick: async () => { await uebernehmen(app, null, ti, false); app.geheZu(`/runde/${ti.rundeId}/am-handy`); },
    }, "Tisch übernehmen")) : null);
}
function menue(app, c, ti) {
    const t = tisch();
    const gastgeber = t?.rolle === "gastgeber";
    const ueben = nurKi(ti);
    const laeuft = !!t?.gastgeber?.spiel && t.gastgeber.spiel.phase !== "ende";
    const meinName = ti.plaetze.find((p) => p.platz === ti.ich)?.name ?? "";
    return h("div", { class: "gruppe tisch-menue" }, h("div", { class: "blatt-kopf" }, h("h2", {}, "Menü"), h("button", { class: "knopf text", "data-fokus": "menue-schliessen", onclick: () => app.zeigeBlatt(null) }, "Schließen")), ti.sitzungId ? h("a", { class: "knopf", href: `#/abend/${ti.sitzungId}`, onclick: () => app.zeigeBlatt(null) }, "Spielblock ansehen") : null, 
    // Spec 017 (UI): Aufhören steht oben, damit es quer ohne Scrollen zu sehen ist (so nennt es die Kurzanleitung).
    gastgeber && ti.sitzungId ? (ueben
        ? h("button", { class: "knopf", "data-fokus": "ueben-beenden", onclick: async () => { app.zeigeBlatt(null); await abendBeenden(app, true); } }, "Üben beenden")
        : h("button", { class: "knopf", "data-fokus": "abend-beenden", onclick: () => app.zeigeBlatt(beendenBlatt(app, laeuft)) }, "Abend beenden …")) : null, 
    // Spec 039: Beim Üben die Stärke ändern (ab dem nächsten Spiel).
    gastgeber && ueben && t?.gastgeber ? h("button", {
        class: "knopf", "data-fokus": "staerke-aendern", "aria-haspopup": "dialog",
        onclick: () => app.zeigeBlatt(staerkeAendernBlatt(app, t.gastgeber)),
    }, "Stärke ändern") : null, 
    // Spec 016: Eintragen geht zwischen zwei Spielen; mitten im Spiel steht, wann es geht.
    nurMenschen(ti) && ti.sitzungId ? h("button", {
        class: "knopf", "data-fokus": "menue-eintragen", disabled: !ti.eintragenMoeglich || (ti.eintragVon !== null && ti.eintragVon !== ti.ich),
        onclick: () => eintragStarten(app, c, ti),
    }, "Spiel eintragen") : null, nurMenschen(ti) && ti.sitzungId && !ti.eintragenMoeglich ? h("p", { class: "leise", style: "margin: 0" }, "Eintragen geht nach diesem Spiel.") : null, gastgeber && nurMenschen(ti) && ti.eintragenMoeglich ? h("button", {
        class: "knopf", "data-fokus": "echte-karten",
        onclick: async () => { app.zeigeBlatt(null); const f = await mitEchtenKartenWeiter(app); if (f)
            app.melde(f); },
    }, "Mit echten Karten weiter") : null, h("a", { class: "knopf", href: "#/einstellungen", onclick: () => app.zeigeBlatt(null) }, "Kartensatz ändern"), 
    // Spec 038: Die Regeln des Abends zum Lesen – auch für einen Ersatzspieler, der erst mitten im Abend dazukommt.
    h("button", { class: "knopf", "data-fokus": "menue-regeln", onclick: () => app.zeigeBlatt(regelnAnsehenBlatt(app, ti.profil)) }, "Regeln ansehen"), ti.ich && !ueben ? h("button", { class: "knopf", "data-fokus": "name-aendern", onclick: () => app.zeigeBlatt(nameBlatt(app, c, meinName)) }, "Name ändern") : null, gastgeber && !ueben ? h("a", { class: "knopf", href: `#/runde/${ti.rundeId}/am-handy`, onclick: () => app.zeigeBlatt(null) }, "Mitspieler neu einladen") : null, 
    // Spec 012, geplant: zwischen zwei Spielen an ein verbundenes Gerät übergeben.
    gastgeber && (!t?.gastgeber?.spiel || t.gastgeber.spiel.phase === "ende") && uebergabeZiele(ti).length > 0
        ? h("button", { class: "knopf", "data-fokus": "uebergeben", onclick: () => app.zeigeBlatt(uebergabeBlatt(app, ti)) }, "Tisch übergeben …") : null, 
    // Spec 018 (Erstnutzer): Auch der Gastgeber kommt zur Startseite; der Tisch läuft weiter, die Startseite führt zurück.
    gastgeber ? h("a", { class: "knopf", href: "#/", "data-fokus": "menue-startseite", onclick: () => app.zeigeBlatt(null) }, "Zur Startseite") : null, !gastgeber ? h("button", { class: "knopf", onclick: async () => { app.zeigeBlatt(null); c.trennen(); await schliesseTisch(app); app.geheZu("/"); } }, "Tisch verlassen") : null);
}
//# sourceMappingURL=spieltisch.js.map
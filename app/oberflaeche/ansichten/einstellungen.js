// Einstellungen dieses Geräts (Spec 011, 030, 005, 040): Kartensatz, Verbindung (TURN), Export an die Homepage.
import { filzkopf, installAnleitung, kurzanleitung, meldung } from "../bausteine.js";
import { ladenKnopf } from "../sicherung.js";
import { speicherText } from "../../speicher/persistenz.js";
import { h } from "../dom.js";
import { alleKartensaetze, istEigener, karte, kartensatz, loescheKartensatz, speichereKartensatz, waehleKartensatz } from "../karten.js";
import { pruefeKartensatz } from "../../kern/kartensatz.js";
import { neueUlid } from "../../kern/ulid.js";
import { leseLokal, schreibeLokal } from "../app.js";
import { appVersion, raumNeuBetreten, tisch, TURN, verbindungTesten, vermittlungNeu } from "../tisch.js";
import { netzText } from "../../netz/netztest.js";
import { soFunktioniertEs } from "../verbindungsHilfe.js";
import { TURN_MAX, turnAdresseGueltig } from "../../netz/turn.js";
import { pruefeTurn } from "../../netz/turnPruefung.js";
import { autoSenden, exportAuto, exportEinstellung, exportHeimnetz, exportJetzt, exportLaeuft, exportStand, ladeExport, speichereExport, spielLaeuft, verbindungPruefen } from "../export.js";
import { bilderAnzahl, bilderLoeschen, bilderStand, profilbilderAn, setzeProfilbilder } from "../profilbilder.js";
import { pruefeAdresse } from "../../netz/export.js";
const VORSCHAU = ["herz-A-a", "herz-10-a", "herz-K-a", "herz-D-a", "herz-B-a", "herz-9-a"];
const FARBEN = ["kreuz-D-a", "pik-D-a", "herz-D-a", "karo-D-a"];
export function einstellungen(app, teile = []) {
    const aktuell = kartensatz().id;
    // Spec 019 B: „TURN eintragen“ führt hierher (#/einstellungen/verbindung) und öffnet den Abschnitt.
    if (teile[1] === "verbindung" && !verbindungGezeigt) {
        verbindungGezeigt = true;
        turnOffen = true;
        queueMicrotask(() => document.getElementById("verbindung")?.scrollIntoView({ block: "start" }));
    }
    if (teile[1] !== "verbindung")
        verbindungGezeigt = false;
    return h("div", { class: "seite" }, 
    // Spec 019 I: Wer über „TURN eintragen“ vom Tisch kam, kommt mit „Zurück“ wieder dorthin.
    filzkopf("Einstellungen", "Gilt nur für dieses Gerät", { rechts: h("a", { class: "knopf", href: zurueckZiel(teile), "data-fokus": "einstellungen-zurueck" }, "Zurück") }), meldung(app), 
    // Spec 017: Hilfe mit Kurzanleitung; Spec 018 (Gestaltung): „Als App installieren“ als eigener Abschnitt.
    h("section", { class: "gruppe", "aria-labelledby": "hilfe-titel" }, h("h2", { id: "hilfe-titel" }, "Hilfe"), kurzanleitung(true)), h("section", { class: "gruppe", "aria-labelledby": "app-titel" }, h("h2", { id: "app-titel" }, "Als App installieren"), app.alsApp ? h("p", { class: "leise", style: "margin: 0" }, "Dulle läuft schon als App.") : installAnleitung(app)), 
    // Spec 018: eine Runde aus einer Sicherungsdatei laden (früher auf der Startseite).
    // Spec 022 B: Behält der Browser die Daten? Sonst regelmäßig als Datei sichern.
    h("section", { class: "gruppe", "aria-labelledby": "datei-titel" }, h("h2", { id: "datei-titel" }, "Sicherung"), h("p", { class: "leise", style: `margin: 0${app.persistenz === "dauerhaft" ? "" : "; color: var(--warning)"}`, "data-speicher": app.persistenz }, speicherText(app.persistenz)), h("p", { class: "leise", style: "margin: 0" }, "Eine Runde aus einer Sicherungsdatei übernehmen, z. B. von einem anderen Handy."), ladenKnopf(app)), h("section", { class: "gruppe", "aria-labelledby": "kartensatz-titel" }, h("h2", { id: "kartensatz-titel" }, "Kartensatz"), h("div", { class: "liste-saetze", role: "radiogroup", "aria-labelledby": "kartensatz-titel" }, alleKartensaetze().map((satz) => h("button", {
        class: "wahl satz-wahl", role: "radio", "aria-checked": String(satz.id === aktuell), "data-fokus": `satz-${satz.id}`,
        onclick: () => { waehleKartensatz(satz.id); app.zeichne(); },
    }, h("span", { class: "satz-kopf" }, h("strong", {}, satz.name), h("span", { class: "leise" }, satz.beschreibung)), h("span", { class: "satz-reihe", "aria-hidden": "true" }, VORSCHAU.map((id) => karte(id, { groesse: "klein", satz }))), h("span", { class: "satz-reihe", "aria-hidden": "true" }, FARBEN.map((id) => karte(id, { groesse: "klein", satz })))))), 
    // Spec 020: eigene Sätze bearbeiten, alle kopieren, eigene löschen.
    h("div", { class: "chips", role: "group", "aria-label": "Gewählter Kartensatz" }, istEigener(aktuell) ? h("a", { class: "wahl", href: `#/kartensatz/${aktuell}`, "data-fokus": "satz-bearbeiten" }, "Bearbeiten") : null, h("a", { class: "wahl", href: `#/kartensatz/${aktuell}/kopie`, "data-fokus": "satz-kopieren" }, "Kopieren und anpassen"), istEigener(aktuell) ? h("button", { class: "wahl", "data-fokus": "satz-loeschen", onclick: () => app.zeigeBlatt(h("div", { class: "gruppe" }, h("h2", {}, `„${kartensatz().name}“ löschen?`), h("p", { class: "leise" }, "Nur auf diesem Gerät. Wer den Satz als Datei hat, behält ihn."), h("button", { class: "knopf", "data-fokus": "wirklich-loeschen", onclick: async () => { app.zeigeBlatt(null); await loescheKartensatz(aktuell); app.zeichne(); } }, "Löschen"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Behalten"))) }, "Löschen") : null), h("div", { class: "raster-2" }, h("a", { class: "knopf haupt", href: "#/kartensatz/neu", "data-fokus": "satz-bauen" }, "Eigenen Kartensatz bauen"), h("label", { class: "knopf datei-knopf" }, "Kartensatz aus Datei", h("input", { type: "file", accept: ".json,application/json", class: "unsichtbar", "aria-label": "Kartensatz aus Datei", "data-fokus": "satz-datei", onchange: async (ev) => {
            const datei = ev.target.files?.[0];
            if (!datei)
                return;
            let json;
            try {
                json = JSON.parse(await datei.text());
            }
            catch {
                app.melde("Diese Datei ist kein Kartensatz.");
                return;
            }
            const r = pruefeKartensatz(json);
            if (!r.ok) {
                app.melde(r.fehler[0] ?? "Diese Datei ist kein Kartensatz.");
                return;
            }
            // Gleiche ID wie ein mitgelieferter Satz: als eigener mit neuer ID.
            const satz = istEigener(r.satz.id) || r.satz.id.startsWith("eigen-") ? r.satz : { ...r.satz, id: `eigen-${neueUlid().toLowerCase().slice(-12)}` };
            await speichereKartensatz(satz);
            waehleKartensatz(satz.id);
            app.melde(`„${satz.name}“ geladen und ausgewählt.`, "info");
        } }))), h("p", { class: "leise" }, "Die Karten sehen im hellen und im dunklen Modus gleich aus, wie echte Karten.")), verbindung(app), exportBereich(app));
}
/** Getipptes, noch nicht gespeichert: übersteht ein Neuzeichnen (z. B. wenn ein Senden gerade fertig wird). */
const exportEntwurf = {};
/** Ergebnis von „Empfang prüfen“ und „Jetzt senden“: unter den Knöpfen, wo man getippt hat (UI-Prüfung 005). */
let exportMeldung = null;
/** Spec 040 (UI-Prüfung): In den Einstellungen sagt der Stand nach einer Sperre, was zu tun ist. */
const GESPERRT_TEXT = {
    schluessel: "Die Homepage hat den Schlüssel abgelehnt. Schlüssel neu einfügen und „Empfang prüfen“ tippen.",
    nichtEingerichtet: "Auf der Homepage ist noch kein Schlüssel eingerichtet. Dort einrichten, dann „Empfang prüfen“ tippen.",
    keineSpiele: "Diese Homepage nimmt keine Spiele an. Stimmt die Adresse? Danach „Empfang prüfen“ tippen.",
};
/** Spec 005, 040: optionaler Export an die eigene Homepage. */
function exportBereich(app) {
    const e = exportEinstellung();
    if (e === undefined) {
        void ladeExport(app).then(() => app.zeichne());
        return h("div", {});
    }
    const st = exportStand();
    const au = exportAuto();
    const heimnetz = exportHeimnetz();
    const wert = (id) => document.getElementById(id)?.value.trim() ?? "";
    // Felder speichern beim Verlassen, ohne neu zu zeichnen: sonst ginge verloren, was man im nächsten Feld schon tippt.
    const speichern = async (auto = e?.auto ?? true, neuZeichnen = true) => {
        const adresse = wert("export-adresse");
        const fehler = adresse ? pruefeAdresse(adresse) : null;
        if (fehler) {
            exportMeldung = { text: fehler, fehler: true };
            app.zeichne();
            return false;
        }
        await speichereExport(app, adresse ? { adresse, schluessel: wert("export-schluessel"), auto } : null);
        if (neuZeichnen)
            app.zeichne();
        return true;
    };
    const zeit = (iso) => new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    return h("details", { class: "gruppe", "data-export": "", ...(e || exportEntwurf.adresse || exportMeldung ? { open: true } : {}) }, h("summary", {}, "Export an die Homepage"), e && heimnetz === "verweigert" && !(exportMeldung && !exportMeldung.fehler) ? h("p", { class: "hinweis fehler", "data-heimnetz": "verweigert" }, "Der Browser erlaubt den Zugriff aufs Heimnetz nicht. In den Website-Einstellungen des Browsers „Geräte im lokalen Netzwerk“ erlauben.") : null, h("p", { class: "leise" }, "Nur, wenn du eine eigene Homepage hast, die Spiele empfängt und Profilbilder liefert. Ohne Adresse sendet und holt die App nichts."), h("label", { for: "export-adresse" }, "Adresse der Homepage"), h("input", { id: "export-adresse", type: "url", inputmode: "url", placeholder: "https://homepage.…:8443", value: exportEntwurf.adresse ?? e?.adresse ?? "", autocomplete: "off", spellcheck: false,
        oninput: (ev) => { exportEntwurf.adresse = ev.target.value; exportMeldung = null; }, onchange: () => void speichern(undefined, false) }), h("label", { for: "export-schluessel" }, "Schlüssel"), h("input", { id: "export-schluessel", type: "password", value: exportEntwurf.schluessel ?? e?.schluessel ?? "", autocomplete: "off",
        oninput: (ev) => { exportEntwurf.schluessel = ev.target.value; }, onchange: () => void speichern(undefined, false) }), h("p", { class: "leise" }, "Gesendet werden alle Spiele der Runden auf diesem Gerät, mit den Namen der Spieler, aber keine Übungsspiele."), h("div", { class: "chips" }, h("button", {
        class: "wahl", "aria-pressed": String(e?.auto ?? true), "data-fokus": "export-auto", disabled: !e,
        onclick: () => void speichern(!(e?.auto ?? true)),
    }, `Automatisch senden, wenn die Homepage erreichbar ist: ${(e?.auto ?? true) ? "an" : "aus"}`)), e?.auto && heimnetz === "fragen" && !au.bestaetigt ? h("p", { class: "leise", "data-heimnetz": "fragen" }, "Einmal „Empfang prüfen“ tippen, damit der Browser das Heimnetz erlaubt.") : null, h("div", { class: "raster-2" }, h("button", { class: "knopf", "data-fokus": "export-pruefen", disabled: exportLaeuft(), onclick: async () => {
            if (!(await speichern()))
                return;
            const f = await verbindungPruefen(app);
            exportMeldung = { text: f ?? "Empfang klappt.", fehler: !!f };
            app.zeichne();
        } }, "Empfang prüfen"), h("button", { class: "knopf", "data-fokus": "export-senden", disabled: exportLaeuft() || spielLaeuft(), onclick: async () => {
            if (!(await speichern()))
                return;
            const s = await exportJetzt(app);
            if (s) {
                exportMeldung = { text: s.fehler ?? (s.wartend ? "Gesendet, aber noch nicht alles angekommen." : "Alles gesendet."), fehler: !!s.fehler };
                app.zeichne();
            }
        } }, exportLaeuft() ? "Sendet …" : "Jetzt senden")), spielLaeuft() ? h("p", { class: "leise" }, "Während ein Spiel läuft, wird nicht gesendet. Nach dem Spiel geht „Jetzt senden“ wieder.") : null, exportMeldung ? h("p", { class: exportMeldung.fehler ? "hinweis fehler" : "hinweis info", role: exportMeldung.fehler ? "alert" : "status" }, exportMeldung.text) : null, e && (st || au.gesperrt) && !exportMeldung?.fehler ? h("p", { class: `${au.gesperrt || st?.fehler ? "hinweis fehler" : "leise"}`, "data-export-stand": "" }, au.gesperrt ? GESPERRT_TEXT[au.gesperrt] ?? `Letzter Versuch: ${st?.fehler ?? ""}` : !st ? "" : st.fehler ? `Letzter Versuch: ${st.fehler}` : `Zuletzt gesendet: ${st.zuletzt ? zeit(st.zuletzt) : "noch nie"}${st.spiele !== undefined ? ` · ${st.spiele === 1 ? "1 Spiel" : `${st.spiele} Spiele`}` : ""}${st.wartend ? " · noch nicht alles angekommen" : ""}`) : null, e ? profilbilderBereich(app) : null);
}
/** Spec 041: Schalter „Profilbilder von der Homepage“ und „Bilder löschen“ – nur mit eingetragener Homepage. */
function profilbilderBereich(app) {
    const an = profilbilderAn();
    const anzahl = bilderAnzahl();
    const st = bilderStand();
    const gesperrt = exportAuto().gesperrt;
    const bilder = anzahl === 1 ? "1 Bild" : `${anzahl} Bilder`;
    // Erstnutzer 041: „verknüpfen“ wie auf der Homepage (nicht „verbunden“, das ist in Dulle die Netzverbindung).
    const wie = "Spieler, die du auf der Homepage (Seite Dulle) mit einem Profil verknüpft hast, bekommen dessen Bild.";
    const text = !an ? "Aus: Dulle zeigt nur die Namen. Gespeicherte Bilder sind gelöscht."
        : gesperrt ? `${anzahl > 0 ? `${bilder} auf diesem Gerät. ` : ""}Neue Bilder kommen erst, wenn die Homepage den Schlüssel wieder annimmt (siehe oben).`
            : st.angeboten === false ? "Diese Homepage bietet keine Profilbilder an."
                : anzahl > 0 ? `${bilder} auf diesem Gerät. Sie bleiben hier und gehen an niemanden weiter. Weitere: auf der Homepage verknüpfen.`
                    : st.geloescht ? "Bilder gelöscht. Sie kommen wieder, sobald Dulle die Homepage das nächste Mal erreicht. Ganz ohne Bilder: den Schalter darüber auf „aus“ stellen."
                        : `${wie} Es bleibt auf diesem Gerät.`;
    return h("div", { class: "gruppe", "data-profilbilder": "" }, h("div", { class: "chips" }, h("button", {
        class: "wahl", "aria-pressed": String(an), "data-fokus": "profilbilder", onclick: () => void setzeProfilbilder(app, !an).then(() => { if (!an)
            void autoSenden(app); }),
    }, `Profilbilder von der Homepage: ${an ? "an" : "aus"}`)), h("p", { class: "leise", "data-bilder-stand": "" }, text, an && !gesperrt && st.fehler ? h("span", { "data-bilder-fehler": "" }, ` Letzter Versuch: ${st.fehler}`) : null), an && anzahl > 0 ? h("button", {
        class: "knopf", "data-fokus": "bilder-loeschen",
        // UI 041: Der Knopf verschwindet danach; der Fokus geht zum Schalter, nicht verloren.
        onclick: () => void bilderLoeschen(app).then(() => requestAnimationFrame(() => document.querySelector('[data-fokus="profilbilder"]')?.focus())),
    }, "Bilder löschen") : null);
}
/** Spec 019 I: „Zurück“ führt zur Einladeseite, wenn man von dort über „TURN eintragen“ kam. */
function zurueckZiel(teile) {
    const t = tisch();
    return teile[1] === "verbindung" && t?.rolle === "gastgeber" && t.rundeId ? `#/runde/${t.rundeId}/am-handy` : "#/";
}
/** Spec 030/019: optionaler TURN-Server für Verbindungen über das Internet. */
/** Getipptes für TURN, bis es gespeichert ist: übersteht jedes Neuzeichnen (UI-Prüfung 030). */
const turnEntwurf = {};
let turnMeldung = null;
let turnPrueft = false;
let turnOffen = false;
let verbindungGezeigt = false;
let passwortZeigen = false;
// Spec 019 (Sicherheit): Wer die Einstellungen verlässt, findet das Passwort beim nächsten Mal wieder verdeckt.
addEventListener("hashchange", () => { if (!location.hash.startsWith("#/einstellungen"))
    passwortZeigen = false; });
/** Spec 019 I: Was nach dem Speichern gilt – ehrlich, auch wenn Link-Gäste kurz neu verbunden werden. */
function giltText(wirkung) {
    return {
        unveraendert: "",
        keinTisch: "Gilt ab der nächsten Verbindung über das Internet.",
        sofort: "Gilt sofort: Wer nicht durchkam, tippt „Noch einmal versuchen“.",
        neuVerbunden: "Gilt sofort. Wer schon über den Link am Tisch sitzt, wird kurz neu verbunden und kommt von selbst zurück.",
        nachSpiel: "Gilt nach diesem Spiel – sonst würden alle, die über den Link spielen, mitten im Spiel getrennt.",
    }[wirkung];
}
/** Spec 019 H: Ergebnis von „Verbindung testen“. */
let test = null;
/** Spec 019 H: Ein Satz zum Ergebnis von „Verbindung testen“ (Erstnutzer, Runde 2). */
function testRat(t) {
    if (!t.vermittler || t.vermittler.verbunden === 0)
        return "Kein Vermittler erreichbar: Prüfe das Internet.";
    if (t.weiterleitung === false)
        return "Dein TURN-Eintrag klappt nicht: Adresse, Benutzername oder Passwort prüfen.";
    if (t.weiterleitung)
        return "Mit dem TURN-Server sollte es auch zwischen verschiedenen Netzen klappen.";
    if (t.netz === "gesperrt")
        return "Dein Netz lässt keine direkte Verbindung nach außen zu: Zwischen verschiedenen Netzen klappt es nur, wenn der Gastgeber einen TURN-Server eingetragen hat.";
    if (t.netz === "streng")
        return "Dein Netz ist streng: Zwischen verschiedenen Netzen klappt es meist nur, wenn der Gastgeber einen TURN-Server eingetragen hat.";
    return "Im selben WLAN klappt es. Zwischen verschiedenen Netzen hängt es auch vom Netz der anderen ab.";
}
/** Spec 019 C/E: Adressen aus dem Textfeld (eine pro Zeile); Fehlertext oder die Liste. */
function turnAdressen(text) {
    const urls = text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
    if (urls.length > TURN_MAX)
        return { fehler: `Höchstens ${TURN_MAX} Adressen.` };
    const falsch = urls.find((u) => !turnAdresseGueltig(u));
    if (falsch !== undefined)
        return { fehler: "Jede Adresse beginnt mit turn: oder turns: und hat keine Leerzeichen." };
    return { urls };
}
function verbindung(app) {
    const turn = leseLokal(TURN);
    const gespeichert = turn ? (Array.isArray(turn.urls) ? turn.urls : [turn.urls]).join("\n") : "";
    const wert = (id) => document.getElementById(id)?.value.trim() ?? "";
    const feld = (id, text, schluessel, start, typ = "text") => h("input", {
        id, type: typ, value: turnEntwurf[schluessel] ?? start, autocomplete: "off", spellcheck: false, "aria-label": text,
        oninput: (ev) => { turnEntwurf[schluessel] = ev.target.value; },
    });
    /**
     * Speichert den Eintrag. Nur wenn er sich wirklich ändert, gilt er für einen offenen Tisch neu (Raum neu betreten;
     * mitten im Spiel mit Link-Gästen erst nach dem Spiel, Spec 019 I).
     */
    const uebernehme = (eintrag) => {
        const vorher = JSON.stringify(leseLokal(TURN));
        schreibeLokal(TURN, eintrag);
        for (const k of Object.keys(turnEntwurf))
            delete turnEntwurf[k];
        passwortZeigen = false;
        if (JSON.stringify(leseLokal(TURN)) === vorher)
            return "unveraendert";
        vermittlungNeu();
        return raumNeuBetreten(app);
    };
    const speichern = () => {
        const r = turnAdressen(wert("turn-adresse"));
        if ("fehler" in r) {
            turnMeldung = { text: r.fehler, fehler: true };
            app.zeichne();
            return;
        }
        const wirkung = uebernehme(r.urls.length ? { urls: r.urls, username: wert("turn-name"), credential: wert("turn-passwort") } : null);
        turnMeldung = { fehler: false, text: wirkung === "unveraendert" ? "Schon so gespeichert." : `${r.urls.length ? "TURN gespeichert." : "TURN entfernt."} ${giltText(wirkung)}` };
        app.zeichne();
    };
    const pruefen = async () => {
        const r = turnAdressen(wert("turn-adresse"));
        if ("fehler" in r) {
            turnMeldung = { text: r.fehler, fehler: true };
            app.zeichne();
            return;
        }
        if (r.urls.length === 0) {
            turnMeldung = { text: "Erst eine TURN-Adresse eintragen.", fehler: true };
            app.zeichne();
            return;
        }
        const name = wert("turn-name"), passwort = wert("turn-passwort");
        turnPrueft = true;
        turnMeldung = null;
        app.zeichne();
        const ok = await pruefeTurn({ urls: r.urls, username: name, credential: passwort });
        turnPrueft = false;
        // Spec 019 I: Klappt die Weiterleitung, gleich speichern (sonst glaubt man, es sei eingerichtet).
        turnMeldung = ok
            ? (() => { const w = uebernehme({ urls: r.urls, username: name, credential: passwort }); return { text: w === "unveraendert" ? "Weiterleitung klappt. Der Eintrag war schon so gespeichert." : `Weiterleitung klappt, gespeichert. ${giltText(w)}`, fehler: false }; })()
            : { text: "Keine Weiterleitung: Adresse, Benutzername oder Passwort prüfen.", fehler: true };
        app.zeichne();
    };
    const testen = async () => {
        test = "laeuft";
        app.zeichne();
        test = await verbindungTesten();
        app.zeichne();
    };
    const offen = turnOffen || !!turn || Object.keys(turnEntwurf).length > 0 || turnMeldung !== null || turnPrueft || test !== null;
    return h("details", { class: "gruppe", id: "verbindung", "data-verbindung": "", ...(offen ? { open: true } : {}), ontoggle: (ev) => { turnOffen = ev.target.open; } }, h("summary", {}, "Verbindung über das Internet"), h("p", { class: "leise" }, "Ein TURN-Server leitet weiter, wenn eure Netze keine direkte Verbindung zulassen (oft im Mobilfunk). Es genügt, wenn ihn der Gastgeber einträgt."), h("p", { class: "leise" }, "So geht’s: im Internet nach „TURN-Server kostenlos“ suchen, dort ein Konto anlegen und die Zugangsdaten (Adressen, Benutzername, Passwort) hier eintragen – am besten vor dem Abend. Sofort hilft: alle ins selbe WLAN oder über einen Handy-Hotspot."), h("p", { class: "leise" }, "Die Spieldaten bleiben verschlüsselt. Der Anbieter sieht die IP-Adressen, wann ihr verbunden seid und wie viel übertragen wird – nicht, was ihr spielt."), h("label", { for: "turn-adresse" }, "TURN-Adressen (eine pro Zeile)"), h("textarea", {
        id: "turn-adresse", rows: 3, autocomplete: "off", spellcheck: false, inputmode: "url", placeholder: "turns:beispiel.de:443?transport=tcp",
        oninput: (ev) => { turnEntwurf.urls = ev.target.value; },
    }, turnEntwurf.urls ?? gespeichert), h("p", { class: "leise", style: "margin: 0" }, "Tipp: Eine Adresse mit turns: und Port 443 klappt auch dort, wo viel gesperrt ist (Firma, Hotel)."), h("label", { for: "turn-name" }, "Benutzername (vom Anbieter)"), feld("turn-name", "Benutzername (vom Anbieter)", "username", turn?.username ?? ""), h("label", { for: "turn-passwort" }, "Passwort (vom Anbieter)"), h("div", { class: "passwort-zeile" }, feld("turn-passwort", "Passwort (vom Anbieter)", "credential", turn?.credential ?? "", passwortZeigen ? "text" : "password"), h("button", { class: "knopf", type: "button", "data-fokus": "passwort-zeigen", "aria-pressed": String(passwortZeigen), onclick: () => { passwortZeigen = !passwortZeigen; app.zeichne(); } }, passwortZeigen ? "Verbergen" : "Zeigen")), h("div", { class: "zeile" }, h("button", { class: "knopf", "data-fokus": "turn-speichern", onclick: speichern }, "Speichern"), h("button", { class: "knopf", "data-fokus": "turn-pruefen", disabled: turnPrueft, onclick: () => void pruefen() }, turnPrueft ? "Prüft …" : "Weiterleitung prüfen")), turnMeldung ? h("p", { class: turnMeldung.fehler ? "hinweis fehler" : "hinweis info", role: turnMeldung.fehler ? "alert" : "status", "data-turn-meldung": "" }, turnMeldung.text) : null, 
    // Spec 019 H: Vorab prüfen, ob ein Abend über das Internet klappen kann.
    h("button", { class: "knopf", "data-fokus": "verbindung-testen", disabled: test === "laeuft", onclick: () => void testen() }, test === "laeuft" ? "Testet …" : "Verbindung testen"), test && test !== "laeuft" ? h("dl", { class: "diagnose", "data-verbindung-test": "" }, [
        ["Vermittler verbunden", test.vermittler ? `${test.vermittler.verbunden} von ${test.vermittler.gesamt}` : "keiner erreichbar"],
        ["Dein Netz", netzText(test.netz)],
        ["Weiterleitung (TURN-Server)", test.weiterleitung === null ? "nicht eingetragen" : test.weiterleitung ? "klappt" : "klappt nicht"],
        ["App-Version", appVersion() ?? "unbekannt"],
    ].map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])) : null, test && test !== "laeuft" ? h("p", { class: "leise", role: "status", "data-verbindung-rat": "" }, testRat(test)) : null, soFunktioniertEs());
}
//# sourceMappingURL=einstellungen.js.map
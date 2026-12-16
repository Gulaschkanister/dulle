// Der laufende Tisch auf diesem Gerät (Spec 010, 012, 030): Gastgeber oder Mitspieler, Einladungen per QR oder Link,
// Rückkehr (QR oder still über den Raum), Übernahme, Verbindung zum Speicher. Verbindungsabbrüche sind ein normaler Zustand (netz-sicherheit, Wiederverbinden).
import { staerkeVon } from "../kern/ki/staerke.js";
import { staerkeImSpiel } from "../kern/projektion.js";
import { neueUlid } from "../kern/ulid.js";
import { FRAGE_NACH_MS, Gastgeber, zustandAusTischInfo } from "../netz/gastgeber.js";
import { Mitspieler } from "../netz/mitspieler.js";
import { tischUeberholt } from "../speicher/geraeteKennung.js";
import { istBindung, rueckkehrZiel, tokenAblage } from "../netz/bindung.js";
import { ohneTurnHinweisNoetig, turnAusEintrag } from "../netz/turn.js";
import { neuerRaum as neuerZufallsraum } from "../netz/raum.js";
import { netzTesten } from "../netz/netztest.js";
import { pruefeTurn } from "../netz/turnPruefung.js";
import { beimZurueckkommen, frageGastgeber, gastgeberImRaum, qrGastgeberPruefung, gastSuchtTisch, mitspielerImRaum, raumPfad, vertrauenFingerabdruck, vertrauenRueckkehr } from "../netz/raum.js";
import { fingerabdruck, schluesselFuerTisch, schluesselVergessen, signiere } from "../netz/schluessel.js";
import { trysteroVermittlung } from "../netz/trystero.js";
import { guteKi } from "./kiRechner.js";
import { beantworteEinladung, erstelleEinladung } from "../netz/webrtc.js";
import { codeAusText } from "../netz/sdp.js";
import { leseLokal, schreibeLokal } from "./app.js";
import { zuletztGenutzt } from "./regeln.js";
import { vollbildAus } from "./vollbild.js";
import { zugSpeichern } from "./zugSpeichern.js";
const GESPEICHERT = "tisch";
/** Nur für Tests (E2E): feste Seeds in dieser Reihenfolge, damit Hochzeit, Armut usw. sicher vorkommen. */
const TEST_SEEDS = "dulle.test.seeds";
/**
 * Spec 027: Je Tisch Token und Zuordnung (wem der Tisch gehört). Der frühere Schlüssel `dulle.tischToken.<id>` (nur das Token)
 * wird nicht mehr gelesen: Ein Token ohne Zuordnung geht nicht mehr hinaus.
 */
const BINDUNG = (tischId) => `dulle.tischBindung.${tischId}`;
const bindungen = {
    lies: (tischId) => { const b = leseLokal(BINDUNG(tischId)); return istBindung(b) ? b : undefined; },
    schreib: (tischId, b) => schreibeLokal(BINDUNG(tischId), b),
};
const ablage = tokenAblage(bindungen);
/** Spec 027: Das eigene Token merken, wenn dieses Gerät als Gastgeber abgibt (Übergabe, Übernahme durch einen anderen). */
function merkeEigenesToken(g) {
    const eigen = g.zustand.plaetze[g.zustand.eigenerPlatz - 1];
    const ti = g.tischInfo(g.zustand.eigenerPlatz);
    // Das eigene Gerät ist hier der ausgewiesene Gastgeber (eigener Schlüssel, eigene Nummer).
    if (eigen.token && ti.gastgeberSchluessel)
        ablage.merkeToken(eigen.token, ti, { tischId: ti.tischId, nummer: g.nummer, schluessel: ti.gastgeberSchluessel });
}
/** Spec 027: Tokens der älteren Fassung (`dulle.tischToken.<id>`, ohne Zuordnung) werden nicht mehr gelesen; weg damit. */
export function alteTokensAufraeumen() {
    try {
        const weg = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k?.startsWith("dulle.tischToken."))
                weg.push(k);
        }
        for (const k of weg)
            localStorage.removeItem(k);
    }
    catch {
        // Kein localStorage: nichts aufzuräumen.
    }
}
/** Spec 012: letzter Stand am Tisch für Mitspieler, damit nach Neuladen nicht alles leer ist. */
const LETZTER_STAND = "dulle.letzterTisch";
/** Nur für Tests (E2E, Spec 030): eigene Nostr-Relays statt der öffentlichen. */
const TEST_RELAYS = "dulle.test.relays";
/** Nur für Tests des QR-Wegs (Spec 012): gar keinen Raum öffnen. */
const TEST_OHNE_RAUM = "dulle.test.ohneRaum";
/** Spec 030: optionaler TURN-Eintrag aus den Einstellungen. */
export const TURN = "dulle.turn";
/**
 * So lange wartet ein Mitspieler im Raum auf den Gastgeber, dann kommt die klare Meldung. Spec 019: 30 s, weil Trystero
 * eine gescheiterte Direktverbindung teils erst nach gut 23 s meldet.
 */
const RAUM_WARTEN_MS = 30_000;
/** Abstand zwischen zwei stillen Rückkehr-Versuchen über den Raum. */
const RUECKKEHR_ABSTAND_MS = 15_000;
/** So lange gilt ein Getrennter als „kommt über das Internet zurück“, bevor „Verbindung weg“ und „zurückholen“ kommen. */
export const RAUM_GEDULD_MS = 20_000;
/** Plätze, deren 20 s auf der Platzliste schon abgelaufen und neu gezeichnet sind (Schlüssel: Platz und wegSeit). */
const geduldVorbei = new Set();
/** Spec 019 A1: kein Vermittler verbunden. */
export const KEIN_VERMITTLER = "Dein Handy erreicht gerade keinen Vermittler. Prüfe das Internet und tippe „Noch einmal versuchen“.";
/** Spec 019 A2: gefunden, aber keine direkte Verbindung (meist fehlt ein TURN-Server beim Gastgeber). */
export const KEINE_DIREKTVERBINDUNG = "Ihr habt euch gefunden, aber eure Netze lassen keine direkte Verbindung zu (oft im Mobilfunk). Der Gastgeber kann in den Einstellungen unter „Verbindung über das Internet“ einen TURN-Server eintragen. Oder ihr spielt im selben WLAN oder über einen Handy-Hotspot.";
const KLAPPT_NICHT = "Der Tisch antwortet nicht. Ist die App beim Gastgeber offen? Dann „Noch einmal versuchen“. Sitzt ihr zusammen, kann der Gastgeber auch „Ohne Internet (QR)“ wählen.";
let aktiv = null;
let offenerTisch = null;
/** Spec 022 (Zugangsschutz): Gastgeber, deren Tisch dieses Gerät geschlossen hat; ein Zug, der noch schreibt, merkt ihn nicht mehr. */
const geschlossen = new WeakSet();
let uhr = null;
let vermittlung = null;
let gastgeberRaum = null;
/** Raum wirklich offen (nicht nur im Aufbau): erst dann taugt der Link. */
let raumBereit = false;
let mitspielerRaum = null;
let letzterRaumVersuch = 0;
let letztesRaumOeffnen = 0;
let version = null;
// ---------- Spec 021 G1, Spec 025 B: Schlüssel je Tisch ----------
const SCHLUESSEL = "tischSchluessel";
/** Laufende Zugriffe auf die Ablage nacheinander, damit zwei Tische sich nicht gegenseitig überschreiben. */
let ablageReihe = Promise.resolve();
const schluesselCache = new Map();
/** Fingerabdruck des Schlüssels für den Tisch, den dieses Gerät gerade als Gastgeber hat (für Link und QR). */
let eigenerFingerabdruck = null;
/** Spec 021 G: Fehlt dem Link der Fingerabdruck (alte Fassung), wird er nicht mehr geöffnet. */
export const LINK_VERALTET = "Dieser Link ist veraltet. Bitte den Gastgeber um einen neuen Link.";
export const LINK_UNVOLLSTAENDIG = "Dieser Link ist unvollständig.";
/**
 * Spec 025 B: Schlüsselpaar dieses Geräts für genau einen Tisch (privater Teil nicht exportierbar, in IndexedDB). Am selben
 * Tisch immer derselbe, an verschiedenen Tischen verschiedene – so lassen sich Abende nicht über den Schlüssel verbinden.
 */
export function tischSchluessel(app, tischId) {
    const da = schluesselCache.get(tischId);
    if (da)
        return da;
    const laden = ablageReihe.then(async () => {
        // Der feste Geräteschlüssel aus Spec 021 war genau die Kennung, die es nicht mehr geben soll: weg damit.
        await app.speicher.setzeEinstellung("geraeteschluessel", null).catch(() => undefined);
        const ablage = (await app.speicher.einstellung(SCHLUESSEL).catch(() => undefined)) ?? {};
        const r = await schluesselFuerTisch(ablage, tischId, Date.now());
        await app.speicher.setzeEinstellung(SCHLUESSEL, r.ablage).catch(() => undefined);
        return r.schluessel;
    });
    ablageReihe = laden.catch(() => undefined);
    schluesselCache.set(tischId, laden);
    // Scheitert es (z. B. ohne WebCrypto), beim nächsten Mal neu versuchen.
    laden.catch(() => schluesselCache.delete(tischId));
    return laden;
}
/** Spec 025 B: Tisch geschlossen – sein Schlüssel wird nicht mehr gebraucht. */
function tischSchluesselVergessen(app, tischId) {
    schluesselCache.delete(tischId);
    ablageReihe = ablageReihe.then(async () => {
        const ablage = (await app.speicher.einstellung(SCHLUESSEL).catch(() => undefined)) ?? {};
        await app.speicher.setzeEinstellung(SCHLUESSEL, schluesselVergessen(ablage, tischId)).catch(() => undefined);
    }).catch(() => undefined);
}
/** Trystero mit Nostr (Spec 030); mit TURN aus den Einstellungen, im Test mit eigenem Relay. */
function vermittlungHolen() {
    if (!vermittlung) {
        const relays = leseLokal(TEST_RELAYS);
        const turn = turnServer();
        vermittlung = trysteroVermittlung({ ...(relays ? { relays } : {}), ...(turn ? { turn: [turn] } : {}) });
        vermittlungMitTurn = turn !== null;
    }
    return vermittlung;
}
/** Spec 019: Wurde die aktuelle Vermittlung mit TURN angelegt (das, was Trystero wirklich bekommt)? */
let vermittlungMitTurn = false;
/**
 * Spec 019 C: TURN-Eintrag als ICE-Server. Neu mehrere Adressen (Liste), alte Einträge mit einer Adresse gelten weiter.
 * Nur gültige `turn:`/`turns:`-Adressen gehen an Trystero.
 */
export function turnServer() {
    return turnAusEintrag(leseLokal(TURN));
}
/** Nach einer Änderung am TURN-Eintrag: nächste Verbindung mit den neuen Werten. */
export function vermittlungNeu() { vermittlung = null; }
/** App-Version (aus version.json, Build), um abweichende Geräte zu melden. */
async function ladeVersion() {
    if (version)
        return version;
    try {
        version = (await (await fetch("version.json", { cache: "no-cache" })).json()).version ?? null;
    }
    catch { /* offline ohne Cache: ohne Vergleich */ }
    return version;
}
export function tisch() { return aktiv; }
export function gespeicherterTisch() { return offenerTisch; }
export function letzterStand() { return leseLokal(LETZTER_STAND); }
/** Beim Start: Hatte dieses Gerät einen Tisch eröffnet, der noch läuft? */
export async function ladeOffenenTisch(app) {
    offenerTisch = (await app.speicher.einstellung(GESPEICHERT)) ?? null;
    // Spec 021 C: Hat für diesen Abend ein anderes Gerät mit höherer Gastgeber-Nummer übernommen, ist dieser Tisch vorbei.
    const t = offenerTisch;
    if (t?.zustand.sitzungId) {
        const nummer = t.zustand.nummer ?? 1;
        const ueberholt = tischUeberholt(await app.speicher.alle(), t.zustand.sitzungId, nummer, (g) => app.istHier(g, t.rundeId));
        if (ueberholt) {
            offenerTisch = null;
            await app.speicher.setzeEinstellung(GESPEICHERT, null);
        }
    }
}
function testSeeds() {
    const liste = leseLokal(TEST_SEEDS);
    if (!liste || liste.length === 0)
        return undefined;
    let i = 0;
    return () => liste[i++ % liste.length];
}
/** Uhr für Abwesenheiten und Entscheidungen (Spec 012): Gastgeber prüft, Anzeigen zählen hoch. */
function starteUhr(app) {
    if (uhr)
        return;
    uhr = setInterval(() => {
        const t = aktiv;
        if (!t)
            return;
        void t.gastgeber?.tick();
        if (t.rolle === "gastgeber" && raumNeuNachSpiel && (!t.gastgeber?.spiel || t.gastgeber.spiel.phase === "ende"))
            neuBetreten(app);
        if (t.rolle === "gastgeber" && !gastgeberRaum)
            void raumOeffnen(app);
        if (t.rolle === "mitspieler" && t.client && !t.client.verbunden && !t.client.tisch?.schreiberWeiter && !t.client.tisch?.beendet)
            void zurueckUeberRaum(app);
        const ti = t.client?.tisch;
        const zaehlt = ti && (ti.plaetze.some((p) => p.zustand === "weg") || ti.wahl !== null || !!ti.wechsel?.bis) || (t.client && !t.client.verbunden);
        if (zaehlt && location.hash.startsWith("#/tisch"))
            app.zeichne();
        // Die Platzliste nicht jede Sekunde neu zeichnen (dabei können Tipps verloren gehen), sondern nur, wenn für einen
        // Platz die 20 s ablaufen: Dann kommt „zurückholen“ (Spec 030, Prüfer und UI 2026-10-31).
        else if (/^#\/runde\/[^/]+\/am-handy/.test(location.hash) && ti) {
            const neu = ti.plaetze.filter((p) => p.zustand === "weg" && p.wegSeit !== null && Date.now() - p.wegSeit >= RAUM_GEDULD_MS && !geduldVorbei.has(`${p.platz}:${p.wegSeit}`));
            for (const p of neu)
                geduldVorbei.add(`${p.platz}:${p.wegSeit}`);
            if (neu.length > 0)
                app.zeichne();
        }
    }, 1000);
}
// ---------- Gastgeber ----------
/** Tisch eröffnen, nach Neuladen fortsetzen oder (Spec 012) von einem anderen Gerät übernehmen. */
export async function eroeffne(app, rundeId, profil, eigenerSpielerId, eigenerPlatz = 1, zustand, uebernahme, ohneRaum = false) {
    // Ein vorgemerktes Spiel (Schreiber, „Rückgängig“) gehört schon zum Abend: erst speichern, dann den Tisch aufbauen.
    await app.festschreiben();
    const ereignisse = (await app.speicher.alle()).filter((e) => e.runde === rundeId);
    const seed = testSeeds();
    const v = await ladeVersion();
    // Spec 028: Kennung der Runde; eine neue ist gespeichert, bevor der Gastgeber mit ihr schreibt.
    const geraet = app.geraetFuer(rundeId);
    await app.kennung.gespeichert().catch(() => undefined);
    const g = new Gastgeber({
        rundeId, profil, geraet, ereignisse, ...(v ? { version: v } : {}), kiRechner: guteKi,
        // Spec 039: Nur an der Übungsrunde darf der Seher sitzen (der Gastgeber prüft zusätzlich, dass kein anderer Mensch da ist).
        uebung: istUebungsRunde(app, rundeId),
        speichere: async (neu, zustand) => {
            // Spec 022 C: Ein Zug schreibt Ereignisse und gemerkten Tisch in einer Transaktion. Wurde dieser Gastgeber währenddessen
            // stillgelegt oder sein Tisch geschlossen (Übergabe, Abtreten), lebt der Tisch nicht wieder auf – sonst böte das Gerät
            // „Zurück an den Tisch“ an und wäre ein zweiter Gastgeber (Zugangsschutz).
            await speichereZug(neu, zustand);
            if (neu.some((e) => ["sitzungBegonnen", "spielBeendet", "spielEingetragen", "spielKorrigiert", "spielerAngelegt", "spielerUmbenannt", "spielNeuGegeben", "plaetzeGeaendert"].includes(e.typ)))
                await app.ladeNeu();
        },
        merke: async (z) => {
            // Spec 038: Der Gastgeber kann die Regeln vor dem ersten Spiel ändern; gemerkt wird immer das aktuelle Profil.
            offenerTisch = { rundeId, profil: g.profil, eigenerSpielerId, zustand: z };
            await app.speicher.setzeEinstellung(GESPEICHERT, offenerTisch);
        },
        ...(seed ? { seed } : {}),
    }, eigenerSpielerId, eigenerPlatz, zustand, uebernahme);
    const speichereZug = zugSpeichern({
        speicher: app.speicher, name: GESPEICHERT,
        tisch: (z) => ({ rundeId, profil: g.profil, eigenerSpielerId, zustand: z }),
        lebt: () => !g.stillgelegt && !geschlossen.has(g),
        merke: (t) => { offenerTisch = t; },
    });
    // Spec 025 B: Schlüssel dieses Tischs (bei Übernahme derselbe, den dieses Gerät dort schon als Mitspieler hatte).
    const schluessel = await tischSchluessel(app, g.zustand.tischId);
    g.ausweisen(schluessel.oeffentlich, (d) => signiere(schluessel.privat, d));
    eigenerFingerabdruck = await fingerabdruck(schluessel.oeffentlich);
    if (uebernahme)
        await g.uebernimm();
    const client = new Mitspieler(g.eigenerKanal());
    aktiv = { rolle: "gastgeber", rundeId, gastgeber: g, client, einladungen: new Map(), antwort: null, neu: null, fehler: null };
    g.beiAenderung = () => {
        // Eine angenommene Einladung ist erledigt, sobald der Platz verbunden ist; sonst stünde sie nach einer späteren
        // Trennung wieder da („Verbindung wird aufgebaut …“). Bei „KI spielt für“ hält die KI den Kanal, die Einladung bleibt.
        const t = aktiv;
        // Ebenso eine noch offene QR-Einladung, wenn der Platz inzwischen über einen anderen Weg (Link) wieder sitzt.
        const sitzen = new Set(g.tischInfo(null).plaetze.filter((x) => x.zustand === "da").map((x) => x.platz));
        if (t?.gastgeber === g)
            for (const [p, e] of t.einladungen) {
                if (g.zustand.plaetze[p - 1].ki)
                    continue;
                if ((e.link && !e.annehmen && g.verbunden(p)) || (e.annehmen && sitzen.has(p)))
                    t.einladungen.delete(p);
            }
        app.zeichne();
    };
    client.beiAenderung = () => app.zeichne();
    schreibeLokal(LETZTER_STAND, null);
    if (!zustand) {
        offenerTisch = { rundeId, profil, eigenerSpielerId, zustand: structuredClone(g.zustand) };
        await app.speicher.setzeEinstellung(GESPEICHERT, offenerTisch);
    }
    starteUhr(app);
    // Spec 021 D: Bildschirm an ab „Tisch eröffnen“, nicht erst am Spieltisch.
    void wachBleiben();
    wachBeimZurueckkommen(app);
    if (!ohneRaum)
        void raumOeffnen(app);
}
/** Spec 016: Den Tisch für einen offenen Abend eröffnen. Die vier Plätze stehen schon; Nummer und Vorhand laufen weiter. */
export async function eroeffneFuerAbend(app, sitzungId, eigenerSpielerId) {
    const gefunden = app.sitzung(sitzungId);
    if (!gefunden)
        return "Den Abend gibt es auf diesem Gerät nicht.";
    const { runde: r, sitzung: s } = gefunden;
    const eigen = s.plaetze.find((p) => p.art === "mensch" && p.spielerId === eigenerSpielerId);
    if (!eigen)
        return "Du sitzt an diesem Abend nicht am Tisch.";
    const token = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const zustand = {
        tischId: neueUlid(), eigenerPlatz: eigen.platz, sitzungId: s.id, spiel: null,
        plaetze: s.plaetze.map((p) => p.art === "mensch"
            ? { platz: p.platz, spielerId: p.spielerId, token: p.platz === eigen.platz ? token : null }
            : { platz: p.platz, spielerId: `ki-${p.platz}`, token: null, ki: "platz", staerke: staerkeImSpiel(s, p.platz, s.naechsteNr) }),
    };
    const nurKi = s.plaetze.every((p) => p.platz === eigen.platz || p.art === "ki");
    await eroeffne(app, r.id, s.profil, eigenerSpielerId, eigen.platz, zustand, undefined, nurKi);
    offenerTisch = { rundeId: r.id, profil: s.profil, eigenerSpielerId, zustand: structuredClone(aktiv.gastgeber.zustand) };
    await app.speicher.setzeEinstellung(GESPEICHERT, offenerTisch);
    return null;
}
/** Spec 016: Die Runde „Üben“ mit dem Spieler „Ich“; einmal angelegt, dann wiederverwendet. */
export const UEBEN = "dulle.uebenRunde";
/** Spec 039: zuletzt gewählte Stärken beim Üben (Plätze 2, 3, 4). */
export const UEBEN_STAERKE = "dulle.uebenStaerke";
/** Spec 039: Ist das die Übungsrunde (markiert oder als solche gemerkt)? */
export function istUebungsRunde(app, rundeId) {
    return app.runde(rundeId)?.uebung === true || leseLokal(UEBEN) === rundeId;
}
/**
 * Spec 039: Eine Übungsrunde von vor Spec 039 (erkannt über die gemerkte ID) wird beim Start einmal markiert, damit sie nie
 * an die Homepage geht.
 */
export async function alteUebungMarkieren(app) {
    const id = leseLokal(UEBEN);
    const r = id ? app.runde(id) : undefined;
    if (r && !r.uebung)
        await app.speichere("rundeGeaendert", { uebung: true }, { runde: r.id });
}
/** Spec 039: Läuft schon ein Übungsabend (Tisch offen oder Abend nicht abgeschlossen)? Dann geht es ohne Stärke-Frage weiter. */
export function uebenLaeuft(app) {
    const id = leseLokal(UEBEN);
    if (!id || !app.runde(id))
        return false;
    // Nur ein offener Übungstisch läuft. Nach „Üben beenden“ bleibt der Übungsabend offen, aber es kommt wieder „Wie stark?“.
    return aktiv?.rundeId === id || offenerTisch?.rundeId === id;
}
/** Spec 039: die zuletzt beim Üben gewählten Stärken (sonst überall „Solide“, intern `normal`). */
export function letzteUebenStaerken() {
    const x = leseLokal(UEBEN_STAERKE) ?? {};
    return { 2: staerkeVon(x["2"]), 3: staerkeVon(x["3"]), 4: staerkeVon(x["4"]) };
}
/**
 * Spec 016: Gegen die KI üben. Ein Tipp: Runde „Üben“ (beim ersten Mal anlegen), drei KI-Plätze, austeilen. Kein Netz.
 * Läuft schon ein Übungstisch oder ist ein Übungsabend offen, geht es dort weiter (Spec 039: mit den gewählten Stärken ab
 * dem nächsten Spiel).
 */
export async function ueben(app, staerken = letzteUebenStaerken()) {
    let rundeId = leseLokal(UEBEN);
    if (!rundeId || !app.runde(rundeId)) {
        rundeId = app.neueId();
        if (!(await app.speichere("rundeAngelegt", { name: "Üben", uebung: true }, { runde: rundeId })))
            return "Die Übungsrunde konnte nicht angelegt werden.";
        if (!(await app.speichere("spielerAngelegt", { spielerId: app.neueId(), name: "Ich" }, { runde: rundeId })))
            return "Die Übungsrunde konnte nicht angelegt werden.";
        schreibeLokal(UEBEN, rundeId);
    }
    const r = app.runde(rundeId);
    const ich = Object.values(r.spieler).find((sp) => !sp.zusammengefuehrtIn);
    if (aktiv) {
        if (aktiv.rundeId === rundeId && aktiv.rolle === "gastgeber")
            return null;
        return "Erst den laufenden Tisch beenden (Menü am Tisch).";
    }
    if (offenerTisch?.rundeId === rundeId) {
        await fortsetzen(app);
        return null;
    }
    const offen = app.offeneSitzung(rundeId, true);
    if (offen) {
        const f = await eroeffneFuerAbend(app, offen.sitzung.id, ich.id);
        if (f)
            return f;
        // Spec 039: Die eben gewählten Stärken gelten ab dem nächsten Spiel dieses Übungsabends.
        const g = aktiv.gastgeber;
        schreibeLokal(UEBEN_STAERKE, staerken);
        for (const p of [2, 3, 4]) {
            if (g.zustand.plaetze[p - 1]?.ki !== "platz" || g.naechsteStaerke(p) === staerken[p])
                continue;
            const f2 = await g.setzeStaerke(p, staerken[p]);
            if (f2)
                return f2;
        }
        await g.naechstesSpiel();
        return null;
    }
    await eroeffne(app, rundeId, zuletztGenutzt(r), ich.id, 1, undefined, undefined, true);
    const g = aktiv.gastgeber;
    schreibeLokal(UEBEN_STAERKE, staerken);
    for (const p of [2, 3, 4]) {
        const f = g.setzeKi(p, staerken[p]);
        if (f)
            return f;
    }
    return g.starte();
}
/** Spec 016: Der Gastgeber schreibt mit echten Karten weiter. Der Tisch geht zu, der Abend bleibt offen auf diesem Gerät. */
export async function mitEchtenKartenWeiter(app) {
    const g = aktiv?.gastgeber;
    const sitzungId = g?.sitzungId;
    if (!g || !sitzungId)
        return "Es läuft kein Tisch.";
    const f = await g.mitEchtenKartenWeiter();
    if (f)
        return f;
    // Die anderen haben den Hinweis bekommen; danach gehen die Verbindungen zu.
    await tischZuMitFrist(app, g);
    app.geheZu(`/abend/${sitzungId}`);
    return null;
}
/**
 * Spec 030: Raum des Tischs öffnen, sobald Internet da ist, auch am QR-Tisch (Rückkehr ohne Tipp). Ohne Internet oder
 * Vermittlung bleibt alles beim QR-Weg; die Uhr versucht es später wieder.
 */
async function raumOeffnen(app) {
    const g = aktiv?.gastgeber;
    const nurKi = g?.zustand.plaetze.every((p) => p.platz === g.zustand.eigenerPlatz || p.ki === "platz") ?? false;
    if (!g || nurKi || gastgeberRaum || !navigator.onLine || leseLokal(TEST_OHNE_RAUM) || Date.now() - letztesRaumOeffnen < RUECKKEHR_ABSTAND_MS)
        return;
    letztesRaumOeffnen = Date.now();
    raumSeit = Date.now();
    const raum = g.raum;
    const gen = ++raumGen;
    gastgeberRaum = { beiGegenueber: () => undefined, verlasse: () => undefined }; // Platzhalter: nicht doppelt öffnen
    try {
        const vm = vermittlungHolen();
        const mitTurn = vermittlungMitTurn;
        const v = await vm.betrete(raum);
        // Spec 019 (Prüfer): Inzwischen neu betreten (TURN geändert): dieses Ergebnis verwerfen.
        if (gen !== raumGen) {
            v.verlasse();
            return;
        }
        // Inzwischen ein anderer Tisch: diesen Raum wieder verlassen und Platz für den neuen machen.
        if (aktiv?.gastgeber !== g) {
            v.verlasse();
            gastgeberRaum = null;
            return;
        }
        gastgeberRaum = v;
        raumBereit = true;
        raumMitTurn = mitTurn;
        v.beiDirektFehler?.(() => {
            if (gastgeberRaum !== v)
                return;
            direktFehlerGastgeber++;
            direktFehlerMitTurn = raumMitTurn;
            app.zeichne();
        });
        const s = await tischSchluessel(app, g.zustand.tischId);
        gastgeberImRaum(v, {
            tischId: g.zustand.tischId, nummer: () => g.nummer, schluessel: s.oeffentlich, signiere: (d) => signiere(s.privat, d),
        }, (k) => { g.gastAusRaum(k); app.zeichne(); }, (k, anderer) => void abtretenFallsUebernommen(app, g, k, anderer));
    }
    catch {
        if (gen === raumGen)
            gastgeberRaum = null;
    }
    app.zeichne();
}
/** Spec 019: Jedes Öffnen des Raums bekommt eine Nummer; ein Neubetreten macht laufende Öffnungen ungültig. */
let raumGen = 0;
/** Spec 019 I: TURN geändert, während ein Spiel mit Link-Gästen läuft: nach dem Spiel neu betreten. */
let raumNeuNachSpiel = false;
/** Spec 017 (Live-Test): offen heißt, im Raum und mit mindestens einem verbundenen Vermittlungsserver. */
export function raumOffen() {
    // Nur im Test: langsamer Relay (erst nach so vielen ms erreichbar).
    const spaet = Number(leseLokal("dulle.test.raumSpaetMs") ?? 0);
    if (spaet && Date.now() - raumSeit < spaet)
        return false;
    return raumBereit && (gastgeberRaum?.erreichbar?.() ?? true);
}
let raumSeit = 0;
/** Spec 019 B: So oft hat jemand den Link geöffnet, die direkte Verbindung kam aber nicht zustande (seit dem Öffnen des Raums). */
let direktFehlerGastgeber = 0;
/** War der Raum beim (letzten) Fehlschlag mit TURN geöffnet? */
let direktFehlerMitTurn = false;
/** Wurde der offene Raum mit TURN betreten? */
let raumMitTurn = false;
export function direktFehlerBeimGastgeber() {
    return direktFehlerGastgeber > 0 ? { anzahl: direktFehlerGastgeber, mitTurn: direktFehlerMitTurn } : null;
}
/** Spec 019 H: Was der Gastgeber über seinen Raum weiß (für die Details). */
export function gastgeberVerbindung() {
    return { vermittler: gastgeberRaum?.vermittlerStand?.() ?? null, mitTurn: raumMitTurn, fehlschlaege: direktFehlerGastgeber };
}
export function raumNeuBetreten(app) {
    const g = aktiv?.rolle === "gastgeber" ? aktiv.gastgeber : null;
    if (!g)
        return "keinTisch";
    const linkGaeste = g.ueberRaumVerbunden();
    // Mitten im Spiel nicht alle Link-Gäste trennen: nach dem Spiel (Uhr) neu betreten.
    if (linkGaeste && g.spiel && g.spiel.phase !== "ende") {
        raumNeuNachSpiel = true;
        return "nachSpiel";
    }
    neuBetreten(app);
    return linkGaeste ? "neuVerbunden" : "sofort";
}
function neuBetreten(app) {
    raumNeuNachSpiel = false;
    raumGen++;
    gastgeberRaum?.verlasse();
    gastgeberRaum = null;
    raumBereit = false;
    letztesRaumOeffnen = 0;
    direktFehlerGastgeber = 0;
    void raumOeffnen(app);
}
/** Spec 019 H: App-Version für die Details. */
export function appVersion() { return version; }
/**
 * Spec 019 H: „Verbindung testen“ in den Einstellungen: Wie viele Vermittler antworten (in einem leeren Zufallsraum),
 * wie offen ist das eigene Netz, und klappt die Weiterleitung, falls ein TURN-Server eingetragen ist.
 */
export async function verbindungTesten() {
    await ladeVersion();
    const turn = turnServer();
    const vermittler = (async () => {
        try {
            const v = await vermittlungHolen().betrete(neuerZufallsraum());
            let stand = v.vermittlerStand?.() ?? null;
            for (let i = 0; i < 25 && stand && stand.verbunden < stand.gesamt; i++) {
                await new Promise((r) => setTimeout(r, 200));
                stand = v.vermittlerStand?.() ?? null;
            }
            v.verlasse();
            return stand;
        }
        catch {
            return null;
        }
    })();
    const [stand, netz, weiterleitung] = await Promise.all([vermittler, netzTesten(), turn ? pruefeTurn(turn) : Promise.resolve(null)]);
    return { vermittler: stand, netz, weiterleitung };
}
/** Spec 019: Ist auf diesem Gerät ein TURN-Server eingetragen? */
export function turnEingetragen() {
    return turnServer() !== null;
}
/** Spec 019 F: Nach Übergabe/Übernahme hat das neue Gastgeber-Gerät keinen TURN, der Tisch läuft aber über das Internet. */
let ohneTurnHinweis = false;
export function ohneTurnNachUebernahme() { return ohneTurnHinweis && !turnEingetragen(); }
/** Link für den ganzen Tisch: Raum-ID und Passwort stehen nur im `#fragment`. */
export function tischLink() {
    const g = aktiv?.gastgeber;
    return g && eigenerFingerabdruck ? `${location.origin}${location.pathname}#${raumPfad(g.raum, eigenerFingerabdruck)}` : null;
}
export async function fortsetzen(app) {
    const t = offenerTisch;
    if (!t)
        return;
    await eroeffne(app, t.rundeId, t.profil, t.eigenerSpielerId, t.zustand.eigenerPlatz, t.zustand);
}
/** Einladung für einen Platz (auch: Rückkehr-QR, Ersatz): QR mit Link, darunter „Antwort scannen“. */
export async function einladen(app, platz) {
    const t = aktiv;
    if (!t?.gastgeber)
        return;
    const e = { platz, link: null, code: null, annehmen: null, fehler: null };
    t.einladungen.set(platz, e);
    app.zeichne();
    try {
        const einladung = await erstelleEinladung(false);
        e.code = einladung.code;
        const fp = eigenerFingerabdruck ?? await fingerabdruck((await tischSchluessel(app, t.gastgeber.zustand.tischId)).oeffentlich);
        e.link = `${location.origin}${location.pathname}#/beitreten/${encodeURIComponent(einladung.code)}/${fp}`;
        e.annehmen = einladung.annehmen;
        t.gastgeber.verbinde(platz, einladung.kanal);
    }
    catch {
        e.fehler = "Die Einladung konnte nicht erstellt werden. Dieser Browser kann vielleicht keine Direktverbindung.";
    }
    app.zeichne();
}
export async function antwortUebernehmen(app, platz, text) {
    const e = aktiv?.einladungen.get(platz);
    if (!e?.annehmen)
        return;
    try {
        await e.annehmen(codeAusText(text));
        e.annehmen = null;
        e.fehler = null;
    }
    catch (f) {
        e.fehler = f.message.startsWith("Das ist") ? f.message : "Dieser Code passt nicht. Bitte den Antwort-Code vom Handy des Mitspielers scannen.";
    }
    app.zeichne();
}
/** Spec 012, geplant: Tisch an ein anderes Gerät geben. Dieses Gerät merkt sich sein Token, um später zurückzukommen. */
export async function uebergeben(app, an) {
    const g = aktiv?.gastgeber;
    if (!g)
        return "Kein Tisch offen.";
    const fehler = g.uebergib(an);
    if (fehler)
        return fehler;
    merkeEigenesToken(g);
    const ti = aktiv?.client?.tisch;
    const sicht = aktiv?.client?.sicht ?? null;
    await schliesseTisch(app, true);
    // Erst schließen, wenn die Übergabe unterwegs ist (pc.close() verwirft, was noch im Puffer liegt).
    setTimeout(() => g.schliesseAlle(), 1500);
    // Dieses Gerät sitzt weiter am Tisch, jetzt als Mitspieler, der sich vom neuen Gastgeber zurückholen lässt.
    if (ti) {
        const neuerGastgeber = ti.plaetze[an - 1];
        schreibeLokal(LETZTER_STAND, { tisch: { ...ti, gastgeberName: neuerGastgeber.name ?? "", gastgeberPlatz: an }, sicht });
        fortsetzenAlsMitspieler(app);
    }
    return null;
}
// ---------- Mitspieler ----------
function neuerClient(app, kanal, fp, gastgeber, nachfolger = false) {
    const client = new Mitspieler(kanal, {
        // Spec 027: Nur die stille Rückkehr im Raum des Tischs lässt einen Nachfolger (Übernahme) als Gastgeber gelten.
        ...(nachfolger ? { nachfolgerErlaubt: true } : {}),
        // Spec 027: Gastgeber aus dem Handschlag im Raum (beim QR-Weg setzt ihn die Prüfung über den Fingerabdruck).
        ...(gastgeber ? { gastgeber } : {}),
        ...(version ? { version } : {}),
        // Spec 025 B: Der Schlüssel hängt am Tisch; er wird erst bei der ersten Tisch-Info geholt.
        schluesselFuer: async (tischId) => { try {
            return (await tischSchluessel(app, tischId)).oeffentlich;
        }
        catch {
            return undefined;
        } },
        // Spec 021 G: Beim QR-Weg prüft der Gast den Gastgeber über den Fingerabdruck aus dem QR-Code, bevor er sein Token schickt.
        // Der Fingerabdruck allein reicht nicht (der öffentliche Schlüssel ist öffentlich): Der Gastgeber muss eine Frage auf
        // genau dieser Verbindung signiert beantworten (gebunden an die DTLS-Fingerabdrücke, kein Weiterreichen).
        ...(fp ? { pruefeGastgeber: qrGastgeberPruefung(fp) } : {}),
        // Spec 030, Abgleich: eigene Ereignisse der Runde, die der Gastgeber nicht hat (nie aus der laufenden Sitzung).
        ergaenzung: async (rundeId, ids, laufend) => (await app.speicher.alle()).filter((e) => e.runde === rundeId && !ids.has(e.id) && e.sitzung !== laufend),
        // Spec 027: Token und Schlüssel nur an den Gastgeber des eigenen Tischs.
        vertraut: ablage.vertraut,
        tokenFuer: ablage.tokenFuer,
        merkeTisch: ablage.merkeTisch,
        merkeToken: ablage.merkeToken,
        uebernimm: async (ereignisse) => {
            await app.speicher.fuegeHinzu(ereignisse);
            await app.ladeNeu();
        },
        // Nach einer Übergabe ist dieses Gerät Gastgeber: Dann gibt es keinen Mitspieler-Stand mehr zu merken.
        merkeStand: (tisch, sicht) => {
            if (aktiv?.rolle === "gastgeber")
                return;
            schreibeLokal(LETZTER_STAND, tisch.beendet ? null : { tisch, sicht });
            if (tisch.beendet)
                tischSchluesselVergessen(app, tisch.tischId);
        },
        uebergabe: async (zustand, tisch) => {
            // Geplanter Wechsel: dieses Gerät wird Gastgeber, ohne Spielverlust.
            await uebernehmen(app, zustand, tisch, true);
            app.geheZu(`/runde/${tisch.rundeId}/am-handy`);
        },
    });
    return client;
}
/** Mitspieler: Einladung beantworten. Die Seite zeigt danach den Antwort-Code. */
export async function beitreten(app, einladung, fp) {
    if (aktiv?.rolle === "mitspieler" && aktiv.client)
        return;
    aktiv = { rolle: "mitspieler", rundeId: null, gastgeber: null, client: null, einladungen: new Map(), antwort: null, neu: null, fehler: null };
    app.zeichne();
    if (!fp) {
        aktiv.fehler = LINK_VERALTET;
        app.zeichne();
        return;
    }
    await ladeVersion();
    try {
        const { code, kanal } = await beantworteEinladung(codeAusText(einladung));
        const client = neuerClient(app, kanal, fp);
        client.beiAenderung = () => {
            if (aktiv && client.tisch)
                aktiv.rundeId = client.tisch.rundeId;
            app.zeichne();
        };
        aktiv.client = client;
        aktiv.antwort = { code, link: code };
        starteUhr(app);
    }
    catch (f) {
        aktiv.fehler = f.message.startsWith("Das ist") ? f.message : "Diese Einladung lässt sich nicht öffnen. Bitte den QR-Code noch einmal scannen.";
    }
    app.zeichne();
}
/** Spec 030: Mitspieler über den Link. Danach geht es weiter wie nach dem QR-Tausch („Wer bist du?“). */
export async function beitretenUeberRaum(app, raum, fp) {
    if (aktiv?.rolle === "mitspieler" && aktiv.client)
        return;
    const t = { rolle: "mitspieler", rundeId: null, gastgeber: null, client: null, einladungen: new Map(), antwort: null, neu: null, fehler: null, ueberRaum: true };
    aktiv = t;
    app.zeichne();
    await ladeVersion();
    if (aktiv !== t)
        return;
    try {
        mitspielerRaum?.verlasse();
        const v = await vermittlungHolen().betrete(raum);
        if (aktiv !== t) {
            v.verlasse();
            return;
        }
        mitspielerRaum = v;
        // Spec 021 G1: nur der Gastgeber, dessen Schlüssel zum Fingerabdruck im Link passt.
        const suche = await gastSuchtTisch(v, vertrauenFingerabdruck(fp), RAUM_WARTEN_MS, (kanal, gastgeber) => {
            if (aktiv !== t) {
                kanal.schliessen();
                return;
            }
            const client = neuerClient(app, kanal, undefined, gastgeber);
            client.beiAenderung = () => {
                if (aktiv && client.tisch)
                    aktiv.rundeId = client.tisch.rundeId;
                app.zeichne();
            };
            t.client = client;
        });
        if (aktiv !== t) {
            if (suche.ergebnis === "gefunden")
                v.verlasse();
            return;
        }
        t.suche = suche;
        if (suche.ergebnis !== "gefunden") {
            t.fehler = suche.ergebnis === "direkt" ? KEINE_DIREKTVERBINDUNG : suche.ergebnis === "keinVermittler" ? KEIN_VERMITTLER : KLAPPT_NICHT;
            // Spec 019: Den Raum hat gastSuchtTisch schon verlassen; „Noch einmal versuchen“ betritt ihn neu.
            if (mitspielerRaum === v)
                mitspielerRaum = null;
        }
        starteUhr(app);
    }
    catch {
        t.fehler = navigator.onLine ? KEIN_VERMITTLER : "Ohne Internet geht der Link nicht. Am Tisch geht es per QR-Code.";
        t.suche = { ergebnis: "keinVermittler", vermittler: null, gefunden: false, direkt: false, dauer: 0 };
    }
    app.zeichne();
}
/** Ein Kanal ohne Gegenstelle: für den letzten Stand nach einem Neuladen, bis die Rückkehr geklappt hat. */
const TOTER_KANAL = { senden: () => undefined, beiNachricht: () => undefined, beiStatus: () => undefined, schliessen: () => undefined, offen: false };
/** Spec 012: Nach einem Neuladen zurück an den Tisch: letzter Stand mit „Verbindung weg“. */
export function fortsetzenAlsMitspieler(app) {
    const stand = letzterStand();
    if (!stand)
        return;
    const client = neuerClient(app, TOTER_KANAL);
    client.uebernimmStand(stand.tisch, stand.sicht);
    client.platz = stand.tisch.ich;
    client.verbunden = false;
    client.wegSeit = Date.now();
    aktiv = { rolle: "mitspieler", rundeId: stand.tisch.rundeId, gastgeber: null, client, einladungen: new Map(), antwort: null, neu: null, fehler: null };
    starteUhr(app);
    // Nicht erst auf die Uhr warten: Mit Internet sofort über den Raum zurück (Spec 030).
    void zurueckUeberRaum(app);
}
/** Spec 012, Stufe 3: Rückkehr per Einladung des Gastgebers. Der alte Stand bleibt sichtbar, bis der neue da ist. */
export async function zurueckkehren(app, text, fp) {
    const t = aktiv;
    if (!t || t.rolle !== "mitspieler")
        return;
    if (!fp) {
        t.fehler = LINK_VERALTET;
        app.zeichne();
        return;
    }
    try {
        const { code, kanal } = await beantworteEinladung(codeAusText(text));
        neueVerbindung(app, t, kanal, fp);
        t.antwort = { code, link: code };
        t.fehler = null;
    }
    catch (f) {
        t.fehler = f.message.startsWith("Das ist") ? f.message : "Diese Einladung lässt sich nicht öffnen. Bitte noch einmal scannen.";
    }
    app.zeichne();
}
/** Rückkehr per QR oder Raum: Die neue Verbindung ersetzt die alte, sobald sie sitzt; bis dahin bleibt der alte Stand. */
function neueVerbindung(app, t, kanal, fp, gastgeber, nachfolger = false) {
    const neu = neuerClient(app, kanal, fp, gastgeber, nachfolger);
    neu.beiAenderung = () => {
        // Zwischen zwei Spielen kommt keine neue Sicht: die alte bleibt stehen.
        if (neu.platz && aktiv === t && t.neu === neu) {
            const alt = t.client;
            neu.uebernimmStand(alt?.tisch ?? null, alt?.sicht ?? null);
            // Ein Hinweis von vorher (z. B. „Ben hat den Tisch übernommen“, Spec 021 C) bleibt stehen.
            if (alt?.hinweis && !neu.hinweis) {
                neu.hinweis = alt.hinweis;
                neu.hinweisSeit = alt.hinweisSeit;
            }
            alt?.trennen();
            t.client = neu;
            t.neu = null;
            t.antwort = null;
        }
        app.zeichne();
    };
    t.neu = neu;
}
/**
 * Spec 030, Stufe 2: Getrennt und Internet da: still über den Raum zurück, nur zum eigenen Tisch (Tisch-ID). Mit Token
 * sitzt man sofort wieder; nach einer Übernahme kennt der neue Gastgeber kein Token, dann „Als … weiterspielen“.
 */
async function zurueckUeberRaum(app) {
    const t = aktiv;
    const alt = t?.client;
    const ti = alt?.tisch;
    // Spec 027: Raum und Vertrauen nur aus der Bindung (nie aus einer Tisch-Info, die ein fremder Gastgeber geschickt haben kann).
    const rueckkehr = rueckkehrZiel(bindungen.lies, ti);
    if (!t || t.rolle !== "mitspieler" || !alt || alt.verbunden || t.neu || t.raumVersuch || !rueckkehr || !navigator.onLine || leseLokal(TEST_OHNE_RAUM))
        return;
    if (Date.now() - letzterRaumVersuch < RUECKKEHR_ABSTAND_MS)
        return;
    letzterRaumVersuch = Date.now();
    t.raumVersuch = true;
    app.zeichne();
    try {
        await ladeVersion();
        mitspielerRaum?.verlasse();
        const v = await vermittlungHolen().betrete(rueckkehr.raum);
        mitspielerRaum = v;
        // Spec 021 G1/G2: nur der bekannte Gastgeber oder ein Mitspieler des Tischs mit höherer Gastgeber-Nummer (mit Vorrang).
        await mitspielerImRaum(v, vertrauenRueckkehr(rueckkehr.tisch), RUECKKEHR_ABSTAND_MS, (kanal, gastgeber) => { if (aktiv === t && !t.neu)
            neueVerbindung(app, t, kanal, undefined, gastgeber, true); });
    }
    catch {
        // Kein Internet oder keine Vermittlung: Rückkehr-QR bleibt.
    }
    finally {
        t.raumVersuch = false;
        app.zeichne();
    }
}
/** Darf dieses Gerät den Tisch übernehmen? Nur das Gerät mit der nächsten Platznummer, nach 60 s ohne Gastgeber. */
export function darfUebernehmen() {
    const c = aktiv?.client;
    const ti = c?.tisch;
    if (!c || !ti || aktiv?.rolle !== "mitspieler" || c.verbunden || c.wegSeit === null || !c.platz)
        return false;
    const naechster = ((ti.gastgeberPlatz % 4) + 1);
    return c.platz === naechster && Date.now() - c.wegSeit >= FRAGE_NACH_MS;
}
/** Spec 012: Tisch übernehmen (ungeplant aus dem letzten Stand, geplant mit dem übergebenen Zustand). */
export async function uebernehmen(app, zustandVomGastgeber, tischInfo, geplant) {
    const ich = tischInfo.ich ?? aktiv?.client?.platz;
    if (!ich)
        return;
    const eigenerSpielerId = tischInfo.plaetze[ich - 1]?.spielerId;
    if (!eigenerSpielerId)
        return;
    const eigenesToken = ablage.tokenFuer(tischInfo.tischId) ?? null;
    ohneTurnHinweis = false;
    const zustand = zustandVomGastgeber ?? zustandAusTischInfo(tischInfo, ich, eigenesToken);
    aktiv?.client?.trennen();
    await eroeffne(app, tischInfo.rundeId, tischInfo.profil, eigenerSpielerId, ich, zustand, { vonGeraet: tischInfo.gastgeberGeraet, geplant });
    // Spec 019 F: Andere Menschen am Tisch, der Tisch hat einen Raum (Link), dieses Gerät aber keinen TURN: Hinweis.
    ohneTurnHinweis = ohneTurnHinweisNoetig(tischInfo.plaetze, ich, turnEingetragen());
}
/**
 * Spec 017: Der Gastgeber beendet den Abend für alle. Alle sehen „Abend beendet“, danach gehen die Verbindungen zu.
 * Üben endet auf der Startseite, sonst geht es zur Abrechnung.
 */
export async function abendBeenden(app, ueben = false) {
    const g = aktiv?.gastgeber;
    const sitzungId = g?.sitzungId;
    if (!g || !sitzungId)
        return;
    await g.beendeAbend();
    // Die anderen haben „Abend beendet“ bekommen; danach gehen die Verbindungen zu (wie „Mit echten Karten weiter“).
    await tischZuMitFrist(app, g);
    app.geheZu(ueben ? "/" : `/abend/${sitzungId}/abrechnung`);
}
/**
 * Spec 017 (Prüfer): Der Gastgeber schließt den Tisch, nachdem er allen etwas Letztes gesagt hat. Er wird sofort
 * stillgelegt (keine Ereignisse, kein Merken mehr), der gespeicherte Tisch ist weg. Kanäle und Raum (Link-Gäste) bleiben
 * noch 1,5 s offen, damit die letzte Nachricht ankommt (pc.close() und room.leave() verwerfen den Puffer).
 * Spec 034: Das gilt für jeden Weg, auf dem der Gastgeber seinen Tisch schließt; `schliesseTisch` ruft es selbst auf.
 */
function gastgeberZuMitFrist(app, g) {
    g.stilllegen();
    tischSchluesselVergessen(app, g.zustand.tischId);
    const raum = gastgeberRaum;
    gastgeberRaum = null;
    setTimeout(() => { g.schliesseAlle(); raum?.verlasse(); }, 1500);
}
async function tischZuMitFrist(app, g) {
    if (aktiv?.gastgeber === g)
        await schliesseTisch(app);
    else if (!g.stillgelegt) {
        // Inzwischen ist ein anderer Tisch aktiv: Dessen Raum bleibt unberührt (Sicherheit/Zugangsschutz 034, Hinweis).
        g.stilllegen();
        tischSchluesselVergessen(app, g.zustand.tischId);
        setTimeout(() => g.schliesseAlle(), 1500);
    }
}
/**
 * Spec 031: Ein Beitritt, der gescheitert ist (nie einen Platz, keine Verbindung), steht einem neuen nicht im Weg. Vor dem
 * Öffnen einer neuen Einladung wird er verworfen. Ein Mitspieler mit Platz oder Verbindung bleibt unberührt.
 */
export async function gescheitertenBeitrittVerwerfen(app) {
    const t = aktiv;
    if (t?.rolle !== "mitspieler" || t.client?.platz || (t.client?.verbunden && t.client.tisch) || letzterStand())
        return;
    await schliesseTisch(app);
}
/** Tisch auf diesem Gerät beenden (Abend abschließen oder verlassen). */
export async function schliesseTisch(app, vollbildBehalten = false) {
    // Spec 017 H: Ohne Tisch braucht es kein Vollbild mehr (außer man spielt gleich als Mitspieler weiter).
    if (!vollbildBehalten)
        vollbildAus();
    // Spec 021 D: Der Bildschirm muss nach dem Tisch nicht mehr an bleiben.
    void sperre?.release().catch(() => undefined);
    sperre = null;
    if (aktiv?.rolle === "gastgeber") {
        // Spec 034: Noch nicht stillgelegt (z. B. „Zur Abrechnung“ nach der gemeinsamen Wahl, „Tisch schließen“ in der Wartestube):
        // jetzt stilllegen und die Verbindungen mit Frist schließen. Übergabe und Abtreten haben das schon selbst erledigt.
        if (aktiv.gastgeber && !aktiv.gastgeber.stillgelegt)
            gastgeberZuMitFrist(app, aktiv.gastgeber);
        if (aktiv.gastgeber)
            geschlossen.add(aktiv.gastgeber);
        offenerTisch = null;
        await app.speicher.setzeEinstellung(GESPEICHERT, null);
    }
    schreibeLokal(LETZTER_STAND, null);
    aktiv = null;
    if (uhr) {
        clearInterval(uhr);
        uhr = null;
    }
    gastgeberRaum?.verlasse();
    gastgeberRaum = null;
    raumBereit = false;
    letztesRaumOeffnen = 0;
    direktFehlerGastgeber = 0;
    raumMitTurn = false;
    ohneTurnHinweis = false;
    raumNeuNachSpiel = false;
    raumGen++;
    mitspielerRaum?.verlasse();
    mitspielerRaum = null;
}
/**
 * Spec 021 C: Ein anderer Gastgeber desselben Tischs ist im Raum. Hat er eine höhere Nummer, gehört sein Schlüssel zu
 * einem Platz dieses Tischs und beantwortet er die Frage richtig, hat er übernommen: Dieses Gerät tritt ab, verwirft den
 * gespeicherten Tisch und setzt sich als Mitspieler an den neuen (mit seinem Token).
 */
async function abtretenFallsUebernommen(app, g, kanal, anderer) {
    if (aktiv?.gastgeber !== g)
        return;
    const platz = g.nachfolgerPlatz(anderer);
    const eigene = kanal.eigeneId ?? gastgeberRaum?.eigeneId;
    if (platz === null || !eigene || !await frageGastgeber(kanal, anderer, eigene))
        return;
    if (aktiv?.gastgeber !== g)
        return;
    const ti = g.tischInfo(g.zustand.eigenerPlatz);
    const name = ti.plaetze[platz - 1]?.name ?? "Jemand";
    // Spec 027: Der Nachfolger ist geprüft (Platz dieses Tischs, höhere Nummer, signierte Antwort): Die Bindung zeigt auf ihn.
    const eigenesToken = g.zustand.plaetze[g.zustand.eigenerPlatz - 1]?.token;
    if (eigenesToken)
        ablage.merkeToken(eigenesToken, { ...ti, gastgeberSchluessel: anderer.schluessel }, anderer);
    g.stilllegen();
    await schliesseTisch(app, true);
    setTimeout(() => g.schliesseAlle(), 0);
    schreibeLokal(LETZTER_STAND, {
        tisch: { ...ti, nummer: anderer.nummer, gastgeberSchluessel: anderer.schluessel, gastgeberName: name, gastgeberPlatz: platz },
        sicht: null,
    });
    fortsetzenAlsMitspieler(app);
    const c = aktiv?.client;
    if (c) {
        c.hinweis = `${name} hat den Tisch übernommen. Du spielst als Mitspieler weiter.`;
        c.hinweisSeit = Date.now();
    }
    app.geheZu("/tisch");
}
/** Spec 021 D: Kommt die Seite zurück in den Vordergrund: Bildschirm wieder an; ohne Vermittler den Raum neu betreten. */
let wachHoerer = false;
function wachBeimZurueckkommen(app) {
    if (wachHoerer)
        return;
    wachHoerer = true;
    document.addEventListener("visibilitychange", () => beimZurueckkommen({ sichtbar: document.visibilityState === "visible", gastgeber: aktiv?.rolle === "gastgeber", raumBereit, raum: gastgeberRaum }, 
    // Im Hintergrund gibt der Browser die Sperre frei; also neu anfordern (nicht auf den alten Stand verlassen).
    { wachBleiben: () => { sperre = null; void wachBleiben(); }, neuBetreten: () => neuBetreten(app) }));
}
/** Bildschirm bleibt an, solange der Tisch offen ist (nur über HTTPS). */
let sperre = null;
export async function wachBleiben() {
    const nav = navigator;
    if (sperre || !nav.wakeLock || document.visibilityState !== "visible")
        return;
    try {
        sperre = await nav.wakeLock.request("screen");
        document.addEventListener("visibilitychange", () => { sperre = null; }, { once: true });
    }
    catch {
        // Ohne Wake Lock geht der Bildschirm eben aus.
    }
}
//# sourceMappingURL=tisch.js.map
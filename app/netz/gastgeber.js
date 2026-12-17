// Gastgeber-Gerät (Spec 010, 012, Skill `netz-sicherheit`): führt die Spielengine, prüft jeden Zug und schickt jedem
// Platz nur dessen Sicht. Verbindungsabbrüche sind ein normaler Zustand. Kein DOM; Kanäle, Speicher und Uhr kommen von
// außen, damit alles ohne Netz testbar ist.
import { erzeugeEreignis } from "../kern/erzeugen.js";
import { projiziere, staerkeImSpiel, zusammenfuehrungenAus } from "../kern/projektion.js";
import { istStaerke } from "../kern/ki/staerke.js";
import { neuerSeed } from "../kern/spiel/karten.js";
import { istTrumpf } from "../kern/spiel/stich.js";
import { fuehreAus, neuesSpiel, offenlegen, sichtFuer } from "../kern/spiel/engine.js";
import { SITZUNGS_TYPEN } from "../kern/typen.js";
import { neueUlid } from "../kern/ulid.js";
import { speicherKanalPaar } from "./kanal.js";
import { KiSpieler } from "./kiSpieler.js";
import { neuerRaum } from "./raum.js";
import { pruefeForm, wirdAusgewertet } from "../kern/form.js";
import { hatSpieler, pruefeAnGastgeber, UNVERSTANDEN } from "./eingang.js";
import { beantworteFrage } from "./raum.js";
import { istEintrag, spielAusEintrag } from "../kern/eintrag.js";
import { platzSchluessel } from "../kern/typen.js";
import { profilKennung } from "../kern/profile.js";
export const PLAETZE = [1, 2, 3, 4];
/** Spec 012: So lange muss ein Platz weg sein, bevor alle gefragt werden (Konzept). */
export const FRAGE_NACH_MS = 60_000;
/** Eine Wahl lässt sich so lange zurücknehmen. */
export const ZURUECKNEHMEN_MS = 5_000;
/** Übernimmt ein anderes Gerät ohne geplante Übergabe, beginnt es mit diesem Abstand bei seq, damit Ereignisse des
 *  alten Gastgebers, die nie verteilt wurden, nicht mit denselben Nummern kollidieren (Spec 000: Konflikte). */
export const SEQ_ABSTAND_BEI_UEBERNAHME = 1000;
/** Spec 021 B/G5: So lange hält ein Kanal ohne Platz (Link geöffnet, Einladung, Gerätewechsel) seinen Platz. */
export const OHNE_PLATZ_MS = 3 * 60_000;
/** Spec 025: So lange wartet eine Bestätigung beim Gerätewechsel; kommt der Inhaber vorher zurück, verfällt die Anfrage. */
export const WECHSEL_WARTEN_MS = 10_000;
export const ABGELAUFEN = "Die Einladung ist abgelaufen. Öffne den Link noch einmal.";
/** Spec 021 G4: Obergrenzen je Abgleich (eine Platzbestätigung). */
export const MAX_ABGLEICH = 5000;
export const MAX_ABGLEICH_ZEICHEN = 2_000_000;
/** So viele Ereignisse bzw. IDs je Nachricht (unter 256 KB, Spec 021 B). */
const PAKET = 300;
/** Spieler-IDs beim Abgleich: wie die App sie anlegt, nie Namen des Objekt-Prototyps. */
const SPIELER_ID = /^(?!__proto__$|constructor$|prototype$)[A-Za-z0-9_-]{1,64}$/;
const ID_PAKET = 2000;
/**
 * Reine Protokoll-Ereignisse: Sie ändern die Projektion bis zum Spielende nicht (nur seq), deshalb kein Neu-Projizieren. Die Stiche für
 * die Statistik (Spec 044) wertet die Projektion erst bei `spielBeendet` aus, und das projiziert ohnehin neu.
 */
const NUR_PROTOKOLL = new Set([
    "kartenGegeben", "vorbehalt", "karteGespielt", "angesagt", "stichGewonnen", "armutAntwort", "armutGetauscht", "spielOffengelegt",
    "spielerGetrennt", "spielerZurueck", "geraetGewechselt", "gastgeberGewechselt", "entscheidung", "kiUebernimmt", "kiGibtAb",
]);
function neuesToken() {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
/** Spec 021 G3: SHA-256 als Hex-Text. */
export async function tokenHash(token) {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
    return [...d].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export class Gastgeber {
    o;
    uebernahme;
    z;
    ereignisse;
    kanaele = new Map();
    seq = new Map();
    /** Bis zu welchem Index der Ereignisliste jedes Gerät die Runde schon bekommen hat. */
    verteilt = new Map();
    /** Plätze, deren Kanal nachweislich dem Besitzer gehört (gewählt oder mit Token). Nur sie bekommen Sicht und Runde. */
    bestaetigt = new Set();
    wackelt = new Set();
    /** Gerätewechsel: neues Gerät wartet auf Bestätigung durch einen anderen Spieler. */
    wechsel = null;
    projektion = null;
    hoechsteSeq = 0;
    /** Spec 013: KI-Mitspieler je Platz, und wer zurück ist, aber auf das Ende des Stichs wartet. */
    kis = new Map();
    wartend = new Map();
    /** Einladungen an einen Platz, auf dem die KI spielt: Sie dürfen nur „hallo“ und „Wer bist du“ schicken. */
    kiEinladungen = new Map();
    /** Spec 030: Kanäle, die über den Raum kamen (für `spielerZurueck.weg`). */
    raumKanaele = new WeakSet();
    /** Spec 019 F: Plätze, die schon einmal über den Raum (Internet) verbunden waren. */
    ueberInternet = new Set();
    /** Nach einer geplanten Übergabe gilt dieses Gerät nicht mehr als Gastgeber: keine Ereignisse, keine Antworten. */
    abgegeben = false;
    /** Spec 016: Wer gerade ein Spiel von Hand einträgt. Solange wird nicht ausgeteilt. */
    eintragVon = null;
    /** Zuletzt verschickt: ob Eintragen geht. Ändert es sich (Spiel beginnt oder endet), bekommen alle die Tisch-Info. */
    eintragenGemeldet = null;
    /** Spec 017: zuletzt gesendeter Stand des Abends; ändert er sich (Spielende), geht die Tisch-Info neu raus. */
    standGemeldet = "";
    /** Spec 021 G4: Abgleich je Platz – offen nach `bestand`, bis `fertig` oder bis eine Grenze erreicht ist. */
    abgleich = new Map();
    /** Spec 021 B/G5: Seit wann ein offener Kanal ohne Platz wartet (Uhr des Gastgebers). */
    ohnePlatzSeit = new Map();
    /** Spec 021 G5: Gäste, für die kein Platz ohne Kanal frei war. Sie verdrängen niemanden; mit Token geht es zurück. */
    vorraum = new Set();
    /** Spec 021 G: beantwortete Fragen je QR-Kanal (höchstens drei). */
    fragen = new WeakMap();
    /** Spec 021 G2: Schlüssel, die ein Kanal genannt hat, bevor sein Platz bestätigt war. */
    kanalSchluessel = new WeakMap();
    /**
     * Spec 021 A (Spiellogik-Prüfung): Nachrichten und Uhr werden strikt nacheinander abgearbeitet. Der Spielzustand gilt
     * erst nach dem Speichern; ohne diese Reihe könnte eine zweite, schnell nachgeschickte Aktion noch gegen den alten
     * Stand geprüft werden (zwei Karten desselben Spielers im selben Stich).
     */
    // Achtung: Innerhalb der Reihe nie die öffentlichen Methoden (starte, naechstesSpiel, beendeAbend, tick …) aufrufen,
    // sondern ihre „…Jetzt“-Fassung – sonst wartet die Reihe auf sich selbst und der Tisch steht.
    reihe = Promise.resolve();
    nacheinander(f) {
        const weiter = this.reihe.then(f, f);
        this.reihe = weiter.then(() => undefined, () => undefined);
        return weiter;
    }
    /** Spec 021 A: Während einer Transaktion sammeln sich neue Ereignisse hier und werden erst am Ende gespeichert. */
    puffer = null;
    /** Für die Oberfläche des Gastgebers: wird nach jeder Änderung aufgerufen. */
    beiAenderung = null;
    /**
     * @param uebernahme Spec 012: Dieses Gerät übernimmt den Tisch eines anderen. `geplant` = ohne Spielverlust.
     */
    constructor(o, eigenerSpielerId, eigenerPlatz, zustand, uebernahme) {
        this.o = o;
        this.uebernahme = uebernahme;
        this.ereignisse = [...o.ereignisse];
        this.z = zustand ? structuredClone(zustand) : {
            tischId: neueUlid(), eigenerPlatz, sitzungId: null, spiel: null,
            plaetze: PLAETZE.map((p) => ({ platz: p, spielerId: p === eigenerPlatz ? eigenerSpielerId : null, token: p === eigenerPlatz ? neuesToken() : null })),
        };
        this.z.eigenerPlatz = eigenerPlatz;
        this.z.raum ??= neuerRaum();
        this.z.nummer ??= 1;
        for (const sp of this.z.plaetze)
            if (sp.token && !sp.tokenHash)
                void tokenHash(sp.token).then((h) => { if (sp.token)
                    sp.tokenHash ??= h; });
        if (this.z.sitzungId)
            this.hoechsteSeq = Math.max(0, ...this.ereignisse.filter((e) => e.sitzung === this.z.sitzungId).map((e) => e.seq ?? 0));
        if (uebernahme && !uebernahme.geplant)
            this.hoechsteSeq += SEQ_ABSTAND_BEI_UEBERNAHME;
        // Nach Neuladen oder Übernahme ist zunächst niemand außer dem eigenen Gerät verbunden.
        if (zustand)
            for (const s of this.z.plaetze)
                if (s.platz !== eigenerPlatz && s.spielerId && !s.ki)
                    s.wegSeit ??= this.jetzt();
        // KI-Plätze sitzen nach Neuladen oder Übernahme sofort wieder.
        for (const s of this.z.plaetze)
            if (s.ki && s.platz !== eigenerPlatz)
                this.kiAnschliessen(s.platz);
    }
    // ---------- KI (Spec 013) ----------
    /** Die KI sitzt wie ein Mensch am anderen Ende eines Speicher-Kanals und bekommt nur die Sicht ihres Platzes. */
    kiAnschliessen(platz) {
        const [hier, dort] = speicherKanalPaar();
        this.kis.get(platz)?.beende();
        this.kanaele.set(platz, hier);
        hier.beiNachricht((n) => void this.nimm(hier, n));
        this.bestaetigt.add(platz);
        this.kis.set(platz, new KiSpieler(dort, this.o.profil, this.o.kiVerzoegerung, this.o.kiRechner ?? null, undefined, {
            staerke: () => this.staerkeVon(platz),
            // Spec 039: Nur der Seher bekommt alle Hände – und nur, solange kein anderer Mensch am Tisch ist (bei jedem Zug geprüft).
            haende: () => (this.staerkeVon(platz) === "seher" && this.seherErlaubt() && this.z.spiel ? this.z.spiel.haende.map((h) => [...h]) : null),
        }));
        this.sende(platz, { t: "tisch", tisch: this.tischInfo(platz) });
        this.sendeSicht(platz);
    }
    kiAbmelden(platz) {
        const ki = this.kis.get(platz);
        if (!ki)
            return;
        this.kis.delete(platz);
        this.kanaele.delete(platz);
        this.bestaetigt.delete(platz);
        ki.beende();
    }
    /** Spec 039: Stärke, mit der die KI auf diesem Platz gerade spielt. Stellvertretung immer „normal“. */
    staerkeVon(platz) {
        const sitz = this.z.plaetze[platz - 1];
        if (sitz.ki !== "platz")
            return "normal";
        const st = istStaerke(sitz.staerke) ? sitz.staerke : "normal";
        // Gespeicherter Zustand (z. B. verändert) zählt nie allein: Ohne Übungstisch ohne andere Menschen kein Seher.
        return st === "seher" && !this.seherErlaubt(platz) ? "stark" : st;
    }
    /**
     * Spec 039: Der Seher kennt alle Karten. Er darf nur an einem Übungstisch sitzen, an dem außer dem Gastgeber kein Mensch sitzt
     * oder eingeladen ist (kein offener Kanal, kein Vorraum, kein Wechsel). `fuer`: Platz, der gerade die KI bekommen soll.
     */
    seherErlaubt(fuer) {
        if (this.o.uebung !== true)
            return false;
        for (const s of this.z.plaetze) {
            if (s.platz === this.z.eigenerPlatz || s.platz === fuer)
                continue;
            if (s.ki === "platz")
                continue;
            if (s.spielerId !== null || this.kanaele.has(s.platz))
                return false;
        }
        return this.vorraum.size === 0 && !this.wechsel && this.wartend.size === 0 && this.kiEinladungen.size === 0;
    }
    /** Einen freien Platz vor dem Start mit KI besetzen (bis zu drei, Spec 016; mindestens ein Mensch sitzt: der Gastgeber). */
    setzeKi(platz, staerke = "normal") {
        const sitz = this.z.plaetze[platz - 1];
        if (this.z.sitzungId)
            return "Die KI setzt sich nur vor dem ersten Spiel dazu.";
        if (sitz.spielerId !== null)
            return "Dieser Platz ist schon vergeben.";
        if (!istStaerke(staerke))
            return "Diese Stärke gibt es nicht.";
        if (staerke === "seher" && !this.seherErlaubt(platz))
            return "Den Seher gibt es nur beim Üben allein.";
        sitz.staerke = staerke;
        this.kanaele.get(platz)?.schliessen();
        this.kanaele.delete(platz);
        sitz.spielerId = `ki-${platz}`;
        sitz.ki = "platz";
        sitz.token = null;
        this.kiAnschliessen(platz);
        void this.merke();
        this.anAlleTisch();
        return null;
    }
    entferneKi(platz) {
        const sitz = this.z.plaetze[platz - 1];
        if (this.z.sitzungId || sitz.ki !== "platz")
            return;
        this.kiAbmelden(platz);
        sitz.spielerId = null;
        sitz.ki = null;
        sitz.staerke = null;
        void this.merke();
        this.anAlleTisch();
    }
    /** Spec 039: Stärke, die auf diesem KI-Platz ab dem nächsten Spiel gilt (für „Stärke ändern“). */
    naechsteStaerke(platz) {
        const s = this.sitzung();
        if (!s)
            return this.staerkeVon(platz);
        const laeuft = this.z.spiel && this.z.spiel.phase !== "ende" && this.z.spiel.phase !== "neuGemischt";
        return staerkeImSpiel(s, platz, laeuft ? this.z.spiel.spielNr + 1 : s.naechsteNr) ?? this.staerkeVon(platz);
    }
    /**
     * Spec 039: Stärke eines KI-Platzes ändern. Vor dem ersten Spiel sofort, sonst ab dem nächsten Spiel (Ereignis
     * `kiStaerkeGeaendert`; das laufende Spiel spielt die KI in ihrer bisherigen Stärke zu Ende).
     */
    setzeStaerke(platz, staerke) {
        return this.nacheinander(async () => {
            const sitz = this.z.plaetze[platz - 1];
            if (sitz.ki !== "platz")
                return "Auf diesem Platz sitzt keine KI.";
            if (!istStaerke(staerke))
                return "Diese Stärke gibt es nicht.";
            if (staerke === "seher" && !this.seherErlaubt())
                return "Den Seher gibt es nur beim Üben allein.";
            const sitzungId = this.z.sitzungId;
            if (!sitzungId) {
                sitz.staerke = staerke;
            }
            else {
                const laeuft = this.z.spiel && this.z.spiel.phase !== "ende" && this.z.spiel.phase !== "neuGemischt";
                const abSpiel = laeuft ? this.z.spiel.spielNr + 1 : this.sitzung()?.naechsteNr ?? 1;
                if (!await this.erzeuge("kiStaerkeGeaendert", { platz, staerke, abSpiel }, sitzungId))
                    return "Die Stärke konnte nicht gespeichert werden.";
                if (!laeuft)
                    sitz.staerke = staerke;
            }
            void this.merke();
            this.anAlleTisch();
            return null;
        });
    }
    /** Wer zurück ist, während die KI für ihn spielt, übernimmt erst nach dem laufenden Stich (Konzept). */
    zurueckZurKi(platz, kanal) {
        const vorher = this.wartend.get(platz);
        if (vorher && vorher !== kanal)
            vorher.schliessen();
        this.wartend.set(platz, kanal);
        kanal.senden({ t: "hinweis", text: "Die KI spielt noch diesen Stich zu Ende, dann bist du wieder dran." });
        return this.pruefeKiRueckgabe();
    }
    async pruefeKiRueckgabe() {
        for (const [platz, kanal] of [...this.wartend]) {
            const s = this.z.spiel;
            // Mitten im Stich geht der Platz noch nicht zurück; zwischen Stichen, Spielen und vor dem Ausspielen schon.
            if (s && s.phase === "spiel" && s.stich.length > 0)
                continue;
            this.wartend.delete(platz);
            const sitz = this.z.plaetze[platz - 1];
            this.kiAbmelden(platz);
            this.kanaele.set(platz, kanal);
            sitz.ki = null;
            if (!sitz.token)
                await this.neuesTokenFuer(sitz);
            if (this.z.sitzungId) {
                await this.erzeuge("kiGibtAb", { platz, an: sitz.spielerId, spielNr: s?.spielNr ?? this.sitzung().naechsteNr, stich: s?.stiche.length ?? 0 }, this.z.sitzungId);
            }
            await this.platzZurueck(platz, false);
        }
    }
    get zustand() { return this.z; }
    /** Spec 038: Regeln dieses Tischs (vor dem ersten Spiel änderbar). */
    get profil() { return this.o.profil; }
    // ---------- Spec 038: Regeln vor dem ersten Spiel ----------
    /** Hat der Platz den Regeln zugestimmt? Der Gastgeber und KI-Plätze gelten als einverstanden. */
    regelnOk(platz) {
        const sitz = this.z.plaetze[platz - 1];
        return platz === this.z.eigenerPlatz || !!sitz.ki || (!!sitz.regelnOk && sitz.regelnOk === profilKennung(this.o.profil));
    }
    /** Vor dem ersten Spiel: Plätze (mit Spieler), deren Zustimmung fehlt, in Platzreihenfolge. Danach: keine. */
    fehlendeZustimmung() {
        if (this.z.sitzungId)
            return [];
        return PLAETZE.filter((p) => this.z.plaetze[p - 1].spielerId !== null && !this.regelnOk(p));
    }
    /** Der Gastgeber ändert die Regeln vor dem ersten Spiel. Alle Zustimmungen der Gäste fallen damit weg. */
    aendereProfil(profil) {
        if (this.z.sitzungId)
            return "Die Regeln lassen sich nur vor dem ersten Spiel ändern.";
        if (this.abgegeben)
            return null;
        this.o.profil = profil;
        for (const sitz of this.z.plaetze)
            sitz.regelnOk = null;
        // Die KI spielt nach den neuen Regeln.
        for (const s of this.z.plaetze)
            if (s.ki && s.platz !== this.z.eigenerPlatz)
                this.kiAnschliessen(s.platz);
        void this.merke();
        this.anAlleTisch();
        return null;
    }
    /** Abgegeben, übergeben oder stillgelegt: Dieser Gastgeber schreibt und merkt nichts mehr. */
    get stillgelegt() { return this.abgegeben; }
    get spiel() { return this.z.spiel; }
    /** Spec 019 I: Sitzt gerade jemand über den Raum (Link) am Tisch? Dann trennt ein Neubetreten des Raums ihn kurz. */
    ueberRaumVerbunden() {
        return [...this.kanaele.values()].some((k) => this.raumKanaele.has(k) && k.offen);
    }
    get sitzungId() { return this.z.sitzungId; }
    /** Spec 012: Übernahme abschließen (Ereignis, und bei ungeplanter Übernahme: laufendes Spiel neu geben). */
    async uebernimm() {
        if (!this.uebernahme)
            return;
        const { vonGeraet, geplant } = this.uebernahme;
        // Fehlt die Sitzung auf diesem Gerät (erstes Spiel nie beendet), beginnt der Abend neu.
        if (this.z.sitzungId && !this.sitzung()) {
            this.z.sitzungId = null;
            // Spec 038: Gespielt wurde schon nach diesen Regeln, deshalb wird nicht noch einmal gefragt.
            const kennung = profilKennung(this.o.profil);
            for (const s of this.z.plaetze)
                s.regelnOk = kennung;
        }
        // Spec 021 C: Jede Übergabe und Übernahme erhöht die Gastgeber-Nummer; der alte Gastgeber tritt damit ab.
        this.z.nummer = (this.z.nummer ?? 1) + 1;
        if (this.z.sitzungId) {
            await this.erzeuge("gastgeberGewechselt", { von: vonGeraet, nach: this.o.geraet, geplant, nummer: this.z.nummer }, this.z.sitzungId);
            const s = this.z.spiel;
            if (!geplant || (s && s.phase !== "ende")) {
                this.z.spiel = null;
                const nr = this.sitzung().naechsteNr;
                await this.erzeuge("spielNeuGegeben", { nr, grund: "Gastgeber-Gerät weg" }, this.z.sitzungId);
            }
        }
        await this.merke();
    }
    /** Der Gastgeber spielt über dieselbe Schnittstelle wie alle anderen: ein Speicher-Kanal zum eigenen Mitspieler. */
    eigenerKanal() {
        const [hier, dort] = speicherKanalPaar();
        this.verbinde(this.z.eigenerPlatz, hier);
        this.bestaetigt.add(this.z.eigenerPlatz);
        this.z.plaetze[this.z.eigenerPlatz - 1].wegSeit = null;
        this.sende(this.z.eigenerPlatz, { t: "tisch", tisch: this.tischInfo(this.z.eigenerPlatz) });
        this.sendeSicht(this.z.eigenerPlatz);
        return dort;
    }
    get raum() { return this.z.raum; }
    /** Spec 025 B: Schlüssel dieses Tischs setzen (er hängt an der Tisch-ID, die erst nach dem Anlegen feststeht). */
    ausweisen(schluessel, signiere) {
        this.o.schluessel = schluessel;
        this.o.signiere = signiere;
    }
    /** Spec 021 C: aktuelle Gastgeber-Nummer. */
    get nummer() { return this.z.nummer ?? 1; }
    /**
     * Spec 021 C/G2: Ist ein anderer Gastgeber dieses Tischs ein echter Nachfolger? Nur mit höherer Nummer und mit dem
     * Schlüssel eines anderen (menschlichen) Platzes. Eine gefälschte „Nummer 99“ mit fremdem Schlüssel ist es nie.
     * Die Signatur prüft der Aufrufer (frageGastgeber). Ergebnis: Platz des Nachfolgers oder null.
     */
    nachfolgerPlatz(anderer) {
        if (anderer.nummer <= this.nummer)
            return null;
        const p = this.z.plaetze.find((s) => !s.ki && s.platz !== this.z.eigenerPlatz && !!s.schluessel && s.schluessel === anderer.schluessel);
        if (!p)
            return null;
        // Spec 021 (Zugangsschutz): Abtreten nur, wenn dieser Gastgeber wirklich abgeschnitten war – sitzt außer dem
        // Nachfolger noch ein Mensch verbunden an diesem Tisch, bleibt er Gastgeber (sonst könnte ein Gast mit eigenem Code
        // den anwesenden Gastgeber absetzen).
        const andere = PLAETZE.some((q) => q !== this.z.eigenerPlatz && q !== p.platz && !this.z.plaetze[q - 1].ki && this.bestaetigt.has(q) && this.verbunden(q));
        return andere ? null : p.platz;
    }
    /**
     * Spec 030: Ein Gast kommt über den Raum (Link oder Rückkehr). Er bekommt einen freien Platz, sonst einen verwaisten,
     * sonst einen, auf dem die KI für jemanden spielt; mit Token landet er von dort an seinem eigenen. Voll: Absage.
     */
    gastAusRaum(kanal) {
        const frei = (p) => !this.kanaele.has(p) && p !== this.z.eigenerPlatz;
        const s = (p) => this.z.plaetze[p - 1];
        // Spec 021 G5: Nur Plätze ohne Kanal. Eine laufende Rückkehr oder Einladung wird nie verdrängt; wer sonst keinen
        // Platz bekommt, wartet im Vorraum (mit Token geht es von dort an den eigenen Platz, sonst nur mit Bestätigung).
        const platz = PLAETZE.find((p) => frei(p) && s(p).spielerId === null)
            ?? PLAETZE.find((p) => frei(p) && this.weg(p))
            ?? PLAETZE.find((p) => s(p).ki === "fuer");
        if (platz === undefined) {
            // Spec 025 (Zugangsschutz): höchstens 4 Geräte im Vorraum; jedes bekommt bei jeder Änderung die Tisch-Info.
            if (this.vorraum.size >= 4) {
                kanal.senden({ t: "abgelehnt", grund: "Der Tisch ist voll. Frag den Gastgeber, ob ein Platz frei wird." });
                setTimeout(() => kanal.schliessen(), 1000);
                return null;
            }
            this.raumKanaele.add(kanal);
            this.vorraum.add(kanal);
            kanal.beiNachricht((n) => void this.nimm(kanal, n));
            kanal.beiStatus((st) => void this.statusGeaendert(kanal, st));
            kanal.senden({ t: "tisch", tisch: this.tischInfo(null) });
            this.geaendert();
            return null;
        }
        this.raumKanaele.add(kanal);
        this.verbinde(platz, kanal);
        return platz;
    }
    /** Einladung für einen Platz: Der Kanal gehört zu diesem Platz, bis der Mitspieler sich mit Token anders ausweist. */
    verbinde(platz, kanal) {
        if (this.z.plaetze[platz - 1].ki === "fuer") {
            // Die KI behält ihren Kanal, bis der Zurückgekehrte übernimmt (Spec 013).
            this.kiEinladungen.set(kanal, platz);
            kanal.beiNachricht((n) => void this.nimm(kanal, n));
            kanal.beiStatus((s) => { if (s === "zu")
                this.kiEinladungen.delete(kanal); });
            kanal.senden({ t: "tisch", tisch: this.tischInfo(null) });
            this.geaendert();
            return;
        }
        this.kanaele.get(platz)?.schliessen();
        this.kanaele.set(platz, kanal);
        this.verteilt.set(platz, 0);
        this.bestaetigt.delete(platz);
        kanal.beiNachricht((n) => void this.nimm(kanal, n));
        kanal.beiStatus((s) => void this.statusGeaendert(kanal, s));
        this.sende(platz, { t: "tisch", tisch: this.tischInfo(platz) });
        this.geaendert();
    }
    async statusGeaendert(kanal, s) {
        if (this.abgegeben)
            return;
        const platz = [...this.kanaele].find(([, k]) => k === kanal)?.[0];
        if (platz === undefined) {
            if (this.wechsel?.kanal === kanal && s === "zu")
                this.wechsel = null;
            if (s === "zu") {
                this.vorraum.delete(kanal);
                this.ohnePlatzSeit.delete(kanal);
            }
            for (const [p, k] of this.wartend)
                if (k === kanal && s === "zu")
                    this.wartend.delete(p);
            if (s === "zu")
                this.kiEinladungen.delete(kanal);
            return this.anAlleTisch();
        }
        if (s === "wackelt")
            this.wackelt.add(platz);
        if (s === "offen")
            this.wackelt.delete(platz);
        if (s === "zu") {
            if (this.eintragVon === platz)
                this.eintragVon = null;
            const warBestaetigt = this.bestaetigt.has(platz);
            this.kanaele.delete(platz);
            this.bestaetigt.delete(platz);
            this.wackelt.delete(platz);
            this.abgleich.delete(platz);
            this.ohnePlatzSeit.delete(kanal);
            const sitz = this.z.plaetze[platz - 1];
            if (warBestaetigt && sitz.spielerId) {
                sitz.wegSeit = this.jetzt();
                if (this.z.sitzungId)
                    await this.erzeuge("spielerGetrennt", { platz, spielerId: sitz.spielerId }, this.z.sitzungId);
                await this.merke();
            }
        }
        this.anAlleTisch();
    }
    verbunden(platz) {
        return this.kanaele.get(platz)?.offen ?? false;
    }
    /** Platz verwaist (Spieler gewählt, aber kein bestätigtes Gerät)? */
    weg(platz) {
        const s = this.z.plaetze[platz - 1];
        return s.spielerId !== null && !this.bestaetigt.has(platz);
    }
    alleSitzen() {
        return PLAETZE.every((p) => this.z.plaetze[p - 1].spielerId !== null);
    }
    tischInfo(fuer) {
        const r = this.runde();
        const spieler = r ? Object.values(r.spieler).filter((s) => !s.zusammengefuehrtIn && !s.ausgeblendet).map((s) => ({ id: s.id, name: s.name })) : [];
        const sitzt = fuer !== null && this.bestaetigt.has(fuer) && this.z.plaetze[fuer - 1].spielerId !== null;
        const name = (id) => (id ? (id.startsWith("ki-") ? `KI ${id.slice(3)}` : hatSpieler(r?.spieler, id) ? r.spieler[id].name : "?") : null);
        const zustand = (s) => (!s.spielerId ? "frei" : this.bestaetigt.has(s.platz) ? (this.wackelt.has(s.platz) ? "wackelt" : "da") : "weg");
        const w = this.z.wahl;
        return {
            tischId: this.z.tischId, rundeId: this.o.rundeId, rundenName: r?.name ?? "", sitzungId: this.z.sitzungId,
            nummer: this.z.nummer ?? 1, gastgeberSchluessel: this.o.schluessel ?? null,
            gastgeberName: name(this.z.plaetze[this.z.eigenerPlatz - 1].spielerId) ?? "",
            gastgeberGeraet: this.o.geraet, gastgeberPlatz: this.z.eigenerPlatz,
            profil: this.o.profil, spieler,
            regelnOffen: !this.z.sitzungId,
            plaetze: this.z.plaetze.map((s) => {
                const k = this.kanaele.get(s.platz);
                if (k && this.raumKanaele.has(k) && s.platz !== this.z.eigenerPlatz)
                    this.ueberInternet.add(s.platz);
                return {
                    platz: s.platz, spielerId: s.spielerId, name: name(s.spielerId), verbunden: this.verbunden(s.platz),
                    zustand: zustand(s), wegSeit: zustand(s) === "weg" ? s.wegSeit ?? null : null,
                    zurueckgeholt: zustand(s) === "weg" && this.kanaele.has(s.platz),
                    ki: s.ki ?? null,
                    staerke: s.ki ? this.staerkeVon(s.platz) : null,
                    ueberInternet: this.ueberInternet.has(s.platz),
                    schluessel: s.schluessel ?? null,
                    tokenHash: s.tokenHash ?? null,
                    regelnOk: this.regelnOk(s.platz),
                };
            }),
            frage: this.z.frage ?? null,
            wahl: w ? { platz: w.platz, wahl: w.wahl, bis: w.zeit + ZURUECKNEHMEN_MS } : null,
            wechsel: this.wechsel ? {
                platz: this.wechsel.platz, bestaetigtVon: this.wechsel.bestaetigtVon ?? null,
                bis: this.wechsel.bestaetigtVon && this.wechsel.seit !== undefined ? this.wechsel.seit + WECHSEL_WARTEN_MS : null,
            } : null,
            ersatzFuer: this.z.ersatzFuer ?? null,
            beendet: this.z.beendet ?? false,
            raum: sitzt ? this.z.raum ?? null : null,
            version: this.o.version ?? null,
            ich: sitzt ? fuer : null,
            eintragVon: this.eintragVon,
            eintragenMoeglich: this.eintragenMoeglich(),
            schreiberWeiter: this.z.schreiberWeiter ?? false,
            schonLive: this.schonLive(),
            stand: this.stand(),
        };
    }
    /** Spec 017: Summen und Zahl der Spiele des Abends (wie im Spielblock). */
    stand() {
        const sitzung = this.sitzung();
        return sitzung ? { summen: { ...sitzung.summen }, spiele: sitzung.spiele.length } : null;
    }
    /**
     * Spec 017: Der Gastgeber beendet den Abend für alle. Wie die gemeinsame Wahl „Abend beenden“ (Spec 012): Alle sehen
     * „Abend beendet“, das laufende Spiel zählt nicht, der Abend bleibt bis zur Abrechnung offen.
     */
    beendeAbend() {
        return this.nacheinander(() => this.beendeAbendJetzt());
    }
    async beendeAbendJetzt() {
        if (!this.z.sitzungId || this.z.beendet)
            return;
        await this.laufendesSpielSchliessen();
        this.z.beendet = true;
        this.eintragVon = null;
        await this.merke();
        this.anAlleTisch();
        // Spec 021 E: Alle noch verbundenen Gäste bekommen vor dem Schließen die übrigen Ereignisse der Runde.
        for (const p of PLAETZE)
            this.sendeRunde(p);
    }
    /**
     * Spec 021 E: Ein laufendes Spiel zählt beim Beenden nicht. Es steht als „neu gegeben (Abend beendet)“ samt Offenlegung
     * im Strom, wie jedes andere neu gegebene Spiel – beim Knopf des Gastgebers und bei der gemeinsamen Wahl (Spec 012).
     */
    async laufendesSpielSchliessen() {
        const s = this.z.spiel;
        const sitzungId = this.z.sitzungId;
        if (!s || !sitzungId || s.phase === "ende" || s.phase === "neuGemischt")
            return;
        const ok = await this.transaktion(async () => await this.erzeuge("spielNeuGegeben", { nr: s.spielNr, grund: "Abend beendet" }, sitzungId)
            && await this.speichereEngine([offenlegen({ ...s, phase: "neuGemischt" })]));
        if (ok)
            this.z.spiel = null;
    }
    /** Spec 016: Lief an diesem Abend schon ein Spiel am Tisch? Ohne Abend: ja (dann gibt es nichts „noch nicht da“). */
    schonLive() {
        if (this.z.spiel)
            return true;
        const sitzung = this.sitzung();
        return sitzung ? sitzung.spiele.some((sp) => sp.daten.eingabe === "direkt") : true;
    }
    // ---------- Spec 016: Spiele von Hand eintragen ----------
    /** Zwischen zwei Spielen, nur mit vier Menschen am Tisch (mit echten Karten spielen nur Menschen). */
    eintragenMoeglich() {
        const s = this.z.spiel;
        return !!this.z.sitzungId && !!this.sitzung() && !this.z.beendet && !this.z.schreiberWeiter
            && (!s || s.phase === "ende") && this.z.plaetze.every((p) => !p.ki);
    }
    /** Spec 016: Der Gastgeber wartet nicht länger auf einen Eintrag (z. B. wenn jemand die Seite verlassen hat). */
    eintragFreigeben() {
        if (this.eintragVon === null)
            return;
        this.eintragVon = null;
        this.anAlleTisch();
    }
    /** Der Gastgeber schreibt mit echten Karten weiter: kein Austeilen mehr, die anderen sehen den Hinweis. */
    mitEchtenKartenWeiter() {
        return this.nacheinander(() => this.mitEchtenKartenWeiterJetzt());
    }
    async mitEchtenKartenWeiterJetzt() {
        if (!this.eintragenMoeglich())
            return "Das geht nur zwischen zwei Spielen und nur ohne KI am Tisch.";
        this.z.schreiberWeiter = true;
        this.eintragVon = null;
        await this.merke();
        this.anAlleTisch();
        return null;
    }
    async trageEin(platz, n) {
        // Jede Ablehnung gibt den Tisch frei: Sonst teilte der Gastgeber nie wieder aus (Prüfer 016).
        const nein = (grund) => {
            if (this.eintragVon === platz) {
                this.eintragVon = null;
                this.anAlleTisch();
            }
            this.sende(platz, { t: "abgelehnt", grund });
        };
        if (!this.eintragenMoeglich())
            return nein("Eintragen geht nach diesem Spiel.");
        if (this.eintragVon !== null && this.eintragVon !== platz)
            return nein("Gerade trägt jemand anderes ein Spiel ein.");
        const sitzung = this.sitzung();
        if (!istEintrag(n.eingabe))
            return nein("Diese Eingabe kann der Tisch nicht lesen.");
        const original = n.korrigiere !== undefined ? sitzung.spiele.find((sp) => sp.nr === n.korrigiere) : undefined;
        if (n.korrigiere !== undefined && (!original || original.daten.eingabe === "direkt"))
            return nein("Dieses Spiel lässt sich hier nicht korrigieren.");
        // Nummer, Vorhand, Plätze und Profil kommen vom Gastgeber, die Punkte rechnet er selbst (Skill netz-sicherheit).
        const e = spielAusEintrag(n.eingabe, {
            nr: original?.nr ?? sitzung.naechsteNr, vorhand: original?.daten.vorhand ?? sitzung.naechsteVorhand,
            amTisch: original ? Object.keys(original.daten.punkte) : sitzung.plaetze.map(platzSchluessel), profil: sitzung.profil,
        });
        if (!e.ok)
            return nein(e.fehlt);
        if (!await this.erzeuge(original ? "spielKorrigiert" : "spielEingetragen", e.daten, this.z.sitzungId))
            return nein("Das Spiel konnte nicht gespeichert werden.");
        this.eintragVon = null;
        await this.merke();
        for (const p of PLAETZE)
            this.sendeRunde(p);
        this.sende(platz, { t: "hinweis", text: `Spiel ${e.daten.nr} ${original ? "korrigiert" : "eingetragen"}.` });
        this.anAlleTisch();
    }
    // ---------- Ablauf ----------
    /** Startet den Abend, sobald vier sitzen: `sitzungBegonnen` (modus direkt) und das erste Spiel. */
    starte() {
        return this.nacheinander(() => this.starteJetzt());
    }
    async starteJetzt() {
        if (!this.alleSitzen())
            return "Es sitzen noch nicht alle vier.";
        if (this.z.sitzungId && this.z.spiel)
            return null;
        if (this.fehlendeZustimmung().length > 0)
            return "Es haben noch nicht alle den Regeln zugestimmt.";
        if (!this.z.sitzungId) {
            const sitzungId = neueUlid();
            const ok = await this.erzeuge("sitzungBegonnen", {
                datum: this.heute(), modus: "direkt", profil: this.o.profil, ersteVorhand: 1,
                plaetze: this.platzListe(),
            }, sitzungId);
            if (!ok)
                return "Der Abend konnte nicht beginnen.";
            this.z.sitzungId = sitzungId;
        }
        // Alle erfahren die Sitzung (für Spielblock und Abrechnung).
        this.anAlleTisch();
        await this.teileAus();
        return null;
    }
    /** Plätze für das Ereignis: Mensch mit spielerId, KI-Platz als `ki` (Schlüssel `ki-<platz>`, typen.ts). */
    platzListe() {
        return this.z.plaetze.map((s) => (s.ki === "platz"
            ? { platz: s.platz, art: "ki", ki: this.o.kiRechner ? "gut" : "notfall", staerke: this.staerkeVon(s.platz) }
            : { platz: s.platz, art: "mensch", spielerId: s.spielerId }));
    }
    /** Nächstes Spiel (nur der Gastgeber). Vorhand und Nummer kommen aus der Projektion. */
    naechstesSpiel() {
        return this.nacheinander(() => this.naechstesSpielJetzt());
    }
    async naechstesSpielJetzt() {
        if (!this.z.sitzungId || this.z.beendet || this.z.schreiberWeiter || this.eintragVon !== null || (this.z.spiel && this.z.spiel.phase !== "ende"))
            return;
        await this.teileAus();
    }
    /** Spec 012, geplanter Wechsel: zwischen zwei Spielen den Tisch an ein anderes Gerät geben. */
    uebergib(an) {
        if (an === this.z.eigenerPlatz || !this.bestaetigt.has(an))
            return "Dieses Gerät ist gerade nicht verbunden.";
        if (this.z.plaetze[an - 1]?.ki || this.kis.has(an))
            return "An eine KI lässt sich der Tisch nicht übergeben.";
        if (this.z.spiel && this.z.spiel.phase !== "ende")
            return "Übergeben geht nur zwischen zwei Spielen.";
        // Spec 038: Wer die Regeln gewählt hat, ist mit ihnen einverstanden – auch nachdem er den Tisch abgegeben hat.
        this.z.plaetze[this.z.eigenerPlatz - 1].regelnOk = profilKennung(this.o.profil);
        this.sende(an, { t: "uebergabe", zustand: structuredClone(this.z) });
        this.abgegeben = true;
        return null;
    }
    /**
     * Spec 017 (Prüfer): Ab jetzt nimmt dieser Gastgeber nichts mehr an, schreibt keine Ereignisse und merkt sich nichts.
     * Sonst schrieben die gleich schließenden Kanäle `spielerGetrennt` und speicherten den Tisch wieder als offen.
     */
    stilllegen() {
        this.abgegeben = true;
    }
    /** Alle Verbindungen schließen (nach Übergabe oder Ende); legt den Gastgeber dabei still. */
    schliesseAlle() {
        this.abgegeben = true;
        for (const p of [...this.kis.keys()])
            this.kiAbmelden(p);
        for (const k of [...this.kanaele.values()])
            k.schliessen();
        this.kanaele.clear();
    }
    async teileAus() {
        await this.angefangenesSpielVerwerfen();
        // Spec 039: Stärke-Wechsel gelten ab dem Spiel, das jetzt beginnt.
        const vorher = this.sitzung();
        let gewechselt = false;
        if (vorher)
            for (const s of this.z.plaetze) {
                if (s.ki !== "platz")
                    continue;
                const st = staerkeImSpiel(vorher, s.platz, vorher.naechsteNr);
                if (st && st !== s.staerke) {
                    s.staerke = st;
                    gewechselt = true;
                }
            }
        // Die Platzliste der Geräte zeigt die Stärke („KI 2 · Locker“): neu senden, sonst bliebe dort die alte stehen.
        if (gewechselt)
            this.anAlleTisch();
        for (let versuch = 0; versuch < 20; versuch++) {
            const sitzung = this.sitzung();
            const plaetze = this.z.plaetze.map((s) => s.spielerId);
            const { spiel, ereignisse } = neuesSpiel(this.o.profil, plaetze, sitzung.naechsteVorhand, this.o.seed?.() ?? neuerSeed(), sitzung.naechsteNr);
            // Spec 022 C (Prüfer): „neu gemischt“ wird nicht gemerkt – stürbe die App bis zum nächsten Geben, hinge der Tisch dort fest.
            if (!await this.speichereEngine(ereignisse, spiel.phase === "neuGemischt" ? undefined : spiel))
                throw new Error("Das Austeilen konnte nicht gespeichert werden.");
            this.z.spiel = spiel;
            if (spiel.phase !== "neuGemischt")
                break;
            // Neu mischen (z. B. 5 Könige): alle sehen den Grund, dann wird sofort neu gegeben. Die Vorhand bleibt.
            const grund = ereignisse.find((e) => e.typ === "spielNeuGegeben")?.daten["grund"];
            await this.speichereEngine([offenlegen(spiel)]);
            // Spec 024 (Erstnutzer): Bei „kein Trumpf“ sagen, wer – das Blatt wird ohnehin neu gegeben und offengelegt.
            const ohne = grund === "kein Trumpf" ? spiel.startHaende.findIndex((h) => !h.some((k) => istTrumpf(k))) : -1;
            const wer = ohne >= 0 ? this.tischInfo(null).plaetze[ohne]?.name : null;
            this.anAlle({ t: "hinweis", text: wer ? `Neu gemischt: ${wer} hat keinen Trumpf` : `Neu gemischt: ${String(grund)}` });
        }
        await this.nachZug();
    }
    /**
     * Wurde die nächste Nummer schon ausgeteilt, aber nie beendet oder neu gegeben (z. B. Übungsabend nach Neuladen ohne
     * gemerkten Tisch), gilt sie als neu gegeben. So steht keine Nummer zweimal mit Karten im Strom (Prüfer 016).
     */
    async angefangenesSpielVerwerfen() {
        const sitzungId = this.z.sitzungId;
        const nr = this.sitzung()?.naechsteNr;
        if (!sitzungId || nr === undefined)
            return;
        const dieses = this.ereignisse.filter((e) => e.sitzung === sitzungId);
        let gegeben = -1;
        dieses.forEach((e, i) => { if (e.typ === "kartenGegeben" && e.daten.spielNr === nr)
            gegeben = i; });
        if (gegeben < 0)
            return;
        const erledigt = dieses.slice(gegeben).some((e) => e.typ === "spielNeuGegeben" && e.daten.nr === nr);
        if (!erledigt)
            await this.erzeuge("spielNeuGegeben", { nr, grund: "Tisch neu geöffnet" }, sitzungId);
    }
    // ---------- Uhr (Spec 012) ----------
    /** Regelmäßig aufrufen (UI: jede Sekunde; Tests: mit eigener Uhr). Stellt die gemeinsame Frage und führt Wahlen aus. */
    tick() {
        return this.nacheinander(() => this.tickJetzt());
    }
    async tickJetzt() {
        if (this.abgegeben)
            return;
        const jetzt = this.jetzt();
        this.fristen(jetzt);
        const wch = this.wechsel;
        if (wch?.bestaetigtVon && wch.seit !== undefined && jetzt - wch.seit >= WECHSEL_WARTEN_MS)
            await this.wechselVollziehen();
        const w = this.z.wahl;
        if (w && jetzt - w.zeit >= ZURUECKNEHMEN_MS)
            return this.fuehreWahlAus(w.wahl);
        const s = this.z.spiel;
        if (this.z.frage || this.z.beendet || this.z.ersatzFuer || !s || s.phase === "ende" || s.phase === "neuGemischt")
            return;
        // Gewartet wird nur, wenn der Fehlende am Zug ist.
        const p = s.amZug;
        const sitz = this.z.plaetze[p - 1];
        if (this.weg(p) && sitz.wegSeit !== undefined && sitz.wegSeit !== null && jetzt - sitz.wegSeit >= FRAGE_NACH_MS) {
            this.z.frage = { platz: p, seit: jetzt };
            await this.merke();
            this.anAlleTisch();
        }
    }
    /**
     * Spec 021 B/G5: Offene Kanäle ohne bestätigten Platz (Link geöffnet ohne Wahl, Einladung, Vorraum, Gerätewechsel,
     * Einladung an einen KI-Platz) halten höchstens OHNE_PLATZ_MS. Danach sind sie zu.
     */
    fristen(jetzt) {
        const wartend = new Set([
            ...[...this.kanaele].filter(([p, k]) => p !== this.z.eigenerPlatz && !this.bestaetigt.has(p) && !this.kis.has(p) && k.offen).map(([, k]) => k),
            ...[...this.kiEinladungen.keys()].filter((k) => k.offen),
            ...[...this.vorraum].filter((k) => k.offen),
            ...(this.wechsel?.kanal.offen ? [this.wechsel.kanal] : []),
        ]);
        for (const k of [...this.ohnePlatzSeit.keys()])
            if (!wartend.has(k))
                this.ohnePlatzSeit.delete(k);
        let geaendert = false;
        for (const k of wartend) {
            const seit = this.ohnePlatzSeit.get(k);
            if (seit === undefined) {
                this.ohnePlatzSeit.set(k, jetzt);
                continue;
            }
            if (jetzt - seit < OHNE_PLATZ_MS)
                continue;
            this.ohnePlatzSeit.delete(k);
            k.senden({ t: "abgelehnt", grund: ABGELAUFEN });
            for (const [p, x] of this.kanaele)
                if (x === k)
                    this.kanaele.delete(p);
            this.kiEinladungen.delete(k);
            this.vorraum.delete(k);
            if (this.wechsel?.kanal === k)
                this.wechsel = null;
            // Erst die Meldung ankommen lassen, dann schließen (sofortiges Schließen verwirft, was noch unterwegs ist).
            setTimeout(() => k.schliessen(), 1000);
            geaendert = true;
        }
        if (geaendert)
            this.anAlleTisch();
    }
    async fuehreWahlAus(wahl) {
        const frage = this.z.frage;
        this.z.wahl = null;
        this.z.frage = null;
        if (!frage)
            return this.anAlleTisch();
        const sitz = this.z.plaetze[frage.platz - 1];
        if (wahl === "warten")
            sitz.wegSeit = this.jetzt();
        if (wahl === "ki" && sitz.spielerId) {
            sitz.ki = "fuer";
            sitz.wegSeit = null;
            // Läuft schon eine Einladung (Rückkehr), bleibt sie offen: Sie hängt jetzt neben der KI.
            const offen = this.kanaele.get(frage.platz);
            this.kanaele.delete(frage.platz);
            if (offen)
                this.kiEinladungen.set(offen, frage.platz);
            const nr = this.z.spiel?.spielNr ?? this.sitzung()?.naechsteNr ?? 1;
            if (this.z.sitzungId)
                await this.erzeuge("kiUebernimmt", { platz: frage.platz, fuer: sitz.spielerId, spielNr: nr, ki: this.o.kiRechner ? "gut" : "notfall", staerke: "normal" }, this.z.sitzungId);
            this.kiAnschliessen(frage.platz);
        }
        if (wahl === "ersatz")
            this.z.ersatzFuer = frage.platz;
        if (wahl === "beenden") {
            await this.laufendesSpielSchliessen();
            this.z.beendet = true;
            for (const p of PLAETZE)
                this.sendeRunde(p);
        }
        if (wahl === "neuGeben" && this.z.sitzungId && this.z.spiel) {
            const spiel = this.z.spiel;
            await this.erzeuge("spielNeuGegeben", { nr: spiel.spielNr, grund: "Spieler weg" }, this.z.sitzungId);
            await this.speichereEngine([{ ...offenlegen({ ...spiel, phase: "neuGemischt" }) }]);
            sitz.wegSeit = this.jetzt();
            this.anAlle({ t: "hinweis", text: "Neu gegeben, weil ein Spieler weg ist." });
            await this.teileAus();
            // Frage und Wahl sind erledigt: Das müssen alle sehen, nicht nur die neuen Karten.
            this.anAlleTisch();
            return;
        }
        await this.merke();
        this.anAlleTisch();
    }
    // ---------- Nachrichten ----------
    nimm(kanal, n) {
        return this.nacheinander(() => this.nimmJetzt(kanal, n));
    }
    async nimmJetzt(kanal, n) {
        if (this.abgegeben)
            return;
        if (this.wechsel?.kanal === kanal)
            return; // wartet auf Bestätigung
        if (this.vorraum.has(kanal))
            return this.imVorraum(kanal, n);
        const platz = [...this.kanaele].find(([, k]) => k === kanal)?.[0] ?? this.kiEinladungen.get(kanal);
        if (platz === undefined)
            return;
        const sitz = this.z.plaetze[platz - 1];
        const t = n?.t;
        // Spec 021 G: Auf dem QR-Weg fragt der Gast hier nach dem Nachweis (im Raum beantwortet ihn gastgeberImRaum).
        if (t === "frage") {
            const zahl = (this.fragen.get(kanal) ?? 0) + 1;
            this.fragen.set(kanal, zahl);
            if (zahl <= 3 && !this.raumKanaele.has(kanal) && this.o.signiere && this.o.schluessel) {
                const signiere = this.o.signiere;
                await beantworteFrage(kanal, n, { tischId: this.z.tischId, nummer: () => this.nummer, schluessel: this.o.schluessel, signiere });
            }
            return;
        }
        if (t === "rolle" || t === "beweis")
            return; // Raum-Handschlag (Spec 030, 021 G), schon erledigt
        // Spec 021 A: feste Form, sonst nur dem Absender ablehnen; der Zustand bleibt unverändert.
        if (!pruefeAnGastgeber(n)) {
            kanal.senden({ t: "abgelehnt", grund: UNVERSTANDEN });
            return;
        }
        if (n.t === "schluessel") {
            this.merkeSchluessel(kanal, n.s);
            return;
        }
        if (n.t === "version") {
            if (this.o.version && n.v !== this.o.version) {
                kanal.senden({ t: "hinweis", text: "Dein Gerät hat eine andere Version als der Gastgeber. Bitte beide die App neu laden." });
                this.sende(this.z.eigenerPlatz, { t: "hinweis", text: "Ein Mitspieler hat eine andere Version der App. Bitte beide neu laden." });
            }
            return;
        }
        // Wer an einen KI-Platz eingeladen ist, sitzt noch nicht: keine Züge im Namen der KI.
        if (this.kiEinladungen.has(kanal) && n.t !== "hallo" && n.t !== "platz")
            return;
        if (n.t === "hallo") {
            // Platz zurück mit Token (netz-sicherheit, Regel 6). Ein fremdes oder falsches Token bringt nichts.
            const mitToken = n.token ? await this.platzMitToken(n.token) : undefined;
            if (mitToken?.ki === "fuer") {
                this.kiEinladungen.delete(kanal);
                if (this.kanaele.get(platz) === kanal) {
                    this.kanaele.delete(platz);
                    this.bestaetigt.delete(platz);
                }
                this.inhaberZurueck(mitToken.platz);
                return this.zurueckZurKi(mitToken.platz, kanal);
            }
            if (mitToken) {
                if (mitToken.platz !== platz) {
                    this.kanaele.delete(platz);
                    this.bestaetigt.delete(platz);
                    // Spec 021 G5: Ein vorläufiger Gast auf dem Zielplatz wird nicht verdrängt, er tauscht. Nur ein Gerät, das dort
                    // bestätigt saß, macht dem Besitzer des Tokens Platz.
                    const dort = this.kanaele.get(mitToken.platz);
                    if (dort && !this.bestaetigt.has(mitToken.platz)) {
                        this.kanaele.set(platz, dort);
                        this.verteilt.set(platz, 0);
                        this.sende(platz, { t: "tisch", tisch: this.tischInfo(platz) });
                    }
                    else
                        dort?.schliessen();
                    this.kanaele.set(mitToken.platz, kanal);
                }
                // Spec 021 G3: Bei jeder Rückkehr ein neues Token.
                await this.neuesTokenFuer(mitToken);
                this.inhaberZurueck(mitToken.platz);
                await this.platzZurueck(mitToken.platz);
            }
            else {
                this.sende(platz, { t: "tisch", tisch: this.tischInfo(platz) });
            }
            this.geaendert();
            return;
        }
        if (n.t === "platz")
            return this.waehlePlatz(kanal, platz, n);
        if (this.kiEinladungen.has(kanal))
            return;
        if (n.t === "neu")
            return this.sendeSicht(platz);
        if (!this.bestaetigt.has(platz))
            return this.sende(platz, { t: "abgelehnt", grund: "Du sitzt noch nicht am Tisch." });
        if (n.t === "eintragBeginnt") {
            if (!this.eintragenMoeglich())
                return this.sende(platz, { t: "abgelehnt", grund: "Eintragen geht nach diesem Spiel." });
            if (this.eintragVon !== null && this.eintragVon !== platz)
                return this.sende(platz, { t: "abgelehnt", grund: "Gerade trägt jemand anderes ein Spiel ein." });
            this.eintragVon = platz;
            return this.anAlleTisch();
        }
        if (n.t === "eintragAbgebrochen") {
            if (this.eintragVon === platz) {
                this.eintragVon = null;
                this.anAlleTisch();
            }
            return;
        }
        if (n.t === "eintragen")
            return this.trageEin(platz, n);
        if (n.t === "umbenennen")
            return this.benenneUm(platz, n.name);
        if (n.t === "regelnOk") {
            // Spec 038: Nur vor dem ersten Spiel, nur für den eigenen Platz (aus dem Kanal) und nur für die aktuellen Regeln.
            // Eine Zustimmung zu älteren Regeln zählt nicht; der Gast bekommt die aktuelle Tisch-Info und sieht sie neu.
            if (this.z.sitzungId || sitz.ki || platz === this.z.eigenerPlatz || sitz.spielerId === null)
                return;
            if (n.kennung !== profilKennung(this.o.profil))
                return this.sende(platz, { t: "tisch", tisch: this.tischInfo(platz) });
            if (sitz.regelnOk === n.kennung)
                return;
            sitz.regelnOk = n.kennung;
            await this.merke();
            return this.anAlleTisch();
        }
        // Abgleich erst, wenn der Platz bestätigt ist (Spec 030).
        if (n.t === "ergaenzung")
            return this.ergaenze(platz, n.ereignisse, n.fertig === true);
        if (n.t === "wahl") {
            // Alle verbliebenen Spieler gleichberechtigt; die erste Wahl gilt (netz-sicherheit, Wiederverbinden Regel 8).
            if (!this.z.frage || this.z.frage.platz === platz)
                return;
            if (this.z.wahl)
                return this.sende(platz, { t: "abgelehnt", grund: "Es hat schon jemand gewählt." });
            const zeit = this.jetzt();
            if (!await this.erzeuge("entscheidung", { spielerId: sitz.spielerId, frage: "platzVerwaist", platz: this.z.frage.platz, wahl: n.wahl }, this.z.sitzungId)) {
                return this.sende(platz, { t: "abgelehnt", grund: "Die Wahl konnte nicht gespeichert werden." });
            }
            this.z.wahl = { platz, wahl: n.wahl, zeit };
            await this.merke();
            return this.anAlleTisch();
        }
        if (n.t === "zuruecknehmen") {
            const w = this.z.wahl;
            if (!w || w.platz !== platz || !this.z.frage)
                return;
            if (!await this.erzeuge("entscheidung", { spielerId: sitz.spielerId, frage: "platzVerwaist", platz: this.z.frage.platz, wahl: w.wahl, zurueckgenommen: true }, this.z.sitzungId))
                return;
            this.z.wahl = null;
            await this.merke();
            return this.anAlleTisch();
        }
        if (n.t === "bestaetige") {
            // Spec 025: Die Bestätigung gilt erst nach WECHSEL_WARTEN_MS (tick); bis dahin sehen alle sie und können ablehnen.
            const w = this.wechsel;
            if (!w || w.platz !== n.platz || w.platz === platz || w.bestaetigtVon)
                return;
            w.bestaetigtVon = platz;
            w.seit = this.jetzt();
            // Das wartende Gerät erfährt, dass es gleich weitergeht.
            const wer = this.tischInfo(null).plaetze[platz - 1]?.name ?? "Ein Mitspieler";
            w.kanal.senden({ t: "hinweis", text: `${wer} hat bestätigt. In ${WECHSEL_WARTEN_MS / 1000} s spielst du weiter.` });
            return this.anAlleTisch();
        }
        if (n.t === "bestaetigungZurueck") {
            const w = this.wechsel;
            if (!w || w.platz !== n.platz || w.bestaetigtVon !== platz)
                return;
            w.bestaetigtVon = null;
            delete w.seit;
            return this.anAlleTisch();
        }
        if (n.t === "lehneAb") {
            const w = this.wechsel;
            if (!w || w.platz !== n.platz || w.platz === platz)
                return;
            this.wechselBeenden("Die Anfrage wurde abgelehnt. Frag am Tisch nach, warum.");
            return this.anAlleTisch();
        }
        if (n.t === "aktion") {
            const s = this.z.spiel;
            if (!s || sitz.spielerId === null)
                return this.sende(platz, { t: "abgelehnt", grund: "Es läuft gerade kein Spiel." });
            if (this.z.beendet)
                return this.sende(platz, { t: "abgelehnt", grund: "Der Abend ist beendet." });
            // Der Platz kommt aus dem Kanal, nie aus der Nachricht.
            const aktion = { ...n.aktion, platz };
            const r = fuehreAus(s, aktion);
            if (!r.ok) {
                this.sende(platz, { t: "abgelehnt", grund: r.grund });
                return this.sendeSicht(platz);
            }
            const neu = [...r.ereignisse];
            if (r.spiel.phase === "ende" || r.spiel.phase === "neuGemischt")
                neu.push(offenlegen(r.spiel));
            // Spec 021 A: Erst wenn alle Ereignisse gebaut und gespeichert sind, gilt der neue Spielzustand.
            if (!await this.speichereEngine(neu, r.spiel.phase === "neuGemischt" ? undefined : r.spiel)) {
                this.sende(platz, { t: "abgelehnt", grund: "Dieser Zug konnte nicht gespeichert werden." });
                return this.sendeSicht(platz);
            }
            this.z.spiel = r.spiel;
            if (r.spiel.phase === "neuGemischt") {
                const grund = r.ereignisse.find((e) => e.typ === "spielNeuGegeben")?.daten["grund"];
                this.anAlle({ t: "hinweis", text: `Neu gemischt: ${String(grund)}` });
                return this.teileAus();
            }
            await this.nachZug();
        }
    }
    /** Spec 017: Jeder ändert nur seinen eigenen Namen; der Gastgeber schreibt `spielerUmbenannt`. */
    async benenneUm(platz, roh) {
        const sitz = this.z.plaetze[platz - 1];
        const name = typeof roh === "string" ? roh.trim() : "";
        if (!sitz.spielerId || sitz.ki)
            return;
        if (!name || name.length > 24)
            return this.sende(platz, { t: "abgelehnt", grund: "Bitte einen Namen mit 1 bis 24 Zeichen." });
        if (hatSpieler(this.runde()?.spieler, sitz.spielerId) && this.runde().spieler[sitz.spielerId].name === name)
            return;
        if (!await this.erzeuge("spielerUmbenannt", { spielerId: sitz.spielerId, name }, null))
            return this.sende(platz, { t: "abgelehnt", grund: "Der Name konnte nicht gespeichert werden." });
        this.sende(platz, { t: "hinweis", text: `Du heißt jetzt ${name}.` });
        this.anAlleTisch();
    }
    /** Wahl auf „Wer bist du?“: freier Platz, Gerätewechsel (Stufe 4), Ersatz oder Rückkehr nach Übernahme. */
    async waehlePlatz(kanal, platz, n) {
        const sitz = this.z.plaetze[platz - 1];
        let spielerId = n.spielerId;
        // Ablehnungen gehen an den, der gefragt hat: Bei einer Einladung an einen KI-Platz ist das nicht der Platz-Kanal.
        const neuerSpieler = async () => {
            const name = (n.neuerName ?? "").trim();
            if (!name || name.length > 24) {
                kanal.senden({ t: "abgelehnt", grund: "Bitte einen Namen mit 1 bis 24 Zeichen." });
                return null;
            }
            const id = `sp-${neueUlid().toLowerCase()}`;
            if (!await this.erzeuge("spielerAngelegt", { spielerId: id, name }, null)) {
                kanal.senden({ t: "abgelehnt", grund: "Das Profil konnte nicht angelegt werden." });
                return null;
            }
            return id;
        };
        // Ein Raum-Gast ohne Token landet zuerst auf irgendeinem verwaisten Platz (nach einer Übernahme fast immer dem des
        // alten Gastgebers). Sitzt der Gewählte woanders und ist weg, wandert der Kanal an seinen Platz (Prüfer 030).
        const seiner = spielerId ? this.z.plaetze.find((s) => s.spielerId === spielerId) : undefined;
        if (seiner && seiner.platz !== platz && seiner.platz !== this.z.eigenerPlatz && seiner.ki !== "fuer"
            && !this.bestaetigt.has(seiner.platz) && this.kanaele.get(platz) === kanal && !this.bestaetigt.has(platz)) {
            // Hängt dort schon ein Kanal (anderer vorläufiger Gast, QR-Einladung), tauschen beide die Plätze statt ihn zu schließen.
            const verdraengt = this.kanaele.get(seiner.platz);
            this.kanaele.delete(platz);
            this.kanaele.set(seiner.platz, kanal);
            this.verteilt.set(seiner.platz, 0);
            if (verdraengt) {
                this.kanaele.set(platz, verdraengt);
                this.verteilt.set(platz, 0);
                this.sende(platz, { t: "tisch", tisch: this.tischInfo(platz) });
            }
            return this.waehlePlatz(kanal, seiner.platz, n);
        }
        // Stufe 4: Wer schon hier sitzt, aber weg ist, kommt auf neuem Gerät zurück. Ein anderer bestätigt.
        const kiFuerIhn = spielerId ? this.z.plaetze.find((s) => s.ki === "fuer" && s.spielerId === spielerId) : undefined;
        if (kiFuerIhn) {
            // Der Kanal hängt noch am Platz der Einladung; die KI behält ihren Kanal, bis der Stich fertig ist.
            if (this.kanaele.get(platz) === kanal)
                this.kanaele.delete(platz);
            this.kiEinladungen.delete(kanal);
            if (this.wechselBelegt(kanal))
                return;
            this.wechsel = { platz: kiFuerIhn.platz, kanal };
            kanal.senden({ t: "hinweis", text: "Ein anderer Spieler bestätigt gleich, dass du es bist." });
            return this.anAlleTisch();
        }
        if (spielerId && sitz.spielerId === spielerId && !this.bestaetigt.has(platz)) {
            // Spec 021 G3: Die Namenswahl allein genügt nie für einen besetzten Platz, auch nicht nach einer Übernahme: Wer kein
            // passendes Token hat (das kommt mit „hallo“), braucht die Bestätigung eines anderen Spielers. Ein Platz, auf dem noch
            // nie ein Gerät saß (kein Token, kein Hash – z. B. ein im Schreiber begonnener Abend), ist für ihn reserviert.
            if (sitz.token === null && !sitz.tokenHash) {
                await this.neuesTokenFuer(sitz);
                return this.platzZurueck(platz);
            }
            if (this.wechselBelegt(kanal))
                return;
            this.kanaele.delete(platz);
            this.wechsel = { platz, kanal };
            kanal.senden({ t: "hinweis", text: "Ein anderer Spieler bestätigt gleich, dass du es bist." });
            return this.anAlleTisch();
        }
        // Ersatz an einem verwaisten Platz: übernimmt die Hand, Punkte zählen ab diesem Spiel für ihn.
        if (this.z.ersatzFuer === platz && sitz.spielerId) {
            if (n.neuerName !== undefined)
                spielerId = (await neuerSpieler()) ?? undefined;
            if (!spielerId)
                return;
            if (!hatSpieler(this.runde()?.spieler, spielerId))
                return kanal.senden({ t: "abgelehnt", grund: "Diesen Spieler gibt es in der Runde nicht." });
            if (this.z.plaetze.some((s) => s.spielerId === spielerId))
                return kanal.senden({ t: "abgelehnt", grund: "Dieser Spieler sitzt schon am Tisch." });
            const von = sitz.spielerId;
            sitz.spielerId = spielerId;
            sitz.schluessel = null;
            await this.neuesTokenFuer(sitz);
            sitz.wegSeit = null;
            this.z.ersatzFuer = null;
            if (this.z.spiel)
                this.z.spiel = { ...this.z.spiel, plaetze: this.z.plaetze.map((s) => s.spielerId) };
            if (this.z.sitzungId) {
                const nr = this.z.spiel?.spielNr ?? this.sitzung().naechsteNr;
                await this.erzeuge("platzUebernommen", { platz, von, nach: spielerId, spielNr: nr }, this.z.sitzungId);
                await this.erzeuge("plaetzeGeaendert", { plaetze: this.platzListe(), abSpiel: nr }, this.z.sitzungId);
            }
            this.bestaetigt.add(platz);
            this.uebernimmSchluessel(platz);
            this.sende(platz, { t: "sitzt", platz, token: sitz.token });
            this.sendeBestand(platz);
            this.sendeRunde(platz);
            await this.nachZug();
            return this.anAlleTisch();
        }
        if (sitz.spielerId !== null)
            return kanal.senden({ t: "abgelehnt", grund: "Dieser Platz ist schon vergeben." });
        if (n.neuerName !== undefined)
            spielerId = (await neuerSpieler()) ?? undefined;
        if (!spielerId)
            return;
        if (!hatSpieler(this.runde()?.spieler, spielerId))
            return kanal.senden({ t: "abgelehnt", grund: "Diesen Spieler gibt es in der Runde nicht." });
        if (this.z.plaetze.some((s) => s.spielerId === spielerId))
            return kanal.senden({ t: "abgelehnt", grund: "Dieser Spieler sitzt schon am Tisch." });
        sitz.spielerId = spielerId;
        sitz.regelnOk = null;
        await this.neuesTokenFuer(sitz);
        this.bestaetigt.add(platz);
        this.uebernimmSchluessel(platz);
        this.sende(platz, { t: "sitzt", platz, token: sitz.token });
        this.sendeBestand(platz);
        // Spec 021: Wer neu sitzt, hat die Runde sofort (ohne das laufende Spiel). Sonst fehlte sie ihm bei einer Übernahme im
        // ersten Spiel („Runde nicht gefunden“).
        this.sendeRunde(platz);
        await this.merke();
        this.anAlleTisch();
    }
    /** Platz ist wieder besetzt: Ereignis, Token, Tisch, Sicht und alle Ereignisse der Runde. */
    async platzZurueck(platz, mitEreignis = true) {
        const sitz = this.z.plaetze[platz - 1];
        const warWeg = sitz.wegSeit !== undefined && sitz.wegSeit !== null;
        this.bestaetigt.add(platz);
        this.uebernimmSchluessel(platz);
        this.verteilt.set(platz, 0);
        sitz.wegSeit = null;
        if (this.z.frage?.platz === platz) {
            this.z.frage = null;
            this.z.wahl = null;
        }
        if (mitEreignis && warWeg && this.z.sitzungId)
            await this.erzeuge("spielerZurueck", { platz, spielerId: sitz.spielerId, weg: this.kanaele.get(platz) && this.raumKanaele.has(this.kanaele.get(platz)) ? "raum" : "qr" }, this.z.sitzungId);
        this.sende(platz, { t: "sitzt", platz, token: sitz.token });
        this.sendeBestand(platz);
        this.sendeRunde(platz);
        this.sendeSicht(platz);
        await this.merke();
        this.anAlleTisch();
    }
    /** Nach jeder Änderung: merken, allen ihre Sicht schicken, nach Spielende die Runde verteilen. */
    async nachZug() {
        if (this.wartend.size > 0)
            await this.pruefeKiRueckgabe();
        await this.merke();
        for (const p of PLAETZE)
            this.sendeSicht(p);
        if (this.eintragenMoeglich() !== this.eintragenGemeldet || JSON.stringify(this.stand()) !== this.standGemeldet)
            this.anAlleTisch();
        // Nach Spielende (netz-sicherheit, Regel 8) bekommen alle die vollständigen Ereignisse der Runde.
        if (this.z.spiel?.phase === "ende")
            for (const p of PLAETZE)
                this.sendeRunde(p);
        this.geaendert();
    }
    /** Jedes Gerät bekommt nur, was es noch nicht hat; nach einer neuen Verbindung alles. Nie mitten im Spiel. */
    sendeRunde(p) {
        if (!this.bestaetigt.has(p) || this.kis.has(p))
            return;
        const s = this.z.spiel;
        if (s && s.phase !== "ende" && s.phase !== "neuGemischt") {
            // Mitten im Spiel nur die abgeschlossenen Teile: alles vor dem Austeilen des laufenden Spiels.
            const start = this.ereignisse.findIndex((e) => e.typ === "kartenGegeben" && e.daten.spielNr === s.spielNr && e.sitzung === this.z.sitzungId);
            const bis = start >= 0 ? start : this.ereignisse.length;
            const ab = this.verteilt.get(p) ?? 0;
            if (ab < bis)
                this.sendeInPaketen(p, this.ereignisse.slice(ab, bis).filter((e) => e.runde === this.o.rundeId));
            this.verteilt.set(p, Math.max(ab, bis));
            return;
        }
        const ab = this.verteilt.get(p) ?? 0;
        this.sendeInPaketen(p, this.ereignisse.slice(ab).filter((e) => e.runde === this.o.rundeId));
        this.verteilt.set(p, this.ereignisse.length);
    }
    /** Spec 021 B: Eine Nachricht bleibt unter 256 KB; die Runde geht deshalb in Paketen (leer: eine leere Nachricht). */
    sendeInPaketen(p, liste) {
        for (let i = 0; i < liste.length || i === 0; i += PAKET)
            this.sende(p, { t: "runde", ereignisse: liste.slice(i, i + PAKET) });
    }
    // ---------- Abgleich (Spec 030) ----------
    /** Wer sitzt, erfährt, welche Ereignisse der Runde der Gastgeber schon hat, und schickt den Rest. */
    sendeBestand(platz) {
        if (this.kis.has(platz) || platz === this.z.eigenerPlatz)
            return;
        const eigene = this.ereignisse.filter((e) => e.runde === this.o.rundeId);
        const ids = eigene.map((e) => e.id);
        // Spec 021 G4: Ein Abgleich je Platzbestätigung, und nur für Abende, die der Gastgeber noch gar nicht kennt.
        this.abgleich.set(platz, {
            bekannteSitzungen: new Set(eigene.filter((e) => (e.typ === "sitzungBegonnen" || e.typ === "wizardPartieBegonnen") && e.sitzung).map((e) => e.sitzung)),
            anzahl: 0, zeichen: 0, uebernommen: 0,
        });
        for (let i = 0; i < ids.length || i === 0; i += ID_PAKET) {
            this.sende(platz, { t: "bestand", ids: ids.slice(i, i + ID_PAKET), ...(i + ID_PAKET < ids.length ? { weiter: true } : {}) });
        }
    }
    /**
     * Ergänzung eines Mitspielers übernehmen: nur Ereignisse dieser Runde mit gültiger Form, die der Gastgeber noch nicht
     * hat, und nie etwas aus der laufenden Sitzung (die schreibt nur der Gastgeber).
     */
    async ergaenze(platz, ereignisse, fertig) {
        const a = this.abgleich.get(platz);
        // Spec 021 G4: nur als Antwort auf `bestand`; danach (fertig) bis zur nächsten Platzbestätigung nichts mehr.
        if (!a || !Array.isArray(ereignisse))
            return;
        let zeichen;
        try {
            zeichen = JSON.stringify(ereignisse).length;
        }
        catch {
            return this.abgleichEnde(platz);
        }
        if (a.anzahl + ereignisse.length > MAX_ABGLEICH || a.zeichen + zeichen > MAX_ABGLEICH_ZEICHEN)
            return this.abgleichEnde(platz);
        a.anzahl += ereignisse.length;
        a.zeichen += zeichen;
        const bekannt = new Set(this.ereignisse.map((e) => e.id));
        const neu = [];
        for (const e of ereignisse) {
            if (pruefeForm(e).length > 0 || !wirdAusgewertet(e))
                continue;
            const x = e;
            if (x.runde !== this.o.rundeId || bekannt.has(x.id) || (this.z.sitzungId !== null && x.sitzung === this.z.sitzungId))
                continue;
            // Nur Spieler anlegen und ganze Abende, die der Gastgeber noch nicht kennt – keine Umbenennung, Zusammenführung,
            // Korrektur oder Verwerfen bekannter Abende und Spiele.
            // Spieler anlegen nur mit neuer, sauberer ID: Eine bekannte ID würde den Namen überschreiben (wie eine Umbenennung).
            const neuerSpieler = x.typ === "spielerAngelegt" && SPIELER_ID.test(String(x.daten.spielerId))
                && !hatSpieler(this.runde()?.spieler, String(x.daten.spielerId))
                && !neu.some((y) => y.typ === "spielerAngelegt" && y.daten.spielerId === x.daten.spielerId);
            const erlaubt = neuerSpieler || (SITZUNGS_TYPEN.has(x.typ) && !!x.sitzung && !a.bekannteSitzungen.has(x.sitzung));
            if (!erlaubt)
                continue;
            bekannt.add(x.id);
            neu.push(x);
        }
        if (neu.length > 0) {
            this.ereignisse.push(...neu);
            this.projektion = null;
            // Vor dem Warten zählen: Pakete laufen gleichzeitig, und ein späteres kann den Abgleich schon schließen.
            a.uebernommen += neu.length;
            try {
                await this.o.speichere(neu);
            }
            catch {
                const ids = new Set(neu.map((e) => e.id));
                this.ereignisse = this.ereignisse.filter((e) => !ids.has(e.id));
                this.projektion = null;
                a.uebernommen -= neu.length;
                return this.abgleichEnde(platz);
            }
            this.geaendert();
        }
        if (fertig)
            this.abgleichEnde(platz);
    }
    /** Abgleich zu; wenn etwas übernommen wurde, sieht der Gastgeber es (Spec 021 G4). */
    abgleichEnde(platz) {
        const a = this.abgleich.get(platz);
        this.abgleich.delete(platz);
        if (!a || a.uebernommen === 0)
            return;
        const wer = this.tischInfo(null).plaetze[platz - 1]?.name ?? "einem Mitspieler";
        this.sende(this.z.eigenerPlatz, { t: "hinweis", text: `${a.uebernommen} ${a.uebernommen === 1 ? "Eintrag" : "Einträge"} von ${wer} übernommen` });
    }
    // ---------- Spec 021 G: Token, Schlüssel, Vorraum ----------
    /** Neues Rückkehr-Token für einen Platz; der Hash steht in der Tisch-Info (für einen Nachfolger nach einer Übernahme). */
    async neuesTokenFuer(sitz) {
        const token = neuesToken();
        sitz.token = token;
        sitz.tokenHash = await tokenHash(token);
    }
    /** Zu welchem Platz passt dieses Token? Mit dem Token selbst oder (nach einer Übernahme) über seinen Hash. */
    async platzMitToken(token) {
        const direkt = this.z.plaetze.find((s) => s.token === token);
        if (direkt)
            return direkt;
        const h = await tokenHash(token);
        return this.z.plaetze.find((s) => !s.token && !!s.tokenHash && s.tokenHash === h);
    }
    merkeSchluessel(kanal, schluessel) {
        this.kanalSchluessel.set(kanal, schluessel);
        const platz = [...this.kanaele].find(([, k]) => k === kanal)?.[0];
        if (platz !== undefined && this.bestaetigt.has(platz)) {
            this.uebernimmSchluessel(platz);
            void this.merke();
            this.anAlleTisch();
        }
    }
    /** Der Schlüssel des Kanals, der jetzt auf dem Platz sitzt, gehört ab jetzt zum Platz. */
    uebernimmSchluessel(platz) {
        const k = this.kanaele.get(platz);
        const sitz = this.z.plaetze[platz - 1];
        if (platz === this.z.eigenerPlatz || sitz.ki)
            return;
        sitz.schluessel = (k && this.kanalSchluessel.get(k)) ?? null;
    }
    /** Spec 025: Nach der Wartezeit übernimmt das neue Gerät den Platz; das alte verliert ihn (neues Token). */
    async wechselVollziehen() {
        const w = this.wechsel;
        if (!w)
            return;
        // Sitzt der Inhaber inzwischen wieder (oder wartet er aufs Stichende, während die KI spielt), verfällt die Anfrage.
        if (this.bestaetigt.has(w.platz) && !this.kis.has(w.platz) || this.wartend.has(w.platz)) {
            return this.inhaberZurueck(w.platz);
        }
        this.wechsel = null;
        this.vorraum.delete(w.kanal);
        const ziel = this.z.plaetze[w.platz - 1];
        await this.neuesTokenFuer(ziel);
        if (this.z.sitzungId)
            await this.erzeuge("geraetGewechselt", { platz: w.platz, spielerId: ziel.spielerId }, this.z.sitzungId);
        if (ziel.ki === "fuer")
            return this.zurueckZurKi(w.platz, w.kanal);
        this.kanaele.get(w.platz)?.schliessen();
        this.kanaele.set(w.platz, w.kanal);
        await this.platzZurueck(w.platz, false);
    }
    /** Spec 025: Anfrage beenden (abgelehnt, oder der Inhaber ist zurück); das neue Gerät erfährt warum. */
    wechselBeenden(grund) {
        const w = this.wechsel;
        if (!w)
            return;
        this.wechsel = null;
        w.kanal.senden({ t: "abgelehnt", grund });
        // Das Gerät hat keinen Platz: Es wartet im Vorraum (bekommt die Tisch-Info, kann es noch einmal versuchen, Frist gilt).
        // Ohne Obergrenze: Es läuft immer nur ein Wechsel, der Vorraum hat so höchstens ein Gerät mehr als die 4 aus gastAusRaum.
        if (w.kanal.offen) {
            this.vorraum.add(w.kanal);
            w.kanal.senden({ t: "tisch", tisch: this.tischInfo(null) });
        }
    }
    /** Spec 025: Kommt der Inhaber mit Token zurück, hat er Vorrang vor einem laufenden Gerätewechsel. */
    inhaberZurueck(platz) {
        if (this.wechsel?.platz !== platz)
            return;
        const name = this.tischInfo(null).plaetze[platz - 1]?.name ?? "Der Spieler";
        this.wechselBeenden(`${name} spielt mit dem bisherigen Gerät weiter. Du kannst diese Seite schließen.`);
    }
    /** Spec 021 G5: Läuft schon ein Gerätewechsel, bleibt die ältere Anfrage; die neue wird abgelehnt. */
    wechselBelegt(kanal) {
        if (!this.wechsel || this.wechsel.kanal === kanal || !this.wechsel.kanal.offen)
            return false;
        kanal.senden({ t: "abgelehnt", grund: "Gerade wartet schon jemand auf Bestätigung. Versuch es gleich noch einmal." });
        return true;
    }
    /** Spec 021 G5: Gast im Vorraum (Tisch voll). Mit Token an den eigenen Platz, mit Namenswahl nur über Bestätigung. */
    async imVorraum(kanal, roh) {
        const n = pruefeAnGastgeber(roh);
        if (!n) {
            kanal.senden({ t: "abgelehnt", grund: UNVERSTANDEN });
            return;
        }
        if (n.t === "schluessel") {
            this.kanalSchluessel.set(kanal, n.s);
            return;
        }
        if (n.t === "hallo" && n.token) {
            const sitz = await this.platzMitToken(n.token);
            if (!sitz || !this.vorraum.has(kanal))
                return;
            this.vorraum.delete(kanal);
            if (sitz.ki === "fuer") {
                this.inhaberZurueck(sitz.platz);
                return this.zurueckZurKi(sitz.platz, kanal);
            }
            this.kanaele.get(sitz.platz)?.schliessen();
            this.kanaele.set(sitz.platz, kanal);
            await this.neuesTokenFuer(sitz);
            this.inhaberZurueck(sitz.platz);
            return this.platzZurueck(sitz.platz);
        }
        if (n.t === "platz" && n.spielerId) {
            const seiner = this.z.plaetze.find((s) => s.spielerId === n.spielerId);
            if (seiner && seiner.platz !== this.z.eigenerPlatz && !this.bestaetigt.has(seiner.platz)) {
                if (this.wechselBelegt(kanal))
                    return;
                this.wechsel = { platz: seiner.platz, kanal };
                kanal.senden({ t: "hinweis", text: "Ein anderer Spieler bestätigt gleich, dass du es bist." });
                return this.anAlleTisch();
            }
        }
        if (n.t === "platz")
            kanal.senden({ t: "abgelehnt", grund: "Der Tisch ist voll. Frag den Gastgeber, ob ein Platz frei wird." });
    }
    // ---------- Ereignisse ----------
    runde() {
        this.projektion ??= projiziere(this.ereignisse);
        return this.projektion[this.o.rundeId];
    }
    sitzung() {
        return this.z.sitzungId ? this.runde()?.sitzungen[this.z.sitzungId] : undefined;
    }
    async erzeuge(typ, daten, sitzungId) {
        const runde = this.runde();
        const sitzung = sitzungId ? runde?.sitzungen[sitzungId] : undefined;
        const r = erzeugeEreignis(typ, daten, {
            rundeId: this.o.rundeId, geraet: this.o.geraet, runde, sitzung,
            ...(sitzungId ? { sitzungId, hoechsteSeq: Math.max(this.hoechsteSeq, sitzung?.hoechsteSeq ?? 0) } : {}),
            zusammenfuehrungen: zusammenfuehrungenAus(this.ereignisse, this.o.rundeId),
            ...(this.o.jetzt ? { jetzt: this.o.jetzt() } : {}),
        });
        if (!r.ok)
            return false;
        this.ereignisse.push(r.wert);
        if (r.wert.seq)
            this.hoechsteSeq = r.wert.seq;
        if (!NUR_PROTOKOLL.has(typ))
            this.projektion = null;
        if (this.puffer) {
            this.puffer.push(r.wert);
            return true;
        }
        try {
            await this.o.speichere([r.wert]);
        }
        catch {
            // Nicht gespeichert: auch im Speicher des Gastgebers nicht (Spec 021 A).
            this.ereignisse.pop();
            this.projektion = null;
            return false;
        }
        return true;
    }
    /**
     * Spec 021 A: Mehrere Ereignisse ganz oder gar nicht. Scheitert eins (Form, Speicher), ist keins da: Ereignisliste,
     * Nummernfolge und Projektion sind wie vorher, der Aufrufer ändert seinen Zustand nicht.
     */
    async transaktion(f, danach) {
        if (this.puffer)
            return f();
        const laenge = this.ereignisse.length;
        const seq = this.hoechsteSeq;
        this.puffer = [];
        let ok = false;
        try {
            ok = await f();
        }
        catch {
            ok = false;
        }
        const neu = this.puffer;
        this.puffer = null;
        if (ok && neu.length > 0) {
            try {
                await this.o.speichere(neu, danach && !this.abgegeben ? structuredClone(danach()) : undefined);
            }
            catch {
                ok = false;
            }
        }
        if (!ok) {
            this.ereignisse.length = laenge;
            this.hoechsteSeq = seq;
            this.projektion = null;
        }
        return ok;
    }
    /** `spielDanach`: der Spielzustand nach diesen Ereignissen (ein Zug); er wird mit ihnen zusammen gemerkt (Spec 022 C). */
    speichereEngine(liste, spielDanach) {
        return this.transaktion(async () => {
            for (const e of liste)
                if (!await this.erzeuge(e.typ, e.daten, this.z.sitzungId))
                    return false;
            return true;
        }, spielDanach ? () => ({ ...this.z, spiel: spielDanach }) : undefined);
    }
    // ---------- Senden ----------
    sende(platz, n) {
        this.kanaele.get(platz)?.senden(n);
    }
    anAlle(n) {
        for (const p of PLAETZE)
            if (this.bestaetigt.has(p))
                this.sende(p, n);
    }
    anAlleTisch() {
        this.eintragenGemeldet = this.eintragenMoeglich();
        this.standGemeldet = JSON.stringify(this.stand());
        for (const p of PLAETZE)
            this.sende(p, { t: "tisch", tisch: this.tischInfo(p) });
        // Wer auf Bestätigung wartet oder im Vorraum ist, sieht den Tisch ebenfalls (ohne Platz und ohne Karten) – sonst sähe
        // ein Gast im Vorraum nie, dass ein Platz verwaist ist (Spec 025, E2E).
        this.wechsel?.kanal.senden({ t: "tisch", tisch: this.tischInfo(null) });
        for (const k of this.vorraum)
            if (k !== this.wechsel?.kanal)
                k.senden({ t: "tisch", tisch: this.tischInfo(null) });
        this.geaendert();
    }
    /** Nachrichten an einen Mitspieler entstehen ausschließlich aus sichtFuer(seinPlatz) (netz-sicherheit, Regel 1). */
    sendeSicht(platz) {
        const s = this.z.spiel;
        if (!s || !this.bestaetigt.has(platz) || this.z.plaetze[platz - 1].spielerId === null)
            return;
        const seq = (this.seq.get(platz) ?? 0) + 1;
        this.seq.set(platz, seq);
        this.sende(platz, { t: "sicht", seq, sicht: sichtFuer(s, platz) });
    }
    async merke() {
        if (this.abgegeben)
            return;
        await this.o.merke(structuredClone(this.z));
    }
    geaendert() {
        this.beiAenderung?.();
    }
    jetzt() {
        return (this.o.jetzt?.() ?? new Date()).getTime();
    }
    heute() {
        const d = this.o.jetzt?.() ?? new Date();
        const z = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
    }
}
/** Spec 012: Zustand für eine ungeplante Übernahme, nachgebaut aus der letzten Tisch-Info dieses Geräts. */
export function zustandAusTischInfo(tischInfo, ich, eigenesToken) {
    return {
        tischId: tischInfo.tischId, eigenerPlatz: ich, sitzungId: tischInfo.sitzungId, spiel: null,
        // Die Tokens der anderen kennt dieses Gerät nicht: Sie kommen zurück, indem sie sich auswählen.
        plaetze: tischInfo.plaetze.map((p) => ({
            platz: p.platz, spielerId: p.spielerId, token: p.platz === ich ? eigenesToken : null, ki: p.ki,
            // Spec 021 G2/G3: Schlüssel und Token-Hashes der anderen, damit sie mit ihrem Token zurückkommen.
            tokenHash: p.tokenHash ?? null, schluessel: p.platz === ich ? null : p.schluessel ?? null,
            // Spec 038: Wer den Regeln schon zugestimmt hat, bleibt einverstanden (gleiches Profil).
            regelnOk: p.regelnOk ? profilKennung(tischInfo.profil) : null,
        })),
        nummer: tischInfo.nummer ?? 1,
        // Derselbe Raum: Die anderen finden den neuen Gastgeber ohne neuen Scan (Spec 030).
        ...(tischInfo.raum ? { raum: tischInfo.raum } : {}),
    };
}
//# sourceMappingURL=gastgeber.js.map
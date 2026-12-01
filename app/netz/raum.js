// Raum (Spec 030): Geräte finden sich über eine Vermittlung (im Betrieb Trystero mit Nostr, im Test ein Speicher) und
// sprechen danach direkt über Kanäle. Stern bleibt: Mitspieler reden nur mit dem Gastgeber (netz-sicherheit, Grundsatz).
// Kein DOM.
import { speicherKanalPaar } from "./kanal.js";
import { fingerabdruck, neueNonce, pruefeSignatur, rollenDaten } from "./schluessel.js";
/** Spec 021 G1: Wer über Link oder QR-Code kommt, glaubt nur dem Gastgeber mit diesem Fingerabdruck. */
export function vertrauenFingerabdruck(fp) {
    return { tischId: null, nimmt: async (g) => (await fingerabdruck(g.schluessel)) === fp };
}
/**
 * Spec 021 G1/G2: Wem ein zurückkehrender Mitspieler glaubt – dem bekannten Gastgeber (gleiche oder höhere Nummer) oder,
 * nach einer Übernahme, einem Mitspieler dieses Tischs (Schlüssel eines Platzes) mit höherer Nummer. Eine „Nummer 99“
 * mit fremdem Schlüssel gehört zu keinem Platz und wird verworfen.
 */
export const NACHFOLGER_WARTEN_MS = 5000;
export function vertrauenRueckkehr(ti, wartenMs = NACHFOLGER_WARTEN_MS) {
    const nummer = ti.nummer ?? 1;
    return {
        tischId: ti.tischId,
        nimmt: async (g) => {
            if (ti.gastgeberSchluessel && g.schluessel === ti.gastgeberSchluessel && g.nummer >= nummer)
                return true;
            if (!(g.nummer > nummer && ti.plaetze.some((p) => !p.ki && !!p.schluessel && p.schluessel === g.schluessel)))
                return false;
            // Spec 021 (Zugangsschutz): Der bekannte Gastgeber hat Vorrang. Einem Nachfolger glaubt man erst, wenn der bekannte
            // in dieser Zeit nicht antwortet (dann ist die Suche schon fertig und diese Annahme verfällt).
            await new Promise((r) => setTimeout(r, wartenMs));
            return true;
        },
    };
}
/**
 * Spec 021 G (QR-Weg): Der Gast glaubt der ersten Tisch-Info nur, wenn der Schlüssel zum Fingerabdruck aus dem QR-Code
 * passt UND der Gastgeber eine Frage auf genau dieser Verbindung signiert beantwortet (gebunden an die DTLS-Kennung).
 * Der öffentliche Schlüssel allein ist öffentlich und beweist nichts.
 */
export function qrGastgeberPruefung(fp) {
    return async (ti, kanal) => !!ti.gastgeberSchluessel && !!kanal.eigeneId && (await fingerabdruck(ti.gastgeberSchluessel)) === fp
        && frageGastgeber(kanal, { tischId: ti.tischId, nummer: ti.nummer ?? 1, schluessel: ti.gastgeberSchluessel }, kanal.eigeneId);
}
/** So lange wartet ein Gast auf die signierte Antwort. */
export const BEWEIS_MS = 5000;
const NONCE = /^[A-Za-z0-9_-]{16,64}$/;
const SCHLUESSEL = /^[A-Za-z0-9_-]{100,200}$/;
const SIG = /^[A-Za-z0-9_-]{40,200}$/;
const istGastgeberRolle = (n) => {
    const x = n;
    return !!x && x["t"] === "rolle" && x["rolle"] === "gastgeber" && typeof x["tischId"] === "string" && x["tischId"].length <= 64
        && Number.isInteger(x["nummer"]) && x["nummer"] >= 1 && x["nummer"] < 1_000_000
        && typeof x["schluessel"] === "string" && SCHLUESSEL.test(x["schluessel"]);
};
const istFrage = (n) => n?.["t"] === "frage" && typeof n["nonce"] === "string" && NONCE.test(n.nonce);
const istBeweis = (n) => n?.["t"] === "beweis" && typeof n["sig"] === "string" && SIG.test(n.sig);
/** Offene Fragen je Kanal: Die Antwort (`beweis`) kommt über denselben Hörer wie alles andere. */
const offeneFragen = new WeakMap();
export function beweisWeiter(kanal, n) {
    if (n?.["t"] !== "beweis")
        return false;
    offeneFragen.get(kanal)?.(n);
    return true;
}
/** Fragt einen Gastgeber mit frischer Zufallszahl und prüft seine Signatur (Spec 021 G1: kein Weiterreichen). */
export async function frageGastgeber(kanal, g, eigeneId, ms = BEWEIS_MS) {
    const nonce = neueNonce();
    const antwort = await new Promise((fertig) => {
        const uhr = setTimeout(() => fertig(null), ms);
        offeneFragen.set(kanal, (b) => { clearTimeout(uhr); fertig(b); });
        kanal.senden({ t: "frage", nonce });
    });
    offeneFragen.delete(kanal);
    if (!istBeweis(antwort))
        return false;
    return pruefeSignatur(g.schluessel, rollenDaten(g.tischId, g.nummer, g.schluessel, nonce, eigeneId ?? ""), antwort.sig);
}
/** Gibt Nachrichten erst nach dem Handschlag an die App weiter (gepuffert, bis sie zuhört). */
function weitergabe(k) {
    const puffer = [];
    const hoerer = [];
    return {
        liefere: (n) => { if (hoerer.length === 0)
            puffer.push(n);
        else
            for (const f of [...hoerer])
                f(n); },
        kanal: {
            senden: (n) => k.senden(n),
            beiNachricht: (f) => { hoerer.push(f); if (hoerer.length === 1)
                for (const n of puffer.splice(0))
                    for (const g of [...hoerer])
                        g(n); },
            beiStatus: (f) => k.beiStatus(f),
            schliessen: () => k.schliessen(),
            get offen() { return k.offen; },
            get gegenueberId() { return k.gegenueberId; },
            get eigeneId() { return k.eigeneId; },
        },
    };
}
function zufall128() {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function neuerRaum() {
    return { id: zufall128(), passwort: zufall128() };
}
const ZEICHEN = /^[A-Za-z0-9_-]{16,64}$/;
export function istRaum(r) {
    const x = r;
    return !!x && typeof x.id === "string" && typeof x.passwort === "string" && ZEICHEN.test(x.id) && ZEICHEN.test(x.passwort);
}
/** Link-Teil hinter `#`: `/raum/<id>/<passwort>/<fingerabdruck>` (Spec 021 G1: Fingerabdruck des Gastgeber-Schlüssels). */
export function raumPfad(r, fingerabdruck) {
    return `/raum/${r.id}/${r.passwort}/${fingerabdruck}`;
}
/** Hält eingehende Nachrichten zurück, bis jemand zuhört: Ein Gegenüber kann senden, bevor die App den Kanal kennt. */
export function gepuffert(k) {
    const puffer = [];
    const hoerer = [];
    k.beiNachricht((n) => { if (hoerer.length === 0)
        puffer.push(n);
    else
        for (const f of [...hoerer])
            f(n); });
    return {
        senden: (n) => k.senden(n),
        beiNachricht: (f) => { hoerer.push(f); if (hoerer.length === 1)
            for (const n of puffer.splice(0))
                for (const g of [...hoerer])
                    g(n); },
        beiStatus: (f) => k.beiStatus(f),
        schliessen: () => k.schliessen(),
        get offen() { return k.offen; },
        get gegenueberId() { return k.gegenueberId; },
        get eigeneId() { return k.eigeneId; },
    };
}
const istRolle = (n) => n?.t === "rolle";
/**
 * Gastgeber im Raum: meldet sich bei jedem Gegenüber als Gastgeber dieses Tischs und beantwortet Fragen mit seiner
 * Signatur (höchstens drei je Kanal). Wer sich als Mitspieler meldet, geht an `neuerGast` (einmal je Kanal). Ein anderer
 * Gastgeber desselben Tischs geht an `andererGastgeber` (Spec 021 C: wer übernommen hat, ist zu prüfen).
 */
/** Spec 021 G: Antwort eines Gastgebers auf eine Frage, gebunden an die Kennung des Fragenden auf dieser Verbindung. */
export async function beantworteFrage(kanal, n, ausweis) {
    if (!istFrage(n))
        return false;
    const sig = await ausweis.signiere(rollenDaten(ausweis.tischId, ausweis.nummer(), ausweis.schluessel, n.nonce, kanal.gegenueberId ?? ""));
    kanal.senden({ t: "beweis", sig });
    return true;
}
export function gastgeberImRaum(raum, ausweis, neuerGast, andererGastgeber) {
    raum.beiGegenueber((kanal) => {
        let zugewiesen = false;
        let fragen = 0;
        let gemeldet = false;
        kanal.beiNachricht((n) => {
            if (beweisWeiter(kanal, n))
                return;
            if (istFrage(n)) {
                if (++fragen > 3)
                    return;
                const nummer = ausweis.nummer();
                void ausweis.signiere(rollenDaten(ausweis.tischId, nummer, ausweis.schluessel, n.nonce, kanal.gegenueberId ?? ""))
                    .then((sig) => kanal.senden({ t: "beweis", sig }));
                return;
            }
            if (istGastgeberRolle(n)) {
                if (!gemeldet && n.tischId === ausweis.tischId && n.schluessel !== ausweis.schluessel && andererGastgeber) {
                    gemeldet = true;
                    andererGastgeber(kanal, { tischId: n.tischId, nummer: n.nummer, schluessel: n.schluessel });
                }
                return;
            }
            if (zugewiesen || !istRolle(n) || n.rolle !== "mitspieler")
                return;
            zugewiesen = true;
            neuerGast(kanal);
        });
        kanal.senden({ t: "rolle", rolle: "gastgeber", tischId: ausweis.tischId, nummer: ausweis.nummer(), schluessel: ausweis.schluessel });
    });
}
/**
 * Mitspieler im Raum: wartet auf einen Gastgeber, dem `vertrauen` glaubt (Spec 021 G1/G2: passender Fingerabdruck aus dem
 * Link, oder bei der Rückkehr der bekannte Gastgeber bzw. ein Mitspieler des Tischs mit höherer Nummer), fragt ihn mit
 * frischer Zufallszahl und prüft die Signatur. Erst dann hängt `verbunden` den Mitspieler an den Kanal und dieses Gerät
 * meldet sich – vorher geht kein Token hinaus. Andere Mitspieler im Raum bleiben stumm. Ergebnis: false, wenn nach `ms`
 * kein passender Gastgeber da war.
 */
export function mitspielerImRaum(raum, vertrauen, ms, verbunden) {
    return new Promise((fertig) => {
        let gefunden = false;
        // Nach Ablauf der Frist zählt auch eine noch laufende Prüfung nicht mehr (die Suche hat schon „niemand“ gemeldet).
        let vorbei = false;
        const uhr = setTimeout(() => { if (!gefunden) {
            vorbei = true;
            fertig(false);
        } }, ms);
        raum.beiGegenueber((kanal) => {
            const w = weitergabe(kanal);
            let bereit = false;
            let geprueft = false;
            kanal.beiNachricht((n) => {
                if (bereit) {
                    w.liefere(n);
                    return;
                }
                if (beweisWeiter(kanal, n))
                    return;
                if (gefunden || geprueft || !istGastgeberRolle(n))
                    return;
                if (vertrauen.tischId !== null && n.tischId !== vertrauen.tischId)
                    return;
                geprueft = true;
                const g = { tischId: n.tischId, nummer: n.nummer, schluessel: n.schluessel };
                void (async () => {
                    // Ohne eigene Kennung dieser Verbindung (DTLS) gibt es keine Bindung – dann wird nicht geglaubt.
                    const eigene = kanal.eigeneId ?? raum.eigeneId;
                    if (!eigene || !await vertrauen.nimmt(g) || vorbei || gefunden || !await frageGastgeber(kanal, g, eigene) || gefunden || vorbei)
                        return;
                    gefunden = true;
                    bereit = true;
                    clearTimeout(uhr);
                    verbunden(w.kanal, g);
                    kanal.senden({ t: "rolle", rolle: "mitspieler" });
                    fertig(true);
                })();
            });
        });
    });
}
/**
 * Spec 021 D: Kommt die Seite des Gastgebers zurück in den Vordergrund und ist kein Vermittler mehr verbunden (das Handy
 * hat geschlafen), verlässt er den Raum und betritt ihn neu. Ohne Angabe zur Erreichbarkeit: nicht nötig.
 */
export function neuBetretenNoetig(raum) {
    return !!raum?.erreichbar && !raum.erreichbar();
}
/**
 * Spec 021 D: Was der Gastgeber tut, wenn seine Seite zurück in den Vordergrund kommt: Bildschirm wieder an, und ohne
 * verbundenen Vermittler den Raum verlassen und neu betreten. Als reine Funktion, damit sie ohne Browser prüfbar ist.
 */
export function beimZurueckkommen(lage, tun) {
    if (!lage.sichtbar || !lage.gastgeber)
        return;
    tun.wachBleiben();
    if (lage.raumBereit && neuBetretenNoetig(lage.raum))
        tun.neuBetreten();
}
/**
 * Spec 019: Gast sucht den Gastgeber (wie `mitspielerImRaum`) und sagt bei Misserfolg, woran es lag: Direktverbindung
 * gescheitert (Vorrang, dann stimmte der Schlüssel), kein Vermittler verbunden, oder niemand im Raum. Bei Misserfolg
 * verlässt der Gast den Raum: Ein Gastgeber, der danach kommt, findet ihn nicht mehr; „Noch einmal versuchen“ betritt neu.
 */
export async function gastSuchtTisch(raum, vertrauen, ms, verbunden) {
    const start = Date.now();
    let direkt = false;
    raum.beiDirektFehler?.(() => { direkt = true; });
    const ok = await mitspielerImRaum(raum, vertrauen, ms, verbunden);
    const vermittler = raum.vermittlerStand?.() ?? null;
    const ergebnis = ok ? "gefunden" : direkt ? "direkt" : raum.erreichbar && !raum.erreichbar() ? "keinVermittler" : "niemand";
    if (!ok)
        raum.verlasse();
    return { ergebnis, vermittler, gefunden: ok || direkt, direkt, dauer: Date.now() - start };
}
/** Vermittlung im Speicher (Tests): Wer denselben Raum mit demselben Passwort betritt, bekommt Kanäle zu allen anderen. */
export class SpeicherVermittlung {
    raeume = new Map();
    /** Für Tests: Vermittlung abschalten (kein Internet). */
    erreichbar = true;
    /** Für Tests (Spec 019): Man findet sich, aber die direkte Verbindung scheitert (wie ohne TURN zwischen zwei NATs). */
    direktGeht = true;
    async betrete(raum) {
        if (!this.erreichbar)
            throw new Error("Keine Vermittlung erreichbar.");
        const schluessel = `${raum.id}/${raum.passwort}`;
        const mitglieder = this.raeume.get(schluessel) ?? new Set();
        this.raeume.set(schluessel, mitglieder);
        const hoerer = [];
        const wartend = [];
        const fehlerHoerer = [];
        let fehlerOffen = 0;
        const ich = {
            id: Math.random().toString(36).slice(2),
            kanaele: new Set(),
            melde: (k) => { ich.kanaele.add(k); if (hoerer.length)
                hoerer.forEach((f) => f(k));
            else
                wartend.push(k); },
            direktFehler: () => { if (fehlerHoerer.length)
                fehlerHoerer.forEach((f) => f());
            else
                fehlerOffen++; },
        };
        // Mit allen, die schon im Raum sind, je ein Kanalpaar (wie Trystero: jeder mit jedem).
        for (const andere of mitglieder) {
            if (!this.direktGeht) {
                queueMicrotask(() => { andere.direktFehler(); ich.direktFehler(); });
                continue;
            }
            const [a, b] = speicherKanalPaar();
            a.gegenueberId = ich.id;
            b.gegenueberId = andere.id;
            queueMicrotask(() => { andere.melde(gepuffert(a)); ich.melde(gepuffert(b)); });
        }
        mitglieder.add(ich);
        return {
            eigeneId: ich.id,
            erreichbar: () => this.erreichbar,
            vermittlerStand: () => ({ verbunden: this.erreichbar ? 1 : 0, gesamt: 1 }),
            beiDirektFehler: (f) => { fehlerHoerer.push(f); for (; fehlerOffen > 0; fehlerOffen--)
                f(); },
            beiGegenueber: (f) => { hoerer.push(f); for (const k of wartend.splice(0))
                f(k); },
            verlasse: () => { mitglieder.delete(ich); for (const k of ich.kanaele)
                k.schliessen(); },
        };
    }
}
//# sourceMappingURL=raum.js.map
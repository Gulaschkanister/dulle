// Vermittlung über Trystero mit Nostr (Spec 030). Trystero wird erst bei Bedarf aus dist/lib geladen (gebündelt von
// werkzeuge/bauen.mjs, kein CDN). Jedes Gegenüber im Raum wird ein Kanal; große Nachrichten zerlegt Trystero selbst.
import { dtlsFingerabdruck } from "./kanal.js";
import { gepuffert } from "./raum.js";
import { RELAYS } from "./relays.js";
/** Kennung der App bei Trystero: Räume anderer Apps mit derselben Raum-ID treffen sich nie mit unseren. */
const APP_ID = "dulle-doppelkopf-v1";
/** Spec 021 B: größte Nachricht im Raum (Text). Größere werden verworfen. */
export const MAX_RAUM_NACHRICHT = 256 * 1024;
/** Spec 021 G6: Empfangsbudget je Raum für Trystero; zusammen mit der Prüfung je Nachricht. */
export const MAX_EMPFANG = 2 * 1024 * 1024;
let modul = null;
function lade() {
    modul ??= import(/* Pfad zur Laufzeit, relativ zur Seite */ new URL("lib/trystero.js", document.baseURI).href);
    return modul;
}
class TrysteroKanal {
    sende;
    trenne;
    verbindung;
    empfaenger = [];
    statusHoerer = [];
    offen = true;
    constructor(sende, trenne, verbindung) {
        this.sende = sende;
        this.trenne = trenne;
        this.verbindung = verbindung;
    }
    /**
     * Spec 021 G (Zugangsschutz): Kennungen aus den DTLS-Fingerabdrücken der echten Verbindung, nicht aus der selbst
     * gemeldeten Peer-ID – die kann ein Linkbesitzer vortäuschen.
     */
    get gegenueberId() { return dtlsFingerabdruck(this.verbindung()?.currentRemoteDescription); }
    get eigeneId() { return dtlsFingerabdruck(this.verbindung()?.currentLocalDescription); }
    senden(nachricht) { if (this.offen)
        this.sende(nachricht); }
    beiNachricht(f) { this.empfaenger.push(f); }
    beiStatus(f) { this.statusHoerer.push(f); }
    liefere(n) { for (const f of [...this.empfaenger])
        f(n); }
    schliessen() {
        if (!this.offen)
            return;
        this.offen = false;
        this.trenne();
        for (const f of [...this.statusHoerer])
            f("zu");
    }
}
export function trysteroVermittlung(o = {}) {
    return {
        async betrete(raum) {
            const t = await (o.modul ?? lade)();
            const urls = o.relays ?? [...RELAYS];
            const fehlerHoerer = [];
            let fehlerOffen = 0;
            const room = t.joinRoom({
                appId: APP_ID, password: raum.passwort, maxReceiveBytes: MAX_EMPFANG,
                relayConfig: { urls, redundancy: urls.length },
                ...(o.turn && o.turn.length > 0 ? { turnConfig: o.turn } : {}),
            }, raum.id, {
                // Spec 019: Nur „Austausch geklappt, direkte Verbindung nicht“ zählt (dann stimmte auch das Passwort). Der Text von
                // Trystero enthält die Peer-ID und wird weder angezeigt noch gespeichert (Spec 019 E).
                onJoinError: ({ error }) => {
                    if (!error.startsWith("could not connect to peer"))
                        return;
                    if (fehlerHoerer.length)
                        fehlerHoerer.forEach((f) => f());
                    else
                        fehlerOffen++;
                },
            });
            // Nachrichten als JSON-Text; große Texte zerlegt Trystero selbst.
            const aktion = room.makeAction("d");
            const kanaele = new Map();
            const hoerer = [];
            const wartend = [];
            room.onPeerJoin = (peer) => {
                const k = new TrysteroKanal((n) => void aktion.send(JSON.stringify(n), { target: peer }), () => kanaele.delete(peer), () => room.getPeers()[peer]);
                kanaele.set(peer, k);
                const g = gepuffert(k);
                if (hoerer.length)
                    hoerer.forEach((f) => f(g));
                else
                    wartend.push(g);
            };
            room.onPeerLeave = (peer) => kanaele.get(peer)?.schliessen();
            // Spec 021 G6: Zu große Nachrichten gar nicht erst annehmen (Trystero fragt vor dem Zusammensetzen).
            aktion.onReceive = ({ byteLength }) => byteLength <= MAX_RAUM_NACHRICHT * 4;
            aktion.onMessage = (text, { peerId }) => {
                if (typeof text !== "string" || text.length > MAX_RAUM_NACHRICHT)
                    return;
                let n;
                try {
                    n = JSON.parse(text);
                }
                catch {
                    return;
                }
                kanaele.get(peerId)?.liefere(n);
            };
            return {
                // Keine eigeneId für den Raum: Die Trystero-Kennung meldet jeder selbst. Gebunden wird an die DTLS-Fingerabdrücke
                // des jeweiligen Kanals (TrysteroKanal.eigeneId).
                beiDirektFehler: (f) => { fehlerHoerer.push(f); for (; fehlerOffen > 0; fehlerOffen--)
                    f(); },
                beiGegenueber: (f) => { hoerer.push(f); for (const k of wartend.splice(0))
                    f(k); },
                verlasse: () => { for (const k of [...kanaele.values()])
                    k.schliessen(); void room.leave(); },
                // Spec 017 (Live-Test): joinRoom kehrt auch ohne erreichbaren Relay zurück; offen heißt erst, wenn einer verbunden ist.
                vermittlerStand: () => {
                    try {
                        const sockets = Object.values(t.getRelaySockets());
                        return { verbunden: sockets.filter((w) => w?.readyState === 1).length, gesamt: urls.length };
                    }
                    catch {
                        return { verbunden: 0, gesamt: urls.length };
                    }
                },
                erreichbar: () => {
                    try {
                        return typeof t.getRelaySockets !== "function" || Object.values(t.getRelaySockets()).some((w) => w?.readyState === 1);
                    }
                    catch {
                        return true;
                    }
                },
            };
        },
    };
}
//# sourceMappingURL=trystero.js.map
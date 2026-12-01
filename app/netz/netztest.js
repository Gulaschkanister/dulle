// Spec 019 H: Wie offen ist das eigene Netz? Das Gerät fragt zwei STUN-Server, wie es von außen aussieht, und zählt nur die
// Art der gefundenen Wege. Bekommt es für dieselbe äußere Adresse verschiedene Ports, vergibt der Router je Ziel einen
// neuen Port („streng“, symmetrisches NAT): Direktverbindungen in ein anderes Netz klappen dann meist nur mit TURN.
// Adressen und Ports verlassen diese Datei nie; das Ergebnis ist nur eine Einordnung.
/** STUN-Server für den Test (dieselben wie bei Trystero, siehe Spec 019). */
export const TEST_STUN = ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"];
/**
 * Einordnung aus den Kandidaten-Zeilen (`candidate:… typ host|srflx|relay …`).
 * - streng: dieselbe äußere Adresse mit mehr als einem Port (UDP)
 * - offen: äußere Adresse(n) mit je einem Port
 * - gesperrt: nur eigene Wege im Netz, keine Antwort der STUN-Server
 * - unbekannt: gar keine Kandidaten
 */
export function bewerteKandidaten(zeilen) {
    const ports = new Map();
    let host = false;
    for (const zeile of zeilen) {
        const teile = zeile.trim().split(/\s+/);
        const typ = teile[teile.indexOf("typ") + 1];
        if (teile.indexOf("typ") < 0)
            continue;
        if (typ === "host") {
            host = true;
            continue;
        }
        if (typ !== "srflx" || (teile[2] ?? "").toLowerCase() !== "udp")
            continue;
        const adresse = teile[4] ?? "";
        const port = teile[5] ?? "";
        if (!ports.has(adresse))
            ports.set(adresse, new Set());
        ports.get(adresse).add(port);
    }
    if (ports.size === 0)
        return host ? "gesperrt" : "unbekannt";
    for (const p of ports.values())
        if (p.size > 1)
            return "streng";
    return "offen";
}
/** Führt den Test im Browser aus (höchstens `ms`). Ohne WebRTC: „unbekannt“. */
export async function netzTesten(ms = 4000) {
    if (typeof RTCPeerConnection === "undefined")
        return "unbekannt";
    let pc;
    try {
        pc = new RTCPeerConnection({ iceServers: TEST_STUN.map((urls) => ({ urls })) });
    }
    catch {
        return "unbekannt";
    }
    const zeilen = [];
    try {
        pc.createDataChannel("netztest");
        const fertig = new Promise((weiter) => {
            const uhr = setTimeout(weiter, ms);
            pc.onicecandidate = (e) => {
                if (e.candidate?.candidate)
                    zeilen.push(e.candidate.candidate);
                else if (!e.candidate) {
                    clearTimeout(uhr);
                    weiter();
                }
            };
        });
        await pc.setLocalDescription(await pc.createOffer());
        await fertig;
    }
    catch {
        return "unbekannt";
    }
    finally {
        pc.close();
    }
    return bewerteKandidaten(zeilen);
}
/** Text für die Oberfläche. */
export function netzText(art) {
    return {
        offen: "offen (direkte Verbindung meist möglich)",
        streng: "streng (in andere Netze meist nur mit TURN-Server)",
        gesperrt: "gesperrt (ohne TURN-Server keine Verbindung nach außen)",
        unbekannt: "unbekannt (Test nicht möglich)",
    }[art];
}
//# sourceMappingURL=netztest.js.map
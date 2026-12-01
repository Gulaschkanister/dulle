// Spec 019 C/E: Prüft, ob ein TURN-Server mit den eingetragenen Zugangsdaten eine Weiterleitung anbietet. Die Probe
// kontaktiert nur die eingetragenen Server (iceTransportPolicy "relay") und gibt nur ja/nein zurück, keine Adressen.
export async function pruefeTurn(server, ms = 8000) {
    let pc;
    try {
        pc = new RTCPeerConnection({ iceServers: [server], iceTransportPolicy: "relay" });
    }
    catch {
        return false; // z. B. ungültige Adresse
    }
    try {
        pc.createDataChannel("probe");
        const ergebnis = new Promise((fertig) => {
            const uhr = setTimeout(() => fertig(false), ms);
            pc.onicecandidate = (e) => {
                // Mit "relay" kommen nur Weiterleitungs-Kandidaten; null heißt: Suche fertig, keiner gefunden.
                if (e.candidate && e.candidate.candidate) {
                    clearTimeout(uhr);
                    fertig(true);
                }
                else if (!e.candidate) {
                    clearTimeout(uhr);
                    fertig(false);
                }
            };
        });
        await pc.setLocalDescription(await pc.createOffer());
        return await ergebnis;
    }
    catch {
        return false;
    }
    finally {
        pc.close();
    }
}
//# sourceMappingURL=turnPruefung.js.map
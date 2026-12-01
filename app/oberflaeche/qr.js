// QR-Codes zeigen und scannen (Spec 010). Die Bibliotheken liegen in dist/lib und werden erst geladen, wenn man sie
// braucht. Offline sind sie über den Service Worker da: qrcode-generator (MIT), jsQR (Apache 2.0).
import { h } from "./dom.js";
const geladen = new Map();
function ladeSkript(pfad) {
    let p = geladen.get(pfad);
    if (!p) {
        p = new Promise((ok, fehler) => {
            const s = document.createElement("script");
            s.src = pfad;
            s.onload = () => ok();
            s.onerror = () => fehler(new Error(`${pfad} fehlt`));
            document.head.append(s);
        });
        geladen.set(pfad, p);
    }
    return p;
}
/** QR-Code als SVG-Element. */
export async function qrCode(text, beschriftung) {
    await ladeSkript("lib/qrcode.js");
    const qr = window.qrcode(0, "L");
    qr.addData(text, "Byte");
    qr.make();
    const box = h("div", { class: "qr", role: "img", "aria-label": beschriftung });
    box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    return box;
}
/**
 * Kamera öffnen und QR-Codes melden. Liefert eine Stopp-Funktion. Gibt `gefunden` `false` zurück, war der Code nicht der
 * gesuchte: Dann läuft dieselbe Kamera weiter (kein Neustart, keine neue Frage nach der Erlaubnis), und derselbe Text wird
 * nicht noch einmal gemeldet (Spec 031). Sonst geht die Kamera aus.
 */
export async function scanne(ziel, gefunden, fehler) {
    const video = h("video", { playsinline: true, muted: true, autoplay: true, class: "scanner" });
    ziel.replaceChildren(video);
    let laeuft = true;
    let abgelehnt = null;
    let strom = null;
    const stopp = () => { laeuft = false; strom?.getTracks().forEach((t) => t.stop()); ziel.replaceChildren(); };
    try {
        strom = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    }
    catch {
        stopp();
        fehler("Die Kamera ist nicht verfügbar oder nicht erlaubt.");
        return stopp;
    }
    // Wurde inzwischen abgebrochen (z. B. während der Frage nach der Erlaubnis), Kamera gleich wieder aus.
    if (!laeuft || !ziel.isConnected) {
        stopp();
        return stopp;
    }
    video.srcObject = strom;
    await video.play().catch(() => undefined);
    const detektor = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ["qr_code"] }) : null;
    if (!detektor)
        await ladeSkript("lib/jsQR.js");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const runde = async () => {
        if (!laeuft)
            return;
        // Spec 031: Ist die Kamera-Ansicht nicht mehr auf der Seite (Blatt geschlossen, Seite gewechselt), Kamera aus.
        if (!video.isConnected) {
            stopp();
            return;
        }
        if (video.readyState >= 2) {
            let text = null;
            try {
                if (detektor)
                    text = (await detektor.detect(video))[0]?.rawValue ?? null;
                else {
                    canvas.width = video.videoWidth;
                    canvas.height = video.videoHeight;
                    ctx.drawImage(video, 0, 0);
                    text = window.jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" })?.data ?? null;
                }
            }
            catch { /* nächster Versuch */ }
            if (text && text !== abgelehnt) {
                if (gefunden(text) === false)
                    abgelehnt = text;
                else {
                    stopp();
                    return;
                }
            }
        }
        requestAnimationFrame(() => void runde());
    };
    void runde();
    return stopp;
}
//# sourceMappingURL=qr.js.map
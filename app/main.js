// Startpunkt der App: Speicher öffnen, Datenverlust vorbeugen, Service Worker anmelden, Oberfläche zeichnen.
import { App, schreibeLokal } from "./oberflaeche/app.js";
import { INSTALLIERT } from "./oberflaeche/bausteine.js";
import { exportAusloeserAnmelden } from "./oberflaeche/export.js";
import { ladeKartensaetze } from "./oberflaeche/karten.js";
import { ladeProfilbilder } from "./oberflaeche/profilbilder.js";
import { alteTokensAufraeumen, alteUebungMarkieren, ladeOffenenTisch } from "./oberflaeche/tisch.js";
import { routen } from "./oberflaeche/routen.js";
import { bittePersistenz, brauchtHomeBildschirmHinweis } from "./speicher/persistenz.js";
import { EreignisSpeicher } from "./speicher/speicher.js";
import { GeraeteKennung } from "./speicher/geraeteKennung.js";
async function los() {
    const wurzel = document.getElementById("app");
    if (!wurzel)
        return;
    let speicher;
    try {
        speicher = await EreignisSpeicher.oeffne();
    }
    catch {
        wurzel.innerHTML = `<div class="seite"><div class="hinweis fehler" role="alert">
      Dulle kann auf diesem Gerät nichts speichern. Das passiert vor allem in privaten Fenstern oder wenn
      Website-Daten blockiert sind. Öffne Dulle in einem normalen Fenster oder erlaube Website-Daten.</div></div>`;
        return;
    }
    // Spec 028: Geräte-ID je Runde; die feste Kennung früherer Fassungen gilt für alte Ereignisse weiter.
    const kennung = new GeraeteKennung(await speicher.geraetId(), speicher);
    await kennung.lade();
    const app = new App(speicher, kennung, wurzel, routen);
    app.alsApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    app.hinweisHomeBildschirm = brauchtHomeBildschirmHinweis({
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints,
        standalone: navigator.standalone === true,
        displayModeStandalone: matchMedia("(display-mode: standalone)").matches,
    });
    // Spec 017: Installieren als App anbieten, wenn der Browser es kann (Android/Chrome).
    // Erst neu zeichnen, wenn die App schon gezeichnet hat: Sonst wäre die erste Ansicht vor dem Laden verbraucht, und ein
    // offener Abend öffnete sich nur manchmal (Tester 2026-11-08).
    addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); app.installAngebot = e; if (!app.ersteAnsicht)
        app.zeichne(); });
    addEventListener("appinstalled", () => { app.installAngebot = null; schreibeLokal(INSTALLIERT, true); if (!app.ersteAnsicht)
        app.zeichne(); });
    // Spec 017 H: Knopf „Vollbild“ verschwindet im Vollbild und kommt nach dem Verlassen wieder.
    document.addEventListener("fullscreenchange", () => { if (!app.ersteAnsicht)
        app.zeichne(); });
    app.persistenz = await bittePersistenz(navigator.storage);
    await speicher.setzeEinstellung("persistenz", app.persistenz);
    await ladeKartensaetze(speicher);
    await ladeOffenenTisch(app);
    alteTokensAufraeumen();
    await app.start();
    // Spec 041: gespeicherte Profilbilder zeigen (auch offline).
    void ladeProfilbilder(app);
    // Spec 039: alte Übungsrunde markieren, bevor irgendetwas exportiert wird.
    const markiert = await alteUebungMarkieren(app).then(() => true, () => false);
    // Spec 040: Ist die Homepage erreichbar, geht von selbst hin, was dort fehlt – nur wenn alte Übungsrunden markiert sind
    // (Sicherheit 040). Sonst bleibt es bei „Abend abschließen“ und „Jetzt senden“.
    if (markiert)
        exportAusloeserAnmelden(app);
    meldeServiceWorkerAn(app);
}
function meldeServiceWorkerAn(app) {
    if (!("serviceWorker" in navigator))
        return;
    // Nur wenn diese Seite schon von einer älteren Version gesteuert wird, ist eine neue Version ein Update.
    // (WebKit meldet „installed“ beim allerersten Laden erst nach clients.claim(), also mit Controller.)
    const hatteVersion = navigator.serviceWorker.controller !== null;
    let neuLaden = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (neuLaden)
            location.reload();
    });
    navigator.serviceWorker.register("sw.js").then((anmeldung) => {
        const bereit = (wartend) => {
            app.updateBereit = () => {
                neuLaden = true;
                wartend.postMessage("jetzt-aktualisieren");
            };
            app.zeichne();
        };
        if (anmeldung.waiting && hatteVersion)
            bereit(anmeldung.waiting);
        anmeldung.addEventListener("updatefound", () => {
            const neu = anmeldung.installing;
            neu?.addEventListener("statechange", () => {
                if (neu.state === "installed" && hatteVersion)
                    bereit(neu);
            });
        });
    }).catch(() => {
        // Ohne Service Worker läuft die App trotzdem, nur nicht offline.
    });
}
void los();
//# sourceMappingURL=main.js.map
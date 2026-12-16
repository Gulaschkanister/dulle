// Web Worker der guten KI (Spec 015, Stärken Spec 039): rechnet abseits der Oberfläche, damit der Tisch nicht ruckelt. Er
// bekommt nur die Sicht eines Platzes, das Regelprofil und die Stärke – nur beim Seher (Üben allein) zusätzlich alle Hände.
// Nie den Zustand des Spiels.
import { kiZugMitStaerke, staerkeVon } from "./kern/ki/staerke.js";
const ort = self;
ort.onmessage = (e) => {
    const { id, sicht, profil } = e.data;
    const staerke = staerkeVon(e.data.staerke);
    try {
        ort.postMessage({ id, zug: kiZugMitStaerke(sicht, profil, staerke, { zufall: Math.random, haende: staerke === "seher" ? e.data.haende ?? null : null }) });
    }
    catch (f) {
        ort.postMessage({ id, fehler: String(f) });
    }
};
//# sourceMappingURL=ki-worker.js.map
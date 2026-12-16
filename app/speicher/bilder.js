// Spec 041: Profilbilder von der Homepage, nur auf diesem Gerät. Eine eigene Datenbank neben den Ereignissen: Bilder sind
// Gerätezustand aus einer fremden Quelle, kein Spielzustand. „Bilder löschen“ leert sie ganz.
export const BILDER_DB = "dulle-bilder";
const VERSION = 1;
const BILDER = "bilder";
export class BilderSpeicher {
    db;
    constructor(db) {
        this.db = db;
    }
    static async oeffne(fabrik = indexedDB, name = BILDER_DB) {
        const anfrage = fabrik.open(name, VERSION);
        anfrage.onupgradeneeded = () => {
            const db = anfrage.result;
            if (!db.objectStoreNames.contains(BILDER))
                db.createObjectStore(BILDER, { keyPath: "spielerId" });
        };
        return new BilderSpeicher(await alsPromise(anfrage));
    }
    schliesse() { this.db.close(); }
    async alle() {
        const tx = this.db.transaction(BILDER, "readonly");
        const eintraege = await alsPromise(tx.objectStore(BILDER).getAll());
        return eintraege.map((e) => ({ spielerId: e.spielerId, bildVersion: e.bildVersion, bild: new Blob([e.daten], { type: e.typ }) }));
    }
    async versionen() {
        return new Map((await this.alle()).map((b) => [b.spielerId, b.bildVersion]));
    }
    /** Ein Eintrag je Spieler: Das neue Bild ersetzt das alte (Spec 041: „altes Bild wird gelöscht“). */
    async lege(spielerId, bildVersion, bild) {
        // Erst lesen, dann die Transaktion öffnen: Nach einem await wäre sie schon geschlossen (Fallstrick IndexedDB).
        const daten = await bild.arrayBuffer();
        await this.schreibe((s) => s.put({ spielerId, bildVersion, daten, typ: bild.type || "image/webp" }));
    }
    async loesche(spielerId) {
        await this.schreibe((s) => s.delete(spielerId));
    }
    /** „Bilder löschen“: alle Bilder weg. */
    async leere() {
        await this.schreibe((s) => s.clear());
    }
    schreibe(tun) {
        const tx = this.db.transaction(BILDER, "readwrite");
        tun(tx.objectStore(BILDER));
        return new Promise((ok, fehler) => {
            tx.oncomplete = () => ok();
            tx.onerror = () => fehler(tx.error);
            tx.onabort = () => fehler(tx.error);
        });
    }
}
function alsPromise(anfrage) {
    return new Promise((ok, fehler) => {
        anfrage.onsuccess = () => ok(anfrage.result);
        anfrage.onerror = () => fehler(anfrage.error);
    });
}
//# sourceMappingURL=bilder.js.map
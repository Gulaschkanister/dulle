// Große Nachrichten in Stücken (Spec 030): Chrome und Safari brechen Datenkanal-Nachrichten über etwa 256 KB ab, und die
// Ereignisse einer Runde werden mit der Zeit größer. Kein DOM.
/** Höchste Länge eines Stücks (Zeichen JSON); deutlich unter jeder Grenze der Browser. */
export const STUECK = 16_000;
const istStueck = (x) => typeof x === "object" && x !== null && typeof x["~"] === "string"
    && Number.isInteger(x.i) && Number.isInteger(x.n) && typeof x.d === "string";
let zaehler = 0;
/** JSON-Text in Rahmen zum Senden: kurze Nachrichten unverändert, lange als Stücke. */
export function zerlege(text, max = STUECK) {
    if (text.length <= max)
        return [text];
    const id = `${Date.now().toString(36)}-${(zaehler++).toString(36)}`;
    // Im Rahmen wird der Text noch einmal kodiert; Anführungszeichen und \ werden dabei doppelt so lang. Halbe Länge reicht sicher.
    const teil = Math.floor(max / 2) - 100;
    const n = Math.ceil(text.length / teil);
    return Array.from({ length: n }, (_, i) => JSON.stringify({ "~": id, i, n, d: text.slice(i * teil, (i + 1) * teil) }));
}
/** Spec 021 B: höchstens so viele unfertige Nachrichten je Kanal, so lange, und so groß (Zeichen) je Nachricht. */
export const MAX_OFFEN = 8;
export const OFFEN_MS = 60_000;
export const MAX_ZEICHEN = 2 * 1024 * 1024;
/** Setzt Stücke wieder zusammen. `nimm` liefert die fertige Nachricht oder null, solange noch Stücke fehlen. */
export class Zusammensetzer {
    jetzt;
    offen = new Map();
    constructor(jetzt = Date.now) {
        this.jetzt = jetzt;
    }
    nimm(rahmen) {
        if (!istStueck(rahmen))
            return { fertig: true, nachricht: rahmen };
        const { n, i } = rahmen;
        const id = rahmen["~"];
        const jetzt = this.jetzt();
        // Spec 021 B: Alte, nie fertige Nachrichten verfallen.
        for (const [k, o] of this.offen)
            if (jetzt - o.seit > OFFEN_MS)
                this.offen.delete(k);
        if (n < 1 || n > 10_000 || i < 0 || i >= n || id.length > 64)
            return { fertig: false };
        let o = this.offen.get(id);
        if (!o) {
            if (this.offen.size >= MAX_OFFEN)
                return { fertig: false };
            o = { teile: new Array(n), n, seit: jetzt, zeichen: 0 };
            this.offen.set(id, o);
        }
        if (o.n !== n) {
            this.offen.delete(id);
            return { fertig: false };
        }
        // Ein Stück kommt nur einmal; Wiederholungen (z. B. erst leer, dann groß) zählen nicht und ersetzen nichts.
        if (o.teile[i] !== undefined)
            return { fertig: false };
        o.zeichen += rahmen.d.length;
        o.teile[i] = rahmen.d;
        // Zu groß: ganz verwerfen, nie zusammensetzen.
        if (o.zeichen > MAX_ZEICHEN) {
            this.offen.delete(id);
            return { fertig: false };
        }
        const teile = o.teile;
        for (let k = 0; k < n; k++)
            if (teile[k] === undefined)
                return { fertig: false };
        this.offen.delete(id);
        try {
            return { fertig: true, nachricht: JSON.parse(teile.join("")) };
        }
        catch {
            return { fertig: false };
        }
    }
}
//# sourceMappingURL=stuecke.js.map
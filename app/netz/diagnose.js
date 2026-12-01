// Spec 019 H: Fehlerbericht als Text. Nur Zeilen, die die Oberfläche ohnehin zeigt: keine Namen, Raumschlüssel, Peer-IDs
// oder Adressen. Ohne DOM, damit es sich ohne Browser prüfen lässt.
export function fehlerberichtText(rolle, meldung, zeilen, zeit, geraet) {
    const z = (n) => String(n).padStart(2, "0");
    const wann = `${z(zeit.getDate())}.${z(zeit.getMonth() + 1)}.${zeit.getFullYear()} ${z(zeit.getHours())}:${z(zeit.getMinutes())}`;
    return [
        "Dulle – Fehlerbericht",
        `Zeit: ${wann}`,
        `Rolle: ${rolle}`,
        `Gerät: ${geraet}`,
        ...(meldung ? [`Meldung: ${meldung}`] : []),
        ...zeilen.map(([k, v]) => `${k}: ${v}`),
    ].join("\n");
}
/** Grobe Geräteart aus dem User-Agent (ohne Versionsnummern oder Modell). */
export function geraeteArt(ua) {
    const system = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "anderes";
    const browser = /Firefox\//.test(ua) ? "Firefox" : /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "anderer Browser";
    return `${system}, ${browser}`;
}
//# sourceMappingURL=diagnose.js.map
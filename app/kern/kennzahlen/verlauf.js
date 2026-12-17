// Spec 044: Punkteverlauf über die Abende. Kein Listeneintrag, sondern eine Linie im Spielerprofil.
/** Je Abend, an dem der Spieler spielte, die Punkte und die laufende Summe; Reihenfolge wie `statSpiele` (nach Datum). */
export function punkteVerlauf(spiele, spielerId) {
    const abende = [];
    let summe = 0;
    for (const s of spiele) {
        if (!Object.hasOwn(s.daten.punkte, spielerId))
            continue;
        const p = (s.daten.punkte[spielerId] ?? 0) + (s.daten.praemie?.[spielerId] ?? 0);
        let letzter = abende.at(-1);
        if (!letzter || letzter.sitzungId !== s.sitzungId)
            abende.push((letzter = { sitzungId: s.sitzungId, datum: s.datum, abend: 0, summe }));
        letzter.abend += p;
        summe += p;
        letzter.summe = summe;
    }
    return abende;
}
//# sourceMappingURL=verlauf.js.map
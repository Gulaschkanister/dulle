// Spec 019 D: Die App legt ihre Vermittler (Nostr-Relays) selbst fest, statt sie Trystero zu überlassen.
// Gepflegt mit `DULLE_NOSTR=1 node werkzeuge/relays-pruefen.mjs` vor jeder Auslieferung. Nur wss://.
// Behutsam ändern: Geräte mit älterer App-Version finden sich nur über gemeinsame Einträge. Die ersten drei sind die, die
// Trystero bis Version 0.1.0-51340968c1 für Dulle gewählt hat (geprüft 2026-11-20: alle vermitteln).
export const RELAYS = [
    "wss://relay.hackshed.dev",
    "wss://nostr.rblb.it",
    "wss://relay.aarpia.com",
    "wss://nos.lol",
    "wss://nostr.mom",
    "wss://relay.primal.net",
    "wss://relay.snort.social",
    "wss://nostr.oxtr.dev",
];
//# sourceMappingURL=relays.js.map
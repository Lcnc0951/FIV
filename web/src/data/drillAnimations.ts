// Animasjoner for mobilitets- og skuldeøvelser (samme format som animations.json, pluss egne fasetekster).
// Koordinater: hofte i origo, y opp. Vinkler i grader, 0 = rett ned, 90 = fram (sidevisning) / mot høyre (forfra), 180 = rett opp.
// labels: [start, bevegelse, hold, tilbake]. hold: sekunder i sluttposisjonen. caption: vises under figuren.

export const DRILL_ANIMATIONS: Record<string, Record<string, unknown>> = {
  // Venstre arm trekkes over brystet, høyre hånd holder ved albuen (sett forfra)
  cross_body: {
    view: 'front', anchor: { type: 'ground' }, props: [],
    a: { upperL: 35, foreL: 60, upperR: -20, foreR: 150 },
    b: { upperL: 88, foreL: 95, upperR: -20, foreR: 178 },
    tempo: [1.5, 1.5], hold: 2.5,
    labels: ['Start', 'Trekk armen inntil brystet', 'Hold 30 sek, skulderen nede', 'Slipp rolig'],
    caption: 'Sett forfra. Venstre arm over brystet.',
  },
  // Underarmen mot dørkarmen, ta et lite skritt fram (sett fra siden)
  doorway_pec: {
    view: 'side', anchor: { type: 'ground' },
    props: [{ type: 'line', x1: -0.33, y1: 0, x2: -0.33, y2: 2.05 }],
    a: { trunk: 0, upperL: -90, foreL: 180, upperR: 0, foreR: 0, thighL: 0, shinL: 0, thighR: 0, shinR: 0 },
    b: { trunk: 8, upperL: -108, foreL: 176, upperR: 0, foreR: 0, thighL: -8, shinL: 0, thighR: 22, shinR: -4 },
    tempo: [1.5, 1.5], hold: 2.5,
    labels: ['Underarmen mot dørkarmen', 'Lite skritt fram', 'Hold 30 sek, strekk foran i brystet', 'Tilbake'],
    caption: 'Sett fra siden. Albuen i skulderhøyde.',
  },
  // Sittende, albuen hviler på kneet, underarmen dreies opp med manual (sett fra siden)
  seated_er: {
    view: 'side', anchor: { type: 'hip', x: 0, y: 0.45 },
    props: [{ type: 'seat', x1: -0.35, x2: 0.2, y: 0.45 }, { type: 'box', x1: 0.38, x2: 0.62, y: 0.27 }, { type: 'dumbbell' }],
    base: { trunk: 18, thighL: 118, shinL: 12, footL: 90, thighR: 92, shinR: 0, upperR: 40, foreR: 85 },
    a: { upperL: 62, foreL: 95 },
    b: { upperL: 62, foreL: 178 },
    tempo: [1.5, 3], hold: 3,
    labels: ['Albuen på kneet', 'Drei underarmen opp', 'Pause 3 sek', 'Senk sakte · 3 sek'],
    caption: 'Sett fra siden. Albuen ligger på kneet hele tiden.',
  },
  // Bottoms-up kettlebell-press liggende (sett fra siden)
  bottoms_up: {
    view: 'side', anchor: { type: 'hip', x: 0, y: 0.45 },
    props: [{ type: 'bench', x1: -1, x2: 0.2, y: 0.4 }, { type: 'kettlebellUp' }],
    base: { trunk: -90, thigh: 85, shin: -20, upperR: 150, foreR: 120 },
    a: { upperL: 75, foreL: 170 },
    b: { upperL: 180, foreL: 180 },
    tempo: [2, 2.5], hold: 1,
    labels: ['Kula opp, klem håndtaket', 'Press rett opp', 'Hold kula stille', 'Senk kontrollert'],
    caption: 'Sett fra siden. Kula peker opp hele veien.',
  },
  // Strikk-pull-apart liggende på benk (sett ovenfra)
  band_pull_supine: {
    view: 'front', anchor: { type: 'ground' }, props: [{ type: 'band' }],
    a: { upperL: 30, foreL: 150, upperR: -30, foreR: -150 },
    b: { upperL: -88, foreL: 270, upperR: 88, foreR: -270 },
    tempo: [1.5, 2], hold: 1,
    labels: ['Armene rett opp mot taket', 'Trekk strikken ut', 'Klem skulderbladene ned', 'Rolig tilbake'],
    caption: 'Sett ovenfra mens du ligger på benken. Start med hendene rett over brystet.',
  },
  // Bok-åpning liggende på siden (sett ovenfra)
  open_book: {
    view: 'side', anchor: { type: 'hip', x: 0, y: 0.9 }, props: [],
    base: { trunk: -90, thighL: 45, shinL: 90, thighR: 45, shinR: 90, upperR: 0, foreR: 0 },
    a: { upperL: 0, foreL: 0 },
    b: { upperL: 172, foreL: 175 },
    tempo: [2.5, 2], hold: 2,
    labels: ['Ligg på siden, armene fram', 'Åpne øverste arm bakover', 'Pust ut, blikket følger hånden', 'Tilbake'],
    caption: 'Sett ovenfra. Knærne bøyd og samlet.',
  },
}

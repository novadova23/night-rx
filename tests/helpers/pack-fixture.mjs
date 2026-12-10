// A made-up setup file for tests. No real pharmacy data: invented names, numbers and NDCs.
export function samplePack(over = {}) {
  return {
    format: 'night-rx-pack', version: 1, built: '2026-12-10',
    catalog: [
      { book: 'BOOK ONE', line: 1, name: 'TESTADONE 5MG', ndc: '11111111101' },
      { book: 'BOOK ONE', line: 2, name: 'TESTADONE 10MG', ndc: '11111111102' },
      { book: 'BOOK TWO', line: 1, name: 'EXAMPLINE 2MG', ndc: '22222222201' },
    ],
    contacts: [{ label: 'Test main line', number: '555-010-0000', kind: 'phone' }, { label: 'Test fax', number: '555-010-0001', kind: 'fax' }],
    recon: { source: 'Test stability guide', year: 2021, rows: [
      { drug: 'TESTAMYCIN', strength: '1 GRAM', recon: '10 ML SWFI', diluent: 'NS', volume: '100 ML', prep: 'COMPOUND', risk: 'LOW', roomTemp: '24 HRS', fridge: '3 DAYS', rate: '200', time: '30', comments: 'Made-up row' },
    ] },
    vanc: { source: 'Test vanc protocol', year: 2018,
      loading: [{ min: 50, max: 64, dose: '1.5 g' }],
      goals: { '10-20': { weights: [50, 55], maxWeight: 120, bands: [[30, 39], [40, 49]], cells: [['500 q24', '500 q24'], ['500 q24', '750 q24']] } },
      notes: { lowWeight: 'Under 50 kg: made-up text.', highWeight: 'Over 120 kg: made-up text.', lowCrcl: 'CrCl under 30: made-up text.' },
      hdText: 'Dialysis: made-up text.',
      adjust: [{ min: 0, max: 5, text: 'Made-up adjustment for under 5.' }, { min: 5, max: 10, text: 'Made-up adjustment for 5-10.' }],
    },
    xreact: { source: 'Test cross-reactivity chart', drugs: ['Alphacillin', 'Betazolin', 'Gammapenem'], m: [['', 'X', ''], ['X', '', '!'], ['', '!', '']] },
    docs: [{ id: 'renal', title: 'Test renal guide', source: 'Test hospital', year: 2013, pages: ['data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg=='], index: { TESTAMYCIN: 1 } }],
    ...over,
  };
}

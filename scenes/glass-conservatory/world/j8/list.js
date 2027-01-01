import j8_atelier_spikes from './atelier/spikes.js';
import j8_atelier_cups from './atelier/cups.js';
import j8_atelier_trumpets from './atelier/trumpets.js';
import j8_atelier_perch from './atelier/perch.js';
import j8_botanist_perch from './botanist/_e/perch.js';
import j8_botanist_fig from './botanist/_e/fig.js';
import j8_botanist_fern from './botanist/_e/fern.js';
import j8_botanist_cover from './botanist/_e/cover.js';
import j8_heir_shade from './shade/index.js';

export const J8 = [
  { ...j8_heir_shade, team: 'heir', part: 'shade' },
  { ...j8_botanist_cover, team: 'botanist', part: 'cover' },
  { ...j8_botanist_fern, team: 'botanist', part: 'fern' },
  { ...j8_botanist_fig, team: 'botanist', part: 'fig' },
  { ...j8_botanist_perch, team: 'botanist', part: 'perch' },
  { ...j8_atelier_perch, team: 'atelier', part: 'perch' },
  { ...j8_atelier_trumpets, team: 'atelier', part: 'trumpets' },
  { ...j8_atelier_cups, team: 'atelier', part: 'cups' },
  { ...j8_atelier_spikes, team: 'atelier', part: 'spikes' },
];

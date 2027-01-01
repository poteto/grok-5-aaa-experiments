const P = (basis) => (value, unit, source) => ({ value, unit, basis, source });
const M = P('measured'),
  D = P('derived'),
  C = P('calibrated'),
  E = P('estimate');

const AK = 'Aksamit 2025 (arXiv:2505.17028)';
const B20 = 'Balachandar 2020 (arXiv:2008.06113)';

export default {
  wind: {
    kind: 'air',
    refHeight: E(2, 'm', 'reference height of the given mean wind'),
    roughness: E(
      0.005,
      'm',
      'aerodynamic roughness length z0 of a snowy forest floor with bumps and litter; smooth snow alone is under 1 mm',
    ),
    karman: M(0.41, '-', 'von Karman constant, textbook value'),
    eddyScale: E(6, 'm', 'largest turbulent wavelength resolved in the trunk space'),
    eddyMin: E(0.25, 'm', 'smallest turbulent wavelength resolved by the shared field'),
    lateral: E(0.8, '-', 'lateral / streamwise turbulence, near the classic surface-layer ratio 1.9/2.4'),
    vertical: E(0.55, '-', 'vertical / streamwise turbulence, near the classic surface-layer ratio 1.25/2.4'),
    evolution: E(0.5, '-', 'eddy turnover rate as a fraction of sigma_k * k'),
    gustCarry: E(1, '-', 'a gust crosses the scene at gustCarry x wind + its own added speed'),
    wakeDeficit: E(0.7, '-', 'peak centreline speed deficit just behind a trunk'),
    wakeLength: E(16, 'R', 'length of the sheltered lee behind a trunk, in trunk radii'),
    bodyCd: E(1.0, '-', 'drag coefficient of a bluff body stirring the air'),
    wakeMinSpeed: E(0.8, 'm/s', 'relative speed above which a collider sheds wakes'),
    puffEntrain: M(0.1, '-', B20 + ': growth of a turbulent puff per metre travelled'),
    puffGrow: E(0.25, '-', 'spreading rate of wakes and momentum puffs, faster than an isolated thermal'),
    puffDecay: E(0.8, 's', 'e-folding time of injected momentum to unresolved mixing and ground drag'),
  },
  powder: {
    kind: 'loose',
    c0: M(0.6, '-', AK + ': C_D = C0 (1 + d0/sqrt(Re))^2'),
    d0: M(5.83, '-', AK),
    density: M(150, 'kg/m3', AK + ': range 80-500'),
    diameter: E(
      0.00025,
      'm',
      'median diameter of kicked-up powder; Rauter & Kowalski 2024 use 0.1 mm grains at 800 kg/m3, Aksamit 2025 study 0.1-0.5 mm',
    ),
    sizeSpread: E(0.5, '-', 'log-normal spread of grain diameter'),
    depositDensity: E(100, 'kg/m3', 'bulk density of redeposited powder'),
    coupling: E(1.0, '-', 'share of exchanged momentum returned to the air'),
    maxInduced: E(0.3, 'm/s', 'cap on air speed induced by one powder cloud, standing in for unresolved venting'),
    churn: E(
      0.08,
      'm/s',
      'amplitude of unresolved eddies (~0.4 m wavelength) that billow a fresh cloud; plus 12% of launch speed, halved after 0.08 s',
    ),
    grow: E(0.03, 'm/s', 'visual spreading rate of one powder parcel from unresolved eddies'),
    life: E(8, 's', 'age after which a lingering parcel is dropped'),
  },
  breath: {
    kind: 'gas',
    temperature: M(33, 'C', 'Natusch & Netz 2026, saturated human breath; nasal cooling lowers it'),
    entrainment: M(0.1, '-', B20 + ': puff radius = 0.1 x distance from the virtual origin'),
    droplet: E(3e-6, 'm', 'effective condensate droplet radius; Fourcade 2026 (arXiv:2609.14787) report 0.5-22 um'),
    diffusion: C(
      0.0015,
      'm2/s',
      'eddy diffusivity diluting a puff after release, dr^2/dt = 2 D; tuned so puffs clear in about 2 s',
    ),
    mixing: E(
      0.45,
      '-',
      'relative spread of mixture fraction inside a puff; Fourcade 2026 note unmixed parcels beyond the mean edge',
    ),
    buoyancy: E(1.0, '-', 'gain on thermal buoyancy'),
    churn: E(0.025, 'm/s', 'amplitude of unresolved eddies (~0.2 m wavelength) bending the breath plume'),
    life: C(2.6, 's', 'maximum puff lifetime'),
  },
};

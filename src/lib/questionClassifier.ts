import type {
  BankMode,
  EnrichedQuestion,
  ModelArchetype,
  PYQIndex,
  QuestionRecord,
  SubjectKey,
  TopicDefinition,
} from '../types';

export const BANK_MODE_META: Record<
  BankMode,
  {
    label: string;
    shortLabel: string;
    description: string;
  }
> = {
  top1500: {
    label: 'Top 1500 Must-Do',
    shortLabel: 'Top 1500',
    description:
      'High-yield ~1,500 JEE Main PYQs balanced chapter & topic-wise across Physics, Chemistry & Maths.',
  },
  ordinary2021_2026: {
    label: '2021–2026 All PYQs',
    shortLabel: '2021–2026 All',
    description:
      'Complete 2021–2026 JEE Main archive with official keys + Gemini internet-enhanced solutions.',
  },
  model_based: {
    label: 'Important Models',
    shortLabel: 'Model-Based',
    description:
      'Recurring NTA archetypes: Diagrams, Match-the-List, Statement/Assertion & Numericals.',
  },
};

export const MODEL_ARCHETYPE_META: Record<
  ModelArchetype,
  {
    label: string;
    shortLabel: string;
    description: string;
  }
> = {
  diagram_graph: {
    label: 'Diagram / Graph Model',
    shortLabel: 'Diagram / Graph',
    description: 'Visual circuit, ray diagram, structure, or plot interpretation model.',
  },
  match_list: {
    label: 'Match-the-List / Matrix',
    shortLabel: 'Match-the-List',
    description: 'NTA List-I vs List-II matching or multi-row tabular property comparison.',
  },
  statement_assertion: {
    label: 'Statement / Assertion',
    shortLabel: 'Statement / A-R',
    description: 'Statement I & II or Assertion-Reason conceptual trap archetype.',
  },
  numerical_calc: {
    label: 'Integer / Numerical Model',
    shortLabel: 'Numerical Model',
    description: 'Section-B precision numerical value calculation without option elimination.',
  },
  core_concept: {
    label: 'Core Formula / Concept',
    shortLabel: 'Core Concept',
    description: 'Standard high-frequency JEE Main formula application & derivation.',
  },
};

export function isOrdinary2021To2026(year: number): boolean {
  return year >= 2021 && year <= 2026;
}

/**
 * Deterministically selects ~1,500 highest-yield Must-Do PYQs balanced proportionally
 * across all 78 chapters, favoring Hard/Medium conceptual depth + recent 2021–2026 NTA trends.
 */
export function selectTop1500Uids(index: PYQIndex, targetTotal = 1500): Set<string> {
  const selected = new Set<string>();
  const allChapters = index.subjects.flatMap((s) => s.chs);
  const totalQ = Math.max(1, index.totalQuestions);

  // Allocate quotas per chapter proportionally, guaranteeing at least 6 questions per chapter
  const quotas = allChapters.map((ch) => {
    const raw = Math.round((ch.count / totalQ) * targetTotal);
    return Math.min(ch.count, Math.max(6, raw));
  });

  // Fine-tune sum to match targetTotal as closely as possible
  let currentSum = quotas.reduce((a, b) => a + b, 0);
  if (currentSum !== targetTotal) {
    const order = allChapters
      .map((ch, idx) => ({idx, count: ch.count}))
      .sort((a, b) => b.count - a.count);
    let cursor = 0;
    while (currentSum !== targetTotal && cursor < order.length * 4) {
      const item = order[cursor % order.length];
      if (currentSum > targetTotal && quotas[item.idx] > 6) {
        quotas[item.idx]--;
        currentSum--;
      } else if (currentSum < targetTotal && quotas[item.idx] < item.count) {
        quotas[item.idx]++;
        currentSum++;
      }
      cursor++;
    }
  }

  for (let i = 0; i < allChapters.length; i++) {
    const ch = allChapters[i];
    const quota = quotas[i];
    const scored = ch.uids.map((uid, pos) => {
      const meta = index.qMeta[uid];
      const year = meta ? meta[2] : 2020;
      const diff = meta ? meta[3] : 1;
      const qType = meta ? meta[4] : 0;
      // Score blends recency (2021-2026), JEE Main medium/hard weightage, and numerical variety
      const recencyScore = year >= 2024 ? 14 : year >= 2021 ? 10 : 4;
      const diffScore = diff === 2 ? 12 : diff === 1 ? 10 : 5;
      const typeScore = qType === 1 ? 3 : 2;
      // Spread across the chapter list so all topics within the chapter are represented
      const spreadBonus = pos % 3 === 0 ? 2 : 0;
      return {uid, score: recencyScore + diffScore + typeScore + spreadBonus, pos};
    });

    scored.sort((a, b) => b.score - a.score || a.pos - b.pos);
    for (let k = 0; k < Math.min(quota, scored.length); k++) {
      selected.add(scored[k].uid);
    }
  }

  return selected;
}

/**
 * Classifies each JEE Main question into its NTA exam archetype/model.
 */
export function classifyModelArchetype(q: Pick<QuestionRecord, 't' | 'q' | 'o' | 'snip'>): ModelArchetype {
  const stem = `${q.q || ''} ${(q.o || []).join(' ')}`;
  const lower = stem.toLowerCase();

  if (
    lower.includes('list-i') ||
    lower.includes('list - i') ||
    lower.includes('list i') ||
    lower.includes('column i') ||
    lower.includes('column-i') ||
    lower.includes('match the') ||
    lower.includes('<table')
  ) {
    return 'match_list';
  }

  if (
    lower.includes('statement i') ||
    lower.includes('statement-i') ||
    lower.includes('statement - i') ||
    lower.includes('statement 1') ||
    lower.includes('assertion') ||
    lower.includes('given below are two statements')
  ) {
    return 'statement_assertion';
  }

  if (
    lower.includes('<img') ||
    lower.includes('<svg') ||
    lower.includes('figure') ||
    lower.includes('graph') ||
    lower.includes('circuit shown') ||
    lower.includes('as shown in')
  ) {
    return 'diagram_graph';
  }

  if (q.t === 1) {
    return 'numerical_calc';
  }

  return 'core_concept';
}

/**
 * Determines whether a question qualifies for the "Important Model-Based" curated bank.
 * Includes all high-priority NTA archetypes (Diagram/Graph, Match-the-List, Statement/Assertion,
 * Numerical Models) plus Hard canonical concept questions.
 */
export function isImportantModelQuestion(q: Pick<QuestionRecord, 't' | 'q' | 'o' | 'd' | 'snip'>): boolean {
  const archetype = classifyModelArchetype(q);
  if (archetype !== 'core_concept') return true;
  return q.d === 2;
}

/**
 * Fast metadata-only estimate for Important Model count on the Subjects overview
 * before individual chapter JSONs are loaded.
 */
export function isMetaImportantModelCandidate(
  uid: string,
  index: PYQIndex,
): boolean {
  const meta = index.qMeta[uid];
  if (!meta) return false;
  // Numerical questions (type === 1) or Hard questions (diff === 2) or recent 2024-2026 Medium NTA patterns
  return meta[4] === 1 || meta[3] === 2 || (meta[2] >= 2024 && meta[3] === 1);
}

const CHAPTER_TOPICS_MAP: Record<string, TopicDefinition[]> = {
  // Physics
  ph_0: [
    {id: 'lcr', label: 'LCR Circuits & Resonance', keywords: ['lcr', 'resonance', 'impedance', 'reactance', 'phase', 'capacit', 'induct']},
    {id: 'power', label: 'AC Power & Power Factor', keywords: ['power', 'wattless', 'cos', 'rms', 'average', 'peak']},
    {id: 'transformer', label: 'Transformers & LC Oscillations', keywords: ['transformer', 'primary', 'secondary', 'turn', 'oscillat']},
  ],
  ph_1: [
    {id: 'bohr', label: 'Bohr Model & Energy Levels', keywords: ['bohr', 'orbit', 'radius', 'energy', 'ground', 'excited', 'ionization', 'angular momentum']},
    {id: 'spectra', label: 'Hydrogen Spectrum & Transitions', keywords: ['lyman', 'balmer', 'paschen', 'wavelength', 'spectral', 'transition', 'rydberg']},
    {id: 'xray', label: 'X-Rays & Moseley Law', keywords: ['x-ray', 'xray', 'moseley', 'characteristic', 'cutoff', 'bremsstrahlung', 'k_alpha']},
  ],
  ph_2: [
    {id: 'parallel', label: 'Parallel Plate & Dielectrics', keywords: ['dielectric', 'slab', 'plate', 'area', 'separation', 'inserted']},
    {id: 'network', label: 'Capacitor Networks & Charge Sharing', keywords: ['series', 'parallel', 'equivalent', 'bridge', 'sharing', 'common potential', 'switch']},
    {id: 'rc', label: 'Energy & RC Circuits', keywords: ['energy', 'heat', 'battery', 'rc', 'time constant', 'charging', 'discharging']},
  ],
  ph_3: [
    {id: 'com', label: 'Centre of Mass & Motion of COM', keywords: ['centre of mass', 'center of mass', 'com', 'cavity', 'lamina', 'rod', 'disc']},
    {id: 'collision', label: 'Collisions & Restitution', keywords: ['collision', 'elastic', 'inelastic', 'restitution', 'head-on', 'rebound', 'bullet']},
    {id: 'momentum', label: 'Impulse & Variable Mass', keywords: ['impulse', 'momentum', 'explosion', 'rocket', 'fragment', 'recoil']},
  ],
  ph_4: [
    {id: 'kinematics', label: 'Circular Kinematics & Centripetal', keywords: ['angular', 'centripetal', 'tangential', 'acceleration', 'rpm', 'rad/s']},
    {id: 'dynamics', label: 'Banking, Conical Pendulum & Turning', keywords: ['banked', 'friction', 'conical', 'road', 'turn', 'skid', 'bead']},
    {id: 'vertical', label: 'Vertical Circular Motion', keywords: ['vertical', 'string', 'tension', 'loop', 'lowest', 'highest', 'slack']},
  ],
  ph_5: [
    {id: 'ohm', label: 'Drift Velocity & Resistivity', keywords: ['drift', 'resistivity', 'temperature', 'stretched', 'mobility', 'wire']},
    {id: 'circuits', label: 'Kirchhoff Laws & Networks', keywords: ['kirchhoff', 'equivalent', 'bridge', 'wheatstone', 'battery', 'emf', 'internal resistance', 'cell']},
    {id: 'instruments', label: 'Meters, Potentiometer & Heating', keywords: ['galvanometer', 'ammeter', 'voltmeter', 'potentiometer', 'meter bridge', 'shunt', 'power', 'bulb']},
  ],
  ph_6: [
    {id: 'photoelectric', label: 'Photoelectric Effect & Stopping Potential', keywords: ['photoelectric', 'work function', 'stopping', 'threshold', 'photocurrent', 'intensity']},
    {id: 'debroglie', label: 'de Broglie Wavelength', keywords: ['broglie', 'wavelength', 'accelerating potential', 'electron', 'proton', 'alpha']},
    {id: 'photon', label: 'Photon Momentum & Radiation Pressure', keywords: ['photon', 'radiation pressure', 'laser', 'momentum', 'flux', 'intensity']},
  ],
  ph_7: [
    {id: 'coulomb', label: 'Coulomb Law & Electric Field', keywords: ['coulomb', 'force', 'electric field', 'null point', 'equilibrium', 'charge']},
    {id: 'gauss', label: 'Gauss Law & Electric Flux', keywords: ['gauss', 'flux', 'shell', 'sphere', 'cube', 'cylinder', 'sheet']},
    {id: 'potential', label: 'Potential, Energy & Dipole', keywords: ['potential', 'dipole', 'torque', 'work done', 'equipotential', 'conductor']},
  ],
  ph_8: [
    {id: 'faraday', label: 'Faraday Law & Lenz Law', keywords: ['faraday', 'flux', 'lenz', 'induced', 'loop', 'coil']},
    {id: 'motional', label: 'Motional EMF & Rotating Rod', keywords: ['rod', 'rail', 'velocity', 'rotating', 'disc', 'motional']},
    {id: 'inductance', label: 'Self/Mutual Inductance & LR Circuits', keywords: ['inductance', 'solenoid', 'mutual', 'self', 'lr', 'time constant', 'magnetic energy']},
  ],
  ph_9: [
    {id: 'vernier', label: 'Vernier Calipers & Screw Gauge', keywords: ['vernier', 'screw gauge', 'pitch', 'least count', 'zero error', 'main scale']},
    {id: 'errors', label: 'Error Analysis & Significant Figures', keywords: ['percentage error', 'error', 'significant', 'uncertainty', 'precision']},
    {id: 'lab', label: 'Optical Bench, Pendulum & Bridge Labs', keywords: ['pendulum', 'parallax', 'resonance column', 'searle', 'young', 'meter bridge', 'galvanometer']},
  ],
  ph_10: [
    {id: 'statics', label: 'Fluid Statics, Pressure & Buoyancy', keywords: ['pressure', 'buoyant', 'archimedes', 'float', 'immersed', 'u-tube', 'manometer']},
    {id: 'bernoulli', label: 'Continuity & Bernoulli Theorem', keywords: ['bernoulli', 'efflux', 'torricelli', 'venturi', 'pipe', 'streamline', 'orifice']},
    {id: 'surface', label: 'Surface Tension & Viscosity', keywords: ['surface tension', 'capillary', 'bubble', 'drop', 'viscosity', 'stokes', 'terminal', 'reynolds']},
  ],
  ph_11: [
    {id: 'field', label: 'Gravitational Field & Variation of g', keywords: ['altitude', 'depth', 'latitude', 'acceleration due to gravity', 'shell', 'density']},
    {id: 'potential', label: 'Potential, Escape Velocity & Energy', keywords: ['escape', 'potential', 'binding', 'work done', 'infinity']},
    {id: 'satellite', label: 'Satellites & Kepler Laws', keywords: ['satellite', 'kepler', 'orbit', 'elliptical', 'geostationary', 'time period', 'areal']},
  ],
  ph_12: [
    {id: 'speeds', label: 'RMS, Average & Most Probable Speeds', keywords: ['rms', 'speed', 'velocity', 'maxwell', 'mean free path', 'collision']},
    {id: 'equipartition', label: 'Degrees of Freedom & Specific Heats', keywords: ['degree of freedom', 'monoatomic', 'diatomic', 'polyatomic', 'mixture', 'gamma', 'cp', 'cv']},
    {id: 'idealgas', label: 'Ideal Gas Equation & Pressure', keywords: ['pressure', 'vessel', 'ideal gas', 'moles', 'density', 'kinetic energy']},
  ],
  ph_13: [
    {id: 'fbd', label: 'Newton Laws, Pulleys & Constraints', keywords: ['pulley', 'string', 'tension', 'wedge', 'constraint', 'spring', 'block']},
    {id: 'friction', label: 'Static & Kinetic Friction', keywords: ['friction', 'rough', 'inclined', 'coefficient', 'angle of repose', 'sliding']},
    {id: 'pseudo', label: 'Lift, Elevator & Pseudo Forces', keywords: ['lift', 'elevator', 'frame', 'pseudo', 'apparent weight', 'truck', 'trolley']},
  ],
  ph_14: [
    {id: 'biotsavart', label: 'Biot-Savart & Ampere Law', keywords: ['biot', 'ampere', 'solenoid', 'toroid', 'loop', 'wire', 'axis', 'arc']},
    {id: 'lorentz', label: 'Charged Particle in Magnetic Field', keywords: ['lorentz', 'cyclotron', 'helix', 'helical', 'radius', 'pitch', 'velocity selector', 'electron', 'proton']},
    {id: 'force', label: 'Force on Conductors, Torque & Galvanometer', keywords: ['torque', 'dipole', 'parallel wires', 'galvanometer', 'force on wire']},
  ],
  ph_15: [
    {id: 'dipole', label: 'Bar Magnet & Dipole Oscillations', keywords: ['bar magnet', 'oscillation', 'time period', 'dipole', 'torque', 'axial', 'equatorial']},
    {id: 'materials', label: 'Dia, Para & Ferromagnetic Materials', keywords: ['diamagnetic', 'paramagnetic', 'ferromagnetic', 'susceptibility', 'curie', 'hysteresis', 'permeability']},
    {id: 'earth', label: 'Earth Magnetism & Dip Angle', keywords: ['dip', 'declination', 'horizontal component', 'meridian', 'compass']},
  ],
  ph_16: [
    {id: '1d', label: '1D Kinematics & Motion Graphs', keywords: ['graph', 'v-t', 'x-t', 'retardation', 'free fall', 'dropped', 'tower', 'straight line']},
    {id: 'projectile', label: 'Projectile Motion', keywords: ['projectile', 'range', 'trajectory', 'maximum height', 'angle of projection', 'horizontal']},
    {id: 'relative', label: 'Relative Motion (River-Boat & Rain)', keywords: ['relative', 'river', 'swimmer', 'boat', 'rain', 'umbrella', 'wind', 'overtake']},
  ],
  ph_17: [
    {id: 'binding', label: 'Mass Defect, Binding Energy & Radius', keywords: ['binding', 'mass defect', 'nuclear radius', 'density', 'nucleon', 'packing']},
    {id: 'decay', label: 'Radioactive Decay & Half-Life', keywords: ['half-life', 'half life', 'decay', 'activity', 'disintegration', 'alpha', 'beta', 'mean life']},
    {id: 'reactions', label: 'Fission, Fusion & Q-Value', keywords: ['fission', 'fusion', 'q-value', 'reaction', 'uranium', 'deuterium', 'neutron']},
  ],
  ph_18: [
    {id: 'kinematics', label: 'SHM Kinematics, Phase & Energy', keywords: ['amplitude', 'phase', 'velocity', 'acceleration', 'kinetic', 'potential', 'mean position']},
    {id: 'spring', label: 'Spring-Block Systems', keywords: ['spring', 'force constant', 'series', 'parallel', 'cut', 'block']},
    {id: 'pendulum', label: 'Simple, Physical Pendulum & Damped SHM', keywords: ['pendulum', 'seconds', 'tunnel', 'liquid', 'damped', 'resonance', 'torsional']},
  ],
  ph_19: [
    {id: 'mirror', label: 'Reflection & Spherical Mirrors', keywords: ['mirror', 'concave', 'convex', 'plane mirror', 'reflection', 'magnification']},
    {id: 'refraction', label: 'Refraction, TIR & Prisms', keywords: ['prism', 'snell', 'total internal', 'critical angle', 'slab', 'apparent depth', 'refractive index']},
    {id: 'lens', label: 'Thin Lenses & Optical Instruments', keywords: ['lens', 'focal length', 'power', 'microscope', 'telescope', 'silvered', 'combination']},
  ],
  ph_20: [
    {id: 'moi', label: 'Moment of Inertia & Parallel/Perpendicular Axes', keywords: ['moment of inertia', 'radius of gyration', 'disc', 'ring', 'sphere', 'rod', 'cavity', 'axis']},
    {id: 'torque', label: 'Torque, Angular Momentum & Equilibrium', keywords: ['torque', 'angular momentum', 'conservation', 'topple', 'ladder', 'hinge']},
    {id: 'rolling', label: 'Rolling Motion & Inclined Plane', keywords: ['rolling', 'slipping', 'inclined', 'pure rolling', 'rotational kinetic']},
  ],
  ph_21: [
    {id: 'diode', label: 'PN Junction, Zener & Rectifiers', keywords: ['diode', 'zener', 'rectifier', 'forward bias', 'reverse bias', 'breakdown', 'depletion', 'led']},
    {id: 'logic', label: 'Logic Gates & Boolean Algebra', keywords: ['gate', 'nand', 'nor', 'xor', 'truth table', 'boolean', 'output y']},
    {id: 'bands', label: 'Energy Bands, Doping & Transistors', keywords: ['intrinsic', 'extrinsic', 'doping', 'n-type', 'p-type', 'transistor', 'carrier', 'band gap']},
  ],
  ph_22: [
    {id: 'young', label: 'Stress, Strain & Young Modulus', keywords: ['young', 'stress', 'strain', 'elongation', 'wire', 'breaking', 'load']},
    {id: 'bulk', label: 'Bulk Modulus, Shear & Poisson Ratio', keywords: ['bulk', 'compressibility', 'shear', 'rigidity', 'poisson']},
    {id: 'energy', label: 'Elastic Energy & Thermal Stress', keywords: ['elastic energy', 'energy density', 'thermal stress', 'rod']},
  ],
  ph_23: [
    {id: 'expansion', label: 'Thermal Expansion & Calorimetry', keywords: ['expansion', 'linear', 'volumetric', 'calorimeter', 'ice', 'steam', 'latent', 'specific heat']},
    {id: 'conduction', label: 'Heat Conduction & Composite Slabs', keywords: ['conduction', 'thermal conductivity', 'slab', 'rod', 'junction', 'steady state']},
    {id: 'radiation', label: 'Radiation, Wien & Newton Cooling', keywords: ['stefan', 'wien', 'blackbody', 'newton', 'cooling', 'emissivity', 'radiation']},
  ],
  ph_24: [
    {id: 'firstlaw', label: 'First Law & Thermodynamic Processes', keywords: ['isothermal', 'adiabatic', 'isobaric', 'isochoric', 'polytropic', 'internal energy', 'work done']},
    {id: 'cyclic', label: 'P-V Diagrams & Cyclic Processes', keywords: ['cyclic', 'cycle', 'p-v', 'indicator', 'graph', 'closed loop']},
    {id: 'carnot', label: 'Heat Engines, Carnot & Refrigerators', keywords: ['carnot', 'efficiency', 'engine', 'refrigerator', 'sink', 'source', 'entropy']},
  ],
  ph_25: [
    {id: 'dimensions', label: 'Dimensional Analysis & Homogeneity', keywords: ['dimension', 'dimensional', 'formula', 'ml', 'planck', 'permittivity', 'permeability']},
    {id: 'errors', label: 'Error Propagation & Measurements', keywords: ['error', 'percentage', 'least count', 'vernier', 'screw', 'significant']},
    {id: 'units', label: 'SI Units & System Conversion', keywords: ['unit', 'si unit', 'system of units', 'fundamental', 'derived']},
  ],
  ph_26: [
    {id: 'ydse', label: 'YDSE & Interference', keywords: ['ydse', 'young', 'slit', 'fringe', 'interference', 'coherent', 'path difference', 'slab']},
    {id: 'diffraction', label: 'Single-Slit Diffraction & Resolving Power', keywords: ['diffraction', 'central maximum', 'resolving', 'rayleigh', 'aperture', 'minima']},
    {id: 'polarisation', label: 'Polarisation, Malus & Brewster Law', keywords: ['polaroid', 'polariz', 'polaris', 'malus', 'brewster', 'unpolarized']},
  ],
  ph_27: [
    {id: 'progressive', label: 'Travelling Waves & Wave Speed', keywords: ['progressive', 'travelling', 'string', 'tension', 'wave equation', 'phase']},
    {id: 'standing', label: 'Standing Waves, Organ Pipes & Beats', keywords: ['organ pipe', 'standing', 'harmonic', 'overtone', 'beat', 'sonometer', 'resonance', 'tuning fork']},
    {id: 'doppler', label: 'Doppler Effect & Sound Intensity', keywords: ['doppler', 'apparent frequency', 'decibel', 'loudness', 'intensity', 'source', 'observer']},
  ],
  ph_28: [
    {id: 'work', label: 'Work Done by Constant & Variable Forces', keywords: ['work done', 'force', 'displacement', 'integral', 'variable force', 'friction']},
    {id: 'energy', label: 'Work-Energy Theorem & Potential Energy', keywords: ['kinetic energy', 'potential energy', 'equilibrium', 'conservative', 'spring', 'conservation']},
    {id: 'power', label: 'Power & Efficiency', keywords: ['power', 'pump', 'engine', 'watt', 'rate of work', 'deliver']},
  ],

  // Chemistry
  ch_0: [
    {id: 'alcohols', label: 'Alcohols: Prep, Dehydration & Oxidation', keywords: ['alcohol', 'lucas', 'dehydration', 'pcc', 'grignard', 'hydroboration', 'ethanol', 'propanol']},
    {id: 'phenols', label: 'Phenols: Acidity, Reimer-Tiemann & Kolbe', keywords: ['phenol', 'reimer', 'kolbe', 'picric', 'aspirin', 'bromine water', 'cumene']},
    {id: 'ethers', label: 'Ethers: Williamson Synthesis & HI Cleavage', keywords: ['ether', 'williamson', 'anisole', 'hi', 'cleavage', 'alkoxy']},
  ],
  ch_1: [
    {id: 'prep', label: 'Preparation & Nucleophilic Addition', keywords: ['rosenmund', 'stephen', 'etard', 'gattermann', 'ozonolysis', 'grignard', 'cyanohydrin', 'acetal']},
    {id: 'condensation', label: 'Aldol, Cannizzaro & Haloform', keywords: ['aldol', 'cannizzaro', 'haloform', 'iodoform', 'perkin', 'benzoin', 'alpha-hydrogen']},
    {id: 'tests', label: 'Reduction, Oxidation & Distinguishing Tests', keywords: ['tollens', 'fehling', 'clemmensen', 'wolff-kishner', '2,4-dnp', 'schiff', 'reduction']},
  ],
  ch_2: [
    {id: 'basicity', label: 'Basicity & Preparation of Amines', keywords: ['basic', 'basicity', 'gabriel', 'hoffmann', 'hofmann', 'phthalimide', 'reduction', 'pkb']},
    {id: 'reactions', label: 'Carbylamine, Hinsberg & Electrophilic Sub.', keywords: ['carbylamine', 'hinsberg', 'aniline', 'acetylation', 'bromination', 'nitration']},
    {id: 'diazonium', label: 'Diazonium Salts & Coupling Reactions', keywords: ['diazonium', 'sandmeyer', 'gattermann', 'azo', 'coupling', 'hno2', 'nano2']},
  ],
  ch_3: [
    {id: 'carbs', label: 'Carbohydrates (Glucose, Disaccharides)', keywords: ['glucose', 'fructose', 'sucrose', 'maltose', 'lactose', 'starch', 'cellulose', 'anomer', 'glycosidic', 'reducing sugar']},
    {id: 'proteins', label: 'Amino Acids, Peptides & Proteins', keywords: ['amino acid', 'peptide', 'protein', 'zwitter', 'isoelectric', 'denaturation', 'essential', 'ninhydrin']},
    {id: 'nucleic', label: 'Nucleic Acids, Vitamins & Enzymes', keywords: ['dna', 'rna', 'vitamin', 'nucleotide', 'nucleoside', 'base', 'thymine', 'uracil', 'enzyme']},
  ],
  ch_4: [
    {id: 'acidity', label: 'Acidity & Preparation of Carboxylic Acids', keywords: ['acidic', 'pka', 'benzoic', 'formic', 'acetic', 'oxidation', 'grignard']},
    {id: 'derivatives', label: 'Esters, Anhydrides, Amides & HVZ', keywords: ['ester', 'esterification', 'hvz', 'decarboxylation', 'amide', 'acyl', 'anhydride', 'saponification']},
  ],
  ch_5: [
    {id: 'vsepr', label: 'VSEPR, Hybridisation & Dipole Moment', keywords: ['hybrid', 'shape', 'geometry', 'vsepr', 'dipole', 'lone pair', 'bond angle', 'planar']},
    {id: 'mot', label: 'Molecular Orbital Theory (MOT)', keywords: ['bond order', 'paramagnetic', 'diamagnetic', 'mot', 'molecular orbital', 'o2', 'n2', 'c2']},
    {id: 'fajan', label: 'Ionic Character, Lattice & H-Bonding', keywords: ['fajan', 'covalent character', 'hydrogen bond', 'lattice', 'born-haber', 'boiling point']},
  ],
  ch_6: [
    {id: 'kp_kc', label: 'Kp, Kc & Reaction Quotient', keywords: ['kp', 'kc', 'equilibrium constant', 'degree of dissociation', 'alpha', 'partial pressure']},
    {id: 'lechatelier', label: 'Le Chatelier Principle & Thermodynamics', keywords: ['le chatelier', 'exothermic', 'endothermic', 'inert gas', 'delta g', 'temperature', 'pressure']},
  ],
  ch_7: [
    {id: 'order', label: 'Rate Law, Order & Half-Life', keywords: ['first order', 'zero order', 'second order', 'half-life', 'half life', 'rate law', 'molecularity']},
    {id: 'arrhenius', label: 'Arrhenius Equation & Activation Energy', keywords: ['arrhenius', 'activation energy', 'catalyst', 'temperature', 'frequency factor', 'collision']},
    {id: 'complex', label: 'Parallel, Sequential & Pseudo-First Order', keywords: ['parallel', 'consecutive', 'pseudo', 'inversion', 'radioactive', 'pressure']},
  ],
  ch_8: [
    {id: 'cft', label: 'VBT, CFT, Magnetic Moment & Colour', keywords: ['cfse', 'crystal field', 'magnetic moment', 'unpaired', 'octahedral', 'tetrahedral', 'spectrochemical', 'high spin', 'low spin', 'colour']},
    {id: 'isomerism', label: 'IUPAC Naming & Isomerism', keywords: ['iupac', 'isomer', 'optical', 'geometrical', 'linkage', 'coordination', 'chelate', 'denticity']},
    {id: 'bonding', label: 'Werner Theory & Metal Carbonyls', keywords: ['werner', 'carbonyl', 'synergic', 'ean', 'back bonding', 'organometallic']},
  ],
  ch_9: [
    {id: 'dblock', label: 'd-Block Trends, Oxidation States & Colour', keywords: ['oxidation state', 'magnetic', 'spin-only', 'transition', 'electrode potential', 'alloy', 'catalytic']},
    {id: 'oxometal', label: 'KMnO4 & K2Cr2O7 Redox Chemistry', keywords: ['kmno4', 'k2cr2o7', 'permanganate', 'dichromate', 'chromate', 'mno4', 'cr2o7']},
    {id: 'fblock', label: 'Lanthanoids & Actinoids', keywords: ['lanthanoid', 'lanthanide', 'actinoid', 'contraction', 'ce', 'eu', 'gd', 'yb', '4f', '5f']},
  ],
  ch_10: [
    {id: 'nernst', label: 'Galvanic Cells, Nernst & Gibbs Energy', keywords: ['nernst', 'emf', 'cell potential', 'electrode potential', 'gibbs', 'equilibrium constant', 'standard']},
    {id: 'conductance', label: 'Conductance & Kohlrausch Law', keywords: ['conductance', 'conductivity', 'molar conductivity', 'kohlrausch', 'cell constant', 'limiting']},
    {id: 'faraday', label: 'Electrolysis, Faraday Laws & Batteries', keywords: ['faraday', 'electrolysis', 'deposited', 'coulomb', 'current', 'battery', 'fuel cell', 'corrosion']},
  ],
  ch_11: [
    {id: 'effects', label: 'Inductive, Resonance & Hyperconjugation', keywords: ['resonance', 'hyperconjugation', 'inductive', 'aromatic', 'huckel', 'stability', 'carbocation', 'carbanion']},
    {id: 'acidbase', label: 'Acidity & Basicity Comparisons', keywords: ['acidic', 'basic', 'pka', 'pkb', 'conjugate']},
    {id: 'iupac', label: 'IUPAC Nomenclature & Reactive Intermediates', keywords: ['iupac', 'radical', 'carbene', 'nucleophile', 'electrophile', 'tautomer']},
  ],
  ch_12: [
    {id: 'sn', label: 'SN1, SN2 & Stereochemistry', keywords: ['sn1', 'sn2', 'inversion', 'racem', 'nucleophilic substitution', 'alkyl halide', 'finkelstein', 'swarts']},
    {id: 'elim', label: 'Elimination (E1, E2) & Saytzeff Rule', keywords: ['elimination', 'alc. koh', 'saytzeff', 'zaitsev', 'dehydrohalogenation', 'wurtz']},
    {id: 'aryl', label: 'Haloarenes & Polyhalogen Compounds', keywords: ['chlorobenzene', 'aryl', 'ddt', 'chloroform', 'freon', 'dow', 'sandmeyer']},
  ],
  ch_13: [
    {id: 'alkanes', label: 'Alkanes: Wurtz, Halogenation & Conformations', keywords: ['alkane', 'wurtz', 'kolbe', 'halogenation', 'conformation', 'staggered', 'eclipsed']},
    {id: 'alkenes', label: 'Alkenes & Alkynes: Addition & Ozonolysis', keywords: ['alkene', 'alkyne', 'ozonolysis', 'markovnikov', 'peroxide', 'lindlar', 'birch', 'hydroboration', 'baeyer']},
    {id: 'aromatic', label: 'Benzene & Electrophilic Aromatic Substitution', keywords: ['benzene', 'friedel', 'nitration', 'sulphonation', 'directing', 'toluene', 'aromatic']},
  ],
  ch_14: [
    {id: 'ph', label: 'pH, Weak Acids/Bases & Hydrolysis', keywords: ['ph', 'poh', 'ka', 'kb', 'hydrolysis', 'weak acid', 'ostwald', 'conjugate']},
    {id: 'buffer', label: 'Buffer Solutions & Indicators', keywords: ['buffer', 'henderson', 'indicator', 'titration', 'equivalence']},
    {id: 'ksp', label: 'Solubility Product (Ksp) & Common Ion', keywords: ['ksp', 'solubility', 'precipitate', 'common ion', 'sparingly']},
  ],
  ch_15: [
    {id: 'structural', label: 'Structural & Tautomerism', keywords: ['structural', 'chain', 'position', 'functional', 'metamer', 'tautomer']},
    {id: 'geometrical', label: 'Geometrical (Cis-Trans / E-Z) & Conformational', keywords: ['geometrical', 'cis', 'trans', 'e-z', 'conformer', 'newman', 'chair']},
    {id: 'optical', label: 'Optical Isomerism, Chiral Centres & R/S', keywords: ['optical', 'chiral', 'enantiomer', 'diastereomer', 'meso', 'racemic', 'dextro']},
  ],
  ch_16: [
    {id: 'group13', label: 'Group 13: Boron, Diborane & Aluminium', keywords: ['boron', 'borax', 'boric', 'diborane', 'b2h6', 'al', 'aluminium', 'thallium', 'inert pair']},
    {id: 'group14', label: 'Group 14: Carbon, Silicon & Silicates', keywords: ['carbon', 'silicon', 'silicate', 'silicone', 'fullerene', 'graphite', 'diamond', 'tin', 'lead']},
  ],
  ch_17: [
    {id: 'group15', label: 'Group 15: Nitrogen & Phosphorus', keywords: ['nitrogen', 'ammonia', 'nitric', 'phosphorus', 'phosphine', 'p4', 'oxoacid', 'h3po']},
    {id: 'group16', label: 'Group 16: Oxygen & Sulphur', keywords: ['oxygen', 'ozone', 'sulphur', 'sulfur', 'h2so4', 'so2', 'peroxo', 'oleum']},
    {id: 'group17_18', label: 'Group 17 (Halogens) & Group 18 (Noble Gases)', keywords: ['halogen', 'chlorine', 'fluorine', 'interhalogen', 'xenon', 'xef', 'noble gas', 'bleaching']},
  ],
  ch_18: [
    {id: 'radii', label: 'Atomic/Ionic Radii & Electronic Config.', keywords: ['radius', 'radii', 'isoelectronic', 'electronic configuration', 'iupac', 'block', 'period']},
    {id: 'ie_ea', label: 'Ionisation Enthalpy & Electron Gain Enthalpy', keywords: ['ionization', 'ionisation', 'electron gain', 'electron affinity']},
    {id: 'en_oxides', label: 'Electronegativity & Nature of Oxides', keywords: ['electronegativity', 'oxide', 'amphoteric', 'acidic', 'basic', 'diagonal']},
  ],
  ch_19: [
    {id: 'purification', label: 'Purification & Chromatography', keywords: ['distillation', 'chromatography', 'sublimation', 'crystallisation', 'steam', 'rf value', 'extraction']},
    {id: 'qualitative', label: 'Lassaigne Test & Qualitative Analysis', keywords: ['lassaigne', 'prussian blue', 'sodium fusion', 'carius', 'kjeldahl', 'dumas', 'liebig']},
    {id: 'salt', label: 'Inorganic Salt & Functional Group Tests', keywords: ['brown ring', 'chromyl', 'nessler', 'cation', 'anion', 'precipitate', 'flame', 'borax bead']},
  ],
  ch_20: [
    {id: 'oxnum', label: 'Oxidation Number & Disproportionation', keywords: ['oxidation number', 'oxidation state', 'disproportionation', 'comproportionation', 'oxidising', 'reducing']},
    {id: 'titration', label: 'Redox Balancing & Volumetric Titrations', keywords: ['equivalent', 'n-factor', 'titration', 'iodometric', 'kmno4', 'oxalate', 'molarity']},
  ],
  ch_21: [
    {id: 'raoult', label: 'Concentration, Henry Law & Raoult Law', keywords: ['raoult', 'henry', 'vapour pressure', 'ideal solution', 'azeotrope', 'molarity', 'molality', 'mole fraction']},
    {id: 'colligative', label: 'Colligative Properties & Osmotic Pressure', keywords: ['boiling point', 'freezing point', 'elevation', 'depression', 'osmotic', 'kb', 'kf', 'molar mass']},
    {id: 'vant', label: 'van’t Hoff Factor & Abnormal Molar Mass', keywords: ['hoff', 'dissociation', 'association', 'dimer', 'electrolyte']},
  ],
  ch_22: [
    {id: 'mole', label: 'Mole Concept, Empirical Formula & % Comp.', keywords: ['mole', 'avogadro', 'empirical', 'molecular formula', 'percentage', 'atomic mass']},
    {id: 'stoich', label: 'Stoichiometry & Limiting Reagent', keywords: ['limiting', 'stoichiometr', 'yield', 'combustion', 'eudiometry', 'excess']},
    {id: 'conc', label: 'Concentration Terms & Titrations', keywords: ['molarity', 'molality', 'normality', 'ppm', 'density', 'dilution', 'w/w', 'w/v']},
  ],
  ch_23: [
    {id: 'bohr', label: 'Bohr Model, Photoelectric & Hydrogen Spectrum', keywords: ['bohr', 'photoelectric', 'rydberg', 'balmer', 'lyman', 'wavelength', 'frequency', 'work function']},
    {id: 'quantum', label: 'de Broglie, Heisenberg & Quantum Numbers', keywords: ['broglie', 'heisenberg', 'uncertainty', 'quantum number', 'orbital', 'node', 'radial', 'angular']},
    {id: 'config', label: 'Electronic Configuration & Filling Rules', keywords: ['aufbau', 'pauli', 'hund', 'spin', 'degenerate', 'configuration', 'magnetic moment']},
  ],
  ch_24: [
    {id: 'firstlaw', label: 'First Law, Work, Heat & Enthalpy', keywords: ['work', 'isothermal', 'adiabatic', 'reversible', 'internal energy', 'delta u', 'delta h', 'cp', 'cv']},
    {id: 'thermochem', label: 'Thermochemistry, Hess Law & Bond Enthalpy', keywords: ['hess', 'combustion', 'formation', 'bond enthalpy', 'bond energy', 'lattice', 'neutralization', 'calorimeter']},
    {id: 'secondlaw', label: 'Entropy, Gibbs Free Energy & Spontaneity', keywords: ['entropy', 'gibbs', 'delta g', 'delta s', 'spontaneous', 'equilibrium']},
  ],

  // Mathematics
  ma_0: [
    {id: 'tangent', label: 'Tangents, Normals & Rate of Change', keywords: ['tangent', 'normal', 'slope', 'rate of change', 'subtangent', 'angle of intersection']},
    {id: 'monotonic', label: 'Monotonicity & Mean Value Theorems', keywords: ['increasing', 'decreasing', 'monotonic', 'rolle', 'lagrange', 'mean value']},
    {id: 'maxima', label: 'Maxima, Minima & Optimization', keywords: ['maximum', 'minimum', 'maxima', 'minima', 'local', 'extrema', 'critical', 'inflection']},
  ],
  ma_1: [
    {id: 'standard', label: 'Area Bounded by Parabolas, Lines & Circles', keywords: ['parabola', 'circle', 'ellipse', 'line', 'bounded', 'region']},
    {id: 'trig_mod', label: 'Area with Modulus, Trig & Greatest Integer', keywords: ['|', 'sin', 'cos', 'max', 'min', 'greatest integer', 'log', 'e^']},
  ],
  ma_2: [
    {id: 'general', label: 'General Term, Independent & Middle Terms', keywords: ['independent', 'coefficient', 'middle term', 'greatest term', 'rational']},
    {id: 'series', label: 'Binomial Coefficient Sums & Identities', keywords: ['^n c', 'nc_', 'sum', 'series', 'sigma', 'c_0', 'c_1']},
    {id: 'remainder', label: 'Divisibility, Remainder & Multinomial', keywords: ['remainder', 'divided by', 'divisible', 'multinomial', 'last digit']},
  ],
  ma_3: [
    {id: 'eq', label: 'Circle Equations, Intercepts & Chords', keywords: ['centre', 'center', 'radius', 'diameter', 'chord', 'intercept', 'locus']},
    {id: 'tangent', label: 'Tangents, Normals & Director Circle', keywords: ['tangent', 'normal', 'pair of tangents', 'chord of contact', 'director']},
    {id: 'family', label: 'Family of Circles, Orthogonality & Radical Axis', keywords: ['orthogonal', 'radical', 'common chord', 'common tangent', 'touches', 'family']},
  ],
  ma_4: [
    {id: 'continuity', label: 'Continuity of Piecewise & Composite Functions', keywords: ['continuous', 'continuity', 'discontinuous']},
    {id: 'diff', label: 'Differentiability & Functional Equations', keywords: ['differentiable', 'differentiability', 'non-differentiable', 'derivative', 'f(x+y)', '|']},
  ],
  ma_5: [
    {id: 'algebra', label: 'Modulus, Argument & Polar/Euler Form', keywords: ['modulus', 'argument', 'arg(', 'conjugate', 'polar', 'amplitude', 'z bar']},
    {id: 'roots', label: 'De Moivre Theorem & Roots of Unity', keywords: ['omega', 'unity', 'cube root', 'nth root', 'de moivre', 'z^']},
    {id: 'geometry', label: 'Argand Plane Geometry & Locus', keywords: ['locus', 'circle', 'triangle', 'argand', 'area', 'collinear', 'distance']},
  ],
  ma_6: [
    {id: 'king', label: 'King / Queen / Periodic Properties', keywords: ['pi/2', 'pi', 'even', 'odd', 'periodic', 'greatest integer', '[x]']},
    {id: 'leibnitz', label: 'Newton-Leibnitz & Limit of a Sum', keywords: ['limit', 'lim', 'sum', 'derivative', 'leibnitz', 'f(x)', 'integral equation']},
    {id: 'eval', label: 'Substitution, Gamma/Walli & Inequalities', keywords: ['substitution', 'inequality', 'ln', 'log', 'e^x', 'tan']},
  ],
  ma_7: [
    {id: 'eval', label: 'Properties & Evaluation of Determinants', keywords: ['determinant', 'det(', 'value of', 'cofactor', 'factor']},
    {id: 'cramer', label: 'System of Linear Equations & Cramer Rule', keywords: ['system of', 'infinite', 'no solution', 'unique solution', 'non-trivial', 'homogeneous', 'consistent']},
  ],
  ma_8: [
    {id: 'variable', label: 'Variable Separable & Homogeneous ODEs', keywords: ['homogeneous', 'separable', 'y/x', 'substitution']},
    {id: 'linear', label: 'Linear ODE (Integrating Factor) & Bernoulli', keywords: ['dy/dx', 'integrating factor', 'linear', 'bernoulli', 'exact']},
    {id: 'geo', label: 'Initial Value Problems & Curve Geometry', keywords: ['passes through', 'curve', 'slope', 'tangent', 'orthogonal', 'y(0)', 'y(1)']},
  ],
  ma_9: [
    {id: 'ellipse', label: 'Ellipse: Eccentricity, Foci & Tangents', keywords: ['ellipse', 'major axis', 'minor axis', 'auxiliary']},
    {id: 'hyperbola', label: 'Hyperbola & Rectangular Hyperbola', keywords: ['hyperbola', 'asymptote', 'conjugate', 'transverse']},
    {id: 'common', label: 'Common Tangents, Chords & Confocal Conics', keywords: ['common tangent', 'confocal', 'latus rectum', 'eccentricity', 'normal', 'focal']},
  ],
  ma_10: [
    {id: 'domain', label: 'Domain, Range & Types of Functions', keywords: ['domain', 'range', 'one-one', 'onto', 'bijective', 'injective', 'surjective']},
    {id: 'composite', label: 'Composite, Inverse & Periodic Functions', keywords: ['inverse', 'f(g(', 'gof', 'fog', 'periodic', 'even', 'odd']},
    {id: 'functional', label: 'Functional Equations & Number of Functions', keywords: ['functional', 'f(x+y)', 'f(xy)', 'number of functions', 'relation', 'equivalence', 'reflexive', 'symmetric']},
  ],
  ma_11: [
    {id: 'sub', label: 'Substitution & Algebraic Manipulation', keywords: ['sqrt', 'polynomial', 'rational', 'partial', '1/(']},
    {id: 'parts', label: 'Integration by Parts & e^x[f(x)+f\'(x)]', keywords: ['e^x', 'log', 'ln', 'tan^-1', 'sin^-1', 'parts']},
    {id: 'trig', label: 'Trigonometric Integrals', keywords: ['sin', 'cos', 'tan', 'sec', 'cosec', 'cot']},
  ],
  ma_12: [
    {id: 'principal', label: 'Principal Values, Domain & Equations', keywords: ['principal', 'domain', 'range', 'number of solutions', 'equation']},
    {id: 'identities', label: 'Sum Identities & Telescoping Series', keywords: ['tan^-1', 'sin^-1', 'cos^-1', 'sum', 'series', 'cot^-1']},
  ],
  ma_13: [
    {id: 'trig_exp', label: 'Algebraic, Trig & Exponential Limits', keywords: ['sin', 'cos', 'tan', 'e^', 'log', 'ln']},
    {id: 'inf', label: '1^∞ Form, Expansion & L-Hopital', keywords: ['1^', 'expansion', 'taylor', 'series', 'alpha', 'beta', 'finite', 'non-zero']},
  ],
  ma_14: [
    {id: 'ops', label: 'Matrix Algebra, Powers & Symmetric Types', keywords: ['transpose', 'symmetric', 'skew', 'orthogonal', 'trace', 'a^n', 'idempotent']},
    {id: 'adj', label: 'Adjoint, Inverse & Determinant Properties', keywords: ['adj', 'adjoint', 'inverse', 'a^-1', 'det(', 'singular']},
    {id: 'cayley', label: 'Cayley-Hamilton & System Solutions', keywords: ['characteristic', 'a^2', 'a^3', 'system', 'solution', 'eigen']},
  ],
  ma_15: [
    {id: 'std', label: 'Standard Parabola, Focus & Focal Chords', keywords: ['focus', 'directrix', 'latus rectum', 'focal chord', 'vertex']},
    {id: 'tangent', label: 'Tangents, Normals & Common Tangents', keywords: ['tangent', 'normal', 'common tangent', 'shortest distance', 'locus']},
  ],
  ma_16: [
    {id: 'arr', label: 'Permutations, Arrangements & Rank of Word', keywords: ['word', 'dictionary', 'rank', 'digit', 'arranged', 'letters', 'vowel']},
    {id: 'comb', label: 'Combinations, Geometry & Distribution', keywords: ['committee', 'team', 'triangle', 'diagonal', 'points', 'distribute', 'identical', 'boxes']},
    {id: 'prob', label: 'Probability, Bayes & Random Variables', keywords: ['probability', 'dice', 'coin', 'card', 'bayes', 'conditional', 'variance', 'mean', 'binomial distribution']},
  ],
  ma_17: [
    {id: 'roots', label: 'Nature of Roots & Vieta Relations', keywords: ['roots', 'alpha', 'beta', 'discriminant', 'real roots', 'sum of', 'product']},
    {id: 'location', label: 'Location of Roots & Common Roots', keywords: ['common root', 'interval', 'lies between', 'greater than', 'less than', 'range of']},
    {id: 'higher', label: 'Higher-Degree & Modulus/Log Equations', keywords: ['|', 'log', 'e^', 'number of real solutions', 'distinct real', 'cubic', 'quartic']},
  ],
  ma_18: [
    {id: 'ap_gp', label: 'AP, GP, HP & Means (AM-GM)', keywords: ['a.p.', 'g.p.', 'arithmetic', 'geometric', 'am', 'gm', 'common difference', 'common ratio']},
    {id: 'agp', label: 'AGP, Telescoping & Special Series', keywords: ['sum of', 'series', 'sigma', 't_n', 's_n', '1/(', 'natural numbers']},
  ],
  ma_19: [
    {id: 'lines', label: 'Line Forms, Distance, Image & Bisectors', keywords: ['perpendicular', 'distance', 'image', 'reflection', 'foot', 'bisector', 'slope']},
    {id: 'triangle', label: 'Triangle Centres (Ortho, Circum, Incentre)', keywords: ['orthocentre', 'circumcentre', 'centroid', 'incentre', 'incenter', 'orthocenter', 'triangle', 'vertices']},
    {id: 'pair', label: 'Pair of Lines, Concurrency & Locus', keywords: ['locus', 'concurrent', 'pair of', 'family', 'area']},
  ],
  ma_20: [
    {id: 'general', label: 'General Solutions & Number of Solutions', keywords: ['number of solutions', 'interval', 'sum of solutions', 'principal', '[0,']},
    {id: 'ineq', label: 'Quadratic-in-Trig & Trigonometric Inequalities', keywords: ['sin^2', 'cos^2', 'tan', 'sec', 'inequality', 'maximum', 'minimum']},
  ],
  ma_21: [
    {id: 'identities', label: 'Compound, Multiple & Sub-Multiple Angles', keywords: ['sin', 'cos', 'tan', 'cot', 'sec', 'cosec', 'pi/']},
    {id: 'maxmin', label: 'Conditional Identities, Heights & Range', keywords: ['tower', 'elevation', 'depression', 'maximum', 'minimum', 'triangle', 'height']},
  ],
  ma_22: [
    {id: 'lines3d', label: '3D Lines, Shortest Distance & Skew Lines', keywords: ['shortest distance', 'skew', 'line', 'direction', 'angle between lines', 'intersect']},
    {id: 'planes', label: 'Planes, Foot of Perpendicular & Image', keywords: ['plane', 'foot', 'image', 'reflection', 'mirror', 'distance from plane', 'coplanar']},
    {id: 'family', label: 'Line-Plane Intersection & Family of Planes', keywords: ['line of intersection', 'projection', 'tetrahedron', 'sphere']},
  ],
  ma_23: [
    {id: 'dot', label: 'Dot Product, Projection & Unit Vectors', keywords: ['dot', 'projection', 'angle', 'perpendicular', 'unit vector', 'modulus', '|a']},
    {id: 'cross', label: 'Cross Product, Area & Moment', keywords: ['cross', 'times', 'area', 'parallelogram', 'triangle', 'parallel']},
    {id: 'triple', label: 'Scalar/Vector Triple Product & Coplanarity', keywords: ['coplanar', 'triple', 'box', 'volume', 'tetrahedron', 'parallelepiped', 'linearly']},
  ],
};

export function getChapterTopics(chId: string, chName: string, _subKey: SubjectKey): TopicDefinition[] {
  const mapped = CHAPTER_TOPICS_MAP[chId];
  if (mapped && mapped.length > 0) {
    return [
      ...mapped,
      {id: 'mixed', label: `Mixed ${chName} Concepts`, keywords: []},
    ];
  }
  return [
    {id: 'core', label: `Core ${chName}`, keywords: []},
    {id: 'mixed', label: `Mixed Applications`, keywords: []},
  ];
}

export function classifyQuestionTopic(q: Pick<EnrichedQuestion, 'chId' | 'chName' | 'subKey' | 'q' | 's' | 'o' | 'snip'>): TopicDefinition {
  const topics = getChapterTopics(q.chId, q.chName, q.subKey);
  const haystack = `${q.snip || ''} ${q.q || ''} ${(q.o || []).join(' ')} ${q.s || ''}`.toLowerCase();

  let bestTopic: TopicDefinition | null = null;
  let bestScore = 0;

  for (const topic of topics) {
    if (topic.keywords.length === 0) continue;
    let score = 0;
    for (const kw of topic.keywords) {
      if (haystack.includes(kw.toLowerCase())) {
        score += kw.length >= 6 ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }

  return bestTopic || topics[topics.length - 1];
}

/**
 * Strips HTML tags and normalizes whitespace/entities into clean readable text/LaTeX
 * for Gemini AI prompts, external AI companion links, and search.
 */
export function extractPlainQuestionText(q: Pick<QuestionRecord, 'q' | 'o' | 't'>): string {
  const cleanHtml = (raw: string): string =>
    (raw || '')
      .replace(/<img[^>]*>/gi, ' [Diagram/Figure included in question] ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<\/tr>/gi, '\n')
      .replace(/<\/td>/gi, ' | ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

  const stem = cleanHtml(q.q);
  if (q.t === 0 && Array.isArray(q.o) && q.o.length > 0) {
    const labels = ['A', 'B', 'C', 'D'];
    const opts = q.o.map((opt, idx) => `(${labels[idx] || idx + 1}) ${cleanHtml(opt)}`).join('\n');
    return `${stem}\n\nOptions:\n${opts}`;
  }
  return `${stem}\n\n(Numerical Value / Integer Type Question)`;
}

export function formatOfficialAnswer(q: Pick<QuestionRecord, 't' | 'k'>): string {
  if (q.t === 0) {
    const labels = ['A', 'B', 'C', 'D'];
    return `Option ${labels[Number(q.k)] ?? String(q.k)}`;
  }
  return String(q.k);
}

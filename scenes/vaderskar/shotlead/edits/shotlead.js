const A = (s, u, d, r, owner, what) => {
  const [x, z] = s.xzAt(u, d);
  return { x: +x.toFixed(2), z: +z.toFixed(2), r, owner, what, shot: s.name, u, d };
};
export default {
  anchors: ({ shore, meadow, chapel }) => ({
    shoreSlab: A(
      shore,
      0.22,
      11,
      4,
      'rock',
      'dominant foreground granite slab, lower left, its top tilted to catch raking sun',
    ),
    shoreLedge: A(shore, 0.85, 13, 3, 'rock', 'secondary broken ledge, lower right'),
    shoreTufts: A(shore, 0.9, 15, 2, 'herbs', 'thrift, chives and grass in the seams on the right'),
    shorePine: A(
      shore,
      1.02,
      30,
      3,
      'trees',
      'wind-bent pine at the right edge behind the boathouse, branches reaching into the top right',
    ),
    shoreJuniper: A(shore, 0.95, 20, 1.5, 'shrubs', 'low wind-pressed juniper on the bank right of the boathouse'),
    meadowTussock: A(meadow, 0.18, 6.5, 1.5, 'grass', 'tall foreground sweep of grass with seed heads, lower left'),
    meadowFlowers: A(meadow, 0.8, 7, 1.2, 'herbs', 'foreground clump of umbels and meadow flowers, lower right'),
    meadowRock: A(meadow, 0.36, 15, 2.5, 'ground', 'low lichen slab breaking through the grass, middle left'),
    meadowJuniper: A(meadow, 0.12, 20, 1.5, 'shrubs', 'juniper group at the left, middle distance'),
    meadowJuniper2: A(meadow, 0.93, 24, 1.5, 'shrubs', 'smaller juniper at the right'),
    meadowCaster: A(
      meadow,
      -0.45,
      12,
      3,
      'trees',
      'off-frame tree to the left whose shadow falls across the lower left foreground',
    ),
    meadowFrame: A(
      meadow,
      1.08,
      14,
      3,
      'trees',
      'tree just off the right edge, a few branches entering the top right corner',
    ),
    chapelFrame: A(
      chapel,
      1.1,
      12,
      3,
      'trees',
      'birch or rowan just off the right edge; branches enter the top right and lay broken shade on the lower right grass',
    ),
    chapelFlowers: A(
      chapel,
      0.25,
      9,
      1.5,
      'herbs',
      'foreground drift of white umbels and tall meadow flowers, lower left',
    ),
    chapelRock: A(chapel, 0.62, 11, 2.2, 'ground', 'lichen-covered slab in the lower middle foreground'),
    chapelJuniper: A(chapel, 0.1, 17, 1.6, 'shrubs', 'juniper and shrub group on the left'),
    chapelPath: A(chapel, 0.55, 15, 1, 'ground', 'narrow worn footpath curving from here toward the chapel steps'),
  }),
  apply({ L, S, shore, meadow, chapel, remove, edit, add, zone, lane }) {
    remove('flagpole0', 'sign6');
    remove('s3', 's4', 's5', 's10', 's11', 's12', 's13', 's17');
    lane('chapel', { from: -3, to: 23, r: 5, side: -1.5, shrubs: 0, trees: 0 });
    lane('meadow', { from: -3, to: 30, r: 6, side: -2, shrubs: 0, trees: 0 });
    lane('shore', { from: -3, to: 20, r: 5, side: -1.5, shrubs: 0, trees: 0 });
  },
};

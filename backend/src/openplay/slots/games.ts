// The nine OpenPlay slots as data. Pays are RELATIVE (shape only): the engine scales and rounds them so the
// exact return is just under 95%. Symbol ids match the frontend art keys (slots/art/<game>.ts).
import { LINES_3X3, LINES_5X3_20, LINES_5X3_5, type SlotDef } from './engine.js';

const three = (pays: number[]) => ({ 3: pays[0] });
const five = (a: number, b: number, c: number) => ({ 3: a, 4: b, 5: c });

export const SLOT_DEFS: SlotDef[] = [
  {
    id: 'coffee-harvest', reels: 3, mode: 'lines', lines: LINES_3X3,
    symbols: [
      { id: 'cherry', name: 'Coffee Cherry', pays: three([2]) },
      { id: 'bean', name: 'Roasted Bean', pays: three([3]) },
      { id: 'leaf', name: 'Tea-Green Leaf', pays: three([5]) },
      { id: 'cup', name: 'Clay Cup', pays: three([10]) },
      { id: 'pot', name: 'Copper Pot', pays: three([20]) },
      { id: 'sun', name: 'Highland Sun', pays: three([60]) }
    ],
    counts: { cherry: 8, bean: 7, leaf: 6, cup: 4, pot: 3, sun: 2 }
  },
  {
    id: 'neon-arcade', reels: 3, mode: 'lines', lines: LINES_3X3,
    symbols: [
      { id: 'token', name: 'Token', pays: three([2]) },
      { id: 'joystick', name: 'Joystick', pays: three([3]) },
      { id: 'heart', name: 'Pixel Heart', pays: three([5]) },
      { id: 'bolt', name: 'Bolt', pays: three([10]) },
      { id: 'crown', name: 'High-Score Crown', pays: three([25]) },
      { id: 'wild', name: 'Neon Wild', pays: {}, kind: 'wild' }
    ],
    counts: { token: 8, joystick: 7, heart: 6, bolt: 4, crown: 3, wild: 2 }
  },
  {
    id: 'pixel-garden', reels: 3, mode: 'lines', lines: LINES_3X3,
    symbols: [
      { id: 'sprout', name: 'Sprout', pays: three([2]) },
      { id: 'carrot', name: 'Carrot', pays: three([3]) },
      { id: 'tulip', name: 'Tulip', pays: three([5]) },
      { id: 'mushroom', name: 'Mushroom', pays: three([10]) },
      { id: 'sunflower', name: 'Sunflower', pays: three([20]) },
      { id: 'gem', name: 'Garden Gem', pays: three([50]) }
    ],
    counts: { sprout: 8, carrot: 7, tulip: 6, mushroom: 4, sunflower: 3, gem: 2 },
    multiplier: { values: [1, 2, 3, 4, 5], weights: [60, 20, 10, 6, 4] }
  },
  {
    id: 'orbit-gems', reels: 3, mode: 'ways',
    symbols: [
      { id: 'quartz', name: 'Quartz', pays: three([1]) },
      { id: 'topaz', name: 'Topaz', pays: three([1.5]) },
      { id: 'emerald', name: 'Emerald', pays: three([2.5]) },
      { id: 'sapphire', name: 'Sapphire', pays: three([3]) },
      { id: 'ruby', name: 'Ruby', pays: three([5]) },
      { id: 'planet', name: 'Ringed Planet', pays: three([12]) }
    ],
    counts: { quartz: 7, topaz: 6, emerald: 5, sapphire: 5, ruby: 4, planet: 3 }
  },
  {
    id: 'volcano-forge', reels: 3, mode: 'ways',
    symbols: [
      { id: 'ember', name: 'Ember', pays: three([1]) },
      { id: 'ore', name: 'Iron Ore', pays: three([1.5]) },
      { id: 'hammer', name: 'Hammer', pays: three([2.5]) },
      { id: 'anvil', name: 'Anvil', pays: three([3]) },
      { id: 'axe', name: 'Forged Axe', pays: three([5]) },
      { id: 'crystal', name: 'Lava Crystal', pays: three([12]) }
    ],
    counts: { ember: 7, ore: 6, hammer: 5, anvil: 5, axe: 4, crystal: 3 },
    multiplier: { values: [1, 2, 3, 5], weights: [64, 20, 10, 6] }
  },
  {
    id: 'deep-reef', reels: 5, mode: 'lines', lines: LINES_5X3_5,
    symbols: [
      { id: 'shell', name: 'Shell', pays: five(5, 12, 40) },
      { id: 'starfish', name: 'Starfish', pays: five(6, 15, 50) },
      { id: 'coral', name: 'Coral', pays: five(8, 20, 75) },
      { id: 'fish', name: 'Reef Fish', pays: five(12, 40, 150) },
      { id: 'seahorse', name: 'Seahorse', pays: five(20, 75, 300) },
      { id: 'pearl', name: 'Pearl', pays: five(40, 150, 800) }
    ],
    counts: { shell: 9, starfish: 8, coral: 7, fish: 5, seahorse: 4, pearl: 2 }
  },
  {
    id: 'desert-caravan', reels: 5, mode: 'lines', lines: LINES_5X3_20,
    symbols: [
      { id: 'date', name: 'Dates', pays: five(5, 12, 40) },
      { id: 'jug', name: 'Water Jug', pays: five(6, 15, 50) },
      { id: 'lamp', name: 'Brass Lamp', pays: five(8, 20, 75) },
      { id: 'compass', name: 'Compass', pays: five(12, 40, 150) },
      { id: 'camel', name: 'Camel', pays: five(20, 80, 400) },
      { id: 'wild', name: 'Desert Sun (wild)', pays: {}, kind: 'wild' },
      { id: 'oasis', name: 'Oasis (scatter)', pays: {}, kind: 'scatter' }
    ],
    counts: { date: 9, jug: 8, lamp: 7, compass: 5, camel: 3, wild: 0, oasis: 2 },
    reelCounts: { 1: { wild: 2 }, 2: { wild: 2 }, 3: { wild: 2 } },
    scatterPays: { 3: 4, 4: 20, 5: 100 }
  },
  {
    id: 'arctic-aurora', reels: 5, mode: 'lines', lines: LINES_5X3_20,
    symbols: [
      { id: 'snowflake', name: 'Snowflake', pays: five(5, 12, 40) },
      { id: 'mitten', name: 'Mitten', pays: five(6, 15, 50) },
      { id: 'fish', name: 'Ice Fish', pays: five(8, 20, 75) },
      { id: 'seal', name: 'Seal', pays: five(12, 40, 150) },
      { id: 'owl', name: 'Snowy Owl', pays: five(20, 80, 400) },
      { id: 'wild', name: 'Igloo (wild)', pays: {}, kind: 'wild' },
      { id: 'aurora', name: 'Aurora (scatter)', pays: {}, kind: 'scatter' }
    ],
    counts: { snowflake: 9, mitten: 8, fish: 7, seal: 5, owl: 3, wild: 0, aurora: 2 },
    reelCounts: { 1: { wild: 2 }, 2: { wild: 2 }, 3: { wild: 2 } },
    freeSpins: { trigger: 3, spins: 8, multiplier: 2 }
  },
  {
    id: 'night-market', reels: 5, mode: 'lines', lines: LINES_5X3_20,
    symbols: [
      { id: 'dumpling', name: 'Dumpling', pays: five(5, 12, 40) },
      { id: 'teacup', name: 'Teacup', pays: five(6, 15, 50) },
      { id: 'fan', name: 'Paper Fan', pays: five(8, 20, 75) },
      { id: 'lantern', name: 'Paper Lantern', pays: five(12, 40, 150) },
      { id: 'koi', name: 'Koi', pays: five(20, 80, 400) },
      { id: 'wild', name: 'Firework (expanding wild)', pays: {}, kind: 'wild' }
    ],
    counts: { dumpling: 9, teacup: 8, fan: 7, lantern: 5, koi: 3, wild: 0 },
    reelCounts: { 1: { wild: 1 }, 2: { wild: 1 }, 3: { wild: 1 } },
    expandingWildReels: [1, 2, 3]
  }
];

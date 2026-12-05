// World 1 solution circuits as literal documents, in the shape Release 0 saved them (two pins, `a` and `b`),
// with the current through every part that toNetlist -> solve gave before pins were named in PART_DEFS.
// Frozen: never regenerate these from newer code.
import type { CircuitDoc } from '../../../lib/circuit/doc'
import type { PartHealth } from '../../../engine/health'

export interface R0Case { name: string; doc: CircuitDoc; health: Record<string, PartHealth>; currents: Record<string, number> }

export const R0_CASES: R0Case[] = [
  {
    name: 'w1-p1 guided',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w1', from: 'bat:a', to: 'l1:a' },
        { id: 'w2', from: 'l1:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -0.2726776949698255,
      l1: 0.27267769496402433,
      w1: 0.27267769496402405,
      w2: 0.27267769496708283,
    },
  },
  {
    name: 'w1-p1 challenge',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
        { id: 'l2', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w3', from: 'bat:a', to: 'l1:a' },
        { id: 'w4', from: 'l1:b', to: 'l2:a' },
        { id: 'w5', from: 'l2:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -0.14283673761613214,
      l1: 0.14283673760704887,
      l2: 0.14283673761005503,
      w3: 0.14283673760704874,
      w4: 0.14283673760862037,
      w5: 0.1428367376132833,
    },
  },
  {
    name: 'w1-p2 guided',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'sw', kind: 'switch', x: 0, y: 0, rotation: 0, params: { closed: false } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w6', from: 'bat:a', to: 'sw:a' },
        { id: 'w7', from: 'sw:b', to: 'l1:a' },
        { id: 'w8', from: 'l1:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -1.2592593634508376e-11,
      sw: 0,
      l1: 6.210854053279036e-12,
      w6: 0,
      w7: 3.1086244689504383e-12,
      w8: 9.325873406851315e-12,
    },
  },
  {
    name: 'w1-p2 guided, closed',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'sw', kind: 'switch', x: 0, y: 0, rotation: 0, params: { closed: true } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w6', from: 'bat:a', to: 'sw:a' },
        { id: 'w7', from: 'sw:b', to: 'l1:a' },
        { id: 'w8', from: 'l1:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -0.27262813522882867,
      sw: 0.2726281352230262,
      l1: 0.2726281352230276,
      w6: 0.272628135223026,
      w7: 0.2726281352230268,
      w8: 0.2726281352263271,
    },
  },
  {
    name: 'w1-p2 challenge',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'sw', kind: 'switch', x: 0, y: 0, rotation: 0, params: { closed: false } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
        { id: 'l2', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w9', from: 'bat:a', to: 'sw:a' },
        { id: 'w10', from: 'sw:b', to: 'l1:a' },
        { id: 'w11', from: 'l1:b', to: 'l2:a' },
        { id: 'w12', from: 'l2:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -1.8904877663317166e-11,
      sw: 0,
      l1: 6.210809644358051e-12,
      l2: 1.2523582171297677e-11,
      w9: 0,
      w10: 3.1086244689504383e-12,
      w11: 9.325873406851315e-12,
      w12: 1.5987211554602254e-11,
    },
  },
  {
    name: 'w1-p2 challenge, closed',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'sw', kind: 'switch', x: 0, y: 0, rotation: 0, params: { closed: true } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
        { id: 'l2', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w9', from: 'bat:a', to: 'sw:a' },
        { id: 'w10', from: 'sw:b', to: 'l1:a' },
        { id: 'w11', from: 'l1:b', to: 'l2:a' },
        { id: 'w12', from: 'l2:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -0.14282313735547003,
      sw: 0.14282313734638563,
      l1: 0.14282313734638633,
      l2: 0.14282313734939275,
      w9: 0.14282313734638546,
      w10: 0.14282313734638588,
      w11: 0.1428231373477029,
      w12: 0.14282313735236585,
    },
  },
  {
    name: 'w1-p3 guided',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'btn', kind: 'button', x: 0, y: 0, rotation: 0, params: { closed: false } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w13', from: 'bat:a', to: 'btn:a' },
        { id: 'w14', from: 'btn:b', to: 'l1:a' },
        { id: 'w15', from: 'l1:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -1.2588596831619725e-11,
      btn: 0,
      l1: 6.207301339600235e-12,
      w13: 0,
      w14: 3.1086244689504383e-12,
      w15: 9.769962616701378e-12,
    },
  },
  {
    name: 'w1-p3 guided, closed',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'btn', kind: 'button', x: 0, y: 0, rotation: 0, params: { closed: true } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w13', from: 'bat:a', to: 'btn:a' },
        { id: 'w14', from: 'btn:b', to: 'l1:a' },
        { id: 'w15', from: 'l1:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -0.27262813522882823,
      btn: 0.27262813522302626,
      l1: 0.27262813522302765,
      w13: 0.27262813522302604,
      w14: 0.2726281352230268,
      w15: 0.2726281352263271,
    },
  },
  {
    name: 'w1-p3 challenge',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'btn', kind: 'button', x: 0, y: 0, rotation: 0, params: { closed: false } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
        { id: 'l2', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w16', from: 'bat:a', to: 'btn:a' },
        { id: 'w17', from: 'btn:b', to: 'l1:a' },
        { id: 'w18', from: 'btn:b', to: 'l2:a' },
        { id: 'w19', from: 'l1:b', to: 'bat:b' },
        { id: 'w20', from: 'l2:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -1.7684076425439343e-11,
      btn: 0,
      l1: 4.5212722454834875e-12,
      l2: 4.521227836562503e-12,
      w16: 0,
      w17: 1.3322676295501878e-12,
      w18: 1.3322676295501878e-12,
      w19: 7.549516567451064e-12,
      w20: 7.993605777301127e-12,
    },
  },
  {
    name: 'w1-p3 challenge, closed',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'btn', kind: 'button', x: 0, y: 0, rotation: 0, params: { closed: true } },
        { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
        { id: 'l2', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w16', from: 'bat:a', to: 'btn:a' },
        { id: 'w17', from: 'btn:b', to: 'l1:a' },
        { id: 'w18', from: 'btn:b', to: 'l2:a' },
        { id: 'w19', from: 'l1:b', to: 'bat:b' },
        { id: 'w20', from: 'l2:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -0.49975012494340865,
      btn: 0.49975012493635235,
      l1: 0.249875062468178,
      l2: 0.249875062468178,
      w16: 0.49975012493635196,
      w17: 0.24987506246817656,
      w18: 0.24987506246817656,
      w19: 0.24987506247065028,
      w20: 0.24987506247065028,
    },
  },
  {
    name: 'w1-p4 guided',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 9 } },
        { id: 'led', kind: 'led', x: 0, y: 0, rotation: 0, params: { color: 'red' } },
      ],
      wires: [
        { id: 'w21', from: 'bat:a', to: 'led:a' },
        { id: 'w22', from: 'led:b', to: 'bat:b' },
      ],
    },
    health: { led: { popped: true, overloadedMs: 600 } },
    currents: {
      bat: -8.999911926821369e-12,
    },
  },
  {
    name: 'w1-p4 challenge',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 9 } },
        { id: 'led', kind: 'led', x: 0, y: 0, rotation: 0, params: { color: 'red' } },
      ],
      wires: [
        { id: 'w23', from: 'bat:a', to: 'led:b' },
        { id: 'w24', from: 'led:a', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -2.702638113305511e-11,
      led: -9.00001519476609e-12,
      w23: 9.000015194766078e-12,
      w24: 1.7763568394002505e-11,
    },
  },
  {
    name: 'w1-p5 guided',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 9 } },
        { id: 'r', kind: 'resistor', x: 0, y: 0, rotation: 0, params: { ohms: 330 } },
        { id: 'led', kind: 'led', x: 0, y: 0, rotation: 0, params: { color: 'red' } },
      ],
      wires: [
        { id: 'w25', from: 'bat:a', to: 'r:a' },
        { id: 'w26', from: 'r:b', to: 'led:a' },
        { id: 'w27', from: 'led:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -0.021674032786521913,
      r: 0.021674032754996374,
      led: 0.021674032769274723,
      w25: 0.02167403275499635,
      w26: 0.02167403276231994,
      w27: 0.02167403277830715,
    },
  },
  {
    name: 'w1-p5 challenge',
    doc: {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 9 } },
        { id: 'r', kind: 'resistor', x: 0, y: 0, rotation: 0, params: { ohms: 1000 } },
        { id: 'led', kind: 'led', x: 0, y: 0, rotation: 0, params: { color: 'red' } },
      ],
      wires: [
        { id: 'w28', from: 'bat:a', to: 'r:a' },
        { id: 'w29', from: 'r:b', to: 'led:a' },
        { id: 'w30', from: 'led:b', to: 'bat:b' },
      ],
    },
    health: {},
    currents: {
      bat: -0.0072380531240048285,
      r: 0.007238053091708598,
      led: 0.007238053106330037,
      w28: 0.007238053091708592,
      w29: 0.007238053099101194,
      w30: 0.007238053115088405,
    },
  },
]

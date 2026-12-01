'use strict';

const RULE_FLAGS = ['race', 'resources', 'migration', 'forgiveness', 'bellyOn', 'aging', 'selection', 'hueOn', 'wrap', 'gradual', 'memory', 'tragedy', 'mini', 'shock', 'progressive', 'kinds', 'dividing', 'eating', 'conversion', 'soilMemory', 'thrift'];
const BLOCK_SIZE = 256;
const ZERO = 0, CONSTANT = 1, RAW = 2, TWO_VALUES = 3, EXCEPTIONS = 4, BITS = 5;

// Separate byte planes so the high bytes of ages, counters and deadlines compress independently.
// Each 256-site block of a plane takes the cheapest of: one repeated byte, a common byte plus the
// positions of exceptions, a two-value bit mask, small numbers packed at the bit width they need
// (food 0-10 takes 4 bits), or raw bytes.
function packFields(fields, keys = SITE_ARRAYS) {
  let capacity = 0;
  for (const key of keys) {
    const field = fields[key];
    capacity += field.byteLength + field.BYTES_PER_ELEMENT * (2 + 3 * Math.ceil(field.length / BLOCK_SIZE));
  }
  const out = new Uint8Array(capacity), counts = new Uint16Array(256);
  let cursor = 0;
  for (const key of keys) {
    const field = fields[key], width = field.BYTES_PER_ELEMENT;
    for (let shift = 0; shift < 8 * width; shift += 8) {
      const first = (field[0] >>> shift) & 255;
      let different = 1;
      while (different < field.length && ((field[different] >>> shift) & 255) === first) different++;
      if (different === field.length) {
        out[cursor++] = CONSTANT; out[cursor++] = first;
        continue;
      }
      out[cursor++] = RAW; // a plane made up of individually encoded blocks
      for (let start = 0; start < field.length; start += BLOCK_SIZE) {
        const end = Math.min(start + BLOCK_SIZE, field.length), size = end - start;
        counts.fill(0);
        let mode = 0, distinct = 0, other = 0, low = 255, high = 0, firstValue = (field[start] >>> shift) & 255;
        for (let i = start; i < end; i++) {
          const v = (field[i] >>> shift) & 255;
          if (counts[v]++ === 0) distinct++;
          if (counts[v] > counts[mode]) mode = v;
          if (v !== firstValue) other = v;
          if (v < low) low = v;
          if (v > high) high = v;
        }
        if (distinct === 1) {
          out[cursor++] = mode ? CONSTANT : ZERO;
          if (mode) out[cursor++] = mode;
          continue;
        }
        const exceptions = size - counts[mode];
        const bits = 32 - Math.clz32(high - low);
        const costs = [
          3 + 2 * exceptions,                                   // EXCEPTIONS
          distinct === 2 ? 3 + Math.ceil(size / 8) : Infinity,  // TWO_VALUES
          bits < 8 ? 3 + Math.ceil(size * bits / 8) : Infinity, // BITS
          1 + size                                              // RAW
        ];
        const best = costs.indexOf(Math.min(...costs));
        if (best === 0) {
          out[cursor++] = EXCEPTIONS; out[cursor++] = mode; out[cursor++] = exceptions;
          for (let i = start; i < end; i++) {
            const v = (field[i] >>> shift) & 255;
            if (v !== mode) { out[cursor++] = i - start; out[cursor++] = v; }
          }
        } else if (best === 1) {
          out[cursor++] = TWO_VALUES; out[cursor++] = firstValue; out[cursor++] = other;
          for (let i = start; i < end; i++) {
            if (((field[i] >>> shift) & 255) !== firstValue)
              out[cursor + ((i - start) >>> 3)] |= 1 << ((i - start) & 7);
          }
          cursor += Math.ceil(size / 8);
        } else if (best === 2) {
          out[cursor++] = BITS; out[cursor++] = low; out[cursor++] = bits;
          let bit = 0;
          for (let i = start; i < end; i++, bit += bits) {
            const v = ((field[i] >>> shift) & 255) - low, at = cursor + (bit >>> 3), off = bit & 7;
            out[at] |= v << off;
            if (off + bits > 8) out[at + 1] |= v >>> (8 - off);
          }
          cursor += Math.ceil(size * bits / 8);
        } else {
          out[cursor++] = RAW;
          for (let i = start; i < end; i++) out[cursor++] = (field[i] >>> shift) & 255;
        }
      }
    }
  }
  return out.slice(0, cursor);
}

function unpackFields(fields, bytes, keys = SITE_ARRAYS) {
  let cursor = 0;
  for (const key of keys) {
    const field = fields[key], width = field.BYTES_PER_ELEMENT;
    field.fill(0);
    for (let shift = 0; shift < width * 8; shift += 8) {
      if (bytes[cursor++] === CONSTANT) {
        const word = bytes[cursor++] << shift;
        if (word) for (let i = 0; i < field.length; i++) field[i] |= word;
        continue;
      }
      for (let start = 0; start < field.length; start += BLOCK_SIZE) {
        const end = Math.min(start + BLOCK_SIZE, field.length), kind = bytes[cursor++];
        if (kind === ZERO) continue;
        if (kind === RAW) {
          for (let i = start; i < end; i++) field[i] |= bytes[cursor++] << shift;
        } else if (kind === TWO_VALUES) {
          const a = bytes[cursor++] << shift, b = bytes[cursor++] << shift;
          for (let i = start; i < end; i++) {
            const offset = i - start;
            field[i] |= bytes[cursor + (offset >>> 3)] & (1 << (offset & 7)) ? b : a;
          }
          cursor += Math.ceil((end - start) / 8);
        } else if (kind === BITS) {
          const low = bytes[cursor++], bits = bytes[cursor++], mask = (1 << bits) - 1;
          let bit = 0;
          for (let i = start; i < end; i++, bit += bits) {
            const at = cursor + (bit >>> 3), off = bit & 7;
            const v = ((bytes[at] | (bytes[at + 1] << 8)) >>> off) & mask;
            field[i] |= (v + low) << shift;
          }
          cursor += Math.ceil((end - start) * bits / 8);
        } else {
          const base = bytes[cursor++];
          if (base) for (let i = start; i < end; i++) field[i] |= base << shift;
          if (kind === EXCEPTIONS) {
            const count = bytes[cursor++];
            for (let n = 0; n < count; n++) {
              const i = start + bytes[cursor++];
              field[i] ^= (base ^ bytes[cursor++]) << shift;
            }
          }
        }
      }
    }
  }
}

// Land capacity follows from the land seed alone, so checkpoints keep only the seed
// (a capacity map that does not match its seed is stored in full).
const landCache = new Map();
function landFor(seed) {
  if (seed === null) return null;
  const key = SIDE + ':' + WRAP + ':' + seed;
  if (!landCache.has(key)) {
    const ground = new Colony(); ground.setLand(seed);
    if (landCache.size > 8) landCache.delete(landCache.keys().next().value);
    landCache.set(key, ground.cap);
  }
  return landCache.get(key);
}
function capMatchesSeed(sim) {
  const land = landFor(sim.landSeed);
  for (let i = 0; i < AREA; i++) if (sim.cap[i] !== (land ? land[i] : CAPACITY)) return false;
  return true;
}
const PACKED_WITHOUT_CAP = SITE_ARRAYS.filter(key => key !== 'cap');

function checkpoint(sim) {
  // Only the rest still to come matters: a deadline that has passed acts like 0, so it is stored as 0.
  const fields = {...Object.fromEntries(SITE_ARRAYS.map(key => [key, sim[key]])), ready: new Uint32Array(AREA)};
  for (let i = 0; i < AREA; i++) if (sim.ready[i] > sim.season) fields.ready[i] = sim.ready[i] - sim.season;
  const ownCap = !capMatchesSeed(sim);
  return {
    bytes: packFields(fields, ownCap ? SITE_ARRAYS : PACKED_WITHOUT_CAP), ownCap,
    turn: sim.turn, seed: sim.seed, season: sim.season, nextTragedy: sim.nextTragedy, nextMini: sim.nextMini, nextShock: sim.nextShock,
    landSeed: sim.landSeed, layout: sim.layout, stats: {...sim.stats},
    rules: Object.fromEntries(RULE_FLAGS.map(key => [key, sim[key]])),
    traits: structuredClone(sim.traits)
  };
}

function restoreCheckpoint(point) {
  const sim = new Colony();
  sim.wrap = point.rules.wrap; // the land of a seed depends on Wrap edges
  if (!point.ownCap) { const land = landFor(point.landSeed); if (land) sim.cap.set(land); else sim.cap.fill(CAPACITY); }
  unpackFields(sim, point.bytes, point.ownCap ? SITE_ARRAYS : PACKED_WITHOUT_CAP);
  for (let i = 0; i < AREA; i++) if (sim.ready[i]) sim.ready[i] += point.season;
  Object.assign(sim, point.rules, {
    seed: point.seed, turn: point.turn, season: point.season, nextTragedy: point.nextTragedy || 0, nextMini: point.nextMini || 0, nextShock: point.nextShock || 0, landSeed: point.landSeed,
    layout: point.layout, stats: {...point.stats}, traits: structuredClone(point.traits)
  });
  return sim;
}

function applyDecision(sim, event) {
  if (event.type === 'rule') {
    sim[event.key] = event.value;
    if (event.key === 'resources' && event.value)
      for (let i = 0; i < AREA; i++) if (sim.board[i]) sim.ready[i] = 0;
  } else if (event.type === 'land') {
    sim.setLand(event.seed);
  } else if (event.type === 'traits') {
    sim.traits[event.culture] = {...event.value};
  } else if (event.type === 'paint') {
    // Hand of God: cells placed or erased by hand, replayed in the same order (and so with the same clocks).
    for (const [i, c] of event.cells) sim.paint(i, c);
  }
}

class TurnHistory {
  constructor(interval = 32, budget = 8 * 1024 * 1024) {
    this.interval = interval;
    this.budget = budget;
  }

  reset(sim) {
    this.stride = this.interval;
    this.points = [checkpoint(sim)];
    this.bytes = this.points[0].bytes.length;
    this.last = sim.turn;
    this.decisions = new Map();
  }

  trimBudget() {
    // Thin evenly across the whole run. Its first state always stays reachable.
    while ((this.bytes > this.budget || this.points.length > 256) && this.points.length > 1) {
      this.stride *= 2;
      this.points = this.points.filter((point, i) => i === 0 || point.turn % this.stride === 0);
      this.bytes = this.points.reduce((sum, point) => sum + point.bytes.length, 0);
    }
  }

  advance(sim) {
    sim.step();
    if (sim.turn <= this.last) {
      for (const event of this.decisions.get(sim.turn) || []) applyDecision(sim, event);
      return;
    }
    this.last = sim.turn;
    if (sim.turn % this.stride === 0) {
      const point = checkpoint(sim);
      this.points.push(point);
      this.bytes += point.bytes.length;
      this.trimBudget();
    }
  }

  // Records a decision at the current turn (applying it unless the caller already did) and,
  // if the turn lies in the past, replaces the recorded future with a new branch.
  edit(sim, event, applied = false) {
    if (sim.turn < this.last) {
      this.last = sim.turn;
      while (this.points.at(-1).turn > sim.turn) this.bytes -= this.points.pop().bytes.length;
      for (const turn of this.decisions.keys()) if (turn > sim.turn) this.decisions.delete(turn);
    }
    if (!applied) applyDecision(sim, event);
    if (!this.decisions.has(sim.turn)) this.decisions.set(sim.turn, []);
    this.decisions.get(sim.turn).push(event);
    if (this.points.at(-1).turn === sim.turn) {
      const old = this.points.pop(), point = checkpoint(sim);
      this.points.push(point);
      this.bytes += point.bytes.length - old.bytes.length;
      this.trimBudget();
    }
  }

  handTurns() {
    const turns = [];
    for (const [turn, events] of this.decisions) if (turn <= this.last && events.some(e => e.type === 'paint')) turns.push(turn);
    return turns;
  }

  async seek(turn, yieldFrame, cancelled) {
    if (!Number.isInteger(turn) || turn < this.points[0].turn || turn > this.last)
      throw new RangeError('Turn outside the recorded run');
    let lo = 0, hi = this.points.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (this.points[mid].turn <= turn) lo = mid;
      else hi = mid;
    }
    const sim = restoreCheckpoint(this.points[lo]);
    let deadline = performance.now() + 12;
    while (sim.turn < turn) {
      this.advance(sim);
      if (performance.now() >= deadline && sim.turn < turn) {
        await yieldFrame();
        if (cancelled()) return null;
        deadline = performance.now() + 12;
      }
    }
    return sim;
  }
}

// Reads the MakeHuman base mesh (public domain, CC0) and mixes its shape targets into
// the fairy's head. Get it from https://github.com/makehumancommunity/makehuman

import { readFileSync } from 'node:fs';

const both = (name, amount) => [[name.replace('*', 'l'), amount], [name.replace('*', 'r'), amount]];

/** Which shapes make her face, and how much of each. */
export const LOOK = [
  ['macrodetails/caucasian-female-young', 0.8],
  ['macrodetails/asian-female-young', 0.2],
  ['macrodetails/universal-female-young-averagemuscle-averageweight', 1],
  ['macrodetails/proportions/female-young-averagemuscle-averageweight-idealproportions', 0.8],
  ['head/head-oval', 0.5],
  ['head/head-invertedtriangular', 0.25],
  ['chin/chin-width-decr', 0.45],
  ['chin/chin-triangle', 0.3],
  ['nose/nose-scale-horiz-decr', 0.4],
  ['nose/nose-scale-depth-decr', 0.15],
  ['nose/nose-point-width-decr', 0.25],
  ['nose/nose-point-up', 0.25],
  ['nose/nose-curve-concave', 0.2],
  ['mouth/mouth-scale-horiz-decr', 0.1],
  ['mouth/mouth-upperlip-volume-incr', 0.15],
  ['mouth/mouth-lowerlip-volume-incr', 0.2],
  ['mouth/mouth-cupidsbow-incr', 0.2],
  ['mouth/mouth-angles-up', 0.3],
  ...both('eyes/*-eye-scale-incr', 1.0),
  ...both('eyes/*-eye-height2-incr', 0.75),
  ...both('eyes/*-eye-corner2-up', 0.4),
  ...both('eyes/*-eye-bag-decr', 0.5),
  ...both('cheek/*-cheek-bones-incr', 0.25),
  ...both('cheek/*-cheek-volume-incr', 0.25),
  ['eyebrows/eyebrows-trans-up', 0.3],
  ['neck/neck-scale-horiz-decr', 0.5],
  ['neck/neck-scale-depth-decr', 0.4],
];
const expression = (...names) => names.map(([name, amount]) => [`expression/units/caucasian/${name}`, amount]);
/** How the face can move. */
export const MOVES = {
  blink: expression(['eye-left-closure', 1], ['eye-right-closure', 1]),
  smile: expression(['mouth-corner-puller', 0.45], ['mouth-elevation', 0.10]),
  purse: expression(['mouth-pursing', 0.42], ['mouth-open', 0.07]),
  brow: expression(['eyebrows-left-inner-up', 0.45], ['eyebrows-right-inner-up', 0.45], ['eyebrows-left-up', 0.5], ['eyebrows-right-up', 0.5]),
};

export class Human {
  constructor(folder) {
    this.folder = `${folder}/makehuman/data`;
    this.base = [];
    this.groups = {};
    let group;
    for (const line of readFileSync(`${this.folder}/3dobjs/base.obj`, 'utf8').split('\n')) {
      const [kind, ...rest] = line.trim().split(/\s+/);
      if (kind === 'v') this.base.push(rest.map(Number));
      else if (kind === 'g') group = this.groups[rest[0]] ??= [];
      else if (kind === 'f') group.push(rest.map((corner) => parseInt(corner, 10) - 1));
    }
  }

  /** The moves of one target, for the points that it moves. */
  target(name) {
    return readFileSync(`${this.folder}/targets/${name}.target`, 'utf8').split('\n')
      .filter((line) => line && line[0] !== '#').map((line) => line.trim().split(/\s+/).map(Number)).filter((row) => row.length === 4);
  }

  /** Adds targets up into one move for every point. */
  sum(recipe) {
    const total = this.base.map(() => [0, 0, 0]);
    for (const [name, amount] of recipe) for (const [i, ...move] of this.target(name)) move.forEach((v, c) => (total[i][c] += v * amount));
    return total;
  }
}

/**
 * Splits every four-sided face into four and rounds the shape off (Catmull and Clark).
 * `values` holds a list of numbers for each point; all of them are smoothed alike.
 */
export function smoother(faces, values) {
  const wide = values.find(Boolean).length;
  const out = values.map((v) => v && [...v]);
  const mean = (list) => Array.from({ length: wide }, (_, c) => list.reduce((s, v) => s + v[c], 0) / list.length);
  const edges = new Map();
  const near = new Map(); // for each old point: the middles of its faces and edges
  const at = (i) => near.get(i) ?? near.set(i, { faces: [], edges: [], rim: [] }).get(i);
  const middles = faces.map((face) => {
    const middle = mean(face.map((i) => values[i]));
    out.push(middle);
    face.forEach((a, k) => {
      const b = face[(k + 1) % face.length];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (!edges.has(key)) edges.set(key, { ends: [a, b], faces: [] });
      edges.get(key).faces.push(middle);
      at(a).faces.push(middle);
    });
    return out.length - 1;
  });
  for (const edge of edges.values()) {
    const [a, b] = edge.ends;
    const half = mean([values[a], values[b]]);
    edge.id = out.length;
    out.push(edge.faces.length === 2 ? mean([values[a], values[b], ...edge.faces]) : half);
    for (const i of edge.ends) at(i)[edge.faces.length === 2 ? 'edges' : 'rim'].push(half);
  }
  for (const [i, { faces: f, edges: e, rim }] of near) {
    if (rim.length) out[i] = mean([...rim.slice(0, 2), values[i], values[i]]);
    else {
      const [q, r, n] = [mean(f), mean(e), f.length];
      out[i] = values[i].map((v, c) => (q[c] + 2 * r[c] + (n - 3) * v) / n);
    }
  }
  const quads = faces.flatMap((face, k) => face.map((a, j) => {
    const id = (b) => edges.get(a < b ? `${a},${b}` : `${b},${a}`).id;
    return [a, id(face[(j + 1) % face.length]), middles[k], id(face[(j + face.length - 1) % face.length])];
  }));
  return { faces: quads, values: out };
}

// Who hops where, who eats whom, and what happens when a frog outgrows the cat.

import { Vector3 } from 'three';
import { CAT_SIZE } from './cat.js';
import { smooth } from './frog.js';
import { heightAt } from './land.js';
import { CAT_HEAD } from './skeleton.js';
import { common } from './world-glsl.js';

const { sin, cos, hypot, min, max, atan2, random, PI } = Math;
export const MOST = 14; // little frogs at once
export const HAIRY = 3; // hairy ones resting in the mist
const HOME = 3.3; // how far from the middle the frogs roam
/** Once a frog is this big, the cat is next. */
export const BIGGER_THAN_CAT = CAT_SIZE * 1.28;
const PINK = [1, 0.62, 0.72];
const WHITE = [1, 0.98, 0.96];
const ORANGE = [1, 0.5, 0.14];
/** Resting places in the mist: x, z, which way to face. */
const MIST = [[-3.4, -3.1, 0.75], [3.3, -3.2, -0.7], [0.4, -4.7, 0.05]];
const between = (a, b) => a + random() * (b - a);
const [v, w] = [new Vector3(), new Vector3()];

export class Story {
  constructor(make, cat, tongue, fluff, trodden) {
    this.frogs = Array.from({ length: MOST + HAIRY + 1 }, make);
    this.cat = cat;
    this.tongue = tongue;
    this.fluff = fluff;
    this.trodden = trodden;
    this.wanted = 8;
    this.hairs = 1; // share of the long hair to draw
    this.appetite = 1;
    this.interest = new Vector3(0, 0.45, 0);
    this.face = new Vector3(0, 0.8, 0); // what to look at from close by
    this.span = 1;
    this.view = 0; // the side people are watching from
    this.restart(true);
  }

  restart(first = false) {
    for (const frog of this.frogs) {
      if (first || frog.pull) {
        frog.mind = 'off';
        frog.group.visible = false;
      } else if (frog.mind !== 'off') this.#sink(frog);
    }
    if (!first && !this.catGone) this.fluff.burst(this.cat.place.clone().setY(this.cat.place.y + 0.4), WHITE, 70, 0.055, 1.3);
    this.meal = null;
    this.tongue.hide();
    this.nextMeal = 7;
    this.nextFrog = 0;
    this.hero = null; // the hairy one, while it is still in the middle
    this.catGone = !first;
    this.nextCat = first ? 0 : 1.6;
    this.nextPose = 6;
    if (first) {
      this.cat.settle(0, 0, 0.55);
      this.cat.rise = 1;
      for (let i = 0; i < this.wanted; i++) this.#hatch(1);
    }
  }

  /** Draws less of everybody's hair, for slower computers. */
  thin(share) {
    this.hairs = share;
    this.cat.thin(share);
    for (const frog of this.frogs) frog.thin(frog.spot && frog !== this.hero ? share * 0.4 : share);
  }

  get little() { return this.frogs.filter(({ mind }) => ['idle', 'eater', 'food'].includes(mind)); }

  /** Whether something of this size fits at x, z. */
  #free(x, z, size, self) {
    if (!this.catGone) {
      // The cat is longer than it is wide.
      const [dx, dz] = [x - this.cat.place.x, z - this.cat.place.z];
      const [s, c] = [sin(this.cat.heading), cos(this.cat.heading)];
      if (hypot((dx * c - dz * s) / (0.62 + size * 0.5), (dx * s + dz * c) / (1.08 + size * 0.5)) < 1) return false;
    }
    return this.frogs.every((frog) => {
      if (frog === self || frog.mind === 'off' || frog.mind === 'sinking') return true;
      const at = frog.hop ? frog.hop.to : frog.place;
      return hypot(at.x - x, at.z - z) > (frog.size + size) * 0.52;
    });
  }

  #hatch(rise = 0) {
    const frog = this.frogs.find(({ mind }) => mind === 'off');
    if (!frog) return;
    for (let i = 0; i < 40; i++) {
      const [a, r] = [random() * 2 * PI, between(1.2, HOME)];
      const [x, z] = [r * sin(a), r * cos(a)];
      const size = between(0.31, 0.45);
      if (!this.#free(x, z, size, frog)) continue;
      frog.appear(x, z, random() * 6.283, size);
      frog.thin(this.hairs);
      frog.rise = rise;
      frog.mind = 'idle';
      frog.next = between(0.6, 4);
      if (!rise) this.fluff.burst(v.copy(frog.place).setY(frog.place.y + 0.2), PINK, 7, 0.03, 0.5);
      return;
    }
  }

  #sink(frog) {
    frog.mind = 'sinking';
    frog.going = true;
    frog.wantLounge = 0;
  }

  /** One hop towards a place, going round whatever is in the way. Stops `gap` short. */
  #stepTowards(frog, x, z, gap = 0) {
    const [dx, dz] = [x - frog.place.x, z - frog.place.z];
    const far = hypot(dx, dz) - gap;
    const straight = atan2(dx, dz);
    const stride = min(far, 0.75 + 0.75 * frog.size);
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.4, -2.4]) {
      const long = turn ? max(stride, 0.7) : stride;
      const [tx, tz] = [frog.place.x + sin(straight + turn) * long, frog.place.z + cos(straight + turn) * long];
      if (!this.#free(tx, tz, frog.size, frog)) continue;
      frog.leap(tx, tz);
      return;
    }
    // Boxed in: over the top it goes.
    frog.leap(frog.place.x + sin(straight) * stride, frog.place.z + cos(straight) * stride);
  }

  /** Starts a meal soon, by this frog if one is given. */
  feed(frog = null) {
    if (this.meal) return;
    this.nextMeal = 0;
    this.chosen = frog?.mind === 'idle' ? frog : null;
  }

  /** Sends the nearest little frog hopping there. */
  call(x, z) {
    const r = hypot(x, z);
    if (r > HOME + 1) [x, z] = [(x / r) * (HOME + 1), (z / r) * (HOME + 1)];
    const near = this.frogs.filter((frog) => frog.mind === 'idle' && !frog.busy).sort((a, b) => a.place.distanceTo(v.set(x, 0, z)) - b.place.distanceTo(v))[0];
    if (near) this.#stepTowards(near, x, z);
  }

  /** Wakes the cat, or rolls it over. */
  stroke() {
    const { cat } = this;
    if (cat.wantNap) cat.wantNap = 0;
    else cat.wantRoll = cat.wantRoll ? 0 : 1;
    this.nextPose = 9;
  }

  #plan() {
    const idle = this.frogs.filter((frog) => frog.mind === 'idle' && frog.rise === 1);
    const eater = this.chosen ?? (random() < 0.8 ? idle.reduce((a, b) => (b.wantSize > (a?.wantSize ?? 0) ? b : a), null) : idle[Math.floor(random() * idle.length)]);
    this.chosen = null;
    if (!eater) return;
    if (eater.wantSize > BIGGER_THAN_CAT) {
      if (this.catGone || this.cat.rise < 1) return;
      this.meal = { eater, food: this.cat, cat: true, part: 'approach', t: 0, place: this.#beside(eater) };
      eater.mind = 'eater';
      return;
    }
    const food = idle.filter((frog) => frog !== eater && frog.wantSize < eater.wantSize * 1.02)
      .sort((a, b) => a.place.distanceTo(eater.place) - b.place.distanceTo(eater.place))[0];
    if (!food) return;
    this.meal = { eater, food, cat: false, part: 'approach', t: 0 };
    eater.mind = 'eater';
    food.mind = 'food';
  }

  /** Where a big frog sits to eat the cat: to the left or right of it as people see it, so that nobody misses anything. */
  #beside(frog) {
    const { place } = this.cat;
    const [dx, dz] = [frog.place.x - place.x, frog.place.z - place.z];
    const side = dx * cos(this.view) - dz * sin(this.view) > 0 ? 1 : -1;
    const a = this.view + side * 1.72;
    const far = 1.05 + frog.wantSize * 0.62;
    return [place.x + sin(a) * far, place.z + cos(a) * far];
  }

  #eat(step) {
    const { meal } = this;
    const { eater, food, cat } = meal;
    meal.t += step;
    const go = (part) => Object.assign(meal, { part, t: 0 });
    const aim = cat ? v.copy(food.place).setY(food.place.y + 0.5) : v.copy(food.place).setY(food.place.y + food.size * 0.3);
    if (!eater.pull) eater.goal.copy(aim);
    if (cat) food.watching.copy(eater.place).setY(eater.place.y + eater.tall * 0.9);
    else if (!food.pull) food.goal.copy(eater.place).setY(eater.place.y + eater.tall);
    if (meal.part === 'approach') {
      if (eater.busy || (!cat && food.busy)) return;
      if (cat) {
        const [x, z] = meal.place;
        const far = hypot(eater.place.x - x, eater.place.z - z);
        food.alarm = min(0.35, food.alarm + step * 0.2);
        if (far > 0.3 && meal.t < 14) {
          if (meal.t > (meal.next ?? 0)) {
            this.#stepTowards(eater, x, z);
            meal.next = meal.t + 1.1;
          }
        } else go('loom');
      } else {
        const gap = eater.size * 0.75 + food.size * 0.5 + 0.35;
        const far = hypot(eater.place.x - food.place.x, eater.place.z - food.place.z);
        if (far > gap + 0.25 && meal.t < 12) {
          if (meal.t > (meal.next ?? 0)) {
            this.#stepTowards(eater, food.place.x, food.place.z, gap);
            meal.next = meal.t + 0.75;
          }
        } else go('loom');
      }
      return;
    }
    const wide = cat ? 1.75 : 1.05;
    const mouth = eater.mouth(w);
    if (meal.part === 'loom') {
      // A long look first. The cat gets longer.
      eater.face(food.place.x, food.place.z);
      if (cat) food.alarm = min(1, food.alarm + step * 0.8);
      const wait = cat ? 2.1 : 0.55;
      eater.lean = smooth(wait * 0.5, wait, meal.t);
      eater.wantOpen = smooth(wait - 0.45, wait, meal.t) * wide * 0.7;
      if (meal.t > wait) {
        meal.aim = aim.clone();
        go('strike');
      }
    } else if (meal.part === 'strike') {
      const long = cat ? 0.17 : 0.1;
      eater.wantOpen = wide;
      const reach = min(1, meal.t / long);
      this.tongue.show(mouth, v.copy(mouth).lerp(meal.aim, reach), 0.075 * eater.size, 0.05);
      if (meal.t > long + 0.09) {
        this.fluff.burst(meal.aim, cat ? WHITE : PINK, cat ? 70 : 9, cat ? 0.06 : 0.035, cat ? 1.5 : 0.7);
        go('pull');
      }
    } else if (meal.part === 'pull') {
      const long = cat ? 0.85 : 0.34;
      const amount = min(1, (meal.t / long) ** 1.5);
      eater.wantOpen = wide;
      food.pull = { to: mouth.clone(), amount };
      this.tongue.show(mouth, v.copy(meal.aim).lerp(mouth, amount * amount), 0.075 * eater.size, 0.03);
      if (cat && random() < step * 45) this.fluff.burst(v, WHITE, 1, 0.055, 0.8);
      if (amount === 1) {
        this.tongue.hide();
        eater.wantOpen = 0;
        eater.lean = 0;
        eater.swallow();
        if (cat) {
          this.catGone = true;
          this.fluff.burst(mouth, WHITE, 60, 0.05, 1.1);
        } else {
          food.mind = 'off';
          food.group.visible = false;
        }
        go('gulp');
      }
    } else if (meal.part === 'gulp') {
      if (meal.t > (cat ? 0.8 : 0.5) && !meal.grown) {
        meal.grown = true;
        eater.wantSize += cat ? 0.22 : 0.13 + 0.42 * food.size;
      }
      if (meal.t > (cat ? 1.7 : 1.5)) {
        if (cat) {
          eater.mind = 'hairy';
          eater.since = 0;
          this.hero = eater;
        } else {
          eater.mind = 'idle';
          eater.next = between(1, 3);
        }
        this.meal = null;
        this.nextMeal = between(7, 12);
      }
    }
  }

  /** What a frog does once it has eaten the cat. */
  #flourish(frog, step) {
    const was = frog.since;
    frog.since += step;
    const t = frog.since;
    const passed = (at) => was < at && t >= at;
    if (passed(0.5)) {
      // A small burp
      frog.wantOpen = 0.5;
      this.fluff.burst(frog.mouth(v), WHITE, 16, 0.045, 0.8);
    }
    if (passed(0.85)) frog.wantOpen = 0;
    if (t > 1.6 && t < 6 && !frog.hop) {
      // Shivering as the hair comes through
      frog.wantHair = 1;
      frog.squashing += sin(t * 55) * step * 26 * smooth(6, 3, t);
      if (random() < step * 9) this.fluff.burst(v.copy(frog.place).setY(frog.place.y + frog.tall), ORANGE, 1, 0.03, 0.9);
    }
    if (passed(6.5)) {
      frog.goal.set(0.6, 0.8, 5);
      frog.facing = atan2(1 - frog.place.x * 0.6, 3);
    }
    if (passed(8)) frog.wantLounge = 1;
    if (t > 26 && this.hero === frog) {
      frog.wantLounge = 0;
      if (!frog.spot) {
        const taken = this.frogs.filter((other) => other !== frog && other.spot).map(({ spot }) => spot);
        frog.spot = MIST.find((spot) => !taken.includes(spot));
        if (!frog.spot) {
          const oldest = this.frogs.filter((other) => other !== frog && other.spot).sort((a, b) => b.since - a.since)[0];
          frog.spot = oldest.spot;
          this.#sink(oldest);
          oldest.spot = null;
        }
        frog.next = 1;
      }
      const [x, z, facing] = frog.spot;
      const far = hypot(frog.place.x - x, frog.place.z - z);
      frog.next -= step;
      if (frog.busy || frog.next > 0) return;
      if (far > 0.2) {
        frog.next = 0.7;
        if (far < 2.2) frog.leap(x, z);
        else this.#stepTowards(frog, x, z);
      } else {
        frog.facing = facing;
        frog.goal.set(x + sin(facing) * 5, 0.8, z + cos(facing) * 5);
        frog.wantLounge = 1;
        frog.thin(0.4 * this.hairs); // nobody can count them in the mist
        this.hero = null;
      }
      if (this.catGone && this.nextCat <= 0) this.nextCat = 3.5;
    }
  }

  update(step) {
    const { cat, fluff } = this;
    const time = common.uTime.value;
    // Little frogs come up out of the fur.
    this.nextFrog -= step;
    if (this.nextFrog <= 0) {
      const { little } = this;
      this.nextFrog = between(0.7, 1.7);
      if (little.length < this.wanted) this.#hatch();
      else if (little.length > this.wanted) {
        const spare = little.filter(({ mind }) => mind === 'idle').sort((a, b) => a.wantSize - b.wantSize)[0];
        if (spare) this.#sink(spare);
        this.nextFrog = 0.25;
      }
    }

    if (!this.meal) {
      this.nextMeal -= step * this.appetite;
      if (this.nextMeal <= 0) {
        this.#plan();
        if (!this.meal) this.nextMeal = 1.5;
      }
    }
    if (this.meal) this.#eat(step);

    for (const frog of this.frogs) {
      if (frog.mind === 'off') continue;
      if (frog.mind === 'idle' && !frog.busy) {
        frog.next -= step;
        if (random() < step * 0.4) {
          // Something else catches its eye.
          const other = this.frogs[Math.floor(random() * this.frogs.length)];
          if (random() < 0.35) frog.goal.set(between(-1, 1), 1, 6);
          else if (other.mind !== 'off' && other !== frog) frog.goal.copy(other.place).setY(other.place.y + other.tall);
          else frog.goal.copy(cat.place).setY(cat.place.y + 0.7);
        }
        if (frog.next <= 0) {
          for (let i = 0; i < 12; i++) {
            const r = between(0.55, 1.25) * (0.8 + 0.35 * frog.size);
            const home = atan2(-frog.place.x, -frog.place.z);
            const a = hypot(frog.place.x, frog.place.z) > HOME * 0.85 ? home + between(-1.2, 1.2) : frog.heading + between(-1.5, 1.5) * (1 + i * 0.15);
            const [x, z] = [frog.place.x + sin(a) * r, frog.place.z + cos(a) * r];
            if (hypot(x, z) > HOME || !this.#free(x, z, frog.size, frog)) continue;
            frog.leap(x, z);
            break;
          }
          // Often two or three hops in a row, then a rest
          frog.next = random() < 0.45 ? 0.12 : between(1.2, 5) * (0.8 + 0.4 * frog.size);
        }
      } else if (frog.mind === 'hairy') this.#flourish(frog, step);
      frog.update(step);
      if (frog.landed) {
        frog.landed = false;
        fluff.burst(v.copy(frog.place).setY(frog.place.y + 0.12), PINK, Math.round(1 + frog.size * 4), 0.022 + frog.size * 0.008, 0.35 + 0.4 * frog.size);
      }
      if (frog.mind === 'sinking' && frog.rise === 0) {
        frog.mind = 'off';
        frog.spot = null;
        frog.group.visible = false;
      }
    }

    // The cat, and a new cat when the last one is gone
    if (this.catGone) {
      if (this.nextCat > 0) {
        this.nextCat -= step;
        if (this.nextCat <= 0) {
          cat.settle(0, 0, random() < 0.5 ? 0.55 : -0.6);
          cat.rise = 0;
          this.catGone = false;
          this.nextCat = 0;
          fluff.burst(v.set(0, heightAt(0, 0) + 0.3, 0), PINK, 40, 0.045, 1.1);
        }
      }
    } else {
      cat.rise = min(1, cat.rise + step / 1.8);
      if (!this.meal?.cat) {
        this.nextPose -= step;
        cat.alarm = max(0, cat.alarm - step * 0.5);
        if (this.nextPose <= 0) {
          this.nextPose = between(9, 16);
          const mood = random();
          cat.wantNap = mood < 0.28 ? 1 : 0;
          cat.wantRoll = mood > 0.62 ? 1 : 0;
        }
        // Watches the liveliest frog near its face.
        const moving = this.frogs.filter((frog) => frog.hop && frog.mind !== 'off').sort((a, b) => b.size - a.size)[0];
        if (moving && random() < step * 1.5) this.watched = moving;
        if (random() < step * 0.12) this.watched = null;
        if (this.watched && this.watched.mind !== 'off') cat.watching.copy(this.watched.place).setY(this.watched.place.y + this.watched.air + this.watched.tall * 0.6);
        else cat.watching.set(sin(time * 0.2) * 1.5, 1.2, 6);
      }
      cat.update(step);
    }
    cat.group.visible &&= !this.catGone;

    this.#press();
    this.#attend();
  }

  /** Marks and shade on the ground */
  #press() {
    const { trodden, cat } = this;
    trodden.begin();
    if (!this.catGone && !(cat.pull?.amount > 0.3)) {
      const [s, c] = [sin(cat.heading), cos(cat.heading)];
      const up = smooth(0.2, 0.9, cat.rise);
      for (const [along, size] of [[-0.36, 0.44], [0.12, 0.44], [0.56, 0.34]]) trodden.add(cat.place.x + s * along, cat.place.z + c * along, size, 0, up);
    }
    for (const frog of this.frogs) {
      if (frog.mind === 'off' || frog.pull?.amount > 0.2) continue;
      const weight = smooth(0.12, 0.0, frog.air) * smooth(0.3, 0.9, frog.rise);
      trodden.add(frog.place.x, frog.place.z, frog.size * (0.40 + 0.1 * frog.hair), frog.air, weight * 0.92);
    }
  }

  /** What the camera should care about */
  #attend() {
    const { meal, hero } = this;
    this.interest.set(0, 0.42, 0);
    if (hero) hero.mouth(this.face);
    else if (!this.catGone && !this.cat.pull) this.cat.rig.point('head', CAT_HEAD.at, this.face);
    this.span = 1;
    if (meal && meal.part !== 'approach' && !(hero && hero.since < 22)) {
      const { eater, cat } = meal;
      v.copy(eater.place).setY(eater.place.y + eater.tall * 0.55);
      this.interest.lerp(v, cat ? 0.5 : 0.66);
      this.span = cat ? 0.95 : 0.76;
    } else if (hero) {
      v.copy(hero.place).setY(hero.place.y + hero.tall * 0.6);
      const near = smooth(27, 24, hero.since);
      this.interest.lerp(v, 0.3 + 0.55 * near);
      this.span = 1 - 0.1 * near;
    } else if (meal?.cat) this.interest.lerp(v.copy(meal.eater.place).setY(0.6), 0.35);
  }
}

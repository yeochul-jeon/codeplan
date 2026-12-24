// Where the map puts the zones and the parts, for one size of the window.
// The page runs this code: its text (mapTools.toString()) is written into
// the page. So everything it needs is inside the one function, it names
// nothing outside it, it reads no global value, and the comments are here,
// where they do not reach the page.
//
// place: the rectangles.
//   Zones are runs of rows, or of columns in a wide window; the parts of a
//   zone are runs of rows. split finds the cheapest runs. A row's height
//   follows the weight of its parts and a part's width follows its weight,
//   so areas follow the weights: 1 below 100 lines, and 0.36 more at 100
//   and at each four times that. A cost says how far a rectangle is from
//   holding its name, its counts and a number, and from a good shape.
//   Ways that cost more than the best one so far end early: limit is that
//   cost, and spent is what the runs before have cost at least. Equal costs
//   go to the smaller count of rows, whatever the order they are tried in.
//   When a part has no place or a rectangle has no size, the map is laid
//   out again 10% higher, at most TRIES times. A map too narrow for any
//   height then gets every zone and every part in a row of its own.
// raise, called by place unless told not to: each row made high enough for what its parts
//   must show. It asks for the numbers of all the tasks a part has, so the
//   status of a task moves nothing.
// face: the size of the letters and of the numbers in a part's rectangle.
//
// Coordinates are whole pixels. NOISE keeps an exact half from going up on
// one rectangle and down on its neighbour.

export type TextWidth = (text: string, size: number, weight: number) => number;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapPart {
  id: string;
  name: string;
  lines: number;
  planned: boolean;
  // The number of tasks that have the part in their marks, done ones too.
  tasks: number;
}

export interface MapInput {
  // In the order of the data block; a zone's parts too.
  zones: { name: string; lines: number; parts: string[] }[];
  parts: MapPart[];
  // The number of all tasks of the plan.
  tasks: number;
  W: number;
  H0: number;
  wide: boolean;
}

export interface MapPlaces {
  // In the order of the zones of the input.
  zones: Rect[];
  parts: Map<string, Rect>;
  H: number;
  // The zones are rows (true) or columns.
  rows: boolean;
}

// A number a part shows: the number of the task, and whether it is doing.
export interface MapNumber {
  number: number;
  doing: boolean;
}

export interface MapFace {
  // The space at the sides of the rectangle.
  pad: number;
  // The name ends in "…": whole words are missing, or letters of a name that
  // has no place to break.
  cut: "" | "words" | "letters";
  numberHeight: number;
  // Where the name and the counts end.
  end: number;
}

export function mapTools(textWidth: TextWidth) {
  const GAP = 9;
  const ZONE_GAP = 13;
  const PAD = 9;
  const CELL_GAP = 3;
  const TRIES = 12;
  const NOISE = 1e-6;
  const BREAKS = /[^\s\-./_]*[\-./_]+|[^\s\-./_]+\s*|\s+/g;
  const DIGIT_WIDTHS = [60, 41, 60, 60, 63, 60, 60, 57, 60, 60];
  type Need = { rows: (width: number) => number; least: number; extra: number };
  type Item = MapPart & { start: string; need: Need; weight: number };
  type Found = { cost: number; at?: Map<string, Rect>; tried?: number };

  const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((s, x) => s + f(x), 0);
  const count = (n: number, one: string) => `${String(n).replace(/\B(?=(\d{3})+$)/g, ",")} ${one}${n === 1 ? "" : "s"}`;
  const numberWidth = (n: number, height: number) => {
    const digits = [...String(n)];
    return ((sum(digits, (d) => DIGIT_WIDTHS[Number(d)]!) + (digits.length - 1) * 5) * height) / 100;
  };
  const checkHeight = (h: number) => Math.max(15, Math.min(26, h * 0.24));

  function wrap(text: string, size: number, weight: number, width: number, breaks = BREAKS): string[] | null {
    const lines: string[] = [];
    let now = "";
    for (const word of text.match(breaks) ?? []) {
      if (now && textWidth((now + word).trimEnd(), size, weight) > width) {
        lines.push(now.trimEnd());
        now = word;
      } else now += word;
      if (textWidth(now.trimEnd(), size, weight) > width) return null;
    }
    if (now) lines.push(now.trimEnd());
    return lines;
  }
  function wrapAnywhere(text: string, size: number, weight: number, width: number): string[] {
    const lines = [""];
    for (const c of text) {
      const last = lines[lines.length - 1]!;
      if (last && textWidth(last + c, size, weight) > width) lines.push(c);
      else lines[lines.length - 1] = last + c;
    }
    return lines;
  }
  function clip(lines: string[], most: number, size: number, weight: number, width: number): string[] {
    if (lines.length <= most) return lines;
    const end = [...lines[most - 1]!];
    while (end.length > 0 && textWidth(end.join("") + "…", size, weight) > width) end.pop();
    return [...lines.slice(0, most - 1), end.join("").trimEnd() + "…"];
  }

  function sharedStart(names: string[]): string {
    if (names.length < 3) return "";
    let start = names[0]!;
    for (const name of names) while (!name.startsWith(start)) start = start.slice(0, -1);
    start = start.slice(0, Math.max(...["-", "/", ".", "_", " "].map((c) => start.lastIndexOf(c))) + 1);
    return start.length >= 6 ? start : "";
  }
  function needOf(part: MapPart, start: string): Need {
    const rest = part.name.slice(start.length);
    const words = rest.match(BREAKS) ?? [];
    const widths = words
      .flatMap((_, i) => words.slice(i).map((_, j) => textWidth(words.slice(i, i + j + 1).join("").trimEnd(), 12, 700)))
      .sort((a, b) => a - b);
    const all = textWidth(rest, 12, 700);
    const unbroken = words.some((word) => textWidth(word.trimEnd(), 12, 700) > 150);
    const known = new Map<number, number>();
    return {
      rows: (width) => {
        if (unbroken) return Math.min(4, Math.ceil((all * 1.05) / Math.max(1, width)));
        const w = Math.floor(width);
        const at = widths.findIndex((x) => x > w);
        if (!known.has(at)) known.set(at, wrap(rest, 12, 700, w)?.length ?? 0);
        return known.get(at)!;
      },
      least: Math.max(start ? textWidth(start, 11, 500) : 0, textWidth(part.planned ? "planned" : count(part.lines, "line"), 11, 500), numberWidth(20, 30)),
      extra: (start ? 14 : 0) + 27,
    };
  }
  function partCost(need: Need, w: number, h: number): number {
    const rows = need.rows(w - 14);
    const short = Math.max(0, need.least + 14 - w);
    const high = (rows || 5) * 13.7 + need.extra;
    const over = Math.max(0, high - h);
    const low = Math.max(0, high + 38 - h);
    return (rows ? 0 : 200) + short * 20 + over * 20 + low * low * 0.04 + low * 0.5 + Math.log(w / h / 1.45) ** 2;
  }

  function split(n: number, k: number, cost: (i: number, j: number, spent: number) => number, limit: number) {
    const best = Array.from({ length: k + 1 }, () => Array<number>(n + 1).fill(Infinity));
    const from = best.map(() => Array<number>(n + 1).fill(0));
    best[0]![0] = 0;
    for (let i = 0; i < n; i++) {
      let spent = Infinity;
      for (let r = Math.max(0, k - n + i); r < k; r++) spent = Math.min(spent, best[r]![i]!);
      if (spent === Infinity) continue;
      for (let j = i + 1; j <= n; j++) {
        const low = Math.max(0, k - 1 - n + j);
        const high = Math.min(i, j < n ? k - 2 : k - 1);
        if (low > high) continue;
        const c = cost(i, j, spent);
        for (let r = low; r <= high; r++) {
          const all = best[r]![i]! + c;
          if (all <= limit && all < best[r + 1]![j]!) {
            best[r + 1]![j] = all;
            from[r + 1]![j] = i;
          }
        }
      }
    }
    if (best[k]![n] === Infinity) return null;
    const cuts = [n];
    for (let r = k; r > 0; r--) cuts.unshift(from[r]![cuts[0]!]!);
    return { cost: best[k]![n]!, cuts };
  }

  function placeParts(items: Item[], w: number, h: number, limit: number): Found {
    const n = items.length;
    const total = sum(items, (p) => p.weight);
    const guess = Math.sqrt((n * 1.45 * h) / w);
    const counts: number[] = [];
    for (let k = 1; k <= n && h - GAP * (k - 1) >= k * 24; k++) counts.push(k);
    if (counts.length === 0) return { cost: 1e7 };
    let best: { cost: number; cuts: number[]; k: number } | null = null;
    for (const k of counts.sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))) {
      const H = h - GAP * (k - 1);
      const found = split(n, k, (i, j, spent) => {
        const W = w - GAP * (j - i - 1);
        if (W < (j - i) * 24) return 1e6;
        let row = 0;
        for (let a = i; a < j; a++) row += items[a]!.weight;
        let c = 0;
        for (let a = i; a < j && spent + c <= limit; a++) c += partCost(items[a]!.need, (W * items[a]!.weight) / row, (H * row) / total);
        return c;
      }, limit);
      if (found && (!best || found.cost < best.cost || k < best.k)) {
        best = { ...found, k };
        limit = found.cost;
      }
    }
    if (!best) return { cost: Infinity };
    const at = new Map<string, Rect>();
    let y = 0;
    for (let r = 0; r < best.k; r++) {
      const row = items.slice(best.cuts[r], best.cuts[r + 1]);
      const weight = sum(row, (p) => p.weight);
      const W = w - GAP * (row.length - 1);
      const high = ((h - GAP * (best.k - 1)) * weight) / total;
      let x = 0;
      for (const p of row) {
        const wide = (W * p.weight) / weight;
        at.set(p.id, { x, y, w: wide, h: high });
        x += wide + GAP;
      }
      y += high + GAP;
    }
    return { cost: best.cost, at };
  }

  const headOf = (input: MapInput) => (input.zones.filter((z) => z.name).length > 5 ? 29 : 40);

  function layOut(input: MapInput, items: Map<string, Item>, H: number): MapPlaces {
    const { W, wide } = input;
    const head = headOf(input);
    const zones = input.zones.map((z) => {
      const list = z.parts.map((id) => items.get(id)!);
      const title = textWidth(z.name, 11, 600) + z.name.length * 11 * 0.13 + 16 + textWidth(count(z.lines, "line"), 12, 500) + 2 * PAD;
      return { list, weight: sum(list, (p) => p.weight), top: z.name ? head : PAD, title: z.name ? Math.min(W - 1, title) : 0 };
    });
    const total = sum(zones, (z) => z.weight);
    const known = new Map<string, Found>();
    const inside = (i: number, w: number, h: number, limit: number): Found => {
      const key = `${i} ${w.toFixed(1)} ${h.toFixed(1)}`;
      const old = known.get(key);
      if (old && (old.at || old.tried! >= limit)) return old;
      const found = { ...placeParts(zones[i]!.list, w - 2 * PAD, h - zones[i]!.top - PAD, limit), tried: limit };
      known.set(key, found);
      return found;
    };
    type Way = { cost: number; cuts: number[]; rows: boolean; k: number; boxes: (i: number, j: number) => { w: number; h: number }[] };
    let best: Way | null = null;
    const consider = (rows: boolean, k: number) => {
      const boxes = (i: number, j: number) => {
        const run = zones.slice(i, j);
        const weight = sum(run, (z) => z.weight);
        if (rows) {
          const w = W - ZONE_GAP * (run.length - 1);
          const h = H - (ZONE_GAP * (k - 1) + k * (head + PAD));
          return run.map((z) => ({ w: (w * z.weight) / weight, h: (h * weight) / total + head + PAD }));
        }
        const w = ((W - ZONE_GAP * (k - 1)) * weight) / total;
        const h = H - ZONE_GAP * (run.length - 1) - sum(run, (z) => z.top + PAD);
        return run.map((z) => ({ w, h: (h * z.weight) / weight + z.top + PAD }));
      };
      const limit = best ? best.cost : Infinity;
      const found = split(zones.length, k, (i, j, spent) => {
        const run = boxes(i, j);
        const bad = run.map((b, n) => b.w < Math.max(60, zones[i + n]!.title) || b.h < 60);
        if (bad.filter(Boolean).length * 1e6 > limit) return Infinity;
        return run.reduce((c, b, n) => c + (bad[n] ? 1e6 : spent + c > limit ? 0 : inside(i + n, b.w, b.h, limit - spent - c + 1e-6).cost), 0);
      }, limit);
      if (found && (!best || found.cost < best.cost)) best = { ...found, rows, k, boxes };
    };
    for (let k = 1; k <= Math.min(zones.length, wide ? 6 : zones.length); k++) {
      consider(true, k);
      if (wide && k > 1) consider(false, k);
    }
    const { cuts, rows, k, boxes } = best!;
    const places: MapPlaces = { zones: [], parts: new Map(), H, rows };
    const whole = (r: Rect): Rect => {
      const x = Math.round(r.x + NOISE);
      const y = Math.round(r.y + NOISE);
      return { x, y, w: Math.round(r.x + r.w + NOISE) - x, h: Math.round(r.y + r.h + NOISE) - y };
    };
    let across = 0;
    for (let r = 0; r < k; r++) {
      const run = boxes(cuts[r]!, cuts[r + 1]!);
      let along = 0;
      run.forEach((box, n) => {
        const i = cuts[r]! + n;
        const x = rows ? along : across;
        const y = rows ? across : along;
        places.zones.push(whole({ x, y, ...box }));
        for (const [id, q] of inside(i, box.w, box.h, Infinity).at ?? []) {
          places.parts.set(id, whole({ x: x + PAD + q.x, y: y + zones[i]!.top + q.y, w: q.w, h: q.h }));
        }
        along += (rows ? box.w : box.h) + ZONE_GAP;
      });
      across += (rows ? run[0]!.h : run[0]!.w) + ZONE_GAP;
    }
    return places;
  }

  function stack(input: MapInput): MapPlaces {
    const parts = new Map<string, Rect>();
    let y = -ZONE_GAP;
    const zones = input.zones.map((zone) => {
      const from = (y += ZONE_GAP);
      y += zone.name ? headOf(input) : PAD;
      for (const id of zone.parts) {
        parts.set(id, { x: PAD, y, w: Math.max(1, input.W - 2 * PAD), h: 60 });
        y += 60 + GAP;
      }
      return { x: 0, y: from, w: Math.max(1 + 2 * PAD, input.W), h: y - from };
    });
    return { zones, parts, H: Math.max(input.H0, y), rows: true };
  }

  function place(input: MapInput, raised = true): MapPlaces {
    const given = new Map(input.parts.map((p) => [p.id, p]));
    const items = new Map<string, Item>();
    for (const zone of input.zones) {
      const list = zone.parts.map((id) => given.get(id)!);
      const start = sharedStart(list.map((p) => p.name));
      for (const p of list) {
        const steps = p.lines < 100 ? 0 : Math.floor(Math.log(p.lines / 100) / Math.log(4)) + 1;
        items.set(p.id, { ...p, start, need: needOf(p, start), weight: 1 + 0.36 * steps });
      }
    }
    let H = input.H0;
    let places: MapPlaces | null = null;
    for (let i = 0; i < TRIES && !places; i++) {
      places = layOut(input, items, H);
      if (places.parts.size < items.size || [...places.zones, ...places.parts.values()].some((r) => r.w <= 0 || r.h <= 0)) places = null;
      H = Math.ceil(H * 1.1);
    }
    places ??= stack(input);
    if (raised) raise(input, items, places);
    return places;
  }

  function face(part: MapPart, start: string, w: number, h: number, shown: MapNumber[], done: boolean, least: number, small = false): MapFace {
    const n = shown.length;
    const several = n > 1;
    const words = several && w / n >= 34 && new Set(shown.map((t) => t.doing)).size > 1;
    const pad = w > 210 && h > 110 ? 13 : w > 140 && h > 84 ? 9 : 7;
    const inner = w - 2 * pad;
    const top = h >= 84 ? pad - 2 : 4;
    const word = words ? 14 : 0;
    const cellPad = several ? Math.round(Math.max(3, Math.min(10, Math.max(4, h * 0.055), (w / n - 28) / 2))) : pad;
    const under = n === 0 ? pad : several ? 2 * cellPad + 5 + word : (h >= 84 ? cellPad : 4) + 2;
    const biggest = small ? 11 : Math.round(Math.max(12, Math.min(27, Math.sqrt(w * h) / 8.6)));
    const keep = n > 0 ? Math.max(Math.min(30, h * 0.36), h * 0.4) : done ? checkHeight(h) : 0;
    let rest = part.name.slice(start.length);
    let size = 11;
    let startSize = 0;
    let lines: string[] | null = null;
    for (const [below, smallest] of [[keep, 12], [keep && 26, 11], [keep && 20, 11]] as const) {
      for (let s = biggest; s >= smallest && !lines; s--) {
        const wrapped = wrap(rest, s, 700, inner);
        const above = start ? Math.max(11, Math.min(14, s * 0.72)) : 0;
        if (!wrapped || (start && textWidth(start, above, 500) > inner)) continue;
        if (wrapped.length > (s > 13 ? 2 : 4) || top + above * 1.2 + wrapped.length * s * 1.14 + 15 + below + under > h) continue;
        lines = wrapped;
        size = s;
        startSize = above;
      }
    }
    let cut: MapFace["cut"] = "";
    if (!lines) {
      if (start && textWidth(start, 11, 500) > inner) {
        start = "";
        rest = part.name;
      }
      startSize = start ? 11 : 0;
      const wrapped = wrap(rest, 11, 700, inner);
      const room = (below: number) => Math.max(1, Math.floor((h - top - startSize * 1.2 - 15 - under - below) / 12.54));
      const most = room(n > 0 ? 14 : done ? 12 : 0);
      lines = wrapped && wrapped.length <= most ? wrapped : clip(wrapped ?? wrapAnywhere(rest, 11, 700, inner), room(n > 0 ? 22 : done ? 12 : 0), 11, 700, inner);
      if (lines[lines.length - 1]!.endsWith("…")) cut = wrapped ? "words" : "letters";
    }
    const nameHeight = startSize * 1.2 + lines.length * size * 1.14;
    const countSize = Math.min(13, Math.max(11, size * 0.62));
    const y = top + nameHeight + 2 + countSize * 1.3;
    const cellWidth = (t: MapNumber, H: number) => (several ? Math.max(numberWidth(t.number, H), words ? 25 : 0) + 2 * cellPad : numberWidth(t.number, H));
    let numberHeight = 0;
    if (n > 0) {
      const width = (H: number) => sum(shown, (t) => cellWidth(t, H)) + CELL_GAP * (n - 1);
      numberHeight = Math.min(180, h * (w < 190 || w / h > 1.3 ? 0.66 : 0.5), h - y - under);
      while (numberHeight > 0 && width(numberHeight) > (several ? w : inner)) numberHeight -= 0.5;
      numberHeight = Math.floor(numberHeight);
      if (several && numberHeight < least) {
        for (let k = 2; k <= n; k++) {
          const each = Math.ceil(n / k);
          const rows = Math.ceil(n / each);
          const room = (w - CELL_GAP * (each - 1)) / each;
          let H = Math.floor((h - y - 5 - CELL_GAP * (rows - 1)) / rows - 2 * cellPad - word);
          while (H > 0 && shown.some((t) => cellWidth(t, H) > room)) H--;
          if (H > numberHeight) numberHeight = H;
        }
      }
      if (numberHeight < least && size > 11 && !small) {
        const smaller = face(part, start, w, h, shown, done, least, true);
        if (smaller.numberHeight > numberHeight) return smaller;
      }
    }
    return { pad, cut, numberHeight, end: top + nameHeight + 2 + countSize * 1.2 };
  }

  function raise(input: MapInput, items: Map<string, Item>, places: MapPlaces): void {
    const { zones, parts: at, rows } = places;
    const least = input.wide ? 21 : 18;
    const widest = Array.from({ length: input.tasks }, (_, i) => i + 1).sort((a, b) => numberWidth(b, 100) - numberWidth(a, 100));
    const lacks = (id: string) => {
      const p = items.get(id)!;
      const { w, h } = at.get(id)!;
      const shown = widest.slice(0, p.tasks).map((number, i) => ({ number, doing: i % 2 === 0 }));
      for (let H = h; H <= h + 240; H += 2) {
        const all = face(p, p.start, w, H, shown, false, least);
        if (all.cut === "words" || all.end > H) continue;
        if (!p.tasks || (all.numberHeight >= least && face(p, p.start, w, H, [], true, least).end <= H - all.pad - checkHeight(H) + 2)) return H - h;
      }
      return 0;
    };
    const groups = <T>(list: T[], key: (x: T) => number) => {
      const out = new Map<number, T[]>();
      for (const x of list) out.set(key(x), [...(out.get(key(x)) ?? []), x]);
      return [...out.values()];
    };
    const share = (list: number[], extra: number) =>
      list.map((x, i) => x + Math.floor((extra * (i + 1)) / list.length) - Math.floor((extra * i) / list.length));
    const total = (list: number[]) => sum(list, (x) => x);
    const own = (run: { add: number[] }[]) => (rows ? Math.max(...run.map((q) => total(q.add))) : sum(run, (q) => total(q.add)));
    for (let turn = 0; turn < 3; turn++) {
      const state = zones.map((zone, i) => {
        const lines = groups(input.zones[i]!.parts, (id) => at.get(id)!.y);
        return { zone, lines, add: lines.map((line) => Math.max(...line.map(lacks))) };
      });
      const runs = groups(state, ({ zone }) => (rows ? zone.y : zone.x));
      const most = Math.max(...runs.map(own));
      let down = 0;
      for (const run of runs) {
        const extra = rows ? own(run) : most;
        const shares = rows ? run.map(() => extra) : share(run.map((q) => total(q.add)), extra - own(run));
        let y = down;
        run.forEach((q, i) => {
          const add = share(q.add, shares[i]! - total(q.add));
          let moved = y;
          q.lines.forEach((line, k) => {
            for (const id of line) {
              const r = at.get(id)!;
              r.y += moved;
              r.h += add[k]!;
            }
            moved += add[k]!;
          });
          q.zone.y += y;
          q.zone.h += total(add);
          if (!rows) y += total(add);
        });
        if (rows) down += extra;
      }
      places.H += rows ? down : most;
    }
  }

  return { place, face };
}

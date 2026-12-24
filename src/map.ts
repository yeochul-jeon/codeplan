// Where the map puts the zones and the parts, for one size of the window.
// The page runs this code: its text (made by scripts/map-text.mjs) is written
// into the page. So everything it needs is inside the one function, it names
// nothing outside it, it reads no global value, and the comments are here,
// where they do not reach the page.
//
// place: the rectangles.
//   Zones are runs of rows, or of columns in a wide window; the parts of a
//   zone are runs of rows. split finds the cheapest runs. A row's height
//   follows the weight of its parts and a part's width follows its weight,
//   so areas follow the weights: 1 below 100 lines, and 0.36 more at 100
//   and at each four times that. A cost says how far a rectangle is from
//   holding its name, its counts and a number, and from a good shape. It is
//   200 more when a word of the name does not fit.
//   Ways that cost more than the best one so far end early: limit is that
//   cost, and spent is what the runs before have cost at least. Equal costs
//   go to the smaller count of rows, whatever the order they are tried in.
//   When a part has no place or a rectangle has no size, the map is laid
//   out again 10% higher, at most TRIES times. A map too narrow for any
//   height then gets every zone and every part in a row of its own.
//   A part can still get a box as narrow as a column, as one small part alone
//   in a zone beside three large ones: every way gives some zone too little,
//   and nothing tells them apart. thin counts the boxes whose number is too
//   low or whose name breaks into one or two letters. Only when there are
//   some, all is done once more with held: a zone gets no less than its name
//   needs and 60 pixels, the others share the rest by weight, and a name
//   with no place to break costs 5000 where three letters have no room. That
//   is taken only when it has fewer such boxes.
// raise, called by place unless told not to: each row made high enough for what its parts
//   must show. It asks for the numbers of all the tasks a part has, so the
//   status of a task moves nothing.
// face: what a part shows in its rectangle, and where. The size of the
//   letters goes down until the name, the counts and a number fit. With say
//   it also gives the lines of text and the cells: one cell for each open
//   task, in one row, or in more rows (lanes) when the numbers would be
//   smaller than least. The names of the tasks go beside the numbers, or
//   above them in a high rectangle, for every task or for none. A
//   description takes whole sentences only.
// headline: the names of the tasks that are being done, in the largest
//   letters that fit a height given before. When the room runs out the names
//   of the parts go first, then the names of the tasks take more lines, then
//   the ends of names go that are over 60 characters or have no place to
//   break, and then the last tasks: what it gives has fewer items than it
//   got. From three tasks on, names on one line come before their parts.
//   With under, that much stays free below them, and below what the letters
//   of the last line reach out of it: a tenth of their size, and a little.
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

// A number a part shows: the number of the task, whether it is doing, and
// the name of the task when names are to be shown.
export interface MapNumber {
  number: number;
  doing: boolean;
  name?: string;
}

// The texts of a part besides its name: its counts, the longest way to say
// them first, and the sentences of its description.
export interface MapSay {
  counts: string[];
  sentences: string[];
}

// The place of a task in a rectangle, and of its number in it.
export interface MapCell extends Rect {
  numberX: number;
  numberY: number;
}

export interface MapText {
  x: number;
  y: number;
  size: number;
  lines: string[];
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
  // Only with say.
  start: string;
  startSize: number;
  name: MapText;
  counts: MapText | null;
  // The words now and next are over the numbers.
  words: boolean;
  cells: MapCell[];
  // Under y a line with now or next when word is true, then the name.
  titles: (MapText & { word: boolean })[];
  about: MapText | null;
}

export interface Headline {
  // Narrow: the count of the tasks is over the names, not at their left.
  stacked: boolean;
  // The width of the count at the left; 0 with one task or when stacked.
  lead: number;
  // The letters of the names and of the parts, the height of a number, and
  // the space beside it.
  size: number;
  whereSize: number;
  badge: number;
  gap: number;
  widths: number[];
  items: { name: string[]; where: string[]; cut: boolean }[];
}

export function mapTools(textWidth: TextWidth) {
  const GAP = 9;
  const ZONE_GAP = 13;
  const PAD = 9;
  const CELL_GAP = 3;
  const TRIES = 12;
  const NOISE = 1e-6;
  const BREAKS = /[^\s\-./_]*[\-./_]+|[^\s\-./_]+\s*|\s+/g;
  const WORDS = /[^\s-]*-+|[^\s-]+\s*|\s+/g;
  const DIGIT_WIDTHS = [60, 41, 60, 60, 63, 60, 60, 57, 60, 60];
  let held = false;
  type Need = { rows: (width: number) => number; least: number; extra: number };
  type Item = MapPart & { start: string; need: Need; weight: number };
  type Found = { cost: number; at?: Map<string, Rect>; tried?: number };

  const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((s, x) => s + f(x), 0);
  const count = (n: number, one: string) => `${String(n).replace(/\B(?=(\d{3})+$)/g, ",")} ${one}${n === 1 ? "" : "s"}`;
  const numberWidth = (n: number, height: number) => {
    const digits = [...String(n)];
    return ((sum(digits, (d) => DIGIT_WIDTHS[Number(d)]!) + (digits.length - 1) * 5) * height) / 100;
  };
  const weightOf = (lines: number) => 1 + 0.36 * (lines < 100 ? 0 : Math.floor(Math.log(lines / 100) / Math.log(4)) + 1);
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
    return start.length >= 6 && !names.includes(start) ? start : "";
  }
  function needOf(part: MapPart, start: string): Need {
    const rest = part.name.slice(start.length);
    const words = rest.match(BREAKS) ?? [];
    const widths = words
      .flatMap((_, i) => words.slice(i).map((_, j) => textWidth(words.slice(i, i + j + 1).join("").trimEnd(), 12, 700)))
      .sort((a, b) => a - b);
    const all = textWidth(rest, 12, 700);
    const unbroken = words.some((word) => textWidth(word.trimEnd(), 12, 700) > 150);
    const three = 3 * Math.max(...[...rest].map((c) => textWidth(c, 11, 700)));
    const known = new Map<number, number>();
    return {
      rows: (width) => {
        if (unbroken) return held && width < three ? 99 : Math.min(4, Math.ceil((all * 1.05) / Math.max(1, width)));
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
    const high = (rows % 99 || 5) * 13.7 + need.extra;
    const over = Math.max(0, high - h);
    const low = Math.max(0, high + 38 - h);
    return (rows ? (rows === 99 ? 5000 : 0) : 200) + short * 20 + over * 20 + low * low * 0.04 + low * 0.5 + Math.log(w / h / 1.45) ** 2;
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

  const headOf = (input: Pick<MapInput, "zones">) => (input.zones.filter((z) => z.name).length > 5 ? 29 : 40);

  // The shares of a length by weight, none under its least when there is room.
  function shares(length: number, weights: number[], leasts: number[]): number[] {
    const low = sum(leasts, (x) => x) > length ? [] : leasts;
    const held: number[] = [];
    for (;;) {
      const rest = length - sum(held, (i) => low[i]!);
      const weight = sum(weights, (w) => w) - sum(held, (i) => weights[i]!);
      const out = weights.map((w, i) => (held.includes(i) ? low[i]! : (rest * w) / weight));
      const more = out.flatMap((x, i) => (x < low[i]! ? [i] : []));
      if (more.length === 0) return out;
      held.push(...more);
    }
  }

  function layOut(input: MapInput, items: Map<string, Item>, H: number): MapPlaces {
    const { W, wide } = input;
    const head = headOf(input);
    const zones = input.zones.map((z) => {
      const list = z.parts.map((id) => items.get(id)!);
      const title = textWidth(z.name, 11, 600) + z.name.length * 11 * 0.13 + 16 + textWidth(count(z.lines, "line"), 12, 500) + 2 * PAD;
      return { list, weight: sum(list, (p) => p.weight), top: z.name ? head : PAD, least: Math.max(60, z.name ? Math.min(W - 1, title) : 0) };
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
          const high = Math.max((h * weight) / total + head + PAD, ...run.map((z) => (held ? z.top + PAD + 60 : 0)));
          return shares(w, run.map((z) => z.weight), run.map((z) => (held ? z.least : 0))).map((w) => ({ w, h: high }));
        }
        const w = ((W - ZONE_GAP * (k - 1)) * weight) / total;
        const h = H - ZONE_GAP * (run.length - 1) - sum(run, (z) => z.top + PAD);
        return shares(h, run.map((z) => z.weight), run.map(() => (held ? 60 : 0))).map((h, n) => ({ w, h: h + run[n]!.top + PAD }));
      };
      const limit = best ? best.cost : Infinity;
      const found = split(zones.length, k, (i, j, spent) => {
        const run = boxes(i, j);
        const bad = run.map((b, n) => b.w < zones[i + n]!.least || b.h < 60);
        if (bad.filter(Boolean).length * 1e6 > limit) return Infinity;
        return run.reduce((c, b, n) => c + (bad[n] ? 1e6 : spent + c > limit ? 0 : inside(i + n, b.w, b.h, limit - spent - c + 1e-6).cost), 0);
      }, limit);
      if (found && (!best || found.cost < best.cost)) best = { ...found, rows, k, boxes };
    };
    for (let k = 1; k <= Math.min(zones.length, wide && !held ? 6 : zones.length); k++) {
      consider(true, k);
      if (wide && k > 1) consider(false, k);
    }
    const { cuts, rows, k, boxes } = best! as Way;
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
    if (rows) places.H = Math.max(H, Math.round(across - ZONE_GAP + NOISE));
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
        items.set(p.id, { ...p, start, need: needOf(p, start), weight: weightOf(p.lines) });
      }
    }
    const tried = () => {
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
    };
    const thin = (places: MapPlaces) =>
      [...places.parts].filter(([id, { w, h }]) => {
        const p = items.get(id)!;
        const least = input.wide ? 21 : 18;
        const { name, numberHeight, pad } = face(p, p.start, w, h, numbersOf(input, p), false, least);
        return (p.tasks && numberHeight < least) || (name.lines.slice(0, -1).some((line) => [...line].length < 3) && !wrap(p.name, name.size, 700, w - 2 * pad));
      }).length;
    const first = tried();
    const many = thin(first);
    if (!many) return first;
    held = true;
    const other = tried();
    held = false;
    return thin(other) < many ? other : first;
  }

  function face(part: MapPart, start: string, w: number, h: number, shown: MapNumber[], done: boolean, least: number, say?: MapSay, small = false): MapFace {
    const n = shown.length;
    const several = n > 1;
    const words = several && w / n >= 34 && new Set(shown.map((t) => t.doing)).size > 1;
    const pad = w > 210 && h > 110 ? 13 : w > 140 && h > 84 ? 9 : 7;
    const inner = w - 2 * pad;
    const top = h >= 84 ? pad - 2 : 4;
    const word = words ? 14 : 0;
    const cellPad = several ? Math.round(Math.max(3, Math.min(10, Math.max(4, h * 0.055), (w / n - 28) / 2))) : pad;
    const low = several || h >= 84 ? cellPad : 4;
    const under = n === 0 ? pad : several ? 2 * cellPad + 5 + word : low + 2;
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
      if (lines[lines.length - 1]?.endsWith("…")) cut = wrapped ? "words" : "letters";
    }
    const nameHeight = startSize * 1.2 + lines.length * size * 1.14;
    const countSize = Math.min(13, Math.max(11, size * 0.62));
    const y = top + nameHeight + 2 + countSize * 1.3;
    const cellWidth = (t: MapNumber, H: number) => (several ? Math.max(numberWidth(t.number, H), words ? 25 : 0) + 2 * cellPad : numberWidth(t.number, H));
    let numberHeight = 0;
    let inLane = n;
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
          if (H > numberHeight) {
            numberHeight = H;
            inLane = each;
          }
        }
      }
      if (numberHeight < least && size > 11 && !small) {
        const smaller = face(part, start, w, h, shown, done, least, say, true);
        if (smaller.numberHeight > numberHeight) return smaller;
      }
    }
    const base = { pad, cut, numberHeight, end: top + nameHeight + 2 + countSize * 1.2 };
    const name = { x: pad, y: top, size, lines };
    const plain: MapFace = { ...base, start, startSize, name, counts: null, words, cells: [], titles: [], about: null };
    if (!say) return plain;

    const counts = say.counts.find((text, i, all) => textWidth(text, countSize, 500) <= (i === all.length - 1 ? w - pad - 3 : inner));
    // The cells for numbers of the height H, with room above them.
    const cellsAt = (H: number, above: number): MapCell[] => {
      const lanes = Math.ceil(n / inLane);
      const tall = H + 2 * cellPad + word + above;
      const even = Math.floor((w - CELL_GAP * (n - 1)) / n);
      const fit = shown.every((t) => cellWidth(t, H) <= even);
      const spare = (w - sum(shown, (t) => cellWidth(t, H)) - CELL_GAP * (n - 1)) / n;
      let next = 0;
      return shown.map((t, i) => {
        if (lanes > 1) {
          const wide = (w - CELL_GAP * (inLane - 1)) / inLane;
          const x = (i % inLane) * (wide + CELL_GAP);
          const top = h - (lanes - Math.floor(i / inLane)) * (tall + CELL_GAP) + CELL_GAP;
          return { x, y: top, w: wide, h: tall, numberX: x + cellPad, numberY: top + cellPad + word };
        }
        const x = next;
        const wide = i === n - 1 ? w - x : fit ? even : Math.round(cellWidth(t, H) + spare);
        const top = several ? h - tall : 0;
        next += wide + CELL_GAP;
        return { x, y: top, w: wide, h: h - top, numberX: x + cellPad, numberY: h - low - H };
      });
    };
    const LINE = 1.18;
    const named = (H: number): { above: number; titles: MapFace["titles"] } | null => {
      const all = cellsAt(H, 0);
      for (let s = Math.min(16, Math.max(12, size * 0.64)); s >= 11; s -= 0.5) {
        const titles = shown.map((t, i) => {
          const c = all[i]!;
          const x = c.numberX + numberWidth(t.number, H) + Math.max(7, H * 0.12);
          const room = c.x + c.w - cellPad - x;
          const fits = words || textWidth(t.doing ? "now" : "next", 11, 600) <= room;
          const lines = fits ? wrap(t.name!, s, 700, room, WORDS) : null;
          const high = (lines?.length ?? 6) * s * LINE + (words ? 0 : 14);
          return { x, y: h - low - high, size: s, lines: lines ?? [], word: !words, high };
        });
        if (titles.every((t) => t.lines.length > 0 && t.lines.length <= 5 && t.high <= H + 2)) return { above: 0, titles };
      }
      if (several && h > 150) {
        for (let s = 14; s >= 11.5; s -= 0.5) {
          const lines = shown.map((t, i) => wrap(t.name!, s, 700, all[i]!.w - 2 * cellPad, WORDS));
          const above = Math.max(...lines.map((l) => (l ? l.length * s * LINE + 7 : Infinity)));
          if (y + CELL_GAP + 4 + above + word + H + 2 * cellPad > h) continue;
          return { above, titles: lines.map((l, i) => ({ x: all[i]!.numberX, y: h - low - H - word - above, size: s, lines: l!, word: false })) };
        }
      }
      return null;
    };
    let found: ReturnType<typeof named> = null;
    if (n > 0 && inLane === n && shown.every((t) => t.name)) {
      const smallest = Math.max(24, numberHeight * (several && h > 150 ? 0.6 : 0.85));
      for (let H = numberHeight; H >= smallest && !found; H--) {
        found = named(H);
        if (found) numberHeight = H;
      }
    }
    const cells = n > 0 ? cellsAt(numberHeight, found?.above ?? 0) : [];
    const titles = found?.titles ?? [];

    const describe = (x: number, from: number, to: number): MapText | null => {
      const room = w - pad - x;
      if (room < 98) return null;
      for (let s = Math.min(15, Math.max(12, size * 0.66)); s >= 12; s--) {
        const most = Math.min(8, Math.floor((to - from) / (s * 1.32)));
        let text = "";
        let fitting: string[] | null = null;
        for (const sentence of say.sentences) {
          text = (text + " " + sentence).trim();
          const wrapped = wrap(text, s, 500, Math.min(room, s * 31), WORDS);
          if (!wrapped || wrapped.length > most) break;
          fitting = wrapped;
        }
        if (fitting) return { x, y: from, size: s, lines: fitting };
      }
      return null;
    };
    const floor = several ? cells[0]!.y - CELL_GAP : n > 0 ? cells[0]!.numberY : h - (done ? pad + checkHeight(h) - 4 : 4);
    let about = describe(pad, y + 5, floor - 4);
    if (!about && titles.length === 1) about = describe(titles[0]!.x, cells[0]!.numberY - 2, titles[0]!.y - 7);
    return {
      ...plain,
      numberHeight,
      counts: counts === undefined ? null : { x: pad, y: top + nameHeight + 2, size: countSize, lines: [counts] },
      cells,
      titles,
      about,
    };
  }

  // The widest numbers that as many tasks can have, whatever their status.
  const numbersOf = (input: MapInput, p: MapPart): MapNumber[] =>
    Array.from({ length: input.tasks }, (_, i) => i + 1).sort((a, b) => numberWidth(b, 100) - numberWidth(a, 100))
      .slice(0, Math.min(p.tasks, 16)).map((number, i) => ({ number, doing: i % 2 === 0 }));
  function raise(input: MapInput, items: Map<string, Item>, places: MapPlaces): void {
    const { zones, parts: at, rows } = places;
    const least = input.wide ? 21 : 18;
    const lacks = (id: string) => {
      const p = items.get(id)!;
      const { w, h } = at.get(id)!;
      const shown = numbersOf(input, p);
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

  function headline(tasks: { name: string; where: string }[], width: number, room: number, under = 0): Headline {
    const all = tasks.length;
    const stacked = all > 1 && width < 450;
    const lead = all === 1 || stacked ? 0 : Math.round(textWidth(String(all), 54, 700) + 76);
    const most = room - (stacked ? 28 : 0);
    const W = Math.max(width, 120);
    // Only these may lose their end: a name of over 60 characters, and one
    // that is too wide for the whole width between its places to break.
    const long = (t: { name: string }) => [...t.name].length > 60 || !wrap(t.name, 14, 700, W - lead - 41, WORDS);
    const fit = (n: number, size: number, columns: number, parts: boolean, lines: number, cutting: boolean): Headline | null => {
      const badge = Math.round(Math.min(70, Math.max(24, size * (all === 1 ? 1.75 : 1.4))));
      const gap = Math.round(size * 0.45);
      const whereSize = Math.max(12, Math.min(18, size * 0.46));
      const side = Math.round(badge * 1.3) + gap + 4;
      const free = W - lead - (columns - 1) * 18;
      const below = under && under + size * 0.11;
      const deep = Math.ceil(n / columns);
      if (columns * (side + 1) > free || deep * badge + 5 * (deep - 1) + below > most) return null;
      const shown = tasks.slice(0, n);
      // Columns as wide as their text when that fits, else equal ones.
      const own = Array<number>(columns).fill(0);
      shown.forEach((t, i) => {
        const text = Math.max(textWidth(t.name, size, 700), parts ? textWidth(t.where, whereSize, 500) : 0);
        own[i % columns] = Math.max(own[i % columns]!, side + Math.ceil(text) + 1);
      });
      const spare = (free - sum(own, (x) => x)) / columns;
      const widths = own.map((x) => Math.floor(spare >= 0 ? x + spare : free / columns));
      if (widths[0]! < side + 60) return null;
      const items: Headline["items"] = [];
      const rows: number[] = [];
      for (const [i, t] of shown.entries()) {
        const to = widths[i % columns]! - side;
        let name = wrap(t.name, size, 700, to, WORDS);
        // A name that must keep its end may still break inside a word.
        if (cutting) name ??= wrapAnywhere(t.name, size, 700, to);
        const full = name?.length;
        if (cutting && (n === 1 || long(t))) name = clip(name!, lines, size, 700, to);
        const where = parts ? wrap(t.where, whereSize, 500, to, WORDS) : [];
        if (!name || !where || name.length > lines) return null;
        items.push({ name, where, cut: name.length !== full && name[name.length - 1]!.endsWith("…") });
        const row = Math.floor(i / columns);
        rows[row] = Math.max(rows[row] ?? 0, badge, name.length * size * 1.15 + where.length * whereSize * 1.25);
      }
      const high = sum(rows, (x) => x) + 5 * (rows.length - 1);
      return high + below <= most ? { stacked, lead, size, whereSize, badge, gap, widths, items } : null;
    };
    // In the smallest letters a task is 42 wide with 18 beside it, and 24 high
    // with 5 below it. More than that never fit, so none of those is tried.
    const across = Math.max(1, Math.floor((W - lead + 18) / 60));
    for (let n = Math.min(all, across * Math.floor((most + 5) / 29)); n > 0; n--) {
      const ways: [parts: boolean, lines: number, smallest: number][] = [[true, 2, 14], [false, 2, 14], [false, 9, 14]];
      if (n > 2) ways.unshift([true, 1, 16], [false, 1, 14]);
      for (const [parts, lines, smallest] of ways) {
        for (let size = 40; size >= smallest; size--) {
          for (let columns = 1; columns <= Math.min(n, across); columns++) {
            const found = fit(n, size, columns, parts, lines, false);
            if (found) return found;
          }
        }
      }
      for (let lines = 9; lines >= (n > 1 ? 2 : 1); lines--) {
        for (let columns = 1; columns <= Math.min(n, across); columns++) {
          const found = fit(n, 14, columns, false, lines, true);
          if (found) return found;
        }
      }
    }
    return { stacked, lead, size: 14, whereSize: 12, badge: 24, gap: 6, widths: [W - lead], items: [] };
  }

  return { place, face, headline, count, numberWidth, checkHeight, sharedStart, weightOf, headOf };
}

// Builds data/games/<game>/*.json (+ compendium.csv) and data/canonical/personas.json
// from the untouched upstream files in data/raw/. Run: node scripts/build-data.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'data/raw');
const OUT = path.join(ROOT, 'data/games');

const raw = (f) => JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8'));
const write = (f, data) => {
  const file = path.join(OUT, f);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n');
};

export const slug = (name) =>
  name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Upstream spells some personas differently per game; map them to one canonical ID.
const ALIASES = {
  'arsene': 'arsene',
  'niddhoggr': 'nidhoggr',
  'raja-naga': 'naga-raja',
  'seiten-taisei': 'qitian-dasheng',
  'kusi-mitama': 'kushi-mitama',
  'yaksini': 'yakshini',
  'mithra': 'mithras',
};
const canonicalId = (name) => ALIASES[slug(name)] ?? slug(name);

const RESIST_WORDS = { '-': 'normal', w: 'weak', s: 'resist', S: 'resist', n: 'null', r: 'repel', d: 'drain' };
const SKILL_EFFECTS = raw('shared/skill-effects.json');

// ---------- decoders ----------

// Skill rows are positional: a = [name, element, target], b = numbers, c = [effect, condition, card].
// Mirrors upstream src/app/pq2/models/skill-importer.ts.
function decodeSkill(id, { a: [name, element, target], b, c: [effect, cond, card] }) {
  const [rank, cost, power, minHits, maxHits, accuracy, crit, mod] = b;
  const condStr = cond.startsWith('FMT') ? SKILL_EFFECTS[cond.slice(3)] : cond;
  const modStr = `${mod < 1000 ? mod : (mod - 1000) / 100}`;
  return {
    id: slug(name),
    name,
    element,
    target: target === '-' ? 'Self' : target,
    rank: rank || 99,
    unique: (rank || 99) > 89,
    cost: !cost ? null
      : cost < 1000 ? { type: 'hp%', amount: cost }
      : cost < 2000 ? { type: 'sp', amount: cost - 1000 }
      : { type: 'other', amount: cost - 2000 },
    power: power || null,
    hits: maxHits > 1 ? [minHits, maxHits] : null,
    accuracy,
    crit,
    effect: cond === '-' ? '' : condStr.replace('$1', modStr).replace('$2', effect),
    cardSource: card === '-' ? null : card,
    _upstreamKey: id,
  };
}

// Skill values: <= base level → innate (order by value); otherwise level learned;
// > 1000 → learned outside level-ups (P3R theurgy / link skills, party unlock codes).
function decodeSkills(skills, lvl) {
  const out = { innate: [], learned: [], special: [] };
  for (const [name, v] of Object.entries(skills).sort((x, y) => x[1] - y[1])) {
    if (v > 1000) out.special.push(name);
    else if (v <= lvl) out.innate.push(name);
    else out.learned.push({ skill: name, level: v });
  }
  return out;
}

function decodeResists(str, elems) {
  return Object.fromEntries(elems.map((e, i) => [e, RESIST_WORDS[str[i]] ?? str[i]]));
}

// Unlock files list categories whose condition keys may hold several comma-separated personas.
function decodeUnlocks(categories) {
  const out = {};
  for (const { category, conditions } of categories)
    for (const [names, condition] of Object.entries(conditions))
      for (const name of names.split(',')) out[name] = { category, condition };
  return out;
}

// Fusion charts are lower triangles. P4G's is a full square packing two charts (upstream per-fusion-chart.ts):
// above the diagonal = normal 2-persona fusion, on/below = triangle (3-persona) fusion.
// Emits symmetric lookups; same-arcana normal fusion is null (handled by the "go down" rule).
function decodeChart({ races, table }) {
  const square = table[0].length > 1;
  const empty = () => Object.fromEntries(races.map((r) => [r, {}]));
  const normal = empty(), triangle = square ? empty() : null;
  table.forEach((row, i) => row.forEach((res, j) => {
    const v = res === '-' ? null : res;
    const [lo, hi] = [Math.min(i, j), Math.max(i, j)];
    const target = !square ? normal : j > i ? normal : triangle;
    target[races[lo]][races[hi]] = target[races[hi]][races[lo]] = v;
    if (square && i === j) normal[races[i]][races[i]] = null;
  }));
  return { normal: { arcana: races, chart: normal }, triangle: triangle && { arcana: races, chart: triangle } };
}

// Keyed by skill name like upstream: row numbers collide between base and overlay files.
const mergeSkillFiles = (...files) =>
  Object.fromEntries(files.flatMap((f) => Object.values(raw(f))).map((row) => [row.a[0], row]));

// ---------- per game ----------

function buildGame(game, cfg) {
  const conf = raw(cfg.compConfig);
  const resistElems = conf.resistElems;
  const unlocks = decodeUnlocks(cfg.unlocks.flatMap(raw));
  const recipes = raw(cfg.recipes);
  const prereqs = cfg.prereqs ? raw(cfg.prereqs) : {};
  const treasures = cfg.elementChart ? raw(cfg.elementChart).elems : [];

  const skillRows = mergeSkillFiles(...cfg.skills);
  const skills = Object.entries(skillRows).map(([k, row]) => decodeSkill(k, row));
  const skillByName = new Map(skills.map((s) => [s.name, s]));

  const personaOf = (name, d, isParty) => {
    const unlock = unlocks[name] ?? null;
    const p = {
      id: canonicalId(name),
      name,
      arcana: d.race.replace(/ P$/, ''),
      level: d.lvl,
      inherits: d.inherits,
      stats: Object.fromEntries(conf.baseStats.map((s, i) => [s.toLowerCase(), d.stats[i]])),
      resists: decodeResists(d.resists, resistElems),
      skills: decodeSkills(d.skills, d.lvl),
    };
    if (!isParty) {
      p.fusion = treasures.includes(name) ? 'treasure' : name in recipes ? 'special' : 'normal';
      p.unlock = unlock;
      p.dlc = unlock?.category === 'Downloadable Content';
      p.maxLink = /^Maxed/.test(unlock?.category ?? '');
    }
    if (d.heart) p.heartItem = { item: d.heart, level: d.heartlvl };
    if (d.item) p.itemization = { normal: d.item, electricChair: d.itemr ?? null };
    if (d.trait) p.trait = d.trait;
    if (prereqs[name]) p.prereq = prereqs[name];
    return p;
  };

  const arcanaOrder = conf.races;
  const sortP = (a, b) => arcanaOrder.indexOf(a.arcana) - arcanaOrder.indexOf(b.arcana) || a.level - b.level;
  const demons = Object.assign({}, ...cfg.demons.map(raw));
  const compendium = Object.entries(demons).map(([n, d]) => personaOf(n, d, false)).sort(sortP);
  const party = Object.entries(raw(cfg.party)).map(([n, d]) => personaOf(n, d, true)).sort(sortP);

  // learnedBy back-references on skills (compendium personas only)
  for (const p of compendium) {
    const add = (skill, how) => skillByName.get(skill)?.learnedBy.push({ persona: p.id, ...how });
    skills.forEach((s) => (s.learnedBy ??= []));
    p.skills.innate.forEach((s) => add(s, { innate: true }));
    p.skills.learned.forEach(({ skill, level }) => add(skill, { level }));
    p.skills.special.forEach((s) => add(s, { special: true }));
  }
  const names = new Set(compendium.map((p) => p.name));
  const dupes = (ids) => ids.filter((id, i) => ids.indexOf(id) !== i);
  const charts = decodeChart(raw(cfg.chart));
  const asymmetric = [charts.normal, charts.triangle].filter(Boolean).flatMap(({ arcana, chart }) =>
    arcana.flatMap((a) => arcana.filter((b) => chart[a][b] !== chart[b][a]).map((b) => `${a}x${b}`)));
  const errors = [
    ...compendium.flatMap((p) =>
      [...p.skills.innate, ...p.skills.learned.map((l) => l.skill), ...p.skills.special]
        .filter((s) => !skillByName.has(s)).map((s) => `unknown skill ${p.name}: ${s}`)),
    ...Object.keys(unlocks).filter((n) => !names.has(n)).map((n) => `unlock for unknown persona: ${n}`),
    ...Object.entries(recipes).flatMap(([r, ins]) => [r, ...ins]).filter((n) => !names.has(n))
      .map((n) => `recipe uses unknown persona: ${n}`),
    ...dupes(compendium.map((p) => p.id)).map((id) => `duplicate persona id: ${id}`),
    ...dupes(skills.map((s) => s.id)).map((id) => `duplicate skill id: ${id}`),
    ...asymmetric.map((c) => `asymmetric chart cell: ${c}`),
  ].map((e) => `${game}: ${e}`);

  const inheritance = cfg.inheritRatios
    ? (({ elems, inherits, ratios }) => ({
        kind: 'ratios',
        note: 'P4G uses inheritance weights per element, not hard bans. Higher = more likely.',
        elements: elems,
        types: Object.fromEntries(inherits.map((t, i) => [t, Object.fromEntries(elems.map((e, j) => [e, ratios[i][j]]))])),
      }))(raw(cfg.inheritRatios))
    : {
        kind: 'bans',
        note: 'true = this inherit type can inherit skills of that element.',
        elements: conf.inheritElems,
        types: Object.fromEntries(Object.entries(conf.inheritTypes).map(([t, bits]) =>
          [t, Object.fromEntries(conf.inheritElems.map((e, i) => [e, bits[i] === '1']))])),
      };

  const specialRecipes = Object.fromEntries(Object.entries(recipes).filter(([, v]) => v.length));

  write(`${game}/compendium.json`, compendium);
  write(`${game}/party.json`, party);
  write(`${game}/skills.json`, skills.map(({ _upstreamKey, ...s }) => s).sort((a, b) => a.name.localeCompare(b.name)));
  write(`${game}/fusion-chart.json`, charts.normal);
  if (charts.triangle) write(`${game}/triangle-chart.json`, charts.triangle);
  write(`${game}/special-recipes.json`, specialRecipes);
  write(`${game}/unlocks.json`, unlocks);
  write(`${game}/inheritance.json`, inheritance);
  if (cfg.elementChart) {
    const { elems, races, table } = raw(cfg.elementChart);
    write(`${game}/treasure-chart.json`, {
      note: 'Fusing a treasure demon with a persona of this arcana shifts the result up/down this many ranks within the arcana.',
      treasures: elems,
      chart: Object.fromEntries(races.map((r, i) => [r, Object.fromEntries(elems.map((e, j) => [e, table[i][j]]))])),
    });
  }
  write(`${game}/compendium.csv`, toCsv(compendium, resistElems, conf.baseStats));

  return { compendium, party, skills, errors };
}

function toCsv(compendium, resistElems, baseStats) {
  const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
  const cols = ['id', 'name', 'arcana', 'level', 'inherits', 'fusion', 'dlc', 'maxLink',
    ...baseStats.map((s) => s.toLowerCase()), ...resistElems.map((e) => `res_${e}`), 'innate_skills', 'learned_skills'];
  const rows = compendium.map((p) => [
    p.id, p.name, p.arcana, p.level, p.inherits, p.fusion, p.dlc, p.maxLink,
    ...baseStats.map((s) => p.stats[s.toLowerCase()]), ...resistElems.map((e) => p.resists[e]),
    p.skills.innate.join(';'), p.skills.learned.map((l) => `${l.skill}@${l.level}`).join(';'),
  ].map(q).join(','));
  return [cols.join(','), ...rows].join('\n') + '\n';
}

// ---------- configs ----------
// Overlay order matters: later files override earlier ones (matches upstream compendium.module.ts).
const GAMES = {
  p3r: {
    compConfig: 'p3r/comp-config.json',
    demons: ['p3r/demon-data.json'],
    party: 'p3r/party-data.json',
    skills: ['p3r/skill-data.json'],
    chart: 'p3r/fusion-chart.json',
    recipes: 'p3r/special-recipes.json',
    unlocks: ['p3r/demon-unlocks.json'],
  },
  'p3r-aigis': {
    compConfig: 'p3r/comp-config.json',
    demons: ['p3r-aigis/aeg-demon-data.json'],
    party: 'p3r-aigis/aeg-party-data.json',
    skills: ['p3r/skill-data.json', 'p3r-aigis/aeg-skill-data.json'],
    chart: 'p3r/fusion-chart.json',          // upstream shares P3R's chart and recipes
    recipes: 'p3r/special-recipes.json',
    unlocks: ['p3r-aigis/aeg-demon-unlocks.json'],
  },
  p4g: {
    compConfig: 'p4g/comp-config.json',
    demons: ['p4g/demon-data.json', 'p4g/golden-demon-data.json'],
    party: 'p4g/golden-party-data.json',
    skills: ['p4g/skill-data.json', 'p4g/golden-skill-data.json'],
    chart: 'p4g/golden-fusion-chart.json',
    recipes: 'p4g/special-recipes.json',
    unlocks: ['p4g/golden-demon-unlocks.json'],
    inheritRatios: 'p4g/inheritance-types.json',
  },
  p5r: {
    compConfig: 'p5r/comp-config.json',
    demons: ['p5r/roy-demon-data.json'],
    party: 'p5r/roy-party-data.json',
    skills: ['p5r/skill-data.json', 'p5r/roy-skill-data.json'],
    chart: 'p5r/roy-fusion-chart.json',
    recipes: 'p5r/roy-special-recipes.json',
    unlocks: ['p5r/roy-demon-unlocks.json'],
    prereqs: 'p5r/roy-fusion-prereqs.json',
    elementChart: 'p5r/roy-element-chart.json',
  },
};

const canonical = {};
const errors = [];
for (const [game, cfg] of Object.entries(GAMES)) {
  const { compendium, party, skills, errors: gameErrors } = buildGame(game, cfg);
  errors.push(...gameErrors);
  for (const p of compendium) {
    const c = (canonical[p.id] ??= { id: p.id, names: {} });
    c.names[game] = p.name;
  }
  console.log(`${game}: ${compendium.length} personas, ${party.length} party, ${skills.length} skills`);
}

const sorted = Object.values(canonical).sort((a, b) => a.id.localeCompare(b.id));
for (const c of sorted) c.aliases = [...new Set(Object.values(c.names))].filter((n) => n !== Object.values(c.names)[0]);
fs.writeFileSync(path.join(ROOT, 'data/canonical/personas.json'), JSON.stringify(sorted, null, 2) + '\n');
const inAll = sorted.filter((c) => ['p3r', 'p4g', 'p5r'].every((g) => g in c.names)).length;
console.log(`canonical: ${sorted.length} personas, ${inAll} in P3R+P4G+P5R`);

if (errors.length) {
  console.error(`\n${errors.length} data check(s) failed:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}

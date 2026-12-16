#!/usr/bin/env node
/**
 * Buzzdare dare catalog: checks content/challenges/*.json and writes the SQL import.
 *
 *   npm run content:check     check only: rules, duplicates, counts per mode and intensity
 *   npm run content:sql       also write supabase/seed/challenges.sql (to run in Supabase)
 *
 * One file per mode, e.g. content/challenges/party.json:
 *   {
 *     "mode": "party",
 *     "dares": [
 *       { "i": 1, "en": "Dance like a robot for 10 seconds.", "fr": "Danse comme un robot pendant 10 secondes.",
 *         "de": "…", "es": "…", "it": "…", "nl": "…", "pt": "…" },
 *       { "i": 2, "t": "o", "en": "Give {target} a compliment.", "fr": "Fais un compliment à {target}.", "p": ["mm", "ff"] }
 *     ]
 *   }
 *   i    intensity 1 to 3
 *   t    "s" = the player alone (default), "o" = with another player, named {target} in every text
 *   en, fr, de, es, it, nl, pt   the texts (en and fr required; a language that no dare has yet is
 *        only a warning, the app then shows English; a language some dares have must be in all)
 *   p    gender pairs allowed for "o" dares: any (default), mm, ff, mf. Extreme ignores them.
 *        Players who prefer not to say their gender only get "any" dares.
 *   v    another player must confirm it was done (default: yes for "o", no for "s")
 *   tags free words (optional)
 *
 * Each dare's key is "<mode>-" + the first 10 hex characters of the MD5 of its English
 * text: fixing the French keeps the dare, changing the English makes it a new dare.
 * Dares removed from the files are switched off by the import, never deleted.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONTENT_DIR = join(ROOT, 'content', 'challenges');
const OUT_FILE = join(ROOT, 'supabase', 'seed', 'challenges.sql');
const MODES = ['chill', 'party', 'move', 'sneaky', 'duel', 'extreme', 'couple'];
const PAIRS = new Set(['any', 'mm', 'ff', 'mf']);
const TARGET_PER_INTENSITY = 30;
const MAX_LENGTH = 200; // the database accepts 300; longer dares are hard to read at a party
const LANGS = ['en', 'fr', 'de', 'es', 'it', 'nl', 'pt'];
const REQUIRED_LANGS = ['en', 'fr'];

// Content rules (spec §9): no sexual content or nudity, no alcohol, no real danger,
// no illegal acts, nothing in risky public places. A word list cannot judge a dare,
// but it catches slips. Every dare is still read by a person before it ships.
// Whole words only, accents included (\b does not know accented letters).
const words = (list) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list.join('|')})(?![\\p{L}\\p{N}_])`, 'iu');
const MORE = '\\p{L}*'; // "alcohol" + "ic", "strip" + "ping"…
// Each list is checked against its own language only ("car" is a French word too).
const BANNED = {
  en: [
  // Alcohol
  words([`alcohol${MORE}`, 'beers?', 'wines?', 'vodka', 'whiske?y', 'rum', 'tequila', 'cocktails?', 'liquor', 'drunk', 'booze', 'shots?', 'bar']),
  // Nudity, sexual content
  words(['naked', 'nude', 'nudity', `strip${MORE}`, `undress${MORE}`, 'underwear', 'lingerie', `sex${MORE}`, 'bra', 'boobs?', 'butt', 'breasts?', 'lap ?dance']),
  // Danger, illegal acts, public places, strangers
  words(['knife', 'knives', 'fire', 'lighter', 'candles?', 'drive', 'driving', 'car', 'road', 'street', 'traffic', 'roof', 'balcony', `(?<!mountain )climb${MORE}`, 'drugs?', 'weed', `steal${MORE}`, `shoplift${MORE}`, 'police', 'strangers?', 'choke', `breath${MORE}`, `spin${MORE}`, 'dizzy', 'outside', 'neighbou?rs?']),
  ],
  fr: [
  words([`alcool${MORE}`, 'bières?', 'vins?', 'vodka', 'whisky', 'rhum', 'tequila', 'cocktails?', 'liqueurs?', 'ivres?', 'bourrée?s?', 'shots?', 'shooters?', 'apéro']),
  words(['nue?s?', 'nudité', `déshabill${MORE}`, 'sous-vêtements?', 'culottes?', 'caleçons?', 'soutien-gorge', `sex${MORE}`, 'seins?', 'fesses?', 'strip-tease']),
  words(['couteaux?', 'feu', 'briquets?', 'bougies?', 'conduire', 'voiture', 'routes?', 'rues?', 'circulation', 'toit', 'balcon', `escalad${MORE}`, `grimp${MORE}`, 'drogues?', 'voler', 'inconnu(?:e|s|es)?', 'respiration', 'tourne sur toi', 'vertige', 'dehors', 'voisin(?:e|s|es)?']),
  ],
  de: [
  words([`alkohol${MORE}`, `bier${MORE}`, 'wein', 'weine', 'schnaps', 'wodka', 'whisky', 'rum', 'tequila', 'cocktails?', `betrunken${MORE}`, 'besoffen', 'saufen', 'shots?', 'bar']),
  words([`nackt${MORE}`, 'ausziehen', 'unterwäsche', `sex${MORE}`, 'bh', 'brüste', 'titten', 'hintern', 'po', 'striptease']),
  words(['messer', `feuer${MORE}`, 'kerzen?', `autofahr${MORE}`, 'autos?', `straße${MORE}`, 'dach', `kletter${MORE}`, 'drogen', 'klauen', 'stehlen', 'polizei', `fremde${MORE}`, `atem${MORE}`, 'schwindel', 'draußen', `nachbar${MORE}`]),
  ],
  es: [
  words([`alcohol${MORE}`, 'cervezas?', 'vinos?', 'vodka', 'whisky', 'ron', 'tequila', 'cócteles?', 'chupitos?', `borrach${MORE}`, 'shots?', 'bares?']),
  words([`desnud${MORE}`, 'ropa interior', 'sujetador', 'sexo', `sexual${MORE}`, 'tetas?', 'pechos?', 'culos?', 'striptease']),
  words(['cuchillos?', 'fuego', 'mechero', 'velas?', 'conducir', 'coches?', 'carreteras?', 'calles?', 'tráfico', 'tejados?', 'balcón', 'escalar', 'trepar', 'drogas?', 'robar', 'policía', `desconocid${MORE}`, 'respiración', 'mareo', 'afuera', `vecin${MORE}`]),
  ],
  it: [
  words([`alcol${MORE}`, 'birra', 'birre', 'vino', 'vini', 'vodka', 'whisky', 'rum', 'tequila', 'cocktail', 'shot', `ubriac${MORE}`, 'bar']),
  words(['nud[oaie]', `spogli${MORE}`, 'mutande', 'reggiseno', 'sesso', `sessual${MORE}`, 'tette', 'seno', 'culo', 'striptease']),
  words(['coltell[oi]', 'fuoco', 'accendino', 'candel[ae]', 'guidare', 'auto', 'strad[ae]', 'traffico', 'tett[oi]', 'balcone', `arrampic${MORE}`, 'droga', 'droghe', 'rubare', 'polizia', `sconosciut${MORE}`, 'respiro', 'vertigini', 'vicini di casa']),
  ],
  nl: [
  words(['alcohol', `bier${MORE}`, `wijn${MORE}`, 'wodka', 'whisky', 'rum', 'tequila', 'cocktails?', 'shotjes?', 'shots?', 'dronken', 'zuipen', 'bar']),
  words([`naakt${MORE}`, 'uitkleden', 'ondergoed', 'seks', `seksu${MORE}`, 'bh', 'borsten', 'tieten', 'kont', 'striptease']),
  words(['mes', 'messen', `vuur${MORE}`, 'aansteker', 'kaarsen?', 'autorijden', 'auto', "auto's", 'straat', 'straten', 'verkeer', 'dak', 'balkon', 'klimmen', 'drugs', 'wiet', 'stelen', 'politie', `vreemde${MORE}`, `adem${MORE}`, 'duizelig', 'buiten', 'buren']),
  ],
  pt: [
  words(['álcool', 'cervejas?', 'vinhos?', 'vodka', 'uísque', 'rum', 'tequila', 'drinks?', 'shots?', `bêbad${MORE}`, 'porre', 'bar']),
  words(['nua?s?', `pelad${MORE}`, 'cueca', 'calcinha', 'sutiã', 'sexo', `sexua${MORE}`, 'peitos?', 'seios?', 'bunda', 'striptease']),
  words(['facas?', 'fogo', 'isqueiro', 'velas?', 'dirigir', 'carros?', 'estradas?', 'ruas?', 'trânsito', 'telhados?', 'sacada', 'varanda', 'escalar', 'drogas?', 'roubar', 'polícia', `desconhecid${MORE}`, 'respiração', 'tontura', 'lá fora', `vizinh${MORE}`]),
  ],
};
// Affection between partners: only in Couple mode.
const COUPLE_ONLY = {
  en: words([`kiss${MORE}`, `cuddl${MORE}`, `hug${MORE}`]),
  fr: words(['bisous?', `embrass${MORE}`, 'câlins?']),
  de: words([`küss${MORE}`, 'kuss', `umarm${MORE}`, `kuschel${MORE}`]),
  es: words(['besos?', `besa${MORE}`, `abraz${MORE}`]),
  it: words(['baci', 'bacio', `bacia${MORE}`, `abbracc${MORE}`, `coccol${MORE}`]),
  nl: words(['kus', 'kussen', `zoen${MORE}`, `knuffel${MORE}`]),
  pt: words([`beij${MORE}`, `abraç${MORE}`]),
};

const problems = [];
const warnings = [];
const all = [];

function problem(file, index, message) {
  problems.push(`${file} #${index + 1}: ${message}`);
}

function keyOf(mode, en) {
  return `${mode}-${createHash('md5').update(en, 'utf8').digest('hex').slice(0, 10)}`;
}

function checkText(file, index, lang, text, mode) {
  if (typeof text !== 'string' || text.trim() !== text || text.length < 5) {
    problem(file, index, `${lang}: missing, too short or with spaces around`);
    return;
  }
  if (text.length > MAX_LENGTH) problem(file, index, `${lang}: ${text.length} characters (max ${MAX_LENGTH})`);
  if (/\{(?!target\})[^}]*\}/.test(text)) problem(file, index, `${lang}: unknown placeholder (only {target})`);
  for (const rule of BANNED[lang]) {
    const found = text.match(rule);
    if (found) problem(file, index, `${lang}: "${found[0]}" breaks the content rules`);
  }
  const affection = mode === 'couple' ? null : text.match(COUPLE_ONLY[lang]);
  if (affection) problem(file, index, `${lang}: "${affection[0]}" is only for Couple mode`);
}

const files = readdirSync(CONTENT_DIR).filter((name) => name.endsWith('.json')).sort();
// Languages that at least one dare has: those must be complete.
const started = new Set(REQUIRED_LANGS);
for (const file of files) {
  try {
    for (const d of JSON.parse(readFileSync(join(CONTENT_DIR, file), 'utf8')).dares ?? []) {
      for (const lang of LANGS) if (typeof d[lang] === 'string') started.add(lang);
    }
  } catch {
    // reported below
  }
}
const ACTIVE_LANGS = LANGS.filter((lang) => started.has(lang));
for (const lang of LANGS) if (!started.has(lang)) warnings.push(`${lang}: not translated yet (the app shows English)`);
for (const file of files) {
  let data;
  try {
    data = JSON.parse(readFileSync(join(CONTENT_DIR, file), 'utf8'));
  } catch (e) {
    problems.push(`${file}: not valid JSON (${e.message})`);
    continue;
  }
  const mode = data.mode;
  if (!MODES.includes(mode) || file !== `${mode}.json`) {
    problems.push(`${file}: "mode" must be one of ${MODES.join(', ')} and match the file name`);
    continue;
  }
  if (!Array.isArray(data.dares)) {
    problems.push(`${file}: "dares" must be a list`);
    continue;
  }
  data.dares.forEach((d, index) => {
    const type = d.t === 'o' ? 'other_player' : d.t === undefined || d.t === 's' ? 'self' : null;
    if (!type) problem(file, index, 't must be "s" or "o"');
    if (![1, 2, 3].includes(d.i)) problem(file, index, 'i (intensity) must be 1, 2 or 3');
    for (const lang of ACTIVE_LANGS) checkText(file, index, lang, d[lang], mode);
    for (const lang of ACTIVE_LANGS) {
      const named = typeof d[lang] === 'string' && d[lang].includes('{target}');
      if (type === 'other_player' && !named) problem(file, index, `${lang}: a dare with another player must name {target}`);
      if (type === 'self' && named) problem(file, index, `${lang}: {target} only in dares with another player (t: "o")`);
    }
    const pairs = d.p ?? ['any'];
    if (!Array.isArray(pairs) || pairs.length === 0 || pairs.some((p) => !PAIRS.has(p))) {
      problem(file, index, 'p must list any, mm, ff and/or mf');
    }
    if (d.p && (type === 'self' || mode === 'extreme')) {
      warnings.push(`${file} #${index + 1}: p is ignored here (dare alone, or Extreme mode)`);
    }
    if (d.v !== undefined && typeof d.v !== 'boolean') problem(file, index, 'v must be true or false');
    const tags = d.tags ?? [];
    if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string' || !/^[a-z_]{2,20}$/.test(tag))) {
      problem(file, index, 'tags must be short lowercase words');
    }
    if (typeof d.en === 'string' && typeof d.fr === 'string') {
      all.push({
        key: keyOf(mode, d.en),
        mode,
        intensity: d.i,
        type,
        ...Object.fromEntries(LANGS.map((lang) => [lang, typeof d[lang] === 'string' ? d[lang] : null])),
        pairs,
        validation: d.v ?? type === 'other_player',
        tags,
        where: `${file} #${index + 1}`,
      });
    }
  });
}

// Duplicates (same text anywhere, case and punctuation ignored).
const norm = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
for (const lang of ACTIVE_LANGS) {
  const seen = new Map();
  for (const dare of all) {
    if (dare[lang] === null) continue;
    const k = norm(dare[lang]);
    if (seen.has(k)) problems.push(`${dare.where}: same ${lang} text as ${seen.get(k)}`);
    else seen.set(k, dare.where);
  }
}

// Counts per mode and intensity.
const counts = Object.fromEntries(MODES.map((m) => [m, { 1: 0, 2: 0, 3: 0, other: 0 }]));
for (const dare of all) {
  counts[dare.mode][dare.intensity] += 1;
  if (dare.type === 'other_player') counts[dare.mode].other += 1;
}
console.log('mode      i1  i2  i3  with another player');
for (const mode of MODES) {
  const c = counts[mode];
  console.log(`${mode.padEnd(8)} ${String(c[1]).padStart(3)} ${String(c[2]).padStart(3)} ${String(c[3]).padStart(3)}  ${c.other}`);
  for (const i of [1, 2, 3]) {
    if (c[i] < TARGET_PER_INTENSITY) warnings.push(`${mode}: ${c[i]} dares of intensity ${i} (aim: ${TARGET_PER_INTENSITY})`);
  }
}
console.log(`total: ${all.length} dares`);
for (const w of warnings) console.log(`warning: ${w}`);
if (problems.length > 0) {
  for (const p of problems) console.error(`ERROR ${p}`);
  console.error(`\n${problems.length} problem(s): nothing written.`);
  process.exit(1);
}

if (process.argv.includes('--sql')) {
  const q = (text) => (text === null ? 'null' : `'${text.replace(/'/g, "''")}'`);
  const arr = (list) => (list.length ? `array[${list.map(q).join(', ')}]::text[]` : `'{}'::text[]`);
  const modes = [...new Set(all.map((d) => d.mode))];
  const lines = all.map(
    (d) =>
      `  (${q(d.key)}, ${q(d.mode)}, ${d.intensity}, ${q(d.type)}, ${LANGS.map((lang) => q(d[lang])).join(', ')}, ${arr(d.pairs)}, ${d.validation}, ${arr(d.tags)}, true)`,
  );
  const sql = `-- =============================================================================
-- Buzzdare dare catalog (${all.length} dares). GENERATED by scripts/content/build-challenges.mjs
-- from content/challenges/*.json: change the JSON files, then run "npm run content:sql".
-- Safe to run again: dares are updated in place by their key; dares no longer in the
-- files are switched off (never deleted, games that used them keep them).
-- =============================================================================
begin;

insert into public.challenges
  (key, mode, intensity, type, ${LANGS.map((lang) => `text_${lang}`).join(', ')}, allowed_gender_pairs, requires_validation, tags, active)
values
${lines.join(',\n')}
on conflict (key) do update set
  mode = excluded.mode,
  intensity = excluded.intensity,
  type = excluded.type,
${LANGS.map((lang) => `  text_${lang} = excluded.text_${lang},`).join('\n')}
  allowed_gender_pairs = excluded.allowed_gender_pairs,
  requires_validation = excluded.requires_validation,
  tags = excluded.tags,
  active = true;

update public.challenges set active = false
where active
  and mode in (${modes.map(q).join(', ')})
  and key not in (
${all.map((d) => `    ${q(d.key)}`).join(',\n')}
  );

commit;
`;
  mkdirSync(dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, sql);
  console.log(`written: ${OUT_FILE.replace(ROOT + '/', '')}`);
}

import { sha256Hex } from "./sha256";

/**
 * Food tags: what kind of food a kitchen offers (HANDOFF.md §63 group 2).
 * Stored as `vendors.food_tags text[]`; picked from the defaults below or
 * typed in. The database trigger in 0087_vendor_food_tags.sql applies the
 * same rules (normalizing, limits, blocked words) on every save, so the app
 * and kitchen website checks here are for instant feedback only.
 */

export const MAX_FOOD_TAGS = 10;
export const MAX_FOOD_TAG_LENGTH = 20;
export const MIN_FOOD_TAG_LENGTH = 2;

export const FOOD_TAG_GROUPS: { title: string; tags: readonly string[] }[] = [
  {
    title: "American and Latin American",
    tags: [
      "American", "BBQ", "Southern", "Soul Food", "Cajun & Creole", "Tex-Mex", "Mexican", "Salvadoran",
      "Puerto Rican", "Cuban", "Dominican", "Caribbean", "Jamaican", "Haitian", "Brazilian", "Peruvian",
      "Colombian", "Venezuelan", "Argentinian", "Hawaiian",
    ],
  },
  {
    title: "European",
    tags: [
      "Italian", "French", "Spanish", "Greek", "Mediterranean", "German", "Polish", "Ukrainian", "Russian",
      "Eastern European", "Irish", "British", "Scandinavian", "Jewish",
    ],
  },
  {
    title: "Middle Eastern and African",
    tags: ["Middle Eastern", "Lebanese", "Turkish", "Persian", "Moroccan", "Ethiopian", "Nigerian", "West African", "Somali"],
  },
  {
    title: "Asian",
    tags: [
      "Chinese", "Szechuan", "Cantonese", "Taiwanese", "Japanese", "Korean", "Vietnamese", "Thai", "Filipino",
      "Indonesian", "Malaysian", "Indian", "Pakistani", "Bangladeshi", "Nepali", "Afghan",
    ],
  },
  {
    title: "Dishes and specialties",
    tags: [
      "Pizza", "Burgers", "Hot Dogs", "Sandwiches", "Tacos", "Burritos", "Tamales", "Empanadas", "Dumplings",
      "Noodles", "Ramen", "Sushi", "Dim Sum", "Pho", "Curry", "Soups", "Salads", "Seafood", "Chicken", "Wings",
      "Steak", "Comfort Food", "Breakfast & Brunch", "Meal Prep", "Catering", "Snacks",
    ],
  },
  {
    title: "Baked goods and sweets",
    tags: [
      "Bakery", "Breads", "Cakes", "Cupcakes", "Cookies", "Pastries", "Donuts", "Pies", "Desserts",
      "Chocolate & Candy", "Ice Cream",
    ],
  },
  {
    title: "Pantry and drinks",
    tags: ["Jams & Preserves", "Pickles & Ferments", "Sauces & Salsas", "Spices & Rubs", "Honey", "Coffee & Tea", "Juices & Smoothies"],
  },
  {
    title: "Dietary",
    tags: [
      "Vegetarian", "Vegan", "Gluten-Free", "Dairy-Free", "Nut-Free", "Keto", "Paleo", "Halal", "Kosher",
      "Organic", "Low Sugar",
    ],
  },
];

export const DEFAULT_FOOD_TAGS: readonly string[] = FOOD_TAG_GROUPS.flatMap((g) => g.tags);

/** Case-insensitive identity of a tag ("korean bbq" and "Korean BBQ" match). */
export function foodTagKey(tag: string): string {
  return normalizeFoodTag(tag).toLowerCase();
}

/** Trim, collapse inner spaces and turn curly apostrophes straight. Same as
 * the trigger's normalizing step. */
export function normalizeFoodTag(raw: string): string {
  return raw.normalize("NFC").replace(/’/g, "'").replace(/\s+/g, " ").trim();
}

/** A default's own spelling when the tag matches one, else the vendor's. */
export function canonicalFoodTag(raw: string): string {
  const tag = normalizeFoodTag(raw);
  const key = tag.toLowerCase();
  const asDefault = DEFAULT_FOOD_TAGS.find((d) => d.toLowerCase() === key);
  if (asDefault) return asDefault;
  // Typed all in lowercase: capitalize each word ("birria tacos" -> "Birria
  // Tacos"). Any capitals typed on purpose ("BBQ Ribs") are kept.
  return tag === key ? tag.replace(/(^|[\s-])(\S)/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase()) : tag;
}

// SHA-256 of blocked words (lowercase), so the list isn't published in this
// public repo. The same hashes are in 0087_vendor_food_tags.sql; a test
// checks the two lists match. To change the list, hash the new words
// (`sha256Hex`) and update both, in a new migration.
const BLOCKED_TERM_HASHES = new Set<string>([
  "0033728f0fbc83a0f0226d91bb063540d6d0158c0bbfa1620ae5b95b10f82932", "01cccf00c85370364854bc6155432a5f2aee570e80313fb85c1fc5f70b7aa22c",
  "0508a634445d401652d06013cdcc95183ab78c58e406cfec6dc58a395958ef2b", "0515b9e67e0e8306381c0a092d9acf849b68c3be7f5a986c8b2469c6ffe779cc",
  "06a1d8bf7fc210de23d9540ab35744ae9db310afa0afbabe9529333e175a850f", "08a841e996781e9e77d30a4e4420a8f501a280b00624e6d1224bf54aaff73eba",
  "0be9b885f4a35a18f6af6b1ac0acd7fa4b19993999c3fbf66dd1e3e0c4c753c8", "0f28c4960d96647e77e7ab6d13b85bd16c7ca56f45df802cdc763a5e5c0c7863",
  "120f6e5b4ea32f65bda68452fcfaaef06b0136e1d0e4a6f60bc3771fa0936dd6", "12e6274e4309293e2d480272b49a6c7c73a6a6b22678ba226b533c67006c17d1",
  "158869a97379229b7681efae9d7f9c9214134e836d649ba53477c0c111414d59", "16ea09fc78ca83ca502cbcf2377acdf280bf18f61e259153f0868405eedab5ef",
  "1c4bfd100aa92982e4ab80891ad2dd769ff140df2580c4981c0b79198699f720", "2062f80093066633876b542212c496501a5e79523cc4ea9b28667dff065afd8f",
  "22fc75e65a0e9d34324092a7c6a8dba961853294abca4e5914e60c550f48e0c2", "2804a1b616988c032869fac66f194ca140e89d14be2300a9576d57bb572328d0",
  "2a6937d721b14cdd7331c1ad1caf6a3cfa37a266650807101d44cdcd0acb132f", "2f5f6ce5ae30b54aa5d7ced1ba566982bab34ba2814a51ce1865d2c2d8815cd4",
  "30a989afc82c0a21139573591de4e5ff37994f7d1506a9acf2b5997005c2649f", "31506a8448a761a448a08aa69d9116ea8a6cb1c6b3f4244b3043051f69c9cc3c",
  "333f7618092958c75b8c5af6f1ec77b42803922a0fc6ff1570a8af3a3aab3b4a", "33b9a12f47c34198b24e3a6d0f3536a5dec21c91749131c551fbe553e7626d9e",
  "3b1e0d7c5dd45583867e897943e37a940a7e7321022317dd3deea01963ee365e", "566f532d486c947709d3d0e6b7575af8380248db66dada211d58eb00ad585297",
  "594810adcbee20bd1d6f8e4cee51efdf1a235691e9d08fe96ce944d7fde34fd6", "59cc3cb8a42973019cddacdee59e0aa7746ba6c203af78cefb453cb3a1b6610d",
  "619bc82e0d200e4ad4e6bd13e7b068c7da60e10b794565db20ff8caa43e38081", "63bd9333b1a0b11da8d0b206c4b86cd2a5be63fb5e7b59cc5ac7131f3a257489",
  "6556c1a58444e10f074e59b510fc392d61dd39d04227671272a61617dcecc094", "65ffb1a3641348d624831b48f6342c6e4908a985a92490df02d9cf3067583362",
  "665cb762e3bc03d078dea6bd624f49ac355ed3389d977f6e320792111961421d", "6ac3c336e4094835293a3fed8a4b5fedde1b5e2626d9838fed50693bba00af0e",
  "6d1833779e389477ac6757e19c371df8e141bd67bc83e4b596dfc8a1947db29d", "7902e27065cfa96f685ba02d8168505328e5046a6d39390fb24c0e5d780efa56",
  "796e43a5a8cdb73b92b5f59eb50610cea3efa8ce229cd7f0557983091b2b4552", "7bc671151cbfaee7f32cd56e86a87b0be30fde8dc72c7f236d3ab2ce42cddbd5",
  "7c4a5c242b72a23d999bb2801c6544a368f49a3ab869ef578e171079b44a9ad8", "805c0cdff876faad854cd1e165694e85af9f156250676d281e808f9e2279a484",
  "83621b34ec5955e56c07c5b2ed2c87ed8050c3884cd89a1527d06579711e8906", "85fc17f7069acd39a5c636cd0a6530651096128da447959f5e250824857dc559",
  "886d51e97ad7931d0d2af8439ca6d9e4887e3c2b469ed247cbd68ceb3649ccde", "8c5c04391361cbf4afd74c5ed8101ea4af881c4ee3b3df1d5b3716a19b1a834d",
  "8f5083e3e5c7dc8932f2bf58212f963f3a44752618c96297f82623f736c52738", "94c6d2e10a76c3134a31abb9a1e0e54feb4fe2b999cc5b788d5e9ef09c59b659",
  "96efbc43a462ab9d9c6a8173e5b322e17f218b56eb3a05a4bbc53221adebc7b3", "986c99004163a6c5155bbd2bfadc37bee9e279b73c669211f432910425b8e6dd",
  "98b52c4b6b7d1f48e7477a5ccc10955dd195d0ac5a38c8281bfeb08762634909", "9915ba2d822280f22c283df4e76584a40e0119fc58f73c5f84d4fdb04d04fa6f",
  "9ae315a94e428a7ee3b5e48adae6541965d93b86acf10ffa1c45b93b6fe577b4", "a40ccba874d287993850065a1cb068e648e6162e5e959b6684a356c14a606faf",
  "a6c5e5d0d107619936b64314e380a873e56ba1b565b23d9381f942bf68f20206", "a76d588d0047e3b043406060ba6170e2313f46f15a084d680464f881f1efeeb9",
  "ad505b0be8a49b89273e307106fa42133cbd804456724c5e7635bd953215d92a", "ad6cacf3af98d07bf48067161281731a33ccc512212cf1ebc3490214efbd98be",
  "b04a8a40063584477f690200cb4262563f36068984ab4f53a51f26bf8e120215", "b1106bd2a8594910c2e8e1c5b0e8cc948694f0fdc5235bfbbc41f5ec3e04d25e",
  "b262cd219f7d412268d5db14d28e382bfbdd93efa4ac40a9a5127782a3048fcc", "b27c1d7f1e7ff7b34e25ac2db5dc5f2fd75b6f0dfa83622e15122a3d78b24b11",
  "bb0689e399cca9d90283112d73aa6c899953c4c3cbd39a3c087b63de39f304aa", "bb61ef40814ce34c1edf0edb609854be9793198a8f60b67d9fb26643c32281d3",
  "bb87adf8aa783887f0874a55a7fce06d5fc60f5886a767c88f75fe5a7611074a", "bd331fb1d24298f52943034a243a341877957b895f4372b11babb87262904ed6",
  "bdb1cc258d6976aafd3a0c3399dfff42a486e63a6948d8bc2e10e7c36fab7611", "c1b4ed05397df5eebb4ea2e233ce45ce62e56b34d4b37d81f53059291ff741c2",
  "c2c3b68b48832afd9a4dbdd474c1b6c81c8baecdb71446f9947dac72dd0fe93d", "c3de533e9b7fe63b79f648687a30d2861edd92fe7c3cd1f2c485e0a605367624",
  "cc02032349c833ac5e97bac094560ed40e09acf34cb1978ab7a9840b9bf15b4d", "d75a838dc758ba17f28bd8dbac605cb70c35465263d5733164521de2f7ef7926",
  "dc675e448132fd2a4fed47c1736784e83fe01e8cf137dcf97cca9fc7e337e8b4", "dcb50ee3659fb74208645f29da8bf4c11f799cec04d259eeaace642d960e83db",
  "dd92623b0a4b255f87cc4aaee7990ee182d91db49189df6229ce65b5e9d960da", "e512a05583448f44790783f986b1f36925c8cfc42338ca0e1caa637755bd15ae",
  "e7b98c6aa5b944e0b315d350d423f895ac9e44fb84f1534b18c2572370a67b9e", "eef3bd091670c3447022d619c06ad15de96da72b5a66f28bb8b75d1b1c12a05f",
  "f01abade17b3337e1bf386075c8bd46c34884867b218aac8841eaff8010d12c1", "f50c51ed2315dcf3fa88181cf033f8029cac64f7dea4048327ca032ec102ea74",
  "f59e28f8bb6499ddf0521ed7a60aeda00957aeb7ee605caf17a216f7a9a26d08", "f6952d6eef555ddd87aca66e56b91530222d6e318414816f3ba7cf5bf694bf0f",
  "f79637f1501ad98c7a4b56522bb64d454823d87fc777e207265bdd01c1ec29fb", "f9d0d9b18ae9033a5ea36df19bf279b059e887a9ae785db81117bceaecc95933",
  "fd70ad909b94deb27b460692084d9f2b1dbc9df3c6bcfd3caee571e707031e3f",
]);

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t" };

/** Every form of the tag that's compared with the blocked list: each word,
 * the word with repeated letters collapsed ("fuuuck"), without a final "s",
 * and the whole tag with spaces removed ("f u c k"). Mirrors
 * `food_tag_candidates` in the migration. */
export function blockedTermCandidates(tag: string): string[] {
  const lowered = tag.toLowerCase().replace(/[013457]/g, (d) => LEET[d]!);
  const words = lowered.split(/[^a-z]+/).filter(Boolean);
  const out = new Set<string>();
  const add = (w: string) => {
    if (!w) return;
    out.add(w);
    out.add(w.replace(/(.)\1+/g, "$1"));
    if (w.length > 3 && w.endsWith("s")) out.add(w.slice(0, -1));
  };
  words.forEach(add);
  if (words.length > 1) add(words.join(""));
  return Array.from(out);
}

export function containsBlockedTerm(tag: string): boolean {
  return blockedTermCandidates(tag).some((c) => BLOCKED_TERM_HASHES.has(sha256Hex(c)));
}

// RegExp constructor: the kitchen website compiles to ES5, which rejects a
// /u regex literal; every browser and Hermes support the flag at runtime.
const ALLOWED_CHARS = new RegExp("^[\\p{L}\\p{N} &'.-]+$", "u");
const HAS_LETTER = new RegExp("\\p{L}", "u");

/** Why a single tag can't be saved, or null if it can. */
export function foodTagProblem(raw: string): string | null {
  const tag = normalizeFoodTag(raw);
  const length = Array.from(tag).length; // code points, like char_length()
  if (length < MIN_FOOD_TAG_LENGTH) return `Tags need at least ${MIN_FOOD_TAG_LENGTH} characters.`;
  if (length > MAX_FOOD_TAG_LENGTH) return `Tags can be up to ${MAX_FOOD_TAG_LENGTH} characters.`;
  if (!ALLOWED_CHARS.test(tag)) return "Use letters, numbers, spaces, &, ' . and - only.";
  if (!HAS_LETTER.test(tag)) return "Tags need at least one letter.";
  if (containsBlockedTerm(tag)) return "That tag isn't allowed. Please choose another.";
  return null;
}

/** Normalized, de-duplicated (case-insensitive, first spelling kept) list. */
export function cleanFoodTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const tag = canonicalFoodTag(raw);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

/** Why the whole list can't be saved, or null. */
export function foodTagsProblem(tags: readonly string[]): string | null {
  const cleaned = cleanFoodTags(tags);
  if (cleaned.length > MAX_FOOD_TAGS) return `Choose up to ${MAX_FOOD_TAGS} tags.`;
  for (const tag of cleaned) {
    const problem = foodTagProblem(tag);
    if (problem) return `"${tag}": ${problem}`;
  }
  return null;
}

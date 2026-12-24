import type { Product, Store } from '@/lib/types';

const UNIT_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\b(kilogram|kilo|kgs)\b/g, 'kg'],
  [/\b(gram|gr|grm)\b/g, 'g'],
  [/\b(liter|ltr|lt)\b/g, 'l'],
  [/\b(mililiter|mlt)\b/g, 'ml'],
  [/\b(karton|krt|dos|box)\b/g, 'dus'],
  [/\b(buah|bh|biji|bj|piece|pieces)\b/g, 'pcs'],
  [/\b(bungkus|bks|pack|pak)\b/g, 'bks'],
];

export function normalize(str: string): string {
  let cleaned = str
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of UNIT_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, replacement);
  }

  return cleaned.replace(/\s+/g, ' ').trim();
}

function getBigrams(str: string): Map<string, number> {
  const bigrams = new Map<string, number>();
  for (let i = 0; i < str.length - 1; i++) {
    const pair = str.slice(i, i + 2);
    bigrams.set(pair, (bigrams.get(pair) ?? 0) + 1);
  }
  return bigrams;
}

export function diceSimilarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);

  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length < 2 || nb.length < 2) {
    return na === nb ? 1 : 0;
  }

  const bigramsA = getBigrams(na);
  const bigramsB = getBigrams(nb);

  let intersection = 0;
  for (const [pair, countA] of bigramsA.entries()) {
    const countB = bigramsB.get(pair) ?? 0;
    intersection += Math.min(countA, countB);
  }

  const total = na.length - 1 + (nb.length - 1);
  return total === 0 ? 0 : (2 * intersection) / total;
}

export function levenshteinRatio(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);

  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const m = na.length;
  const n = nb.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = na[i - 1] === nb[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }

  const distance = dp[n];
  const maxLen = Math.max(m, n);
  return maxLen === 0 ? 1 : Math.max(0, 1 - distance / maxLen);
}

function combinedSimilarity(a: string, b: string): number {
  return Math.max(diceSimilarity(a, b), levenshteinRatio(a, b));
}

function compactNormalize(str: string): string {
  return normalize(str).replace(/\s+/g, '');
}

function tokenOverlapRatio(a: string, b: string): number {
  const tokensA = normalize(a).split(' ').filter(Boolean);
  const tokensB = normalize(b).split(' ').filter(Boolean);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let shared = 0;
  for (const token of setA) {
    if (setB.has(token)) shared += 1;
  }

  const minSize = Math.min(setA.size, setB.size);
  if (minSize === 0) return 0;
  // Containment ratio helps catch "Es Teh Manis" vs "Es Teh Manis Jumbo"
  const containment = shared / minSize;
  const jaccard = shared / (setA.size + setB.size - shared);
  return minSize >= 2 ? Math.max(jaccard, containment * 0.85) : jaccard;
}

export interface SimilarProductMatch<
  T extends Pick<Product, 'id' | 'name' | 'aliases'>
> {
  product: T;
  match_type: 'exact' | 'alias' | 'fuzzy';
  score: number;
}

export function findSimilarProducts<
  T extends Pick<Product, 'id' | 'name' | 'aliases'>
>(
  rawQuery: string,
  products: T[],
  options?: {
    excludeId?: string;
    threshold?: number;
    limit?: number;
  }
): Array<SimilarProductMatch<T>> {
  const normalizedQuery = normalize(rawQuery);
  const compactQuery = compactNormalize(rawQuery);
  const threshold = options?.threshold ?? 0.72;
  const limit = options?.limit ?? 3;

  if (!normalizedQuery || compactQuery.length < 2) {
    return [];
  }

  const matches: Array<SimilarProductMatch<T>> = [];

  for (const product of products) {
    if (options?.excludeId && product.id === options.excludeId) {
      continue;
    }

    const normName = normalize(product.name);
    const compactName = compactNormalize(product.name);

    if (normName === normalizedQuery || compactName === compactQuery) {
      matches.push({ product, match_type: 'exact', score: 1 });
      continue;
    }

    const aliases = Array.isArray(product.aliases) ? product.aliases : [];
    const exactAlias = aliases.some(
      (alias) =>
        normalize(alias) === normalizedQuery ||
        compactNormalize(alias) === compactQuery
    );
    if (exactAlias) {
      matches.push({ product, match_type: 'alias', score: 1 });
      continue;
    }

    const candidates = [product.name, ...aliases];
    let bestScore = 0;

    for (const candidate of candidates) {
      const candCompact = compactNormalize(candidate);
      const score = Math.max(
        combinedSimilarity(normalizedQuery, candidate),
        combinedSimilarity(compactQuery, candCompact),
        tokenOverlapRatio(normalizedQuery, candidate)
      );
      if (score > bestScore) {
        bestScore = score;
      }
    }

    if (bestScore >= threshold) {
      matches.push({
        product,
        match_type: 'fuzzy',
        score: Number(bestScore.toFixed(4)),
      });
    }
  }

  const rankWeight = { exact: 3, alias: 2, fuzzy: 1 } as const;
  return matches
    .sort((a, b) => {
      if (rankWeight[b.match_type] !== rankWeight[a.match_type]) {
        return rankWeight[b.match_type] - rankWeight[a.match_type];
      }
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.product.name.localeCompare(b.product.name, 'id');
    })
    .slice(0, limit);
}

export interface ProductMatchResult {
  product_id: string | null;
  product_name: string | null;
  match_type: 'exact' | 'alias' | 'fuzzy' | 'none';
  score: number;
}

export function matchProduct(
  raw: string,
  products: Array<Pick<Product, 'id' | 'name' | 'aliases'>>,
  threshold: number
): ProductMatchResult {
  const normalizedRaw = normalize(raw);
  if (!normalizedRaw) {
    return { product_id: null, product_name: null, match_type: 'none', score: 0 };
  }

  // 1. Exact product name match
  for (const product of products) {
    if (normalize(product.name) === normalizedRaw) {
      return {
        product_id: product.id,
        product_name: product.name,
        match_type: 'exact',
        score: 1,
      };
    }
  }

  // 2. Exact alias match
  for (const product of products) {
    const aliases = Array.isArray(product.aliases) ? product.aliases : [];
    for (const alias of aliases) {
      if (normalize(alias) === normalizedRaw) {
        return {
          product_id: product.id,
          product_name: product.name,
          match_type: 'alias',
          score: 1,
        };
      }
    }
  }

  // 3. Best fuzzy match across name and aliases
  let bestProduct: Pick<Product, 'id' | 'name' | 'aliases'> | null = null;
  let bestScore = 0;

  for (const product of products) {
    const candidates = [
      product.name,
      ...(Array.isArray(product.aliases) ? product.aliases : []),
    ];

    for (const candidate of candidates) {
      const score = combinedSimilarity(normalizedRaw, candidate);
      if (score > bestScore) {
        bestScore = score;
        bestProduct = product;
      }
    }
  }

  if (bestProduct && bestScore >= threshold) {
    return {
      product_id: bestProduct.id,
      product_name: bestProduct.name,
      match_type: 'fuzzy',
      score: Number(bestScore.toFixed(4)),
    };
  }

  return {
    product_id: null,
    product_name: null,
    match_type: 'none',
    score: Number(bestScore.toFixed(4)),
  };
}

export interface StoreMatchResult {
  store_id: string | null;
  store_name: string | null;
  match_type: 'exact' | 'fuzzy' | 'none';
  score: number;
}

export function matchStore(
  raw: string,
  stores: Array<Pick<Store, 'id' | 'name'>>,
  threshold: number
): StoreMatchResult {
  const normalizedRaw = normalize(raw);
  if (!normalizedRaw) {
    return { store_id: null, store_name: null, match_type: 'none', score: 0 };
  }

  for (const store of stores) {
    if (normalize(store.name) === normalizedRaw) {
      return {
        store_id: store.id,
        store_name: store.name,
        match_type: 'exact',
        score: 1,
      };
    }
  }

  let bestStore: Pick<Store, 'id' | 'name'> | null = null;
  let bestScore = 0;

  for (const store of stores) {
    const score = combinedSimilarity(normalizedRaw, store.name);
    if (score > bestScore) {
      bestScore = score;
      bestStore = store;
    }
  }

  if (bestStore && bestScore >= threshold) {
    return {
      store_id: bestStore.id,
      store_name: bestStore.name,
      match_type: 'fuzzy',
      score: Number(bestScore.toFixed(4)),
    };
  }

  return {
    store_id: null,
    store_name: null,
    match_type: 'none',
    score: Number(bestScore.toFixed(4)),
  };
}

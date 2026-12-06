/**
 * Helpers for extracting product-type keywords and ranking related products
 * ("You Might Also Like") by subcategory, keyword similarity, brand, and parent category.
 */

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'this', 'that', 'your', 'our',
  'pack', 'combo', 'set', 'pcs', 'piece', 'pieces', 'unit', 'units',
  'gm', 'gms', 'gram', 'grams', 'kg', 'kgs', 'ml', 'ltr', 'liter', 'litre', 'liters',
  'rs', 'inr', 'mrp', 'off', 'free', 'new', 'best', 'fresh', 'pure', 'super', 'original',
  'size', 'small', 'medium', 'large', 'mini', 'mega', 'family', 'value', 'box', 'pouch', 'jar', 'bottle', 'tin',
]);

const IE_KEEP_WORDS = new Set(['cookies', 'brownies', 'smoothies', 'hoodies', 'sarees', 'jellies', 'candies']);

const normalizeKeywordToken = (rawWord) => {
  if (!rawWord) return '';
  const w = rawWord.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!w || w.length < 3 || /^\d+$/.test(w)) return '';
  if (/^\d+(g|gm|gms|kg|ml|l|ltr|pcs|pc|oz|cm|mm|m)$/i.test(w)) return '';
  if (STOP_WORDS.has(w)) return '';

  if (IE_KEEP_WORDS.has(w)) return w.slice(0, -1); // cookies -> cookie
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('es') && w.length > 4 && !w.endsWith('ses') && !w.endsWith('ches') && !w.endsWith('shes')) {
    // e.g. boxes -> box handled separately, keep simple 's' strip for biscuits/chips/soaps
    return w.slice(0, -1);
  }
  if ((w.endsWith('ches') || w.endsWith('shes') || w.endsWith('xes') || w.endsWith('ses')) && w.length > 5) {
    return w.slice(0, -2);
  }
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) {
    return w.slice(0, -1);
  }
  return w;
};

const tokenize = (text) => {
  if (!text || typeof text !== 'string') return [];
  const cleaned = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!cleaned) return [];
  return cleaned
    .split(/\s+/)
    .map(normalizeKeywordToken)
    .filter(Boolean);
};

/**
 * Extracts normalized product keywords from product name + subcategory name,
 * excluding brand-only words so shared brands don't masquerade as product types.
 */
const extractRelatedKeywords = (productName, subcategoryName = '', brandName = '') => {
  const subcatTokens = tokenize(subcategoryName);
  const subcatSet = new Set(subcatTokens);
  const brandTokens = new Set(tokenize(brandName).filter((t) => !subcatSet.has(t)));
  const combined = [...tokenize(productName), ...subcatTokens];
  const unique = [];
  const seen = new Set();

  for (const token of combined) {
    if (brandTokens.has(token) || seen.has(token)) continue;
    seen.add(token);
    unique.push(token);
  }
  return unique;
};

/**
 * Deduplicates seller offers by product_id and ranks candidates into tiered
 * "You Might Also Like" suggestions.
 */
const rankRelatedCandidates = (candidates, source, keywords, limit = 10) => {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];

  // Keep highest-priority single offer per master product_id
  const byProductId = new Map();
  for (const item of candidates) {
    const pid = item.product_id || item.id;
    if (!pid || pid === source.id) continue;
    if (!byProductId.has(pid)) {
      byProductId.set(pid, item);
    }
  }

  const scored = Array.from(byProductId.values()).map((candidate) => {
    const sameSubcategory = Boolean(source.subcategory_id && candidate.subcategory_id === source.subcategory_id);
    const sameCategory = Boolean(source.category_id && candidate.category_id === source.category_id);
    const sameBrand = Boolean(source.brand_id && candidate.brand_id === source.brand_id);

    const candidateText = `${candidate.name || ''} ${candidate.subcategory_name || ''}`.toLowerCase();
    let matchedKeywordCount = 0;
    for (const kw of keywords) {
      if (candidateText.includes(kw)) {
        matchedKeywordCount += 1;
      }
    }

    let score = 0;
    if (sameSubcategory) score += 60;
    if (matchedKeywordCount > 0) score += matchedKeywordCount * 35;
    if (sameCategory) score += 15;
    if (sameBrand) score += 10;

    return {
      candidate,
      score,
      isStrongMatch: sameSubcategory || matchedKeywordCount > 0,
      isCategoryOrBrandMatch: sameCategory || sameBrand,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const popDiff = Number(b.candidate.popularity || 0) - Number(a.candidate.popularity || 0);
    if (popDiff !== 0) return popDiff;
    return Number(a.candidate.product_id || 0) - Number(b.candidate.product_id || 0);
  });

  const strongMatches = scored.filter((entry) => entry.isStrongMatch);
  const relatedSecondary = scored.filter((entry) => !entry.isStrongMatch && entry.isCategoryOrBrandMatch);

  if (strongMatches.length >= 4) {
    return strongMatches.slice(0, limit).map((entry) => entry.candidate);
  }
  if (strongMatches.length > 0) {
    const combined = [...strongMatches, ...relatedSecondary].slice(0, Math.min(limit, 6));
    return combined.map((entry) => entry.candidate);
  }
  if (relatedSecondary.length > 0) {
    return relatedSecondary.slice(0, limit).map((entry) => entry.candidate);
  }
  return scored.slice(0, limit).map((entry) => entry.candidate);
};

module.exports = {
  normalizeKeywordToken,
  extractRelatedKeywords,
  rankRelatedCandidates,
};

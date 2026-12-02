'use strict';

// A fixed list credits the published series. An object uses the sources
// attached to matching records and supplies a fallback only where needed.
function regionalSourceIds(rule, level, matched, property) {
  const policy = rule.byLevel ? rule.byLevel[level] : rule;
  if (Array.isArray(policy)) return policy;
  const result = new Set(matched.map(row => row.localSources?.[property]).filter(Boolean));
  if (policy.fallback && (!matched.length || matched.some(row => !row.localSources?.[property]))) {
    result.add(policy.fallback);
  }
  if (policy.byCodePrefix) {
    for (const row of matched) {
      const source = policy.byCodePrefix[String(row.id).slice(0, 4)];
      if (!row.localSources?.[property] && source) result.add(source);
    }
  }
  return [...result];
}

if (typeof module !== 'undefined') module.exports = regionalSourceIds;

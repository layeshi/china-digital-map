'use strict';

// The first sorted position is the competition rank, including ties across pages.
function competitionRanks(sorted, property) {
  const ranks = new Map();
  sorted.forEach((region, index) => {
    const value = region.metrics[property];
    if (!ranks.has(value)) ranks.set(value, index + 1);
  });
  return ranks;
}

if (typeof module !== 'undefined') module.exports = competitionRanks;

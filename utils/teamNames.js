export const TEAM_NAME_MAPPINGS = {
  'Manchester United': 'Man United',
  'Manchester Utd': 'Man United',
  'Manchester City': 'Man City',
  'Nottingham Forest': 'Nottingham',
  'Coventry City': 'Coventry',
  'Atl. Madrid': 'Atletico',
  'Atletico Madrid': 'Atletico',
  'Ath Bilbao': 'Athletic Club',
  'Athletic Bilbao': 'Athletic Club',
  'AC Milan': 'Milan',
  'AS Roma': 'Roma',
  'Dep. A Coruna': 'Deportivo',
  'Deportivo La Coruna': 'Deportivo',
  'Eintracht Frankfurt': 'Frankfurt',
  'Tottenham Hotspur': 'Tottenham'
};

/**
 * Checks if a token looks like a standard football acronym/abbreviation (e.g. AS, FC, CF, SC, SK, AC, SAD, etc.)
 */
function isAbbrevOrAcronym(token) {
  if (!token) return false;
  const clean = token.replace(/\./g, '');
  // Matches short capitalized tokens (1-4 letters) typically used as club prefixes/suffixes/abbreviations
  return /^[A-Z]{1,4}$/.test(clean);
}

export function cleanTeamName(name) {
  if (!name) return '';
  const trimmed = name.trim();

  // 1. Check explicit mappings dictionary first (if matched, do NOT pass through cleaning logic)
  if (TEAM_NAME_MAPPINGS[trimmed]) {
    return TEAM_NAME_MAPPINGS[trimmed];
  }

  // Case-insensitive check in dictionary
  const lowerTrimmed = trimmed.toLowerCase();
  for (const [key, val] of Object.entries(TEAM_NAME_MAPPINGS)) {
    if (key.toLowerCase() === lowerTrimmed) {
      return val;
    }
  }

  // 2. Split into words
  const words = trimmed.split(/\s+/);

  // If the club name is just one word, do NOT pass the cleaning logic to it
  if (words.length <= 1) {
    return trimmed;
  }

  // 3. Filter out numbers (e.g. "1907 Como", "Como 1907") and acronyms/abbreviations anywhere in multi-word names
  const filteredWords = words.filter(word => {
    // If the word contains numbers, take it off
    if (/\d/.test(word)) {
      return false;
    }
    if (isAbbrevOrAcronym(word)) {
      return false; // strip away any acronym/abbreviation token found in the name
    }
    return true;
  });

  const cleaned = filteredWords.join(' ').trim();
  return cleaned || trimmed;
}

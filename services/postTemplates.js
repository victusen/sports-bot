export function cleanPlayerName(name) {
  if (!name) return '';
  // Split by whitespace or commas if any
  const parts = name.trim().split(/\s+/);
  // Filter out single-letter initials (with or without dot, e.g. "A." or "G")
  const cleanParts = parts.filter(part => !/^[A-Za-z]\.?$/.test(part));
  
  if (cleanParts.length > 0) {
    return cleanParts.join(' ');
  }
  return name;
}

export function formatMinute(minute) {
  if (!minute) return '';
  const cleanMin = String(minute).replace(/'/g, '').trim();
  return `(${cleanMin}')`;
}

export function buildKickoffPost({ home, away, homeScore, awayScore }) {
  const hScore = homeScore !== '' ? homeScore : '0';
  const aScore = awayScore !== '' ? awayScore : '0';
  return `🚩 Kick off: ${home} ${hScore}-${aScore} ${away}\n\n📱 Follow Player of the Match`;
}

export function buildGoalPost({
  home,
  away,
  homeScore,
  awayScore,
  minute,
  scorer,
  assist,
  ownGoal
}) {
  const cleanedScorer = cleanPlayerName(scorer);
  const cleanedAssist = cleanPlayerName(assist);
  const cleanMin = String(minute || '').replace(/'/g, '').trim();

  const hScoreStr = homeScore !== '' ? homeScore : '0';
  const aScoreStr = awayScore !== '' ? awayScore : '0';

  const scorerText = ownGoal
    ? `(Own goal) ${cleanedScorer}`
    : cleanedScorer;

  const minFormatted = cleanMin ? `(${cleanMin}')` : '';

  const assistLine = cleanedAssist
    ? `\n🎯 Assist: ${cleanedAssist}`
    : '';

  return (
    `🚩 Live: ${home} ${hScoreStr}-${aScoreStr} ${away}\n\n` +
    `⚽ Goal: ${scorerText} ${minFormatted}${assistLine}\n\n` +
    `📱 Follow Player of the Match`
  );
}

export function buildSubstitutionPost({
  home,
  away,
  homeScore,
  awayScore,
  minute,
  team,
  playersIn,
  playersOut
}) {
  const hScore = homeScore !== '' ? homeScore : '0';
  const aScore = awayScore !== '' ? awayScore : '0';
  const minText = formatMinute(minute);
  const inText = playersIn.length > 0 ? playersIn.map(p => cleanPlayerName(p)).join(', ') : 'None';
  const outText = playersOut.length > 0 ? playersOut.map(p => cleanPlayerName(p)).join(', ') : 'None';
  const teamLine = team ? `🔄 Team: ${team}\n\n` : '';

  return (
    `🚩 Live: ${home} ${hScore}-${aScore} ${away}\n\n` +
    `⬆️ Out: ${outText} ${minText}\n` +
    `⬇️ In: ${inText}\n` +
    teamLine +
    `📱 Follow Player of the Match`
  );
}

export function buildFullTimePost({ home, away, homeScore, awayScore }) {
  const hScore = homeScore !== '' ? homeScore : '0';
  const aScore = awayScore !== '' ? awayScore : '0';
  return `🚩 FT: ${home} ${hScore}-${aScore} ${away}\n\n📱 Follow Player of the Match`;
}

export function buildLineupPost({ home, away }) {
  return `🚩 Lineups for ${home} - ${away} are ready`;
}

import { enqueuePost } from '../services/postQueue.js';
import { filters } from './config.js';
import { isAllowedLeague } from './filterleague.js';

function isYouthFixture(fixture) {
  const text = `${fixture.league} ${fixture.home} ${fixture.away}`;
  return filters.excludeYouth && filters.youthPattern.test(text);
}

function isWomenFixture(fixture) {
  const text = `${fixture.league} ${fixture.home} ${fixture.away}`;
  return filters.excludeWomen && filters.womenPattern.test(text);
}

function getLeaguePriority(leagueName) {
  const norm = leagueName.toUpperCase();
  if (norm.includes('CHAMPIONS LEAGUE')) return 1;
  if (norm.includes('EUROPA LEAGUE')) return 2;
  if (norm.includes('CONFERENCE LEAGUE')) return 3;
  if (norm.includes('PREMIER LEAGUE') || norm.includes('ENGLAND')) return 4;
  if (norm.includes('LALIGA') || norm.includes('SPAIN')) return 5;
  if (norm.includes('BUNDESLIGA') || norm.includes('GERMANY')) return 6;
  if (norm.includes('SERIE A') || norm.includes('ITALY')) return 7;
  if (norm.includes('LIGUE 1') || norm.includes('FRANCE')) return 8;
  return 99; // Other leagues
}

function getCountryFlag(leagueName) {
  const norm = leagueName.toUpperCase();
  if (norm.includes('CHAMPIONS LEAGUE') || norm.includes('EUROPE: CHAMPIONS LEAGUE')) return '⭐';
  if (norm.includes('ENGLAND')) return '🏴󠁧󠁢󠁥󠁮󠁧󠁿';
  if (norm.includes('SPAIN')) return '🇪🇸';
  if (norm.includes('ITALY')) return '🇮🇹';
  if (norm.includes('GERMANY')) return '🇩🇪';
  if (norm.includes('FRANCE')) return '🇫🇷';
  if (norm.includes('PORTUGAL')) return '🇵🇹';
  if (norm.includes('NETHERLANDS') || norm.includes('EREDIVISIE')) return '🇳🇱';
  if (norm.includes('NIGERIA')) return '🇳🇬';
  return '⚽';
}

function formatTime(unixSeconds) {
  if (!unixSeconds) return '--:--';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos', // WAT time (UTC+1)
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date(unixSeconds * 1000));
}

export function postTodaysGamesSummary(fixtures) {
  if (!fixtures || fixtures.length === 0) {
    console.log('[daily summary] No fixtures available to summarize.');
    return;
  }

  // Filter out youth (U17, U19, U21, U23) and women games
  const validFixtures = fixtures.filter(f => !isYouthFixture(f) && !isWomenFixture(f));

  // Filter: Keep only allowed top leagues/cups OR fixtures involving watched teams
  const watchedTeamsNorm = (filters.watchedTeams || []).map(t => t.trim().toLowerCase());

  const summaryFixtures = validFixtures.filter(f => {
    const leagueAllowed = isAllowedLeague(f.league);
    const homeNorm = String(f.home || '').trim().toLowerCase();
    const awayNorm = String(f.away || '').trim().toLowerCase();
    const involvesWatchedTeam = watchedTeamsNorm.includes(homeNorm) || watchedTeamsNorm.includes(awayNorm);

    return leagueAllowed || involvesWatchedTeam;
  });

  if (summaryFixtures.length === 0) {
    console.log('[daily summary] No fixtures matching allowed top leagues or watched teams. Keeping today clean (no summary posted).');
    return;
  }

  // Group fixtures by league
  const leagueMap = new Map();
  for (const f of summaryFixtures) {
    const league = f.league || 'Other Leagues';
    if (!leagueMap.has(league)) {
      leagueMap.set(league, []);
    }
    leagueMap.get(league).push(f);
  }

  // Sort leagues according to specified priority:
  // UCL (1), Europa (2), Conference (3), EPL (4), LaLiga (5), Bundesliga (6), Serie A (7), Ligue 1 (8), others (99)
  const sortedLeagues = [...leagueMap.entries()].sort(([leagueA], [leagueB]) => {
    return getLeaguePriority(leagueA) - getLeaguePriority(leagueB);
  });

  let message = '🚩 Today\'s games:\n\n';

  for (const [leagueName, leagueFixtures] of sortedLeagues) {
    const icon = getCountryFlag(leagueName);

    // Sort fixtures within the league by kickoff time
    leagueFixtures.sort((a, b) => a.kickoffUnix - b.kickoffUnix);

    for (const f of leagueFixtures) {
      const watTime = formatTime(f.kickoffUnix);
      message += `${icon} ${f.home} - ${f.away} (${watTime})\n`;
    }
  }

  message += '\n📱 Follow Player of the Match';

  console.log('[daily summary] Enqueuing today\'s games summary post to Facebook.');
  
  enqueuePost({
    eventId: `todays-games-${new Date().toISOString().slice(0, 10)}`,
    type: 'todays-games-summary',
    fixtureId: 'summary',
    message: message
  });
}

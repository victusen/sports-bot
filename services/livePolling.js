import { endpoints, filters } from '../utils/config.js';
import { fetchText } from './flashscore.js';
import { parseLiveEvents, groupSubstitutions, parseMatchStatus } from './liveEvents.js';
import { buildPostsForEvents, buildPostsForSubstitutions, buildFullTimeEventPost } from './livePostBuilder.js';
import { enqueuePost } from './postQueue.js';

function isWatchedTeam(teamName, watchedTeams) {
  const norm = String(teamName || '').trim().toUpperCase();
  return watchedTeams.map(t => t.toUpperCase()).includes(norm);
}

export function startLivePolling(fixture) {
  console.log(
    `[live polling started] ${fixture.home} vs ${fixture.away}`
  );

  const seenEventIds = new Set();
  let timer;
  let polling = false;
  let pollCount = 0;
  const MAX_POLLS = 25; // capped at 25 polls max
  let sentFullTime = false;

  // Mutable live score state
  const liveScore = {
    homeScore: fixture.homeScore !== '' ? fixture.homeScore : '0',
    awayScore: fixture.awayScore !== '' ? fixture.awayScore : '0'
  };

  async function pollFixture() {
    if (polling) {
      console.log(`[live] Previous request still running: ${fixture.id}`);
      return;
    }

    polling = true;
    pollCount++;

    try {
      const rawData = await fetchText(
        endpoints.incidents(fixture.id)
      );

      // Parse match status and periods
      const statusResult = parseMatchStatus(rawData);
      console.log(`[live status] ${fixture.home} vs ${fixture.away} (Id=${fixture.id}) -> Detected status: ${statusResult.status} [Poll ${pollCount}]`);

      // Always check for postponed or cancelled games regardless of poll count
      if (['postponed', 'cancelled'].includes(statusResult.status)) {
        console.log(`[live polling stopped] Match status is '${statusResult.status}': ${fixture.home} vs ${fixture.away} (${fixture.id})`);
        if (timer) clearInterval(timer);
        return;
      }

      // Check for finished status on poll count >= 15 (or earlier if finished/max reached)
      if (pollCount >= 15 || statusResult.status === 'finished') {
        if (statusResult.status === 'finished' && !sentFullTime) {
          sentFullTime = true;
          console.log(`[fulltime post] Match is finished at poll ${pollCount}: ${fixture.home} vs ${fixture.away} (${fixture.id}). Enqueuing FT post.`);
          
          const ftPost = buildFullTimeEventPost(fixture, liveScore);
          console.log(`[server log - sending fulltime post to facebook]:\n${ftPost.message}`);
          enqueuePost(ftPost);

          if (timer) clearInterval(timer);
          return;
        }
      }

      if (pollCount >= 13 && pollCount <= 25) {
        if (['finished'].includes(statusResult.status) && !sentFullTime) {
          sentFullTime = true;
          console.log(`[fulltime post] Match is finished at poll ${pollCount}: ${fixture.home} vs ${fixture.away} (${fixture.id}). Enqueuing FT post.`);

          const ftPost = buildFullTimeEventPost(fixture, liveScore);
          console.log(`[server log - sending fulltime post to facebook]:\n${ftPost.message}`);
          enqueuePost(ftPost);

          if (timer) clearInterval(timer);
          return;
        }
      }

      const events = parseLiveEvents(
        rawData,
        fixture
      );

      const newEvents = events.filter(event => {
        if (seenEventIds.has(event.eventId)) {
          return false;
        }

        seenEventIds.add(event.eventId);
        return true;
      });

      console.log(`[live poll summary] ${fixture.home} vs ${fixture.away} (Id=${fixture.id}) [Poll ${pollCount}] -> Total parsed events: ${events.length}, New events this poll: ${newEvents.length}`);

      if (newEvents.length > 0) {
        // Filter events involving watched team(s)
        const watchedTeams = filters.watchedTeams || [];
        const watchedNewEvents = newEvents.filter(event => {
          const teamName = event.team || '';
          return isWatchedTeam(teamName, watchedTeams) || 
                 isWatchedTeam(fixture.home, watchedTeams) || 
                 isWatchedTeam(fixture.away, watchedTeams);
        });

        const goals = watchedNewEvents.filter(
          event => event.type === 'goal'
        );

        // Update live score from latest goal event if available
        for (const goal of goals) {
          if (goal.homeScore !== '') liveScore.homeScore = goal.homeScore;
          if (goal.awayScore !== '') liveScore.awayScore = goal.awayScore;
        }

        const substitutions = watchedNewEvents.filter(
          event => event.type === 'substitution-group'
        );

        const substitutionGroups =
          groupSubstitutions(substitutions, fixture);

        console.log(`[live events breakdown] ${fixture.home} vs ${fixture.away} -> Goals: ${goals.length}, Substitution Groups: ${substitutionGroups.length}, Current Score: ${liveScore.homeScore}-${liveScore.awayScore}`);

        const goalPosts = buildPostsForEvents(
          goals,
          { ...fixture, homeScore: liveScore.homeScore, awayScore: liveScore.awayScore }
        );

        const substitutionPosts =
          buildPostsForSubstitutions(
            substitutionGroups,
            fixture,
            liveScore
          );

        for (const post of [
          ...goalPosts,
          ...substitutionPosts
        ]) {
          const matchedGoal = goals.find(g => `goal-${fixture.id}-${g.eventId}` === post.eventId);
          const matchedSub = substitutionGroups.find(s => s.eventId === post.eventId);
          const eventTeam = matchedGoal ? matchedGoal.team : (matchedSub ? matchedSub.team : '');

          const isWatched = eventTeam ? isWatchedTeam(eventTeam, watchedTeams) : true;

          if (isWatched) {
            console.log(`[server log - sending to facebook] Post string for watched team (${eventTeam || 'Match'}):\n${post.message}`);
            enqueuePost(post);
          } else {
            console.log(`[server log - unwatched team event] Not sending to Facebook. Post string:\n${post.message}`);
          }
        }
      }

      if (pollCount >= MAX_POLLS) {
        if (timer) clearInterval(timer);
        console.log(
          `[live polling stopped] Max polls reached (${pollCount}/${MAX_POLLS}): ${fixture.home} vs ${fixture.away} (${fixture.id})`
        );
      }
    } catch (error) {
      console.error(
        `[live polling error] ${fixture.id}: ${error.message}`
      );
    } finally {
      polling = false;
    }
  }

  // Then start interval first, then poll immediately
  timer = setInterval(
    pollFixture,
    8 * 60 * 1000
  );

  pollFixture();

  return timer;
}

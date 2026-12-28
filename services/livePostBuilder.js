import {
  buildGoalPost,
  buildSubstitutionPost,
  buildFullTimePost
} from './postTemplates.js';

export function buildPostsForEvents(
  events,
  fixture
) {
  const posts = [];

  for (const event of events) {
    if (event.type === 'goal') {
      const stableId = `goal-${fixture.id}-${event.eventId}`;
      posts.push({
        eventId: stableId,
        type: 'goal',
        fixtureId: fixture.id,
        message: buildGoalPost({
          home: fixture.home,
          away: fixture.away,
          homeScore: event.homeScore,
          awayScore: event.awayScore,
          minute: event.minute,
          scorer: event.scorer,
          assist: event.assist,
          ownGoal: event.ownGoal,
          scoringTeam: event.team
        })
      });
    }
  }

  return posts;
}

export function buildPostsForSubstitutions(
  substitutionGroups,
  fixture,
  score
) {
  return substitutionGroups.map(group => ({
    eventId: group.eventId,
    type: 'substitution',
    fixtureId: fixture.id,
    message: buildSubstitutionPost({
      home: fixture.home,
      away: fixture.away,
      homeScore: score.homeScore,
      awayScore: score.awayScore,
      minute: group.minute,
      team: group.team,
      playersIn: group.playersIn,
      playersOut: group.playersOut
    })
  }));
}

export function buildFullTimeEventPost(fixture, score) {
  const stableId = `ft-${fixture.id}`;
  return {
    eventId: stableId,
    type: 'fulltime',
    fixtureId: fixture.id,
    message: buildFullTimePost({
      home: fixture.home,
      away: fixture.away,
      homeScore: score.homeScore,
      awayScore: score.awayScore
    })
  };
}

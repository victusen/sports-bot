export function parseEventEntries(record) {
  const entries = [];
  let currentEntry = {};

  for (const part of record.split('¬')) {
    const separator = part.indexOf('÷');
    if (separator === -1) continue;

    const key = part.slice(0, separator);
    const value = part.slice(separator + 1);

    // If III or new primary identifier appears and currentEntry already has IE/IK, flush it
    if (key === 'III' && (currentEntry.IE || currentEntry.IK)) {
      entries.push(currentEntry);
      currentEntry = { III: value };
    } else {
      currentEntry[key] = value;
    }
  }

  if (Object.keys(currentEntry).length > 0) {
    entries.push(currentEntry);
  }

  return entries;
}

export function parseLiveEvents(rawData, fixture) {
  const events = [];

  for (const record of rawData.split('~')) {
    // 11. Ignore cancelled/disallowed records with fields ending in X (IIIX, IAX, etc.)
    if (record.includes('IIIX') || record.includes('IEX') || record.includes('IKX') || record.includes('IFX')) {
      continue;
    }

    // Parse all raw key-value pairs in order
    const rawPairs = [];
    for (const part of record.split('¬')) {
      const separator = part.indexOf('÷');
      if (separator === -1) continue;
      rawPairs.push({
        key: part.slice(0, separator),
        value: part.slice(separator + 1)
      });
    }

    if (rawPairs.length === 0) continue;

    // Build ordered list of sub-objects/items based on repeating keys or parse sub-segments
    // Flashscore multi-entity records repeat IE, IF, IK, IM, IU within the same III record
    let eventId = '';
    let iaValue = '';
    let minute = '';
    let inx = '';
    let iox = '';
    let ict = '';

    const subItems = [];
    let currentSub = {};

    for (const pair of rawPairs) {
      if (pair.key === 'III') {
        if (Object.keys(currentSub).length > 0) {
          subItems.push(currentSub);
          currentSub = {};
        }
        eventId = pair.value;
      } else if (pair.key === 'IA') {
        iaValue = pair.value;
      } else if (pair.key === 'IB' || pair.key === 'IMIN') {
        minute = pair.value;
      } else if (pair.key === 'INX') {
        inx = pair.value;
      } else if (pair.key === 'IOX') {
        iox = pair.value;
      } else if (pair.key === 'ICT') {
        ict = pair.value;
      }

      // When IE or IK appears, it often starts a new sub-entity (Scorer, Assist, etc.) within the same record
      if ((pair.key === 'IE' || pair.key === 'IK') && currentSub[pair.key] !== undefined) {
        subItems.push(currentSub);
        currentSub = { [pair.key]: pair.value };
      } else {
        currentSub[pair.key] = pair.value;
      }
    }
    if (Object.keys(currentSub).length > 0) {
      subItems.push(currentSub);
    }

    if (!eventId) continue;

    const scoringTeamSide = iaValue === '1' ? fixture.home : (iaValue === '2' ? fixture.away : '');
    const homeScore = inx !== '' ? inx : (fixture.homeScore ?? '');
    const awayScore = iox !== '' ? iox : (fixture.awayScore ?? '');

    // Check for goal items (IE = 3 and IK = Goal, or IE = 10 and IK = Penalty)
    let goalItem = null;
    let assistItem = null;

    for (const item of subItems) {
      const ie = String(item.IE || '');
      const ik = String(item.IK || '').toLowerCase();

      if ((ie === '3' && ik.includes('goal')) || (ie === '10' && ik.includes('penalty'))) {
        goalItem = item;
      } else if (ie === '8' && ik.includes('assistance')) {
        assistItem = item;
      }
    }

    // Also check general IK if IE wasn't strictly 3/8/10
    if (!goalItem) {
      for (const item of subItems) {
        const ik = String(item.IK || '').toLowerCase();
        if ((ik.includes('goal') || ik === 'penalty') && !ik.includes('awarded') && !ik.includes('missed')) {
          goalItem = item;
        } else if (ik.includes('assistance')) {
          assistItem = item;
        }
      }
    }

    if (goalItem) {
      const ikVal = String(goalItem.IK || '').toLowerCase();
      const ownGoal = ikVal.includes('own goal') || ict.toLowerCase().includes('own goal');

      const scorer = goalItem.IF || '';
      const scorerId = goalItem.IM || '';
      const assist = assistItem ? (assistItem.IF || '') : '';
      const assistId = assistItem ? (assistItem.IM || '') : '';

      events.push({
        eventId,
        type: 'goal',
        teamSide: iaValue || '1',
        scoringTeam: scoringTeamSide,
        minute: minute.replace(/'/g, ''),
        scorer,
        scorerId,
        assist,
        assistId,
        homeScore,
        awayScore,
        ownGoal
      });
      continue;
    }

    // 2. Substitution events
    const subOutItems = subItems.filter(i => i.IK === 'Substitution - Out' || (i.IK && i.IK.toLowerCase().includes('substitution') && i.IE === '12'));
    const subInItems = subItems.filter(i => i.IK === 'Substitution - In' || (i.IK && i.IK.toLowerCase().includes('substitution') && i.IE === '11'));

    if (subOutItems.length > 0 || subInItems.length > 0 || subItems.some(i => i.IK && i.IK.toLowerCase().includes('substitution'))) {
      const playersOut = subOutItems.map(i => i.IF).filter(Boolean);
      const playersIn = subInItems.map(i => i.IF).filter(Boolean);

      if (playersOut.length === 0 && playersIn.length === 0) {
        const ifVals = subItems.map(i => i.IF).filter(Boolean);
        if (ifVals.length >= 2) {
          playersOut.push(ifVals[0]);
          playersIn.push(ifVals[1]);
        } else if (ifVals.length === 1) {
          playersIn.push(ifVals[0]);
        }
      }

      events.push({
        eventId,
        type: 'substitution-group',
        minute: minute.replace(/'/g, ''),
        team: scoringTeamSide || fixture.home,
        side: iaValue || '1',
        playersIn,
        playersOut,
        homeScore,
        awayScore
      });
    }
  }

  return events;
}

export function groupSubstitutions(events, fixture) {
  const groups = new Map();
  const subEvents = events.filter(e => e.type === 'substitution-group');

  subEvents.sort((a, b) => Number(a.minute || 0) - Number(b.minute || 0));
  const processedEventIds = new Set();

  for (let i = 0; i < subEvents.length; i++) {
    const current = subEvents[i];
    if (processedEventIds.has(current.eventId)) continue;

    const side = current.side || '1';
    const currentMin = Number(current.minute || 0);
    const team = current.team || fixture.home;

    const batchItems = [current];
    processedEventIds.add(current.eventId);

    for (let j = i + 1; j < subEvents.length; j++) {
      const next = subEvents[j];
      if (processedEventIds.has(next.eventId)) continue;
      const sameSide = (next.side || '1') === side || (next.team || fixture.home) === team;
      if (sameSide) {
        const nextMin = Number(next.minute || 0);
        if (Math.abs(nextMin - currentMin) <= 1) {
          batchItems.push(next);
          processedEventIds.add(next.eventId);
        }
      }
    }

    let earliestMin = current.minute;
    for (const item of batchItems) {
      if (Number(item.minute || 0) < Number(earliestMin || 0)) {
        earliestMin = item.minute;
      }
    }

    const allPlayersIn = [];
    const allPlayersOut = [];

    for (const item of batchItems) {
      for (const p of item.playersIn) {
        if (!allPlayersIn.includes(p)) allPlayersIn.push(p);
      }
      for (const p of item.playersOut) {
        if (!allPlayersOut.includes(p)) allPlayersOut.push(p);
      }
    }

    const stableId = `sub-group-${fixture.id}-${side}-${team}-${earliestMin}`;

    groups.set(stableId, {
      eventId: stableId,
      type: 'substitution',
      minute: earliestMin,
      team: team,
      side: side,
      playersIn: allPlayersIn,
      playersOut: allPlayersOut,
      homeScore: current.homeScore || '',
      awayScore: current.awayScore || ''
    });
  }

  return [...groups.values()];
}

export function parseMatchStatus(rawData) {
  let status = 'unknown';
  const periods = [];

  for (const record of rawData.split('~')) {
    const rawPairs = [];
    for (const part of record.split('¬')) {
      const separator = part.indexOf('÷');
      if (separator === -1) continue;
      rawPairs.push({
        key: part.slice(0, separator),
        value: part.slice(separator + 1)
      });
    }

    const fields = {};
    for (const p of rawPairs) {
      fields[p.key] = p.value;
    }

    const ac = fields.AC;
    if (ac) {
      periods.push({
        name: ac,
        homeScore: fields.IG || '0',
        awayScore: fields.IH || '0'
      });
    }

    const statusText = JSON.stringify(fields).toLowerCase();
    if (statusText.includes('finished') || statusText.includes('ft')) {
      status = 'finished';
    } else if (statusText.includes('halftime') || statusText.includes('ht')) {
      status = 'halftime';
    } else if (statusText.includes('extra time')) {
      status = 'extra_time';
    } else if (statusText.includes('penalties')) {
      status = 'penalties';
    }
  }

  if (periods.length > 0) {
    const has2ndHalf = periods.some(p => p.name.toLowerCase().includes('2nd half') || p.name === '2');
    const has1stHalf = periods.some(p => p.name.toLowerCase().includes('1st half') || p.name === '1');

    if (status !== 'finished') {
      if (has2ndHalf) {
        status = 'live_h2';
      } else if (has1stHalf) {
        status = 'live_h1';
      }
    }
  }

  return {
    status,
    periods
  };
}

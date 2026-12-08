function parseFields(record) {
  const fields = {};

  for (const part of record.split('¬')) {
    const separator = part.indexOf('÷');

    if (separator === -1) {
      continue;
    }

    const key = part.slice(0, separator);
    const value = part.slice(separator + 1);

    // If key already exists, accumulate into an array or handle multiple values (e.g. IF, IK)
    if (fields[key] !== undefined) {
      if (Array.isArray(fields[key])) {
        fields[key].push(value);
      } else {
        fields[key] = [fields[key], value];
      }
    } else {
      fields[key] = value;
    }
  }

  return fields;
}

function getMinute(fields) {
  const ib = fields.IB || fields.IMIN;
  return Array.isArray(ib) ? ib[0] : (ib || '');
}

function getEventId(fields) {
  const iii = fields.III || fields.AA;
  return Array.isArray(iii) ? iii[0] : (iii || '');
}

function getScore(fields, fallback) {
  const inx = fields.INX;
  const iox = fields.IOX;
  return {
    homeScore: Array.isArray(inx) ? inx[0] : (inx ?? fallback.homeScore ?? ''),
    awayScore: Array.isArray(iox) ? iox[0] : (iox ?? fallback.awayScore ?? '')
  };
}

function decodeTeamSide(iaValue, fixture) {
  // IA === '1' -> Home team, IA === '2' -> Away team
  if (iaValue === '1') {
    return fixture.home;
  }
  if (iaValue === '2') {
    return fixture.away;
  }
  return '';
}

export function parseLiveEvents(rawData, fixture) {
  const events = [];

  for (const record of rawData.split('~')) {
    const fields = parseFields(record);
    const eventId = getEventId(fields);

    if (!eventId) {
      continue;
    }

    const minute = getMinute(fields);
    const score = getScore(fields, fixture);

    // Check if there are multiple IK or IF fields (common in Flashscore substitution records)
    const ikValues = Array.isArray(fields.IK) ? fields.IK : [fields.IK].filter(Boolean);
    const ifValues = Array.isArray(fields.IF) ? fields.IF : [fields.IF].filter(Boolean);
    const iaValue = Array.isArray(fields.IA) ? fields.IA[0] : fields.IA;
    const teamName = decodeTeamSide(iaValue, fixture);

    // 1. Goal events
    for (const ik of ikValues) {
      if (ik && ik.toLowerCase().includes('goal')) {
        const ownGoal =
          ik.toLowerCase().includes('own goal') ||
          (fields.ICT && String(fields.ICT).toLowerCase().includes('own goal'));

        const scorer = ifValues[0] || '';
        const assist = fields.ASSIST || ''; // never use IA as assist

        events.push({
          eventId,
          type: 'goal',
          minute,
          scorer,
          assist,
          ownGoal,
          team: teamName || '',
          homeScore: score.homeScore,
          awayScore: score.awayScore,
          rawFields: fields
        });
      }
    }

    // 2. Substitution events (Flashscore often packs Out and In in one record with multiple IF and IK)
    const subOutIndices = [];
    const subInIndices = [];

    ikValues.forEach((ik, idx) => {
      if (ik === 'Substitution - Out') subOutIndices.push(idx);
      if (ik === 'Substitution - In') subInIndices.push(idx);
    });

    if (subOutIndices.length > 0 || subInIndices.length > 0 || ikValues.some(ik => ik && ik.toLowerCase().includes('substitution'))) {
      const playersOut = [];
      const playersIn = [];

      subOutIndices.forEach(idx => {
        if (ifValues[idx]) playersOut.push(ifValues[idx]);
      });
      subInIndices.forEach(idx => {
        if (ifValues[idx]) playersIn.push(ifValues[idx]);
      });

      // Fallback if structured indices weren't matched precisely but IK mentions substitution
      if (playersOut.length === 0 && playersIn.length === 0 && ifValues.length >= 2) {
        playersOut.push(ifValues[0]);
        playersIn.push(ifValues[1]);
      } else if (playersOut.length === 0 && playersIn.length === 0 && ifValues.length === 1) {
        if (ikValues.some(ik => ik === 'Substitution - In')) {
          playersIn.push(ifValues[0]);
        } else {
          playersOut.push(ifValues[0]);
        }
      }

      if (playersOut.length > 0 || playersIn.length > 0) {
        events.push({
          eventId,
          type: 'substitution-group',
          minute,
          team: teamName || fixture.home,
          side: iaValue || '1',
          playersIn,
          playersOut,
          homeScore: score.homeScore,
          awayScore: score.awayScore,
          rawFields: fields
        });
      }
    }
  }

  return events;
}

export function groupSubstitutions(events, fixture) {
  const groups = new Map();

  const subEvents = events.filter(e => e.type === 'substitution-group');

  // Sort sub events by minute (numerically) to detect batch subs within +/- 1 minute
  subEvents.sort((a, b) => Number(a.minute || 0) - Number(b.minute || 0));

  const processedEventIds = new Set();

  for (let i = 0; i < subEvents.length; i++) {
    const current = subEvents[i];
    if (processedEventIds.has(current.eventId)) continue;

    const side = current.side || '1';
    const currentMin = Number(current.minute || 0);
    const team = current.team || fixture.home;

    // Collect batch subs within +/- 1 minute for the same team & side
    const batchItems = [current];
    processedEventIds.add(current.eventId);

    for (let j = i + 1; j < subEvents.length; j++) {
      const next = subEvents[j];
      if (processedEventIds.has(next.eventId)) continue;
      if ((next.side || '1') === side && (next.team || fixture.home) === team) {
        const nextMin = Number(next.minute || 0);
        if (Math.abs(nextMin - currentMin) <= 1) {
          batchItems.push(next);
          processedEventIds.add(next.eventId);
        }
      }
    }

    // Use earliest minute among batch items
    let earliestMin = current.minute;
    for (const item of batchItems) {
      if (Number(item.minute || 0) < Number(earliestMin || 0)) {
        earliestMin = item.minute;
      }
    }

    // Aggregate players In and Out maintaining correspondence if possible
    const allPlayersIn = [];
    const allPlayersOut = [];
    const underlyingIds = [];

    for (const item of batchItems) {
      underlyingIds.push(item.eventId);
      for (const p of item.playersIn) {
        if (!allPlayersIn.includes(p)) allPlayersIn.push(p);
      }
      for (const p of item.playersOut) {
        if (!allPlayersOut.includes(p)) allPlayersOut.push(p);
      }
    }

    const stableId = `sub-${fixture.id}-${side}-${earliestMin}-${underlyingIds.join('-')}`;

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
    const fields = parseFields(record);
    const ac = fields.AC;
    if (ac) {
      periods.push({
        name: ac,
        homeScore: fields.IG || '0',
        awayScore: fields.IH || '0'
      });
    }

    // Check status indicators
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

  // If we found AC records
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

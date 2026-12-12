const https = require('https');

const DEFAULT_USERNAME = 'Ashutosh6226Tiwari';

function getUsername() {
  return (
    process.argv[2] ||
    process.env.GITHUB_USERNAME ||
    process.env.GITHUB_REPOSITORY_OWNER ||
    process.env.GITHUB_REPOSITORY?.split('/')[0] ||
    (process.platform !== 'win32' ? process.env.USERNAME : '') ||
    DEFAULT_USERNAME
  );
}

function requestText(url, options = {}, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: options.method || 'GET',
        headers: {
          'User-Agent': 'Node.js',
          ...(options.headers || {}),
        },
      },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          resolve(requestText(nextUrl, options, body));
          return;
        }

        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(
              new Error(
                `HTTP ${res.statusCode} for ${url}: ${data.slice(0, 300)}`
              )
            );
            return;
          }
          resolve(data);
        });
      }
    );

    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function graphql(query, variables, token) {
  const payload = JSON.stringify({ query, variables });
  const raw = await requestText(
    'https://api.github.com/graphql',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
    },
    payload
  );

  const parsed = JSON.parse(raw);
  if (parsed.errors) {
    throw new Error(`GraphQL error: ${JSON.stringify(parsed.errors)}`);
  }
  return parsed.data;
}

function addDaysUTC(dateStr, deltaDays) {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}

function buildDateChunks(startDateStr, endDateStr, maxChunkDays = 360) {
  const chunks = [];
  let cursor = startDateStr;
  while (cursor <= endDateStr) {
    const candidateEnd = addDaysUTC(cursor, maxChunkDays);
    const chunkEnd = candidateEnd < endDateStr ? candidateEnd : endDateStr;
    chunks.push({
      from: `${cursor}T00:00:00Z`,
      to: `${chunkEnd}T23:59:59Z`,
    });
    cursor = addDaysUTC(chunkEnd, 1);
  }
  return chunks;
}

async function fetchViaGraphQL(username, token) {
  const baseQuery = `
    query($userName: String!) {
      user(login: $userName) {
        createdAt
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                contributionCount
                date
              }
            }
          }
        }
      }
    }
  `;

  const baseData = await graphql(baseQuery, { userName: username }, token);
  const user = baseData.user;
  if (!user) {
    throw new Error(`GitHub user not found: ${username}`);
  }

  const createdDate = user.createdAt.slice(0, 10);
  const todayDate = new Date().toISOString().slice(0, 10);
  const chunks = buildDateChunks(createdDate, todayDate);

  const rangeQuery = `
    query($userName: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $userName) {
        contributionsCollection(from: $from, to: $to) {
          contributionCalendar {
            weeks {
              contributionDays {
                contributionCount
                date
              }
            }
          }
        }
      }
    }
  `;

  const dayMap = new Map();
  for (const chunk of chunks) {
    const chunkData = await graphql(
      rangeQuery,
      { userName: username, from: chunk.from, to: chunk.to },
      token
    );
    const weeks =
      chunkData.user.contributionsCollection.contributionCalendar.weeks;
    for (const week of weeks) {
      for (const day of week.contributionDays) {
        if (day.date >= createdDate && day.date <= todayDate) {
          dayMap.set(day.date, day.contributionCount);
        }
      }
    }
  }

  return {
    username,
    createdDate,
    todayDate,
    days: toSortedDays(dayMap),
    recentCalendar: user.contributionsCollection.contributionCalendar,
  };
}

function parseContributionHtml(html) {
  const tooltips = new Map();
  for (const match of html.matchAll(
    /<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]+)<\/tool-tip>/g
  )) {
    tooltips.set(match[1], match[2].trim());
  }

  const entries = [];
  for (const match of html.matchAll(/<td([^>]*)><\/td>/g)) {
    const attrs = match[1];
    const dateMatch = attrs.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
    const idMatch = attrs.match(/id="([^"]+)"/);
    if (!dateMatch || !idMatch) continue;

    const tip = tooltips.get(idMatch[1]) || '';
    const countMatch = tip.match(/^([\d,]+)\s+contribution/);
    const count = countMatch
      ? parseInt(countMatch[1].replace(/,/g, ''), 10)
      : 0;
    entries.push({ date: dateMatch[1], contributionCount: count });
  }
  return entries;
}

function groupIntoWeeks(sortedDays) {
  const weeks = [];
  let currentWeek = [];
  for (const day of sortedDays) {
    const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
    if (weekday === 0 && currentWeek.length > 0) {
      weeks.push({ contributionDays: currentWeek });
      currentWeek = [];
    }
    currentWeek.push(day);
  }
  if (currentWeek.length > 0) {
    weeks.push({ contributionDays: currentWeek });
  }
  return weeks;
}

async function fetchViaPublicWeb(username) {
  const userJson = await requestText(
    `https://api.github.com/users/${encodeURIComponent(username)}`
  );
  const user = JSON.parse(userJson);
  const createdDate = user.created_at.slice(0, 10);
  const todayDate = new Date().toISOString().slice(0, 10);

  const startYear = parseInt(createdDate.slice(0, 4), 10);
  const endYear = parseInt(todayDate.slice(0, 4), 10);

  const dayMap = new Map();
  for (let year = startYear; year <= endYear; year++) {
    const html = await requestText(
      `https://github.com/users/${encodeURIComponent(username)}/contributions?from=${year}-01-01&to=${year}-12-31`
    );
    for (const entry of parseContributionHtml(html)) {
      if (entry.date >= createdDate && entry.date <= todayDate) {
        dayMap.set(entry.date, entry.contributionCount);
      }
    }
  }

  const recentHtml = await requestText(
    `https://github.com/users/${encodeURIComponent(username)}/contributions`
  );
  const recentDays = parseContributionHtml(recentHtml).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const recentTotal = recentDays.reduce(
    (sum, day) => sum + day.contributionCount,
    0
  );

  return {
    username,
    createdDate,
    todayDate,
    days: toSortedDays(dayMap),
    recentCalendar: {
      totalContributions: recentTotal,
      weeks: groupIntoWeeks(recentDays),
    },
  };
}

function toSortedDays(dayMap) {
  return [...dayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, contributionCount]) => ({ date, contributionCount }));
}

async function fetchContributionData(username = getUsername()) {
  const token = process.env.GITHUB_TOKEN;
  if (token) {
    return fetchViaGraphQL(username, token);
  }
  return fetchViaPublicWeb(username);
}

function computeStreakStats(days, createdDate, todayDate) {
  const dayMap = new Map(days.map((d) => [d.date, d.contributionCount]));
  const totalContributions = days.reduce(
    (sum, d) => sum + d.contributionCount,
    0
  );

  // Fill any missing calendar gaps between createdDate and todayDate with 0
  let longest = { count: 0, start: null, end: null };
  let run = { count: 0, start: null, end: null };

  for (let d = createdDate; d <= todayDate; d = addDaysUTC(d, 1)) {
    const count = dayMap.get(d) || 0;
    if (count > 0) {
      if (run.count === 0) run.start = d;
      run.count += 1;
      run.end = d;
      if (run.count >= longest.count) {
        longest = { ...run };
      }
    } else {
      run = { count: 0, start: null, end: null };
    }
  }

  // Current streak stays active if today has 0 commits so far, as long as yesterday had commits
  let cursor = todayDate;
  if ((dayMap.get(cursor) || 0) === 0) {
    const yesterday = addDaysUTC(todayDate, -1);
    if (yesterday >= createdDate && (dayMap.get(yesterday) || 0) > 0) {
      cursor = yesterday;
    }
  }

  let current = { count: 0, start: null, end: null };
  if ((dayMap.get(cursor) || 0) > 0) {
    current.end = cursor;
    while (cursor >= createdDate && (dayMap.get(cursor) || 0) > 0) {
      current.start = cursor;
      current.count += 1;
      cursor = addDaysUTC(cursor, -1);
    }
  }

  return {
    totalContributions,
    createdDate,
    currentStreak: current,
    longestStreak: longest,
  };
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatDate(dateStr, includeYear = false) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const base = `${MONTHS[month - 1]} ${day}`;
  return includeYear ? `${base}, ${year}` : base;
}

function formatRange(start, end) {
  if (!start || !end) return 'No active streak';
  if (start === end) {
    return formatDate(start, start.slice(0, 4) !== new Date().toISOString().slice(0, 4));
  }
  const crossYear = start.slice(0, 4) !== end.slice(0, 4);
  return `${formatDate(start, crossYear)} - ${formatDate(end, crossYear)}`;
}

module.exports = {
  getUsername,
  fetchContributionData,
  computeStreakStats,
  formatDate,
  formatRange,
};

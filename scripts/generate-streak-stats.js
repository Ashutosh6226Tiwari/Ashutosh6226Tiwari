const fs = require('fs');
const path = require('path');
const {
  getUsername,
  fetchContributionData,
  computeStreakStats,
  formatDate,
  formatRange,
} = require('./lib/github-contributions');

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function renderStreakSvg(stats) {
  const width = 700;
  const height = 195;
  const col1X = width / 6;
  const col2X = width / 2;
  const col3X = (width * 5) / 6;
  const div1X = width / 3;
  const div2X = (width * 2) / 3;

  const totalText = stats.totalContributions.toLocaleString('en-US');
  const totalRange = `${formatDate(stats.createdDate, true)} - Present`;

  const currentText = String(stats.currentStreak.count);
  const currentRange = formatRange(
    stats.currentStreak.start,
    stats.currentStreak.end
  );

  const longestText = String(stats.longestStreak.count);
  const longestRange = formatRange(
    stats.longestStreak.start,
    stats.longestStreak.end
  );

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub Streak Stats">
  <defs>
    <mask id="mask_ring_fire">
      <rect width="${width}" height="${height}" fill="white" />
      <ellipse cx="${col2X}" cy="30" rx="14" ry="18" fill="black" />
    </mask>
  </defs>

  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="#09090b" stroke="#27272a" stroke-width="1" />

  <line x1="${div1X.toFixed(2)}" y1="28" x2="${div1X.toFixed(2)}" y2="${height - 28}" stroke="#27272a" stroke-width="1" />
  <line x1="${div2X.toFixed(2)}" y1="28" x2="${div2X.toFixed(2)}" y2="${height - 28}" stroke="#27272a" stroke-width="1" />

  <!-- Total Contributions -->
  <g text-anchor="middle" font-family="'Segoe UI', Ubuntu, 'Helvetica Neue', sans-serif">
    <text x="${col1X.toFixed(2)}" y="82" fill="#f4f4f5" font-size="30" font-weight="700">${escapeXml(totalText)}</text>
    <text x="${col1X.toFixed(2)}" y="116" fill="#a1a1aa" font-size="14" font-weight="500">Total Contributions</text>
    <text x="${col1X.toFixed(2)}" y="142" fill="#71717a" font-size="12" font-weight="400">${escapeXml(totalRange)}</text>
  </g>

  <!-- Current Streak -->
  <g>
    <circle cx="${col2X}" cy="70" r="39" fill="none" stroke="#a855f7" stroke-width="5" mask="url(#mask_ring_fire)" />
    <g transform="translate(${col2X}, 18)">
      <path d="M 1.5 0.67 C 1.5 0.67 2.24 3.32 2.24 5.47 C 2.24 7.53 0.89 9.2 -1.17 9.2 C -3.23 9.2 -4.79 7.53 -4.79 5.47 L -4.76 5.11 C -6.78 7.51 -8 10.62 -8 13.99 C -8 18.41 -4.42 22 0 22 C 4.42 22 8 18.41 8 13.99 C 8 8.6 5.41 3.79 1.5 0.67 Z M -0.29 19 C -2.07 19 -3.51 17.6 -3.51 15.86 C -3.51 14.24 -2.46 13.1 -0.7 12.74 C 1.07 12.38 2.9 11.53 3.92 10.16 C 4.31 11.45 4.51 12.81 4.51 14.2 C 4.51 16.85 2.36 19 -0.29 19 Z" fill="#a855f7" />
    </g>
    <g text-anchor="middle" font-family="'Segoe UI', Ubuntu, 'Helvetica Neue', sans-serif">
      <text x="${col2X}" y="80" fill="#ffffff" font-size="30" font-weight="700">${escapeXml(currentText)}</text>
      <text x="${col2X}" y="138" fill="#e4e4e7" font-size="14" font-weight="700">Current Streak</text>
      <text x="${col2X}" y="160" fill="#a1a1aa" font-size="12" font-weight="400">${escapeXml(currentRange)}</text>
    </g>
  </g>

  <!-- Longest Streak -->
  <g text-anchor="middle" font-family="'Segoe UI', Ubuntu, 'Helvetica Neue', sans-serif">
    <text x="${col3X.toFixed(2)}" y="82" fill="#f4f4f5" font-size="30" font-weight="700">${escapeXml(longestText)}</text>
    <text x="${col3X.toFixed(2)}" y="116" fill="#a1a1aa" font-size="14" font-weight="500">Longest Streak</text>
    <text x="${col3X.toFixed(2)}" y="142" fill="#71717a" font-size="12" font-weight="400">${escapeXml(longestRange)}</text>
  </g>
</svg>
`.trim();
}

async function main() {
  const username = getUsername();
  const data = await fetchContributionData(username);
  const stats = computeStreakStats(data.days, data.createdDate, data.todayDate);

  const outDir = path.join(__dirname, '../metrics');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'streak-stats.svg');
  fs.writeFileSync(outPath, `${renderStreakSvg(stats)}\n`);
  console.log('Streak stats generated successfully at', outPath, stats);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

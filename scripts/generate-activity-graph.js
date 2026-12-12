const fs = require('fs');
const path = require('path');
const { getUsername, fetchContributionData } = require('./lib/github-contributions');

function generateSvg(calendar) {
  const weeks = calendar.weeks || [];

  // Aggregate contributions by week
  const dataPoints = weeks.map((week) =>
    week.contributionDays.reduce((sum, day) => sum + day.contributionCount, 0)
  );

  if (dataPoints.length === 0) {
    dataPoints.push(0);
  }

  const width = 800;
  const height = 300;
  const paddingX = 60;
  const paddingY = 50;

  const innerWidth = width - paddingX * 2;
  const innerHeight = height - paddingY * 2;

  const maxContributions = Math.max(...dataPoints, 1);
  const stepX = innerWidth / Math.max(dataPoints.length - 1, 1);

  const points = dataPoints.map((val, i) => {
    const x = paddingX + i * stepX;
    const y = height - paddingY - (val / maxContributions) * innerHeight;
    return { x, y };
  });

  let lineD = `M ${points[0].x},${points[0].y} `;
  let pathD = `M ${points[0].x},${height - paddingY} L ${points[0].x},${points[0].y} `;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cx = (prev.x + curr.x) / 2;
    const curve = `C ${cx},${prev.y} ${cx},${curr.y} ${curr.x},${curr.y} `;
    lineD += curve;
    pathD += curve;
  }

  pathD += `L ${points[points.length - 1].x},${height - paddingY} Z`;

  const dotsMarkup = points
    .map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3" fill="#ffffff" />`)
    .join('\n  ');

  const svg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="GitHub Activity Graph">
  <defs>
    <linearGradient id="grad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#a855f7" stop-opacity="0.4" />
      <stop offset="100%" stop-color="#a855f7" stop-opacity="0.0" />
    </linearGradient>
  </defs>

  <!-- Background -->
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" fill="#09090b" stroke="#27272a" stroke-width="1" rx="10" />

  <!-- Grid -->
  <line x1="${paddingX}" y1="${paddingY}" x2="${width - paddingX}" y2="${paddingY}" stroke="#27272a" stroke-width="1" />
  <line x1="${paddingX}" y1="${height / 2}" x2="${width - paddingX}" y2="${height / 2}" stroke="#27272a" stroke-width="1" stroke-dasharray="5,5" />
  <line x1="${paddingX}" y1="${height - paddingY}" x2="${width - paddingX}" y2="${height - paddingY}" stroke="#27272a" stroke-width="1" />

  <!-- Filled Area -->
  <path d="${pathD}" fill="url(#grad)" />

  <!-- Line -->
  <path d="${lineD}" fill="none" stroke="#a855f7" stroke-width="3" />

  <!-- Data Points (dots) -->
  ${dotsMarkup}

  <!-- Labels -->
  <text x="${width / 2}" y="30" fill="#a1a1aa" font-family="'Segoe UI', Ubuntu, sans-serif" font-size="16" font-weight="bold" text-anchor="middle">
    Activity Overview (${calendar.totalContributions} total contributions in the last year)
  </text>
  <text x="${paddingX - 10}" y="${paddingY + 5}" fill="#a1a1aa" font-family="'Segoe UI', Ubuntu, sans-serif" font-size="12" text-anchor="end">${maxContributions}</text>
  <text x="${paddingX - 10}" y="${height / 2 + 5}" fill="#a1a1aa" font-family="'Segoe UI', Ubuntu, sans-serif" font-size="12" text-anchor="end">${Math.round(maxContributions / 2)}</text>
  <text x="${paddingX - 10}" y="${height - paddingY + 5}" fill="#a1a1aa" font-family="'Segoe UI', Ubuntu, sans-serif" font-size="12" text-anchor="end">0</text>
</svg>
`.trim();

  const outDir = path.join(__dirname, '../metrics');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'activity-graph.svg');
  fs.writeFileSync(outPath, `${svg}\n`);
  console.log('Activity graph generated successfully at', outPath);
}

async function main() {
  const username = getUsername();
  const data = await fetchContributionData(username);
  generateSvg(data.recentCalendar);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("video project list uses the first archived frame and switches layout by aspect ratio", async () => {
  const [client, css] = await Promise.all([
    readFile("src/app/videos/video-projects-client.tsx", "utf8"),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(client, /function projectCoverFrame\(project: VideoProjectListItem\)/);
  assert.match(client, /<section className="videos-project-archive" aria-labelledby="video-project-list-heading">/);
  assert.match(client, /project\.shots\.flatMap\(\(shot\) => shot\.frames\.map\(\(frame\) => \(\{ shotId: shot\.id, frame \}\)\)\)\[0\]/);
  assert.match(client, /project\.aspectRatio === "9:16" \? "video-card--portrait" : project\.aspectRatio === "16:9" \? "video-card--landscape" : "video-card--stacked"/);
  assert.match(client, /src=\{`\/api\/video-projects\/\$\{project\.id\}\/shots\/\$\{cover\.shotId\}\/frames\/\$\{cover\.frame\.id\}\/file\$\{project\.activeVersionId \? `\?version=\$\{encodeURIComponent\(project\.activeVersionId\)\}` : ""\}`\}/);
  assert.match(client, /className="video-card-summary"/);
  assert.match(client, /className="video-card-brief">\{project\.brief\}<\/span>/);
  assert.match(client, /className="video-card-details"/);
  assert.doesNotMatch(client, /className="video-card-top"/);
  assert.doesNotMatch(client, /<em>本地草稿<\/em>/);
  assert.doesNotMatch(client, /继续完善关键帧|开始建立分镜/);
  assert.match(client, /className="video-card-bottom"><b>\{project\.progress\}%<\/b><small>\{project\.updatedLabel\}<\/small><\/span>/);
  assert.match(css, /\.videos-grid\{grid-template-columns:repeat\(auto-fit,minmax\(min\(280px,100%\),1fr\)\)\}/);
  assert.match(css, /\.videos-project-archive\{container-type:inline-size\}/);
  assert.match(css, /@container \(min-width:872px\)\{\.videos-grid\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}\}/);
  assert.match(css, /@container \(min-width:1168px\)\{\.videos-grid:has\(> \.video-card-entry:nth-child\(4\)\)\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)\}\}/);
  assert.match(css, /\.video-card--portrait\{[^}]*grid-template-columns:minmax\(0,9fr\) minmax\(0,7fr\)/);
  assert.match(css, /\.video-card--portrait\{[^}]*gap:0;[^}]*padding:0;[^}]*aspect-ratio:1\/1/);
  assert.match(css, /\.video-card--stacked\{[^}]*grid-template-columns:1fr/);
  assert.match(css, /\.video-card--landscape\{[^}]*grid-template-columns:1fr;[^}]*grid-template-rows:auto minmax\(0,1fr\);[^}]*gap:0;[^}]*padding:0;[^}]*aspect-ratio:1\/1/);
  assert.match(css, /\.video-card-art img\{[^}]*object-fit:contain/);
  assert.match(css, /\.video-card--portrait \.video-card-art\{[^}]*align-self:stretch;[^}]*height:100%;[^}]*border-radius:0/);
  assert.match(css, /\.video-card--portrait \.video-card-art img\{[^}]*object-fit:cover/);
  assert.match(css, /\.video-card--stacked \.video-card-art\{[^}]*aspect-ratio:16\/9/);
  assert.match(css, /\.video-card--landscape \.video-card-art\{[^}]*aspect-ratio:16\/9;[^}]*border-radius:0/);
  assert.match(css, /\.video-card--landscape \.video-card-art img\{[^}]*object-fit:cover/);
  assert.match(css, /\.video-card--landscape \.video-card-content\{[^}]*padding:18px/);
  assert.match(css, /\.video-card\[data-aspect-ratio="1:1"\] \.video-card-art\{[^}]*aspect-ratio:1\/1/);
  assert.doesNotMatch(css, /\.video-card-art:after/);
  assert.match(css, /\.video-card-art\{[^}]*border:0/);
  assert.match(css, /\.video-card-content\{[^}]*display:flex;[^}]*flex-direction:column/);
  assert.match(css, /\.video-card--portrait \.video-card-content\{[^}]*overflow:hidden;[^}]*padding:18px/);
  assert.match(css, /\.video-card-summary\{[^}]*min-height:0;[^}]*overflow:hidden/);
  assert.match(css, /\.video-card--portrait \.video-card-brief\{[^}]*-webkit-line-clamp:4/);
  assert.match(css, /\.video-card--landscape \.video-card-brief\{[^}]*-webkit-line-clamp:2/);
  assert.match(css, /\.video-card-details\{[^}]*margin-top:auto/);
  assert.match(css, /@media\(max-width:680px\)\{[\s\S]*?\.video-card--portrait,\.video-card--landscape\{aspect-ratio:auto\}/);
  assert.match(css, /@media\(max-width:680px\)\{[\s\S]*?\.video-card--portrait\{grid-template-columns:1fr/);
});

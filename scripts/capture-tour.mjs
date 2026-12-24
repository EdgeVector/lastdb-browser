// Render the built interface with synthetic travel notes. No node, credentials,
// database socket, web server or outside network requests are needed.
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const output = process.argv[2];
if (!output) throw new Error('Pass a screenshot output directory.');
await mkdir(output, { recursive: true });

const databases = [
  ['personal', 'Personal', 'owner'],
  ['field-notes', 'Field Notes', 'reader'],
  ['studio', 'Studio', 'writer'],
].map(([id, name, role]) => ({
  id, name, role, default: id === 'personal', state: 'active',
  may: {
    read: true, write: role !== 'reader', propose: role !== 'reader',
    attach_files: role !== 'reader', grant: role === 'owner',
    snapshot: role === 'owner', cleanup: role === 'owner',
  },
}));

function schema(name, app, fields, extra = {}) {
  return {
    name, descriptive_name: name, owner_app_id: app, has_data: true,
    record_keys: { primary: { kind: 'hash' } }, fields, ...extra,
  };
}

const schemas = [
  schema('Collections', 'journal', ['title', 'summary', 'created']),
  schema('Notes', 'journal', ['title', 'author', 'tags', 'body', 'published', 'updated'], {
    field_types: { title: 'String', author: 'String', tags: { array: 'String' },
      body: 'String', published: 'Boolean', updated: 'String' },
    field_descriptions: {
      title: 'Headline shown in the trip journal.',
      author: 'Writer of the original field note.',
      tags: 'Topics for this entry.',
      body: 'Notebook entry in Markdown.',
      published: 'Whether the team has shared this note.',
      updated: 'Last revision in UTC.',
    },
    field_keys: { author: { alternate_key: true } },
    purpose_statement: 'Observations from the field, organized by note and author.',
  }),
  schema('Places', 'journal', ['name', 'region', 'coordinates', 'visits']),
  schema('Albums', 'photos', ['name', 'cover', 'description']),
  schema('Captures', 'photos', ['name', 'camera', 'lens', 'exposure', 'date']),
  schema('Checkpoints', 'trails', ['trail', 'stop', 'elevation', 'location'], {
    record_keys: { primary: { kind: 'hash_range', range_type: 'String' } },
    purpose_statement: 'An ordered sequence of stops along each trail.',
  }),
  schema('Routes', 'trails', ['name', 'distance', 'ascent', 'difficulty']),
  schema('Trips', 'trails', ['destination', 'start', 'end', 'crew', 'route']),
];

const slugList = [
  'alpine-meadows', 'beacon-rock', 'cedar-grove', 'driftwood-beach',
  'elk-lake', 'fern-canyon', 'granite-falls', 'hurricane-ridge', 'lake-crescent',
  'maple-pass', 'north-fork', 'oyster-dome', 'rainy-lake', 'sunrise-point',
];
const notes = slugList.map((hash, i) => ({
  key: { hash }, revision: String(i + 1),
  record: {
    title: hash.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' '),
    author: ['Kai', 'Maya', 'Jo', 'Em'][i % 4],
    tags: ['olympic', 'forest', 'trail'],
    body: '## Through the cedars\n\nWe reached the footbridge just as the fog lifted. The trail follows the creek into a stand of old red cedars.\n\n### Next visit\n\n- Start at the west trailhead\n- Bring a wide-angle lens\n- Allow two hours for the loop',
    published: true, updated: '2026-10-12T16:40:00Z',
  },
}));
const stops = ['01-trailhead', '02-creek', '03-footbridge', '04-lookout', '05-summit'];
const checkpoints = ['cedar-loop', 'maple-pass', 'north-fork'].flatMap(hash =>
  stops.map((range, i) => ({
    key: { hash, range },
    record: { trail: hash, stop: range.slice(3), elevation: 340 + 90 * i, location: 'Cascades' },
  })),
);

function sample(endpoint, request) {
  if (endpoint === '/db/health') return { ok: true };
  if (endpoint === '/db/databases') return { databases };
  if (endpoint === '/db/schemas') return { schemas };
  if (endpoint !== '/db/read') return {};
  const { kind, schema: name, key, via, range, keys_only } = request.postDataJSON();
  const rows = name === 'Checkpoints' ? checkpoints : notes;
  if (kind === 'key_list') return { keys: rows.map(row => row.key) };
  const records = rows.filter(row => via ? row.record[via] === range.hash :
    row.key.hash === (key?.hash ?? range?.hash) &&
    (key?.range == null || key.range === row.key.range));
  return keys_only ? { keys: records.map(row => row.key) } : { records };
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2,
    colorScheme: 'light', locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce',
  });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://tour.invalid') return route.abort();
    if (url.pathname.startsWith('/db/')) {
      const data = sample(url.pathname, route.request());
      return route.fulfill({ json: { ok: true, data, bytes: Buffer.byteLength(JSON.stringify(data)) } });
    }
    if (url.pathname === '/') {
      return route.fulfill({ contentType: 'text/html', body: await readFile('dist/index.html') });
    }
    if (/^\/assets\/[\w.-]+\.(css|js)$/.test(url.pathname)) {
      return route.fulfill({ path: 'dist' + url.pathname });
    }
    return route.abort();
  });
  async function capture(name) {
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled' });
  }
  const click = (column, text) => page.locator(column).getByText(text, { exact: true }).click();
  await page.goto('https://tour.invalid/');
  await click('.col-databases', 'Field Notes');
  await click('.col-schemas', 'Notes');
  await page.locator('.key-name').first().waitFor();
  await capture('schemas');
  await click('.col-keys', 'cedar-grove');
  await page.locator('.field-name').first().waitFor();
  await capture('record');
  await click('.col-record', 'body');
  await page.locator('.col-field').waitFor();
  await capture('field');
  await page.getByRole('button', { name: 'Close field inspector' }).click();
  await click('.col-keys', 'Keyed lookup');
  await page.locator('.col-keys select').first().selectOption('author');
  await page.getByPlaceholder('Field value…').fill('Jo');
  await click('.col-keys', 'Find records');
  await page.locator('.key-name').first().waitFor();
  await page.locator('.log-head').click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await capture('lookup');
  await page.locator('.log-head').click();
  await click('.col-schemas', 'Checkpoints');
  await page.locator('.col-keys .row[title="maple-pass / 03-footbridge"]').click();
  await page.locator('.field-name').first().waitFor();
  await capture('keys');
} finally {
  await browser.close();
}

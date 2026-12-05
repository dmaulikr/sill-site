// Parser checks for standup-generator.html. Run: node standup-generator.test.js
var assert = require('assert');
var fs = require('fs');
var html = fs.readFileSync(__dirname + '/standup-generator.html', 'utf8');
var block = html.match(/\/\* sill-clean:start \*\/([\s\S]*?)\/\* sill-clean:end \*\//);
if (!block) throw new Error('parser block missing');
eval(block[1]);

function items(text) {
  var p = cleanCommits(text);
  return {
    items: p.groups.reduce(function (acc, g) { return acc.concat(g.items); }, []),
    merges: p.merges,
    dupes: p.duplicates,
    grouped: p.grouped,
    repos: p.groups.map(function (g) { return g.repo; })
  };
}

var failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log('ok  ' + name);
  } catch (err) {
    failed++;
    console.error('FAIL ' + name);
    console.error(err.stack || err.message);
  }
}

check('oneline conventional commits, merge dropped', function () {
  var got = items([
    'a1b2c3d feat(sync): retry failed uploads',
    'e4f5a67 fix: stop duplicate saves on slow networks',
    '9c0d1e2 chore: bump the sync SDK',
    'b7e8f90 Merge branch \'main\' into sync-retry'
  ].join('\n'));
  assert.deepStrictEqual(got.items, [
    'Retry failed uploads',
    'Stop duplicate saves on slow networks',
    'Bump the sync SDK'
  ]);
  assert.strictEqual(got.merges, 1);
  assert.strictEqual(got.grouped, false);
});

check('oneline decorations, breaking change, ticket id', function () {
  var got = items([
    'a1b2c3d (HEAD -> main, origin/main) feat!: retry failed uploads',
    'e4f5a67 (origin/feature) fix(sync): SYNC-147 stop duplicate saves'
  ].join('\n'));
  assert.deepStrictEqual(got.items, [
    'Retry failed uploads',
    'SYNC-147 Stop duplicate saves'
  ]);
});

check('default git log keeps subjects, drops body and merge', function () {
  var got = items([
    'commit abcdef1234567890abcdef1234567890abcdef12',
    'Author: Ada Lovelace <ada@example.com>',
    'Date:   Fri Dec 4 16:02:11 2026 -0800',
    '',
    '    feat: add pagination to the list endpoint',
    '',
    '    The mobile client was loading every row.',
    '',
    'commit 1234567890abcdef1234567890abcdef12345678',
    'Author: Ada Lovelace <ada@example.com>',
    'Date:   Fri Dec 4 11:14:02 2026 -0800',
    '',
    '    fix(api): return 404 when the project is missing',
    '',
    'commit ffeeddccbbaa99887766554433221100ffeeddcc',
    'Merge: abcdef1 1234567',
    'Author: Ada Lovelace <ada@example.com>',
    'Date:   Fri Dec 4 09:00:00 2026 -0800',
    '',
    '    Merge pull request #42 from acme/pagination',
    ''
  ].join('\n'));
  assert.deepStrictEqual(got.items, [
    'Add pagination to the list endpoint',
    'Return 404 when the project is missing'
  ]);
  assert.strictEqual(got.merges, 1);
  assert.ok(got.items.indexOf('The mobile client was loading every row.') === -1);
});

check('unindented conventional subject is not treated as a header', function () {
  var got = items([
    'commit abcdef1234567890abcdef1234567890abcdef12',
    'Author: Ada Lovelace <ada@example.com>',
    'Date:   Fri Dec 4 16:02:11 2026 -0800',
    '',
    'feat: add pagination to the list endpoint',
    ''
  ].join('\n'));
  assert.deepStrictEqual(got.items, ['Add pagination to the list endpoint']);
});

check('rewritten merge subject is still dropped', function () {
  var got = items([
    'commit abcdef1234567890abcdef1234567890abcdef12',
    'Merge: aaaaaaa bbbbbbb',
    'Author: Ada Lovelace <ada@example.com>',
    'Date:   Fri Dec 4 09:00:00 2026 -0800',
    '',
    '    Update from main',
    ''
  ].join('\n'));
  assert.deepStrictEqual(got.items, []);
  assert.strictEqual(got.merges, 1);
});

check('bullet sample groups repos and collapses a duplicate', function () {
  var got = items([
    '* feat(sync): SYNC-142 retry failed uploads with backoff (sync-sdk)',
    '* fix: SYNC-147 stop duplicate saves on slow networks (sync-sdk)',
    '* Merge branch \'main\' into sync-retry (sync-sdk)',
    '* test: cover the double-tap save case (sync-sdk)',
    '* fix: SYNC-147 stop duplicate saves on slow networks (sync-sdk)',
    '* APP-318 recipe list loads from the local cache first (recipe-app)',
    '* chore(deps): bump the Sync SDK to 2.3 (recipe-app)'
  ].join('\n'));
  assert.strictEqual(got.grouped, true);
  assert.deepStrictEqual(got.repos, ['sync-sdk', 'recipe-app']);
  assert.strictEqual(got.merges, 1);
  assert.strictEqual(got.dupes, 1);
  assert.deepStrictEqual(got.items, [
    'SYNC-142 Retry failed uploads with backoff',
    'SYNC-147 Stop duplicate saves on slow networks',
    'Cover the double-tap save case',
    'APP-318 Recipe list loads from the local cache first',
    'Bump the Sync SDK to 2.3'
  ]);
});

check('graph oneline and CRLF', function () {
  assert.deepStrictEqual(items('* a1b2c3d feat: add retry\n| * e4f5a67 fix: handle timeout').items, [
    'Add retry',
    'Handle timeout'
  ]);
  assert.deepStrictEqual(items('abc1234 chore: tidy the makefile\r\ndef5678 docs: update the readme\r\n').items, [
    'Tidy the makefile',
    'Update the readme'
  ]);
});

check('non-conventional type prefix stays', function () {
  var got = items('4721d7c AEO: answer-first title\n79d10e0 fix: add the cross-links');
  assert.deepStrictEqual(got.items, [
    'AEO: answer-first title',
    'Add the cross-links'
  ]);
});

check('plain and slack standup from the published example', function () {
  var parsed = cleanCommits([
    'a1b2c3d feat(sync): retry failed uploads',
    'e4f5a67 fix: stop duplicate saves on slow networks',
    '9c0d1e2 chore: bump the sync SDK',
    'b7e8f90 Merge branch \'main\' into sync-retry'
  ].join('\n'));
  var plain = formatStandup(parsed, {
    heading: 'Yesterday',
    today: 'Review the offline edits PR',
    blockers: '',
    format: 'plain'
  });
  assert.strictEqual(plain, [
    'Yesterday:',
    '* Retry failed uploads',
    '* Stop duplicate saves on slow networks',
    '* Bump the sync SDK',
    '',
    'Today:',
    '* Review the offline edits PR',
    '',
    'Blockers:',
    '* None'
  ].join('\n'));
  var slack = formatStandup(parsed, {
    heading: 'Yesterday',
    today: '* Review the offline edits PR',
    blockers: 'Staging access',
    format: 'slack'
  });
  assert.strictEqual(slack, [
    '*Yesterday*',
    '• Retry failed uploads',
    '• Stop duplicate saves on slow networks',
    '• Bump the sync SDK',
    '',
    '*Today*',
    '• Review the offline edits PR',
    '',
    '*Blockers*',
    '• Staging access'
  ].join('\n'));
});

check('pasted git command is ignored', function () {
  var got = items('git log --since=yesterday --oneline\na1b2c3d feat: add retry');
  assert.deepStrictEqual(got.items, ['Add retry']);
});

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('all passed');

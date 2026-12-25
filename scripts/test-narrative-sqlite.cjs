/* eslint-env node, es2022 */
// Exercise the production migrations and repositories against SQLite.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
  }).outputText;
  module._compile(js, filename);
};

const { migrate, migrations, SCHEMA_VERSION } = require('../src/db/migrations.ts');
const beats = require('../src/db/repos/narrativeBeats.ts');
const subjects = require('../src/db/repos/narrativeDetails.ts');
const progress = require('../src/db/repos/eventDetails.ts');
const chapters = require('../src/db/repos/chapters.ts');
const links = require('../src/db/repos/eventChapters.ts');
const { readNarrativeState } = require('../src/db/repos/narrativeProjection.ts');
const catalog = require('../src/db/repos/narrativeCatalog.ts');
const creationCards = require('../src/db/repos/creationCards.ts');
const renameOperations = require('../src/db/repos/renameOperations.ts');

function database() {
  const sqlite = new DatabaseSync(':memory:');
  const db = {
    async execute(sql, params = []) {
      if (!params.length && sql.trim().includes(';')) {
        sqlite.exec(sql);
        return { rows: [], rowsAffected: 0 };
      }
      const statement = sqlite.prepare(sql);
      if (/^\s*(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(sql)) {
        return { rows: statement.all(...params), rowsAffected: 0 };
      }
      const result = statement.run(...params);
      return { rows: [], rowsAffected: Number(result.changes) };
    },
    async transaction(fn) {
      sqlite.exec('BEGIN');
      try {
        await fn(db);
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    close() { sqlite.close(); },
  };
  return db;
}

async function schema(upgrade) {
  const db = database();
  if (upgrade) {
    for (let i = 0; i < SCHEMA_VERSION - 1; i++) {
      await migrations[i](db);
      await db.execute(`PRAGMA user_version = ${i + 1}`);
    }
    await db.execute("INSERT INTO books(id,title,created_at,updated_at) VALUES ('legacy','legacy',1,1)");
    await db.execute("INSERT INTO lore_categories(id,book_id,name,key,placement,created_at,updated_at) VALUES ('legacy_line','legacy','line','line','narrative',1,1),('legacy_event','legacy','event','event','outline',1,1)");
    await db.execute("INSERT INTO lore_items(id,book_id,category_id,title,created_at,updated_at) VALUES ('legacy_l','legacy','legacy_line','line',1,1),('legacy_e','legacy','legacy_event','event',1,1)");
    await db.execute("INSERT INTO narrative_beats(id,line_id,event_id,impact,created_at,updated_at) VALUES ('legacy_beat','legacy_l','legacy_e','discard me',1,1)");
  }
  await migrate(db);
  await db.execute('PRAGMA foreign_keys = ON');
  assert.equal((await db.execute('PRAGMA user_version')).rows[0].user_version, SCHEMA_VERSION);
  assert.equal((await db.execute('PRAGMA table_info(narrative_beats)')).rows.some(column => column.name === 'impact'), false);
  if (upgrade) assert.equal((await db.execute("SELECT id FROM narrative_beats WHERE id = 'legacy_beat'")).rows.length, 1);
  await migrate(db);
  return db;
}

async function fixture(db) {
  for (const book of ['a', 'b']) {
    await db.execute('INSERT INTO books(id,title,created_at,updated_at) VALUES (?,?,1,1)', [book, book]);
    for (const [key, placement] of [['event', 'outline'], ['line', 'narrative'], ['character', 'lore'], ['outline_volume', 'outline']]) {
      await db.execute(`INSERT INTO lore_categories(id,book_id,name,key,placement,created_at,updated_at)
        VALUES (?,?,?,?,?,1,1)`, [book + key, book, key, key, placement]);
    }
    for (const [id, key] of [['e', 'event'], ['e2', 'event'], ['l', 'line'], ['p', 'character'], ['v', 'outline_volume']]) {
      await db.execute(`INSERT INTO lore_items(id,book_id,category_id,title,created_at,updated_at)
        VALUES (?,?,?,?,1,1)`, [book + id, book, book + key, id]);
    }
    for (const [id, sort] of [['c1', 1], ['c2', 2], ['c3', 3]]) {
      await db.execute(`INSERT INTO chapters(id,book_id,title,sort,created_at,updated_at)
        VALUES (?,?,?,?,1,1)`, [book + id, book, id, sort]);
    }
  }
}

async function projectionChecks() {
  const db = await schema(false);
  await fixture(db);
  await assert.rejects(creationCards.writeCreationCard(db, 'a', {
    categoryName: 'line', title: '未命名', contentMd: '## 方向\n- 目标：成长',
  }), /叙事线需要具体名称/);
  await assert.rejects(creationCards.writeCreationCard(db, 'a', {
    categoryName: 'line', title: '成长', contentMd: '## 方向\n- 线名：成长',
  }), /叙事线正文不要填写线名/);
  const boundary = { bookId: 'a', lineId: 'al', chapterId: 'ac3' };
  const read = (patch = {}) => readNarrativeState(db, { ...boundary, ...patch });
  assert.equal((await read()).status, 'unknown');
  await subjects.setNarrativeInitialState(db, 'al', '初');
  assert.equal((await read()).effectiveState, '初');
  assert.equal((await read({ bookId: 'b' })).status, 'unknown');
  assert.equal((await read({ chapterId: 'bc3' })).status, 'unknown');
  assert.equal((await read({ lineId: 'ap' })).status, 'unknown');
  await db.execute("INSERT INTO chapters(id,book_id,title,sort,created_at,updated_at) VALUES ('ac4','a','c4',4,1,1)");
  const first = await beats.createNarrativeBeat(db, { lineId: 'al', eventId: 'ae', stateBefore: '初', stateAfter: '计划' });
  await beats.createNarrativeBeat(db, { lineId: 'al', eventId: 'ae2', stateBefore: '实际', stateAfter: '终' });
  for (const [eventId, chapterId] of [['ae', 'ac1'], ['ae', 'ac2'], ['ae2', 'ac3']]) {
    await links.addEventChapter(db, { eventId, chapterId });
  }
  const options = await catalog.listChapterEventOptions(db, 'a', 'ac2');
  assert.deepEqual((await catalog.listChapterNarrativeLines(db, 'a', 'ac2')).map(l => l.id), ['al']);
  assert.equal((await catalog.listChapterNarrativeLines(db, 'b', 'ac2')).length, 0);
  assert.equal(options.find(e => e.id === 'ae').chapter_count, 2);
  assert.equal(options.find(e => e.id === 'ae').status, 'not_started');
  assert.equal(options.some(e => e.id === 'be'), false);
  assert.equal((await catalog.listNarrativeCardOptions(db, 'a')).some(c => c.id === 'bp'), false);
  assert.equal((await catalog.listCompletedLineEvents(db, 'a', 'al', 'ac2')).length, 0);
  assert.equal((await read()).effectiveState, '初');
  await progress.confirmEventStarted(db, 'ae', 'ac1');
  assert.equal((await read()).effectiveState, '初');
  await progress.confirmEventCompleted(db, 'ae', 'ac2', [{ beatId: first.id, stateAfter: '实际' }]);
  assert.deepEqual((await catalog.listCompletedLineEvents(db, 'a', 'al', 'ac2')).map(e => e.id), ['ae']);
  await progress.confirmEventStarted(db, 'ae2', 'ac3');
  await progress.confirmEventCompleted(db, 'ae2', 'ac3');
  assert.equal((await read()).effectiveState, '实际');
  assert.equal((await read({ completedEventIds: ['ae2'] })).effectiveState, '终');
  assert.equal((await read({ completedEventIds: ['ae'] })).status, 'conflict');
  await progress.undoEventCompleted(db, 'ae2');
  assert.equal((await read({ completedEventIds: ['ae2'] })).status, 'conflict');
  assert.equal((await read({ chapterId: 'ac4' })).effectiveState, '实际');
  await progress.confirmEventCompleted(db, 'ae2', 'ac3');
  await chapters.applyChapterReorder(db, ['ac1', 'ac3', 'ac2', 'ac4'], []);
  assert.equal((await read({ chapterId: 'ac4' })).status, 'conflict');
  await chapters.applyChapterReorder(db, ['ac1', 'ac2', 'ac3', 'ac4'], []);
  assert.equal((await read({ chapterId: 'ac4' })).effectiveState, '终');
  await progress.undoEventStarted(db, 'ae');
  assert.equal((await read({ chapterId: 'ac4' })).status, 'conflict');
  db.close();
}

async function volumeLifecycleChecks() {
  const db = await schema(false);
  await fixture(db);
  await db.execute("INSERT INTO lore_items(id,book_id,category_id,title,created_at,updated_at) VALUES ('av2','a','aoutline_volume','第二篇',1,1)");
  await chapters.applyChapterReorder(db, ['ac1', 'ac2', 'ac3'], [
    { id: 'ac1', volumeId: 'av' }, { id: 'ac2', volumeId: 'av' }, { id: 'ac3', volumeId: 'av2' },
  ]);
  for (const chapterId of ['ac1', 'ac2', 'ac3']) await links.addEventChapter(db, { eventId: 'ae', chapterId });
  const beat = await beats.createNarrativeBeat(db, { lineId: 'al', eventId: 'ae', stateBefore: '初', stateAfter: '终' });
  await subjects.setNarrativeInitialState(db, 'al', '初');
  const read = () => readNarrativeState(db, { bookId: 'a', lineId: 'al', chapterId: 'ac3' });
  assert.deepEqual((await links.listEventsByVolume(db, 'av')).map(e => [e.eventId, e.chapters.map(c => c.id)]),
    [['ae', ['ac1', 'ac2']]]);
  assert.deepEqual((await links.listEventsByVolume(db, 'av2'))[0].chapters.map(c => c.id), ['ac3']);
  assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'not_started');
  await progress.confirmEventStarted(db, 'ae', 'ac1');
  await progress.confirmEventCompleted(db, 'ae', 'ac2');
  assert.equal((await read()).effectiveState, '终');
  await assert.rejects(chapters.applyChapterReorder(db, ['ac3', 'ac1'], []));
  await assert.rejects(chapters.applyChapterReorder(db, ['ac1', 'ac2', 'ac3'], [{ id: 'bc1', volumeId: null }]));
  await assert.rejects(chapters.applyChapterReorder(db, ['ac2', 'ac1', 'ac3'], [{ id: 'ac2', volumeId: 'av2' }]));
  assert.equal((await links.listEventsByVolume(db, 'av'))[0].chapters.length, 2);
  await chapters.setChapterVolume(db, 'ac2', 'av2');
  assert.deepEqual((await links.listEventsByVolume(db, 'av2'))[0].chapters.map(c => c.id), ['ac2', 'ac3']);
  await links.removeEventChapter(db, { eventId: 'ae', chapterId: 'ac2' });
  assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'in_progress');
  assert.equal((await read()).effectiveState, '初');
  assert.equal((await beats.listNarrativeBeats(db, 'al'))[0].id, beat.id);
  await chapters.deleteChapter(db, 'ac1');
  assert.equal((await links.listEventsByVolume(db, 'av')).length, 0);
  assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'not_started');
  assert.deepEqual((await links.listEventsByVolume(db, 'av2'))[0].chapters.map(c => c.id), ['ac3']);
  db.close();
}

async function chapterDeletionRollbackCheck() {
  const db = await schema(false);
  await fixture(db);
  await db.execute("INSERT INTO content_mentions VALUES ('m','a','chapter','ac1','ap','人物',1,1,1)");
  await db.execute("CREATE TRIGGER fail_delete BEFORE DELETE ON chapters BEGIN SELECT RAISE(ABORT, 'test failure'); END;");
  await assert.rejects(chapters.deleteChapter(db, 'ac1'));
  assert.equal((await db.execute("SELECT COUNT(*) n FROM content_mentions WHERE id = 'm'")).rows[0].n, 1);
  await db.execute('DROP TRIGGER fail_delete');
  await chapters.deleteChapter(db, 'ac1');
  assert.equal((await db.execute("SELECT COUNT(*) n FROM content_mentions WHERE id = 'm'")).rows[0].n, 0);
  db.close();
}

async function connectionChecks() {
  const db = await schema(false);
  await fixture(db);
  const { createSession } = require('../src/db/repos/aiSessions.ts');
  const { createMessage } = require('../src/db/repos/aiMessages.ts');
  const { loadConnectionReview, saveConnectionReview } = require('../src/db/repos/connectionReviews.ts');
  const { readConnections } = require('../src/ai/context/scope/readConnections.ts');
  const { createReadScope } = require('../src/ai/context/scope/readScope.ts');
  const session = await createSession(db, { bookId: 'a' });
  const card = id => ({ kind: 'card', id });
  const draft = key => ({ kind: 'draft', key });
  const suggestion = (key, event, line = card('al')) => ({
    key, line, event, changeType: '', changeDescription: '', stateBefore: '初', stateAfter: '后',
  });
  const plan = { suggestions: [suggestion('one', card('ae')), suggestion('new', draft('d')),
    suggestion('two', card('ae2')), suggestion('line', draft('d'), draft('l'))] };
  const message = await createMessage(db, { sessionId: session.id, role: 'assistant',
    metaJson: JSON.stringify({ type: 'connections', plan, items: [
      { draftKey: 'd', categoryName: 'event', title: '新事件', contentMd: '经过：调查' },
      { draftKey: 'l', categoryName: 'line', title: '新线', contentMd: '方向：合作', initialState: '互不认识' },
    ] }) });
  const load = () => loadConnectionReview(db, message.id, 'a');
  const save = (state, confirmKey) => saveConnectionReview(db, { messageId: message.id, bookId: 'a', state, confirmKey });
  let state = (await load()).state;
  await save({ ...state, rejected: ['new'] });
  state = (await load()).state;
  await assert.rejects(save(state, 'new'));
  await save(state, 'two');
  // Replaying an old request must return the same receipt without a new node.
  await save(state, 'two');
  state = (await load()).state;
  await save({ ...state, order: ['two', 'new', 'one', 'line'] }, 'one');
  state = (await load()).state;
  await save({ ...state, rejected: [] }, 'new');
  state = (await load()).state;
  await save(state, 'line');
  const review = await load();
  assert.equal(review.saved.filter(r => r.kind === 'draft').length, 2);
  assert.equal(review.saved.filter(r => r.kind === 'beat').length, 4);
  const lineId = review.saved.find(r => r.kind === 'draft' && r.local_key === 'l').item_id;
  assert.equal((await subjects.getNarrativeDetails(db, lineId)).initial_state, '互不认识');
  const eventId = review.saved.find(r => r.kind === 'draft' && r.local_key === 'd').item_id;
  assert.deepEqual((await beats.listNarrativeBeats(db, 'al')).map(b => b.event_id), ['ae2', eventId, 'ae']);
  assert.equal((await progress.getEventDetails(db, eventId)).story_status, 'not_started');
  await db.execute('UPDATE lore_items SET title = ? WHERE id = ?', ['改名', eventId]);
  assert.equal((await load()).titles[eventId], '改名');
  await assert.rejects(loadConnectionReview(db, message.id, 'b'));
  await db.execute('DELETE FROM lore_items WHERE id = ?', [eventId]);
  assert.equal((await load()).saved.find(r => r.kind === 'draft' && r.local_key === 'd').item_id, null);
  await assert.rejects(save((await load()).state, 'new'));
  await assert.rejects(save((await load()).state, 'line')); // Existing receipt remains idempotent even if the event was removed.
  const invalid = await createMessage(db, { sessionId: session.id, role: 'assistant',
    metaJson: JSON.stringify({ type: 'connections', plan: { suggestions: [
      suggestion('foreign', card('be')), suggestion('dup', card('ae')), suggestion('wrong', card('ap')),
    ] } }) });
  const invalidLoad = () => loadConnectionReview(db, invalid.id, 'a');
  const invalidSave = async key => saveConnectionReview(db, { messageId: invalid.id, bookId: 'a',
    state: (await invalidLoad()).state, confirmKey: key });
  for (const key of ['foreign', 'dup', 'wrong']) await assert.rejects(invalidSave(key));
  assert.equal((await invalidLoad()).saved.length, 0);
  const writing = createReadScope({ bookId: 'a', mode: 'writing', chapterId: 'ac1' },
    [{ kind: 'card', id: 'al' }, { kind: 'card', id: 'ae' }]);
  const output = await readConnections(db, writing, 'al');
  assert.deepEqual(output.beats, []);
  assert.deepEqual(output.subjects, []);
  assert.ok((await readConnections(db, writing, 'be')).error);
  const global = await readConnections(db, createReadScope({ bookId: 'a', mode: 'global' }));
  assert.ok(global.beats.length > 0);
  db.close();
}

async function creationChecks() {
  require.extensions['.md'] = (module, filename) => {
    module.exports = fs.readFileSync(filename, 'utf8');
  };
  const { createSession, findLatestByStage } = require('../src/db/repos/aiSessions.ts');
  const { createMessage } = require('../src/db/repos/aiMessages.ts');
  const { adoptMessageCard } = require('../src/db/repos/creationCards.ts');
  const guide = require('../src/features/creation/stageService.ts');
  const { createReadScope, scopeKey } = require('../src/ai/context/scope/readScope.ts');
  const db = await schema(false);
  const global = await createSession(db, { bookId: null, stageKey: 'work' });
  const work = { categoryName: '作品', title: '雾港', contentMd: '前提：港口谜案' };
  const line = { categoryName: '关系线', title: '林与沈', contentMd: '方向：建立信任', initialState: '陌生' };
  const first = await createMessage(db, { sessionId: global.id, role: 'assistant',
    metaJson: JSON.stringify({ type: 'cards', items: [work, line] }),
    contextJson: JSON.stringify({ scopeKey: scopeKey(createReadScope({ bookId: null, stageKey: 'work' })) }) });
  const isolated = await createMessage(db, { sessionId: global.id, role: 'user',
    contextJson: JSON.stringify({ scopeKey: scopeKey(createReadScope({
      bookId: null, stageKey: 'work', mode: 'global',
    })) }) });
  await guide.markCardAdopted(db, first.id, 0, work);
  await guide.markCardAdopted(db, first.id, 1, line);
  const cards = await guide.collectAdoptedCards(db, global.id);
  assert.equal(cards.length, 2);
  await assert.rejects(guide.createWorkFromAdopted(db, [...cards, { ...line, categoryName: '不存在' }], global.id));
  assert.equal((await db.execute('SELECT COUNT(*) n FROM books')).rows[0].n, 0);
  const bookId = await guide.createWorkFromAdopted(db, cards, global.id);
  const savedContext = async id => JSON.parse((await db.execute(
    'SELECT context_json FROM ai_messages WHERE id = ?', [id])).rows[0].context_json);
  assert.equal((await savedContext(first.id)).scopeKey,
    scopeKey(createReadScope({ bookId, stageKey: 'work' })));
  assert.equal((await savedContext(isolated.id)).scopeKey,
    scopeKey(createReadScope({ bookId: null, stageKey: 'work', mode: 'global' })));
  const { scopedHistory } = require('../src/ai/context/scope/scopedHistory.ts');
  const boundScope = createReadScope({ bookId, stageKey: 'work' });
  const storedMessages = (await db.execute(
    'SELECT id, context_json FROM ai_messages WHERE session_id = ?', [global.id])).rows;
  assert.deepEqual(scopedHistory(storedMessages, boundScope, scopeKey(boundScope), '').map(m => m.id), [first.id]);
  assert.equal(await guide.createWorkFromAdopted(db, cards, global.id), bookId);
  assert.equal((await db.execute('SELECT COUNT(*) n FROM books')).rows[0].n, 1);
  const lineRow = (await db.execute(`SELECT i.id, d.initial_state FROM lore_items i
    JOIN narrative_details d ON d.line_id = i.id WHERE i.book_id = ?`, [bookId])).rows[0];
  assert.equal(lineRow.initial_state, '陌生');
  const session = await createSession(db, { bookId, stageKey: 'character' });
  assert.equal((await findLatestByStage(db, bookId, 'work')).id, global.id);
  assert.equal((await findLatestByStage(db, bookId, 'character')).id, session.id);
  const person = { categoryName: '人物', title: '林舟', contentMd: '身份：调查员' };
  const msg = await createMessage(db, { sessionId: session.id, role: 'assistant',
    metaJson: JSON.stringify({ type: 'cards', items: [person] }) });
  const input = { bookId, sessionId: session.id, messageId: msg.id, index: 0, card: person };
  const id = await adoptMessageCard(db, input);
  await db.execute('UPDATE lore_items SET title = ? WHERE id = ?', ['改名', id]);
  assert.equal(await adoptMessageCard(db, input), id);
  assert.equal((await db.execute('SELECT title FROM lore_items WHERE id = ?', [id])).rows[0].title, '改名');
  await assert.rejects(adoptMessageCard(db, { ...input, bookId: 'other' }));
  await db.execute('DELETE FROM lore_items WHERE id = ?', [id]);
  await assert.rejects(adoptMessageCard(db, input));
  const revised = await createSession(db, { bookId, stageKey: 'character' });
  await db.execute('UPDATE ai_sessions SET last_message_at = 1, created_at = 1 WHERE id = ?', [session.id]);
  await db.execute('UPDATE ai_sessions SET last_message_at = 2, created_at = 2 WHERE id = ?', [revised.id]);
  assert.equal((await findLatestByStage(db, bookId, 'character')).id, revised.id);
  assert.equal((await findLatestByStage(db, bookId, 'work')).id, global.id);
  const guideProgress = await guide.deriveStageProgress(db, bookId);
  assert.equal(guideProgress.stages.find(s => s.key === 'work').done, true);
  assert.equal(guideProgress.stages.find(s => s.key === 'character').done, false);
  assert.equal(guideProgress.stages.find(s => s.key === 'volume').enabled, true);
  assert.equal(guide.STAGES[guide.resolveLandingView(guideProgress, 'chapter') - 1].key, 'chapter');
  assert.equal(guide.STAGES[guide.resolveLandingView(guideProgress, 'narrative') - 1].key, 'character');
  async function adoptStage(stageKey, card) {
    const stage = await createSession(db, { bookId, stageKey });
    const message = await createMessage(db, { sessionId: stage.id, role: 'assistant',
      metaJson: JSON.stringify({ type: 'cards', items: [card] }) });
    return adoptMessageCard(db, { bookId, sessionId: stage.id, messageId: message.id, index: 0, card });
  }
  await adoptStage('world', { categoryName: '世界观', title: '世界观', contentMd: '规则：潮汐封港' });
  await adoptStage('overall', { categoryName: '总纲', title: '总纲', contentMd: '阶段：调查与揭露' });
  const eventId = await adoptStage('event', { categoryName: '事件', title: '调查港口', contentMd: '结果：发现线索' });
  const volumeId = await adoptStage('volume', { categoryName: '篇纲', title: '第一篇', contentMd: '目标：进入港口' });
  await beats.createNarrativeBeat(db, { lineId: lineRow.id, eventId, stateBefore: '陌生', stateAfter: '合作' });
  const chapter = await chapters.createChapter(db, { bookId, title: '开港', volumeId, outline: '调查港口' });
  await links.addEventChapter(db, { eventId, chapterId: chapter.id });
  assert.equal((await progress.getEventDetails(db, eventId)).story_status, 'not_started');
  assert.equal((await links.listEventsByVolume(db, volumeId)).length, 1);
  await db.execute('DELETE FROM event_chapters WHERE event_id = ?', [eventId]);
  assert.equal((await beats.listNarrativeBeats(db, lineRow.id)).length, 1);
  assert.equal((await guide.deriveStageProgress(db, bookId)).stages.find(s => s.key === 'chapter').done, true);
  assert.equal((await db.execute('SELECT COUNT(*) n FROM event_chapters')).rows[0].n, 0);
  db.close();
}

async function main() {
  await renameChecks();
  await volumeLifecycleChecks();
  await chapterDeletionRollbackCheck();
  await projectionChecks();
  await connectionChecks();
  await creationChecks();
  for (const upgrade of [false]) {
    const db = await schema(upgrade);
    await fixture(db);
    assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'not_started');
    assert.equal((await subjects.getNarrativeDetails(db, 'al')).initial_state, '');
    await subjects.setNarrativeInitialState(db, 'al', '起点');
    await assert.rejects(subjects.setNarrativeInitialState(db, 'ae', '错误'));
    await subjects.addNarrativeSubject(db, { lineId: 'al', itemId: 'ap', role: '主体' });
    await subjects.addNarrativeSubject(db, { lineId: 'al', itemId: 'av' });
    await assert.rejects(subjects.addNarrativeSubject(db, { lineId: 'al', itemId: 'ap' }));
    await assert.rejects(subjects.addNarrativeSubject(db, { lineId: 'al', itemId: 'bp' }));
    await assert.rejects(subjects.addNarrativeSubject(db, { lineId: 'ae', itemId: 'ap' }));
    await assert.rejects(db.execute('INSERT INTO narrative_subjects VALUES (?,?,?)', ['al', 'bp', '']));
    assert.equal((await subjects.listNarrativeLinesBySubject(db, 'ap'))[0].line_id, 'al');
    await subjects.addNarrativeSubject(db, { lineId: 'bl', itemId: 'bp' });
    await subjects.updateNarrativeSubjectRole(db, 'al', 'ap', '关系方');

    const beat = await beats.createNarrativeBeat(db, { lineId: 'al', eventId: 'ae', stateBefore: '甲', stateAfter: '乙' });
    await assert.rejects(beats.createNarrativeBeat(db, { lineId: 'al', eventId: 'ae' }));
    await assert.rejects(beats.createNarrativeBeat(db, { lineId: 'al', eventId: 'be' }));
    await assert.rejects(db.execute('INSERT INTO narrative_beats(id,line_id,event_id,created_at,updated_at) VALUES (?,?,?,1,1)', ['dup', 'al', 'ae']));
    const other = await beats.createNarrativeBeat(db, { lineId: 'al', eventId: 'ae2' });
    await assert.rejects(beats.updateNarrativeBeat(db, other.id, { eventId: 'ae' }));
    await beats.updateNarrativeBeat(db, beat.id, { stateAfter: '丙' });
    await beats.reorderNarrativeBeats(db, 'al', [other.id, beat.id]);
    await assert.rejects(beats.reorderNarrativeBeats(db, 'al', [beat.id, beat.id]));

    await assert.rejects(links.addEventChapter(db, { eventId: 'ae', chapterId: 'bc1' }));
    for (const chapterId of ['ac1', 'ac2', 'ac3']) await links.addEventChapter(db, { eventId: 'ae', chapterId });
    await assert.rejects(links.addEventChapter(db, { eventId: 'ae', chapterId: 'ac1' }));
    assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'not_started');
    await assert.rejects(progress.confirmEventCompleted(db, 'ae', 'ac2'));
    await assert.rejects(progress.confirmEventStarted(db, 'ae', 'bc1'));
    await progress.confirmEventStarted(db, 'ae', 'ac2');
    await progress.confirmEventStarted(db, 'ae', 'ac2');
    await assert.rejects(db.execute("UPDATE event_details SET story_status = 'completed', completed_chapter_id = 'ac3', started_chapter_id = 'ac1' WHERE event_id = 'ae'"));
    await assert.rejects(progress.confirmEventStarted(db, 'ae', 'ac1'));
    await assert.rejects(progress.confirmEventCompleted(db, 'ae', 'ac1'));
    await assert.rejects(progress.confirmEventCompleted(db, 'ae', 'ac3', [{ beatId: 'missing', stateAfter: 'x' }]));
    assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'in_progress');
    await progress.confirmEventCompleted(db, 'ae', 'ac3', [{ beatId: beat.id, stateAfter: '实际结果' }]);
    await progress.confirmEventCompleted(db, 'ae', 'ac3');
    assert.equal((await beats.listNarrativeBeatRevisions(db, beat.id)).length, 1);
    await assert.rejects(chapters.applyChapterReorder(db, ['ac3', 'ac2', 'ac1'], []));
    assert.equal((await db.execute('SELECT sort FROM chapters WHERE id = ?', ['ac3'])).rows[0].sort, 3);
    await chapters.applyChapterReorder(db, ['ac1', 'ac2', 'ac3'], [{ id: 'ac1', volumeId: 'av' }]);
    await assert.rejects(chapters.setChapterVolume(db, 'ac1', 'bv'));
    assert.equal((await links.listEventsByVolume(db, 'av')).length, 1);
    await db.execute("INSERT INTO lore_items(id,book_id,category_id,title,created_at,updated_at) VALUES ('av2','a','aoutline_volume','v2',1,1)");
    await chapters.setChapterVolume(db, 'ac2', 'av');
    await chapters.setChapterVolume(db, 'ac3', 'av2');
    assert.equal((await links.listEventsByVolume(db, 'av'))[0].chapters.length, 2);
    assert.equal((await links.listEventsByVolume(db, 'av2')).length, 1);
    await chapters.setChapterVolume(db, 'ac3', 'av');
    assert.equal((await links.listEventsByVolume(db, 'av')).length, 1);
    assert.equal((await links.listEventsByVolume(db, 'av2')).length, 0);
    await progress.undoEventCompleted(db, 'ae');
    await progress.undoEventCompleted(db, 'ae');
    assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'in_progress');
    await progress.confirmEventCompleted(db, 'ae', 'ac3');
    await links.removeEventChapter(db, { eventId: 'ae', chapterId: 'ac3' });
    assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'in_progress');
    await progress.undoEventStarted(db, 'ae');
    await progress.undoEventStarted(db, 'ae');
    assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'not_started');
    await progress.confirmEventStarted(db, 'ae', 'ac2');
    await progress.confirmEventCompleted(db, 'ae', 'ac2');
    await chapters.deleteChapter(db, 'ac2');
    assert.equal((await progress.getEventDetails(db, 'ae')).story_status, 'not_started');
    await db.execute('DELETE FROM lore_items WHERE id = ?', ['ae']);
    assert.equal(await progress.getEventDetails(db, 'ae'), null);
    assert.equal((await beats.listNarrativeBeats(db, 'al')).length, 1);
    await db.execute('DELETE FROM lore_items WHERE id = ?', ['ap']);
    assert.equal((await subjects.listNarrativeSubjects(db, 'al')).length, 1);
    await db.execute('DELETE FROM lore_items WHERE id = ?', ['al']);
    assert.equal((await subjects.listNarrativeSubjects(db, 'al')).length, 0);
    assert.equal((await beats.listNarrativeBeats(db, 'al')).length, 0);
    await links.addEventChapter(db, { eventId: 'be', chapterId: 'bc1' });
    await progress.confirmEventStarted(db, 'be', 'bc1');
    await progress.confirmEventCompleted(db, 'be', 'bc1');
    await db.execute('DELETE FROM books WHERE id = ?', ['b']);
    assert.equal((await db.execute('PRAGMA foreign_key_check')).rows.length, 0);
    db.close();
  }
  process.stdout.write('SQLite narrative checks passed\n');
}
async function renameChecks() {
  const db = await schema(false);
  await fixture(db);
  await db.execute("UPDATE lore_items SET title = '林舟' WHERE id = 'ap'");
  await db.execute("UPDATE lore_items SET content_md = '林舟在场。' WHERE id = 'al'");
  await db.execute("UPDATE chapters SET content = '林舟入城。' WHERE id = 'ac1'");
  await db.execute("UPDATE chapters SET content = '林舟是同名路人。' WHERE id = 'ac2'");
  await db.execute(`INSERT INTO ai_sessions(id,book_id,title,created_at,updated_at)
    VALUES ('rename_session','a','改名',1,1)`);
  await db.execute(`INSERT INTO ai_messages(id,session_id,role,created_at)
    VALUES ('rename_message','rename_session','assistant',1)`);
  await db.execute(`INSERT INTO content_mentions
    (id,book_id,source_type,source_id,target_item_id,mention_text,occurrence_count,created_at,updated_at)
    VALUES ('mention','a','chapter','ac1','ap','林舟',1,1,1)`);
  const preview = await renameOperations.prepareRename(db, {
    messageId: 'rename_message', bookId: 'a', cardId: 'ap', newTitle: '陆昭', keepOldAlias: true,
  });
  assert.equal(preview.targets.length, 3);
  assert.deepEqual(preview.targets.filter(target => target.selected).map(target => target.id), ['ac1']);
  const applied = await renameOperations.applyRename(db, preview.id,
    preview.targets.filter(target => target.selected).map(({ type, id, field }) => ({ type, id, field })));
  assert.equal(applied.applied, true);
  assert.equal((await db.execute("SELECT title FROM lore_items WHERE id = 'ap'")).rows[0].title, '陆昭');
  assert.equal((await db.execute("SELECT content FROM chapters WHERE id = 'ac1'")).rows[0].content, '陆昭入城。');
  assert.equal((await db.execute("SELECT content FROM chapters WHERE id = 'ac2'")).rows[0].content, '林舟是同名路人。');
  assert.equal((await db.execute("SELECT mention_text FROM content_mentions WHERE id = 'mention'")).rows[0].mention_text, '陆昭');
  await renameOperations.applyRename(db, preview.id, []);
  await db.execute(`INSERT INTO ai_messages(id,session_id,role,created_at)
    VALUES ('rename_conflict','rename_session','assistant',2)`);
  const conflict = await renameOperations.prepareRename(db, {
    messageId: 'rename_conflict', bookId: 'a', cardId: 'ap', newTitle: '陆宁', keepOldAlias: false,
  });
  await db.execute("UPDATE chapters SET content = '改过的陆昭。' WHERE id = 'ac1'");
  await assert.rejects(renameOperations.applyRename(db, conflict.id,
    [{ type: 'chapter', id: 'ac1', field: 'content' }]), /资料已变化/);
  assert.equal((await db.execute("SELECT title FROM lore_items WHERE id = 'ap'")).rows[0].title, '陆昭');
  db.close();
}
main().catch(error => { console.error(error); process.exitCode = 1; });

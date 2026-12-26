'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { Readable } = require('node:stream');
const { TeleBibz, File } = require('..');
const { Composer, BotError } = require('../lib/composer');
const { pollLoop } = require('../lib/runner');
const { createTransport, ApiError } = require('../lib/net');
const { makeApi } = require('../lib/api');

const checks = [];
async function test(name, fn) {
  await fn();
  checks.push(name);
  console.log(`  ✓ audit: ${name}`);
}

async function main() {
  await test('errorBoundary benar-benar membungkus handler dan memberi BotError + ctx', async () => {
    const root = new Composer();
    let received;
    root.errorBoundary((err) => { received = err; }, async () => { throw new Error('boom'); });
    const ctx = { update: {} };
    await root.run(ctx);
    assert.ok(received instanceof BotError);
    assert.equal(received.message, 'boom');
    assert.equal(received.ctx, ctx);
  });

  await test('regex global di hears/callback tidak kehilangan match berturut-turut', async () => {
    const bot = new TeleBibz('123456:TESTTOKEN', { silent: true, transport: async () => true });
    let textHits = 0;
    bot.hears(/ping/g, () => { textHits++; });
    const msg = (text) => ({ message: { text, chat: { id: 1, type: 'private' }, from: { id: 1 } } });
    await bot.handleUpdate(msg('ping')); await bot.handleUpdate(msg('ping'));
    assert.equal(textHits, 2);
    let callbackHits = 0;
    bot.action(/go/g, () => { callbackHits++; });
    const cb = () => ({ callback_query: { id: 'q', data: 'go', from: { id: 1 }, message: { message_id: 1, chat: { id: 1 } } } });
    await bot.handleUpdate(cb()); await bot.handleUpdate(cb());
    assert.equal(callbackHits, 2);
    const { matchInlineQuery } = require('../lib/inline-query');
    const inlineMatcher = matchInlineQuery(/cat/g);
    assert.equal(inlineMatcher({ inline_query: { query: 'cat' } }), true);
    assert.equal(inlineMatcher({ inline_query: { query: 'cat' } }), true);
  });

  await test('Composer route/lazy/fork meneruskan middleware dan fork tidak memblokir', async () => {
    const c = new Composer();
    const order = [];
    c.route((ctx) => ctx.kind, { private: async (_ctx, next) => { order.push('route'); await next(); } });
    c.lazy(async () => async (_ctx, next) => { order.push('lazy'); await next(); });
    c.fork(async () => { await new Promise((r) => setTimeout(r, 5)); order.push('fork'); });
    await c.run({ kind: 'private' });
    assert.deepEqual(order, ['route', 'lazy']);
    await new Promise((r) => setTimeout(r, 15));
    assert.deepEqual(order, ['route', 'lazy', 'fork']);
  });

  await test('session adapter hasil deserialize ditulis ulang setelah update', async () => {
    const data = new Map();
    const storage = {
      read: async (key) => data.has(key) ? structuredClone(data.get(key)) : undefined,
      write: async (key, val) => data.set(key, structuredClone(val)),
      delete: async (key) => data.delete(key),
    };
    const bot = new TeleBibz('123456:TESTTOKEN', { silent: true, transport: async () => true, session: { storage } });
    let observed = [];
    bot.on(':text', (ctx) => { observed.push(ctx.session.count || 0); ctx.session.count = (ctx.session.count || 0) + 1; });
    const update = (text) => ({ message: { text, from: { id: 7 }, chat: { id: 7, type: 'private' } } });
    await bot.handleUpdate(update('first')); await bot.handleUpdate(update('second'));
    assert.deepEqual(observed, [0, 1]);
    assert.equal(data.get('7:7').count, 2);
  });

  await test('session.getKey dihitung sekali dan menjaga urutan lintas update', async () => {
    let keyCalls = 0;
    const storage = new Map();
    const bot = new TeleBibz('123456:TESTTOKEN', {
      silent: true,
      transport: async () => true,
      session: { storage, getKey: (ctx) => { keyCalls++; return String(ctx.from.id); } },
    });
    const observed = [];
    bot.on(':text', async (ctx) => {
      observed.push(ctx.session.count || 0);
      await new Promise((resolve) => setTimeout(resolve, 2));
      ctx.session.count = (ctx.session.count || 0) + 1;
    });
    const makeUpdate = (update_id, chatId) => ({
      update_id,
      message: { message_id: update_id, date: 1, text: 'increment', from: { id: 7 }, chat: { id: chatId, type: 'group' } },
    });
    await Promise.all([bot.handleUpdate(makeUpdate(1, 70)), bot.handleUpdate(makeUpdate(2, 71))]);
    assert.equal(keyCalls, 2, 'getKey hanya perlu dipanggil sekali untuk setiap update');
    assert.deepEqual(observed, [0, 1]);
    assert.equal(storage.get('7').count, 2);
  });

  await test('guest_message diteruskan ke Context dan answerGuestQuery membentuk payload resmi', async () => {
    const calls = [];
    const bot = new TeleBibz('123456:TESTTOKEN', { silent: true, transport: async (m, p) => { calls.push({ m, p }); return true; } });
    let seen;
    bot.on('guest_message:text', async (ctx) => {
      seen = { text: ctx.msg.text, chat: ctx.chat.id, query: ctx.guestQueryId };
      await ctx.answerGuestQuery({ type: 'article', id: '1', title: 'Balasan', input_message_content: { message_text: 'Hai' } });
    });
    await bot.handleUpdate({ guest_message: { guest_query_id: 'guest-1', text: 'halo', chat: { id: 22, type: 'private' }, from: { id: 9 } } });
    assert.deepEqual(seen, { text: 'halo', chat: 22, query: 'guest-1' });
    assert.deepEqual(calls[0], { m: 'answerGuestQuery', p: { guest_query_id: 'guest-1', result: { type: 'article', id: '1', title: 'Balasan', input_message_content: { message_text: 'Hai' } } } });
  });

  await test('business voice reply dan callback reaction membawa konteks yang benar', async () => {
    const calls = [];
    const bot = new TeleBibz('123456:TESTTOKEN', { silent: true, transport: async (m, p) => { calls.push({ m, p }); return true; } });
    bot.on('business_message', (ctx) => ctx.replyWithVoice('voice-id'));
    await bot.handleUpdate({ business_message: { business_connection_id: 'biz-1', message_id: 8, from: { id: 3 }, chat: { id: 55, type: 'private' } } });
    bot.action('react', (ctx) => ctx.react('🔥'));
    await bot.handleUpdate({ callback_query: { id: 'cb', data: 'react', from: { id: 3 }, message: { message_id: 12, chat: { id: 56, type: 'private' } } } });
    const voice = calls.find((c) => c.m === 'sendVoice');
    const reaction = calls.find((c) => c.m === 'setMessageReaction');
    assert.equal(voice.p.business_connection_id, 'biz-1');
    assert.equal(reaction.p.chat_id, 56);
    assert.equal(reaction.p.message_id, 12);
  });

  await test('Bot API 10.5 seluruh tipe Update diminta saat polling default', async () => {
    let bot;
    let captured;
    const transport = async (method, payload) => {
      if (method === 'getMe') return { id: 1, is_bot: true, username: 'auditbot' };
      if (method === 'getUpdates') { captured = payload.allowed_updates; bot.stop(); return []; }
      return true;
    };
    bot = new TeleBibz('123456:TESTTOKEN', { silent: true, transport });
    await bot.launch({ noSignalHandlers: true });
    await bot.runPromise;
    for (const field of [
      'channel_post', 'edited_channel_post', 'deleted_business_messages', 'guest_message',
      'chat_boost', 'removed_chat_boost', 'stopped_message_generation', 'purchased_paid_media',
      // tipe yang dulu hilang dari whitelist → bot tidak pernah menerimanya
      'managed_bot', 'subscription', 'widget_query', 'shared_widget_query',
    ]) assert.ok(captured.includes(field), `allowed_updates hilang: ${field}`);
    assert.equal(new Set(captured).size, captured.length, 'allowed_updates berisi duplikat');
  });

  await test('poller retry ECONNRESET dan 429 sesuai retry_after tanpa fatal stop', async () => {
    let calls = 0, stopped = false, fatals = 0;
    const api = { callApi: async () => {
      calls++;
      if (calls === 1) { const e = new Error('socket reset'); e.code = 'ECONNRESET'; e.network = true; throw e; }
      if (calls === 2) { const e = new Error('Too Many Requests'); e.error_code = 429; e.parameters = { retry_after: 0 }; throw e; }
      stopped = true; return [];
    } };
    await pollLoop({ api, handleUpdate: async () => {}, allowedUpdates: [], dropPending: false, shouldStop: () => stopped, onFatal: () => fatals++ });
    assert.equal(calls, 3);
    assert.equal(fatals, 0);
  });

  await test('poller dispatch batch secara konkuren dan menunggu handler saat stop', async () => {
    const updates = Array.from({ length: 12 }, (_, i) => ({ update_id: i + 1 }));
    let polls = 0, stopped = false, active = 0, peak = 0, entered = 0, release;
    const gate = new Promise((resolve) => { release = resolve; });
    const fallback = setTimeout(release, 1000);
    const api = { callApi: async () => {
      polls++;
      if (polls === 1) return updates;
      stopped = true;
      return [];
    } };
    await pollLoop({
      api,
      handleUpdate: async () => {
        active++;
        entered++;
        peak = Math.max(peak, active);
        if (entered === updates.length) release();
        await gate;
        active--;
      },
      allowedUpdates: [], dropPending: false, shouldStop: () => stopped, maxInFlightUpdates: updates.length,
    });
    clearTimeout(fallback);
    assert.equal(entered, updates.length);
    assert.equal(peak, updates.length, 'poller tidak boleh menunggu satu update sebelum dispatch berikutnya');
    assert.equal(active, 0, 'pollLoop menyelesaikan graceful drain sebelum return');
  });

  await test('throttler tetap menjalankan antrean setelah satu request gagal', async () => {
    const { throttler } = require('../lib/ratelimit');
    const calls = [];
    const run = throttler({ perSecond: 10000 });
    const prev = async (_method, payload) => { calls.push(payload.id); if (payload.id === 1) throw new Error('one-off'); return payload.id; };
    const settled = await Promise.allSettled([run(prev, 'a', { id: 1 }), run(prev, 'b', { id: 2 })]);
    assert.equal(settled[0].status, 'rejected');
    assert.equal(settled[1].status, 'fulfilled');
    assert.deepEqual(calls, [1, 2]);
  });

  await test('transport lokal memvalidasi JSON, multipart attach://, dan ApiError', async () => {
    const received = [];
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString();
        received.push({ url: req.url, type: req.headers['content-type'], body });
        if (req.url.endsWith('/bad')) {
          res.writeHead(400, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error_code: 400, description: 'bad payload', parameters: { retry_after: 2 } }));
        } else {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true, result: { accepted: true } }));
        }
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const root = `http://127.0.0.1:${server.address().port}`;
    try {
      const transport = createTransport('123456:TESTTOKEN', { apiRoot: root });
      assert.deepEqual(await transport('sendMessage', { chat_id: 1, text: 'hi' }), { accepted: true });
      assert.match(received[0].type, /application\/json/);
      assert.deepEqual(JSON.parse(received[0].body), { chat_id: 1, text: 'hi' });
      await transport('sendMediaGroup', { chat_id: 1, media: [{ type: 'photo', media: new File(Buffer.from('pic'), 'pic.jpg') }] });
      assert.match(received[1].type, /multipart\/form-data; boundary=/);
      assert.match(received[1].body, /attach:\/\/file0/);
      const { rich, InputMediaBuilder } = require('..');
      await transport('sendRichMessage', {
        chat_id: 1,
        rich_message: rich.blocks([rich.photo(InputMediaBuilder.photo(new File(Buffer.from('rich-image'), 'rich.jpg')))]),
      });
      assert.match(received[2].body, /attach:\/\/file0/);
      assert.match(received[2].body, /rich_message/);
      const bot = new TeleBibz('123456:TESTTOKEN', { silent: true, apiRoot: root });
      assert.deepEqual(await bot.init(), { accepted: true });
      assert.ok(received.some((r) => r.url === '/bot123456:TESTTOKEN/getMe'));
      await assert.rejects(transport('bad', {}), (e) => e instanceof ApiError && e.error_code === 400 && e.method === 'bad' && e.parameters.retry_after === 2);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await test('webhook memverifikasi secret token Telegram dan membatasi ukuran request', async () => {
    const bot = new TeleBibz('123456:TESTTOKEN', { silent: true, transport: async () => true });
    let hits = 0;
    bot.on(':text', () => { hits++; });
    assert.throws(() => bot.webhook({ secretToken: '' }), /secretToken/);
    const handler = bot.webhook({ secretToken: 'secret-123', maxBodyBytes: 200 });
    const invoke = async (body, headers = {}, method = 'POST') => {
      const req = Readable.from([body]); req.headers = headers; req.method = method;
      let status = 0;
      const res = { set statusCode(v) { status = v; }, setHeader() {}, end() {} };
      await handler(req, res); return status;
    };
    const update = JSON.stringify({ message: { text: 'secure', from: { id: 1 }, chat: { id: 1, type: 'private' } } });
    assert.equal(await invoke(update), 401);
    assert.equal(await invoke(update, { 'x-telegram-bot-api-secret-token': 'secret-123' }), 200);
    assert.equal(await invoke('x'.repeat(201), { 'x-telegram-bot-api-secret-token': 'secret-123' }), 413);
    assert.equal(hits, 1);
  });

  await test('File input Buffer, Uint8Array, path, dan async stream', async () => {
    const tmp = path.join(os.tmpdir(), `telebibz-${process.pid}.bin`);
    await fs.writeFile(tmp, 'path-data');
    try {
      assert.equal((await new File(Buffer.from('buf')).data()).toString(), 'buf');
      assert.equal((await new File(new Uint8Array([65, 66])).data()).toString(), 'AB');
      assert.equal((await new File(tmp).data()).toString(), 'path-data');
      assert.equal((await new File(Readable.from(['stream-'])).data()).toString(), 'stream-');
    } finally { await fs.rm(tmp, { force: true }); }
  });

  await test('downloadFile menghormati apiRoot khusus dan menulis stream dengan benar', async () => {
    const dest = path.join(os.tmpdir(), `telebibz-download-${process.pid}.txt`);
    let requestedUrl;
    const api = makeApi('123456:TESTTOKEN', async (method) => method === 'getFile' ? { file_path: 'files/a.txt' } : true, { apiRoot: 'https://api.example.test' });
    try {
      await api.downloadFile('file-id', dest, { adapter: async (config) => {
        requestedUrl = config.url;
        return { data: Readable.from(['downloaded']), status: 200, statusText: 'OK', headers: {}, config };
      } });
      assert.equal(requestedUrl, 'https://api.example.test/file/bot123456:TESTTOKEN/files/a.txt');
      assert.equal(await fs.readFile(dest, 'utf8'), 'downloaded');
    } finally { await fs.rm(dest, { force: true }); }
  });

  await test('Proxy API current Bot API accepts modern methods via payload object', async () => {
    const calls = [];
    const api = makeApi('123456:TESTTOKEN', async (m, p) => { calls.push({ m, p }); return true; });
    await api.sendRichMessage({ chat_id: 1, rich_message: { blocks: [] }, ephemeral_message_parameters: {} });
    await api.sendLivePhoto({ chat_id: 1, live_photo: 'live-id', photo: 'photo-id' });
    await api.sendMessageDraft({ chat_id: 1, draft_id: 1, text: 'partial', can_stop: true });
    assert.equal(api.then, undefined, 'Proxy jangan berubah menjadi thenable');
    assert.equal(await api, api, 'await api tidak boleh mengirim request semu');
    assert.deepEqual(calls.map((c) => c.m), ['sendRichMessage', 'sendLivePhoto', 'sendMessageDraft']);
    assert.equal(calls[0].p.ephemeral_message_parameters !== undefined, true);
    assert.equal(calls[2].p.can_stop, true);
  });

  await test('Rich Message builder mencakup format, nested blocks, style dan validasi eksklusif', () => {
    const { rich, RichMessageBuilder, inputRichMessage, InputMediaBuilder, InputPaidMediaBuilder } = require('..');
    const message = rich.blocks([
      rich.heading('Ringkasan', 2),
      rich.paragraph(['Halo ', rich.bold('dunia'), ' ', rich.customEmoji('emoji-1', '✨')]),
      rich.list(['item satu', { blocks: [rich.code('x=1')], has_checkbox: true }]),
      rich.table([[{ text: 'A', align: 'left', valign: 'middle' }]], { compact: true, striped: true }),
      rich.details('Info', [rich.paragraph('Isi')], true),
      rich.buttons([rich.button('OK', { callback_data: 'ok' }, 'success')], 'center'),
    ]);
    assert.equal(message.blocks[0].type, 'heading');
    assert.deepEqual(message.blocks[1].text[1], { type: 'bold', text: 'dunia' });
    assert.equal(message.blocks[2].items[0].blocks[0].text, 'item satu');
    assert.equal(message.blocks[3].is_compact, true);
    assert.equal(message.blocks[4].is_open, true);
    assert.equal(message.blocks[5].buttons[0].callback_data, 'ok');
    assert.deepEqual(rich.buttonText('Inline', { callback_data: 'inline' }), { type: 'button', button: { text: 'Inline', callback_data: 'inline' } });
    assert.deepEqual(new RichMessageBuilder().add(rich.paragraph('ok')).rtl().build(), { blocks: [{ type: 'paragraph', text: 'ok' }], is_rtl: true });
    assert.deepEqual(new RichMessageBuilder().markdown('draft').buildDraft(), { markdown: 'draft' });
    assert.deepEqual(rich.draftBlocks([rich.paragraph('partial'), rich.thinking('working')]), { blocks: [{ type: 'paragraph', text: 'partial' }, { type: 'thinking', text: 'working' }] });
    assert.throws(() => rich.draftBlocks([rich.photo(InputMediaBuilder.photo(new File(Buffer.from('not allowed'), 'upload.jpg')))]), /tidak mendukung upload/);
    assert.throws(() => inputRichMessage({ html: 'x', markdown: 'y' }), /tepat satu/);
    assert.throws(() => rich.heading('bad', 7), /1–6/);
    assert.throws(() => rich.button('Link', { url: 'https://example.com' }, 'link'), /callback button/);
    assert.throws(() => rich.buttons([rich.button('OK', { callback_data: 'ok' })], 'justify'), /align/);
    assert.deepEqual(InputMediaBuilder.livePhoto('video', 'photo'), { type: 'live_photo', media: 'video', photo: 'photo' });
    assert.deepEqual(InputPaidMediaBuilder.livePhoto('video', 'photo'), { type: 'live_photo', media: 'video', photo: 'photo' });
  });

  await test('Seluruh family RichText dan InputRichBlock builder memancarkan discriminant schema', () => {
    const { rich } = require('..');
    const entities = [
      rich.bold('x'), rich.italic('x'), rich.underline('x'), rich.strikethrough('x'), rich.spoiler('x'),
      rich.subscript('x'), rich.superscript('x'), rich.marked('x'), rich.code('x'), rich.dateTime('now', 1),
      rich.textMention('x', { id: 1, is_bot: false, first_name: 'A' }), rich.customEmoji('emoji-id', '✨'),
      rich.mathText('x'), rich.url('x', 'https://example.com'), rich.email('a@b.com', 'a@b.com'),
      rich.phone('123', '+123'), rich.bankCard('1234', '1234'), rich.mention('@bot', 'bot'),
      rich.hashtag('#test', 'test'), rich.cashtag('$TEST', 'TEST'), rich.botCommand('/start', 'start'),
      rich.anchorText('anchor'), rich.anchorLink('link', 'anchor'), rich.reference('ref', 'anchor'),
      rich.referenceLink('ref', 'anchor'), rich.buttonText('btn', { callback_data: 'cb' }),
    ];
    assert.deepEqual(entities.map((entity) => entity.type), [
      'bold', 'italic', 'underline', 'strikethrough', 'spoiler', 'subscript', 'superscript', 'marked', 'code', 'date_time',
      'text_mention', 'custom_emoji', 'mathematical_expression', 'url', 'email_address', 'phone_number', 'bank_card_number',
      'mention', 'hashtag', 'cashtag', 'bot_command', 'anchor', 'anchor_link', 'reference', 'reference_link', 'button',
    ]);
    const media = (type) => ({ type, media: `${type}-file-id` });
    const blocks = [
      rich.paragraph('x'), rich.heading('x'), rich.pre('x'), rich.footer('x'), rich.divider(), rich.mathBlock('x'),
      rich.anchor('a'), rich.list(['x']), rich.quote([rich.paragraph('x')]), rich.expandableQuote('x'), rich.pullQuote('x'),
      rich.collage([rich.photo(media('photo'))]), rich.slideshow([rich.video(media('video'))]),
      rich.table([[{ text: 'x', align: 'left', valign: 'middle' }]]), rich.details('s', [rich.paragraph('x')]),
      rich.map({ latitude: 0, longitude: 0 }, 1, 100, 100), rich.animation(media('animation')), rich.audio(media('audio')),
      rich.document(media('document')), rich.photo(media('photo')), rich.video(media('video')),
      rich.voiceNote(media('voice_note')), rich.buttons([rich.button('x', { url: 'https://example.com' })]), rich.thinking('x'),
    ];
    assert.deepEqual(blocks.map((item) => item.type), [
      'paragraph', 'heading', 'pre', 'footer', 'divider', 'mathematical_expression', 'anchor', 'list', 'blockquote',
      'expandable_blockquote', 'pullquote', 'collage', 'slideshow', 'table', 'details', 'map', 'animation', 'audio',
      'document', 'photo', 'video', 'voice_note', 'buttons', 'thinking',
    ]);
  });

  await test('Context memetakan rich send/edit, live photo, ephemeral dan draft ke payload Bot API', async () => {
    const { rich } = require('..');
    const calls = [];
    const bot = new TeleBibz('123456:TESTTOKEN', { silent: true, transport: async (m, p) => { calls.push({ m, p }); return { message_id: 19 }; } });
    bot.cmd('features', async (ctx) => {
      const body = rich.markdown('**Rich**');
      await ctx.replyWithRichMessage(body, { message_thread_id: 7 });
      await ctx.replyWithLivePhoto('video-id', 'photo-id', { caption: 'Moment' });
      await ctx.replyEphemeral('Only you', ctx.from.id, { ephemeral_message_parameters: { callback_query_id: 'q' } });
      await ctx.sendMessageDraft(3, 'Draft', { can_stop: true });
      await ctx.sendRichMessageDraft(4, rich.blocks([rich.thinking('Thinking')]), { can_stop: true });
      await ctx.editRichMessage(body);
    });
    await bot.handleUpdate({ message: { message_id: 8, text: '/features', from: { id: 77 }, chat: { id: 77, type: 'private' } } });
    const payload = (method) => calls.find((c) => c.m === method).p;
    assert.deepEqual(payload('sendRichMessage').rich_message, rich.markdown('**Rich**'));
    assert.equal(payload('sendRichMessage').message_thread_id, 7);
    assert.equal(payload('sendLivePhoto').live_photo, 'video-id');
    assert.deepEqual(payload('sendMessage').ephemeral_message_parameters, { callback_query_id: 'q', receiver_user_id: 77 });
    assert.equal(payload('sendMessageDraft').can_stop, true);
    assert.equal(payload('sendRichMessageDraft').draft_id, 4);
    assert.equal(payload('editMessageText').rich_message.markdown, '**Rich**');
  });


  await test('throttler memberi jarak antar-start, bukan menserialisasi request', async () => {
    const { throttler, autoRetry } = require('../lib/ratelimit');
    const t = throttler({ perSecond: 1000 });
    const slow = async () => { await new Promise((r) => setTimeout(r, 80)); return true; };
    const started = Date.now();
    await Promise.all([t(slow, 'sendMessage', {}), t(slow, 'sendMessage', {}), t(slow, 'sendMessage', {})]);
    assert.ok(Date.now() - started < 170, 'tiga request 80ms tidak boleh antre serial 240ms');
    // autoRetry hanya untuk 429, dan retry_after raksasa tidak ditunggu.
    let tries = 0;
    const bad = async () => { tries++; const e = new Error('bad'); e.error_code = 400; e.parameters = { retry_after: 0 }; throw e; };
    await assert.rejects(() => autoRetry({ maxRetry: 3, baseDelayMs: 1 })(bad, 'sendMessage', {}));
    assert.equal(tries, 1);
    let tries429 = 0;
    const limited = async () => { tries429++; const e = new Error('slow'); e.error_code = 429; e.parameters = { retry_after: 3600 }; throw e; };
    await assert.rejects(() => autoRetry({ maxRetry: 3 })(limited, 'sendMessage', {}));
    assert.equal(tries429, 1, 'retry_after di atas batas tidak boleh membuat handler menggantung');
  });

  await test('session onlyWhenChanged menyimpan mutasi nested (progres wizard)', async () => {
    const { session } = require('../lib/session');
    const store = new Map();
    let writes = 0;
    const storage = {
      read: (k) => { const v = store.get(k); return v === undefined ? undefined : JSON.parse(v); },
      write: (k, v) => { writes++; store.set(k, JSON.stringify(v)); },
      delete: (k) => store.delete(k),
    };
    const mw = session({ initial: () => ({ wizard: { step: 0 } }), storage, onlyWhenChanged: true });
    const mkCtx = () => ({ from: { id: 1 }, chat: { id: 2 } });
    await mw(mkCtx(), async () => {});
    const ctx = mkCtx();
    await mw(ctx, async () => { ctx.session.wizard.step = 3; });
    assert.equal(JSON.parse(store.get('1:2')).wizard.step, 3);
    assert.equal(writes, 1);
  });

  await test('filter typo ditolak saat registrasi, bukan melebar diam-diam', async () => {
    const c = new Composer();
    assert.throws(() => c.on('message:photoo', () => {}), /filter/i);
    assert.throws(() => c.on('mesage:text', () => {}), /filter/i);
    assert.throws(() => c.on('chat_type:privat', () => {}), /filter/i);
    assert.doesNotThrow(() => c.on(['message:photo', ':text', 'chat_type:private', 'callback_query:data'], () => {}));
  });

  await test('onion middleware multi-handler berurutan dan next tanpa await tetap ditunggu', async () => {
    const c = new Composer();
    const order = [];
    c.on('message',
      async (_ctx, next) => { order.push('a-before'); await next(); order.push('a-after'); },
      async () => { order.push('b'); });
    await c.run({ update: { message: { text: 'x', chat: { id: 1 } } } });
    assert.deepEqual(order, ['a-before', 'b', 'a-after']);
    const c2 = new Composer();
    let downstreamDone = false;
    c2.use((_ctx, next) => { next(); });
    c2.use(async () => { await new Promise((r) => setTimeout(r, 20)); downstreamDone = true; });
    await c2.run({ update: {} });
    assert.equal(downstreamDone, true);
  });

  await test('broadcast: satu penerima gagal tidak menghentikan sisanya, chat_id tidak bisa dibajak payload', async () => {
    const { broadcast } = require('../lib/broadcast');
    const sent = [];
    const api = { callApi: async (_m, p) => { sent.push(p); return true; } };
    const hasil = await broadcast(api, [1, 2, 3], (id) => {
      if (id === 2) throw new Error('gagal buat pesan');
      return { text: 'halo', chat_id: 999 };
    }, { delay: 0 });
    assert.equal(hasil.terkirim, 2);
    assert.equal(hasil.gagal, 1);
    assert.deepEqual(sent.map((p) => p.chat_id), [1, 3]);
  });

  await test('Context reaction/paid-media punya chat+from, forward dari callback memakai message_id callback', async () => {
    const { Context } = require('../lib/context');
    const calls = [];
    const api = { forwardMessage: async (...a) => { calls.push(a); return true; } };
    const reaction = new Context({
      update_id: 1,
      message_reaction: { chat: { id: 7, type: 'supergroup' }, user: { id: 8 }, message_id: 3, date: 1, old_reaction: [], new_reaction: [] },
    }, api);
    assert.equal(reaction.chatId, 7);
    assert.equal(reaction.from.id, 8);
    const paid = new Context({
      update_id: 2,
      purchased_paid_media: { from: { id: 9 }, paid_media_payload: 'x' },
    }, api);
    assert.equal(paid.from.id, 9);
    const cb = new Context({
      update_id: 3,
      callback_query: { id: 'q', data: 'x', from: { id: 8 }, message: { message_id: 44, chat: { id: 7 } } },
    }, api);
    await cb.forwardMessage(555);
    assert.deepEqual(calls[0], [555, 7, 44, {}]);
  });

  await test('Menu id duplikat ditolak, submenu hilang memberi alert', async () => {
    const { MenuContainer } = require('../lib/menus');
    const mc = new MenuContainer();
    mc.create('m');
    assert.throws(() => mc.create('m'), /duplikat|sudah/i);
    const { bot, calls } = (() => {
      const list = [];
      const b = new TeleBibz('123456:TESTTOKEN', { silent: true, transport: async (method, payload) => {
        list.push({ method, payload });
        if (method === 'getMe') return { id: 1, is_bot: true, first_name: 'T', username: 'tbot' };
        return true;
      } });
      return { bot: b, calls: list };
    })();
    await bot.init();
    const mc2 = new MenuContainer();
    mc2.create('utama').submenu('Lanjut', 'tidak-ada');
    bot.use(mc2);
    await bot.handleUpdate({ update_id: 1, callback_query: { id: 'q1', data: 'utama|0', from: { id: 5 }, message: { message_id: 1, chat: { id: 5 } } } });
    const ans = calls.find((c) => c.method === 'answerCallbackQuery');
    assert.ok(ans && ans.payload.show_alert === true && /tidak/i.test(ans.payload.text));
  });

  await test('token tidak bocor lewat inspect/spread, typo metode API gagal dengan saran', async () => {
    const util = require('node:util');
    const api = makeApi('123456:RAHASIA-TOKEN', async () => true);
    assert.ok(!util.inspect(api).includes('RAHASIA'));
    assert.ok(!JSON.stringify({ ...api }).includes('RAHASIA'));
    assert.throws(() => api.sendMesage({ chat_id: 1, text: 'x' }), /sendMessage/);
    assert.equal(typeof api.sendMessage, 'function');
  });

  await test('keyboard/rich/link memvalidasi input yang pasti ditolak Telegram', async () => {
    const { InlineKeyboard, btn, rich, botInviteLink } = require('..');
    assert.doesNotThrow(() => new InlineKeyboard().row().text('A', 'a'));
    assert.throws(() => btn('A', ''), /callback_data/);
    assert.throws(() => btn('A', 'x'.repeat(65)), /callback_data/);
    assert.throws(() => rich.html(), /html/i);
    assert.throws(() => rich.markdown(null), /markdown/i);
    assert.throws(() => botInviteLink('nama/bot'), /username/i);
    assert.equal(botInviteLink('@tesbot'), 'https://t.me/botinvite/tesbot');
  });

  await test('File dari stream bisa dibaca ulang (retry tidak mengunggah file kosong)', async () => {
    const f = new File(Readable.from(['halo']), 'a.txt');
    assert.equal((await f.data()).toString(), 'halo');
    assert.equal((await f.data()).toString(), 'halo');
  });

  await test('transport: null dipertahankan, toJSON dihormati, Buffer jadi lampiran, sirkular gagal jelas', async () => {
    const received = [];
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        received.push({ type: req.headers['content-type'], body: Buffer.concat(chunks).toString() });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, result: true }));
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const transport = createTransport('123456:TESTTOKEN', { apiRoot: `http://127.0.0.1:${server.address().port}` });
      await transport('editMessageCaption', { chat_id: 1, message_id: 2, caption: null, reply_markup: { toJSON: () => ({ inline_keyboard: [] }) } });
      assert.deepEqual(JSON.parse(received[0].body), { chat_id: 1, message_id: 2, caption: null, reply_markup: { inline_keyboard: [] } });
      await transport('sendPhoto', { chat_id: 1, photo: Buffer.from('gambar') });
      assert.match(received[1].type, /multipart\/form-data/);
      assert.match(received[1].body, /gambar/);
      const circular = { chat_id: 1 }; circular.self = circular;
      await assert.rejects(() => transport('sendMessage', circular), /sirkular|circular/i);
    } finally { server.close(); }
  });

  await test('download gagal tidak meninggalkan file parsial', async () => {
    const { createDownloader } = require('../lib/net');
    const server = http.createServer((_req, res) => { res.writeHead(200); res.end(Buffer.alloc(4096)); });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const dest = path.join(os.tmpdir(), `telebibz-dl-${process.pid}.bin`);
    try {
      const dl = createDownloader('123456:TESTTOKEN', { apiRoot: `http://127.0.0.1:${server.address().port}` });
      await assert.rejects(() => dl('docs/a.bin', dest, { maxBytes: 100 }));
      await assert.rejects(() => fs.stat(dest), /ENOENT/);
    } finally { server.close(); await fs.rm(dest, { force: true }); }
  });

  await test('pollLoop berhenti cepat saat stop di tengah sleep retry_after', async () => {
    let stop = false;
    const api = { callApi: async () => { const e = new Error('slow'); e.error_code = 429; e.parameters = { retry_after: 30 }; throw e; } };
    const started = Date.now();
    const loop = pollLoop({ api, handleUpdate: async () => {}, allowedUpdates: ['message'], shouldStop: () => stop });
    setTimeout(() => { stop = true; }, 60);
    await loop;
    assert.ok(Date.now() - started < 2000);
  });

  await test('label Menu dinamis mengikuti keadaan saat render', async () => {
    const { Menu } = require('../lib/menus');
    let aktif = true;
    const menu = new Menu('dinamis').text(() => `Notifikasi: ${aktif ? 'Aktif' : 'Nonaktif'}`, () => {});
    assert.equal((await menu.render({})).inline_keyboard[0][0].text, 'Notifikasi: Aktif');
    aktif = false;
    assert.equal((await menu.render({})).inline_keyboard[0][0].text, 'Notifikasi: Nonaktif');
  });

  await test('security: webhook secret wajib, antrean update dibatasi, token tidak bocor', async () => {
    const util = require('util');
    const bot = new TeleBibz('123456:TESTTOKEN', {
      silent: true,
      maxConcurrentUpdates: 1,
      maxPendingUpdates: 1,
      transport: async () => true,
      proxy: 'https://user:password@example.test',
    });
    assert.throws(() => bot.webhook(), /secretToken wajib/);
    assert.equal(Object.keys(bot).includes('token'), false);
    assert.equal(Object.keys(bot).includes('opts'), false);
    assert.doesNotMatch(util.inspect(bot), /TESTTOKEN|password/);
    assert.doesNotMatch(JSON.stringify({ ...bot }), /TESTTOKEN|password/);

    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    bot.on(':text', async () => { await gate; });
    const handler = bot.webhook({ secretToken: 'secret-123' });
    const invoke = async (id) => {
      const body = JSON.stringify({ update_id: id, message: { text: 'x', from: { id }, chat: { id, type: 'private' } } });
      const req = Readable.from([body]);
      req.headers = { 'x-telegram-bot-api-secret-token': 'secret-123' };
      req.method = 'POST';
      let status = 0;
      const res = { set statusCode(v) { status = v; }, setHeader() {}, end() {} };
      await handler(req, res);
      return status;
    };
    assert.equal(await invoke(1), 200); // aktif
    assert.equal(await invoke(2), 200); // menunggu (1)
    assert.equal(await invoke(3), 503); // antrean penuh, Telegram boleh retry
    release();
    await bot.drainWebhook();
  });

  await test('security: session bawaan LRU/TTL dan session kosong tidak disimpan', async () => {
    const { session } = require('../lib/session');
    const storage = new Map();
    const mw = session({ storage, maxEntries: 2, ttlMs: 1000 });
    const ctx = (id) => ({ from: { id }, chat: { id } });
    await mw(ctx(1), async () => {});
    assert.equal(storage.size, 0, 'session baru yang tidak disentuh tidak disimpan');

    const bounded = session({ maxEntries: 2, ttlMs: 1000 });
    for (const id of [1, 2, 3]) {
      const c = ctx(id);
      await bounded(c, async () => { c.session.value = id; });
    }
    // Entry tertua ter-evict: user 1 mulai dari session kosong lagi.
    const again = ctx(1);
    await bounded(again, async () => { assert.equal(again.session.value, undefined); });
  });

  await test('security: method/download path traversal dan payload rekursif ditolak', async () => {
    const { createDownloader } = require('../lib/net');
    const api = makeApi('123456:TESTTOKEN', async () => true);
    await assert.rejects(() => api.callApi('https://example.test/steal', {}), /nama metode/);
    await assert.rejects(() => api.callApi('../deleteWebhook', {}), /nama metode/);
    const dl = createDownloader('123456:TESTTOKEN', { apiRoot: 'https://api.example.test' });
    await assert.rejects(() => dl('../../bot123456:TESTTOKEN/deleteWebhook', 'x'), /file_path/);
    await assert.rejects(() => dl('docs/%2e%2e/secret', 'x'), /file_path/);
    const transport = createTransport('123456:TESTTOKEN', { apiRoot: 'https://api.example.test' });
    const recursive = { toJSON() { return this; } };
    await assert.rejects(() => transport('sendMessage', { chat_id: 1, recursive }), /sirkular/);
  });

  await test('security: throttler queue, Composer.hears string, menu id, File retry', async () => {
    const { throttler } = require('../lib/ratelimit');
    const run = throttler({ perSecond: 1, maxQueue: 1 });
    const first = run(async () => true, 'sendMessage', {});
    await assert.rejects(() => run(async () => true, 'sendMessage', {}), /antrean penuh/);
    await first;

    const { Composer } = require('../lib/composer');
    let hits = 0;
    const composer = new Composer().hears('ping', () => { hits++; });
    await composer.run({ update: { message: { text: 'PING' } } });
    assert.equal(hits, 1);

    const { Menu } = require('../lib/menus');
    assert.throws(() => new Menu('x'.repeat(61)), /callback_data/);

    const tmp = path.join(os.tmpdir(), `telebibz-retry-${process.pid}.txt`);
    await fs.rm(tmp, { force: true });
    const file = new File(tmp);
    await assert.rejects(() => file.data());
    await fs.writeFile(tmp, 'ready');
    try {
      assert.equal((await file.data()).toString(), 'ready');
    } finally {
      await fs.rm(tmp, { force: true });
    }
  });

  await test('security: stop saat launch masih init tidak memulai polling', async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    let getUpdates = 0;
    const bot = new TeleBibz('123456:TESTTOKEN', {
      silent: true,
      transport: async (method) => {
        if (method === 'getMe') { await gate; return { id: 1, is_bot: true, first_name: 'Bot', username: 'bot' }; }
        if (method === 'getUpdates') getUpdates++;
        return [];
      },
    });
    const launched = bot.launch({ noSignalHandlers: true });
    bot.stop();
    release();
    await launched;
    assert.equal(getUpdates, 0);
  });

  await test('Seluruh 194 nama metode Bot API 10.5 lewat jalur callApi generic', async () => {
    const { TELEGRAM_API_METHODS } = require('..');
    const calls = [];
    const api = makeApi('123456:TESTTOKEN', async (method, payload) => { calls.push([method, payload]); return true; });
    assert.equal(TELEGRAM_API_METHODS.length, 194);
    assert.equal(new Set(TELEGRAM_API_METHODS).size, TELEGRAM_API_METHODS.length, 'registry tidak boleh berisi duplikat');
    const methodTypes = await fs.readFile(path.join(__dirname, '../types/telegram-bot-api/methods.d.ts'), 'utf8');
    const declaredMethods = [...methodTypes.matchAll(/^ {4}([A-Za-z0-9_]+)\(/gm)].map((match) => match[1]);
    assert.deepEqual([...TELEGRAM_API_METHODS].sort(), declaredMethods.sort(), 'registry runtime harus sinkron dengan schema method TypeScript vendored');
    await Promise.all(TELEGRAM_API_METHODS.map((method) => api.callApi(method, {})));
    assert.deepEqual(calls.map(([method]) => method).sort(), [...TELEGRAM_API_METHODS].sort());
    for (const method of ['sendWidget', 'sendSharedWidget', 'answerWidgetQuery', 'editMessageWidgetData',
      'editSharedWidgetData', 'getUniqueGift', 'deleteBusinessAccountGift', 'getChatShareThemeBackdrops', 'setMySettings']) {
      assert.ok(TELEGRAM_API_METHODS.includes(method), `${method} (Bot API 10.4/10.5) belum terdaftar`);
    }
    for (const method of ['sendRichMessage', 'sendRichMessageDraft', 'editEphemeralMessageText', 'answerGuestQuery', 'setManagedBotAccessSettings']) {
      assert.ok(TELEGRAM_API_METHODS.includes(method), `${method} belum terdaftar`);
    }
  });

  console.log(`\n${checks.length}/${checks.length} audit checks passed`);
}

main().catch((err) => { console.error(err.stack || err); process.exitCode = 1; });

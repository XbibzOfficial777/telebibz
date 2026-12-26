// lib/bot-settings.js — Bot API 10.5: pengaturan bot lewat setMySettings.
//
// Sebelum 10.5 pengaturan ini hanya bisa diubah manual lewat @BotFather.
// setMySettings membuat konfigurasi bot bisa hidup di kode (deploy = konsisten),
// tapi typo nama field akan diam-diam diabaikan server. Karena itu payload
// divalidasi di klien: field tidak dikenal dan nilai di luar enum ditolak
// sebelum request terkirim.
'use strict';

const BOOLEAN_FIELDS = [
  'supports_inline_queries',
  'needs_inline_query_location',
  'can_join_groups',
  'can_read_all_group_messages',
  'can_connect_to_business',
  'can_manage_bots',
  'supports_guest_queries',
  'supports_join_request_queries',
  'has_topics_enabled',
  'allows_users_to_create_topics',
  'has_topic_sidebar',
  'can_communicate_with_bots',
];
const CALLBACK_QUERY_MODES = ['default', 'auto', 'inline'];
const INLINE_FEEDBACK_DENOMINATORS = [0, 1, 10, 100, 1000];
const KNOWN_FIELDS = new Set([
  ...BOOLEAN_FIELDS,
  'inline_query_placeholder',
  'inline_feedback_share_denominator',
  'callback_query_mode',
]);

/**
 * Validasi + normalisasi payload setMySettings.
 * Mengembalikan objek baru berisi hanya field yang benar-benar ditetapkan
 * (field lain tidak berubah di sisi Telegram).
 */
function normalizeBotSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new TypeError('setMySettings: settings harus berupa objek, misalnya { supports_inline_queries: true }');
  }
  const payload = {};
  for (const [key, value] of Object.entries(settings)) {
    if (value === undefined) continue;
    if (!KNOWN_FIELDS.has(key)) {
      throw new TypeError(`setMySettings: field "${key}" tidak dikenal. Field yang valid: ${[...KNOWN_FIELDS].join(', ')}`);
    }
    if (BOOLEAN_FIELDS.includes(key) && typeof value !== 'boolean') {
      throw new TypeError(`setMySettings: ${key} harus boolean (true/false)`);
    }
    if (key === 'inline_query_placeholder' && typeof value !== 'string') {
      throw new TypeError('setMySettings: inline_query_placeholder harus string (string kosong = placeholder bawaan)');
    }
    if (key === 'inline_feedback_share_denominator' && !INLINE_FEEDBACK_DENOMINATORS.includes(value)) {
      throw new RangeError('setMySettings: inline_feedback_share_denominator harus salah satu dari 0, 1, 10, 100, atau 1000');
    }
    if (key === 'callback_query_mode' && !CALLBACK_QUERY_MODES.includes(value)) {
      throw new RangeError('setMySettings: callback_query_mode harus "default", "auto", atau "inline"');
    }
    payload[key] = value;
  }
  if (Object.keys(payload).length === 0) {
    throw new TypeError('setMySettings: tetapkan minimal satu field pengaturan');
  }
  return payload;
}

// Field setMySettings yang juga muncul di BotFullInfo (hasil getMe), jadi
// botInfo lokal bisa diperbarui tanpa panggilan getMe tambahan.
// can_communicate_with_bots dan callback_query_mode tidak dikembalikan getMe.
const BOT_INFO_FIELDS = [
  'supports_inline_queries',
  'inline_query_placeholder',
  'needs_inline_query_location',
  'can_join_groups',
  'can_read_all_group_messages',
  'can_connect_to_business',
  'can_manage_bots',
  'supports_guest_queries',
  'supports_join_request_queries',
  'has_topics_enabled',
  'allows_users_to_create_topics',
  'has_topic_sidebar',
];

/** Tautan undangan owner (Bot API 10.5): owner mengundang maks. 10 user sekaligus. */
function normalizeUsername(username, fn) {
  const name = typeof username === 'string' ? username.replace(/^@/, '') : '';
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(name)) {
    throw new TypeError(`${fn}: username bot tidak valid (5–32 karakter, huruf/angka/underscore, diawali huruf)`);
  }
  return name;
}

function botInviteLink(username) {
  return `https://t.me/botinvite/${normalizeUsername(username, 'botInviteLink')}`;
}

/** Tautan topik di chat privat dengan bot (Bot API 10.4). */
function privateTopicLink(username, messageThreadId) {
  if (!Number.isSafeInteger(messageThreadId) || messageThreadId <= 0) {
    throw new TypeError('privateTopicLink: messageThreadId harus bilangan bulat positif');
  }
  return `https://t.me/${normalizeUsername(username, 'privateTopicLink')}/${messageThreadId}`;
}

module.exports = {
  normalizeBotSettings,
  botInviteLink,
  privateTopicLink,
  BOT_INFO_FIELDS,
  CALLBACK_QUERY_MODES,
};

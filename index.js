/**
 * ============================================
 *  CHAOS BIRTHDAY BOT - EASY CONFIG
 * ============================================
 *
 * All settings are controlled by environment variables.
 * You almost never need to edit this file.
 *
 * On Railway → Service → Variables tab:
 *
 *   DISCORD_TOKEN          = your bot token
 *   BIRTHDAY_CHANNEL_ID    = channel ID where the message posts
 *   BIRTHDAY_USER_ID       = Discord User ID of the birthday person
 *   BIRTHDAY_DATE          = YYYY-MM-DD   (default: 2026-12-30)
 *   BIRTHDAY_TIME          = HH:mm        (default: 12:00)
 *   BIRTHDAY_TIMEZONE      = Asia/Kolkata (default, usually leave it)
 *
 * For testing on another server: just change the 3 main IDs + time above,
 * redeploy, test, then put the real values back.
 * ============================================
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  Events,
} = require('discord.js');

// ========== CONFIG (from environment variables) ==========
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const CHANNEL_ID = process.env.BIRTHDAY_CHANNEL_ID;
const BIRTHDAY_USER_ID = process.env.BIRTHDAY_USER_ID;
const BIRTHDAY_DATE = process.env.BIRTHDAY_DATE || '2026-12-30';
const BIRTHDAY_TIME = process.env.BIRTHDAY_TIME || '12:00';
const BIRTHDAY_TIMEZONE = process.env.BIRTHDAY_TIMEZONE || 'Asia/Kolkata';
// =========================================================

const BUTTON_ID = 'birthday_wish';
const STATE_FILE = path.join(__dirname, 'state.json');

function requireEnv(name, value) {
  if (!value) {
    console.error(`Missing ${name} in .env / Railway Variables`);
    process.exit(1);
  }
}

requireEnv('DISCORD_TOKEN', DISCORD_TOKEN);
requireEnv('BIRTHDAY_CHANNEL_ID', CHANNEL_ID);
requireEnv('BIRTHDAY_USER_ID', BIRTHDAY_USER_ID);

// Builds a Date for DATE + TIME in Asia/Kolkata (IST = UTC+5:30)
function getTargetDate() {
  const time = BIRTHDAY_TIME.length === 5 ? `${BIRTHDAY_TIME}:00` : BIRTHDAY_TIME;
  if (BIRTHDAY_TIMEZONE === 'Asia/Kolkata' || BIRTHDAY_TIMEZONE === 'IST') {
    return new Date(`${BIRTHDAY_DATE}T${time}+05:30`);
  }
  // Default to IST for this bot
  return new Date(`${BIRTHDAY_DATE}T${time}+05:30`);
}

const TARGET = getTargetDate();
if (Number.isNaN(TARGET.getTime())) {
  console.error('Invalid BIRTHDAY_DATE / BIRTHDAY_TIME (use YYYY-MM-DD and HH:mm)');
  process.exit(1);
}

const WISH_TEMPLATES = [
  (name, id) =>
    `🎂 Hey! **${name}** (<@${id}>) just wished you a very happy birthday!\nHope your day is full of laughs, cake, and everything you love.`,
  (name, id) =>
    `🎉 Birthday alert! **${name}** (<@${id}>) sent you warm wishes.\nMay this year bring you more joy, good people, and soft landings.`,
  (name, id) =>
    `✨ **${name}** (<@${id}>) tapped the button just for you.\nHappy birthday — you deserve a calm, bright, wonderful day.`,
  (name, id) =>
    `🥳 A wish from **${name}** (<@${id}>)!\nHappy birthday. Here’s to another trip around the sun, done your way.`,
  (name, id) =>
    `💛 **${name}** (<@${id}>) wanted you to know: Happy Birthday!\nHope someone spoils you a little today — you earned it.`,
  (name, id) =>
    `🌟 Fresh birthday energy from **${name}** (<@${id}>).\nWishing you health, happiness, and a day that feels as special as you are.`,
];

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return {
      posted: !!raw.posted,
      messageId: raw.messageId || null,
      wishers: Array.isArray(raw.wishers) ? raw.wishers : [],
      postedFor: raw.postedFor || null,
    };
  } catch {
    return { posted: false, messageId: null, wishers: [], postedFor: null };
  }
}

function saveState(state) {
  fs.writeFileSync(
    STATE_FILE,
    JSON.stringify(
      {
        posted: !!state.posted,
        messageId: state.messageId || null,
        wishers: state.wishers || [],
        postedFor: state.postedFor || null,
      },
      null,
      2
    )
  );
}

function scheduleKey() {
  return `${BIRTHDAY_DATE}_${BIRTHDAY_TIME}_${CHANNEL_ID}_${BIRTHDAY_USER_ID}`;
}

function istYmd(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function buildBirthdayPayload() {
  const embed = new EmbedBuilder()
    .setTitle('Happy Birthday!')
    .setDescription(
      [
        `Today we celebrate <@${BIRTHDAY_USER_ID}>! 🎂`,
        '',
        'If you’d like to send them a personal birthday wish, tap the button below — it’ll go straight to their DMs.',
      ].join('\n')
    )
    .setColor(0xf8a5c2)
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(BUTTON_ID)
      .setLabel('Wish happy birthday')
      .setStyle(ButtonStyle.Primary)
  );

  return {
    content: '@everyone @here',
    embeds: [embed],
    components: [row],
    allowedMentions: { parse: ['everyone'] },
  };
}

function pickWish(displayName, userId) {
  const fn = WISH_TEMPLATES[Math.floor(Math.random() * WISH_TEMPLATES.length)];
  return fn(displayName, userId);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel],
});

let state = loadState();
let scheduleTimer = null;

async function postBirthday(reason) {
  const channel = await client.channels.fetch(CHANNEL_ID);
  if (!channel || !channel.isTextBased()) {
    throw new Error(`Channel ${CHANNEL_ID} not found or not text-based`);
  }
  const msg = await channel.send(buildBirthdayPayload());
  console.log(`Birthday post sent (${reason}). messageId=${msg.id}`);
  return msg;
}

async function runScheduledPost(reason) {
  const key = scheduleKey();
  if (state.posted && state.postedFor === key) {
    console.log(`Skip scheduled post (${reason}): already posted for this config`);
    return;
  }

  try {
    const msg = await postBirthday(reason);
    state.posted = true;
    state.postedFor = key;
    state.messageId = msg.id;
    saveState(state);
  } catch (err) {
    console.error(`Failed to post birthday (${reason}):`, err);
  }
}

function schedulePost() {
  if (scheduleTimer) {
    clearTimeout(scheduleTimer);
    scheduleTimer = null;
  }

  const key = scheduleKey();
  if (state.posted && state.postedFor === key) {
    console.log('Scheduled birthday already posted for this config — nothing to schedule');
    return;
  }

  const now = new Date();
  const ms = TARGET.getTime() - now.getTime();

  console.log(
    `Config → channel=${CHANNEL_ID} user=${BIRTHDAY_USER_ID} at ${BIRTHDAY_DATE} ${BIRTHDAY_TIME} ${BIRTHDAY_TIMEZONE}`
  );

  if (ms > 0) {
    console.log(`Scheduling post for ${TARGET.toISOString()} (in ${Math.round(ms / 1000)}s)`);
    scheduleTimer = setTimeout(() => {
      runScheduledPost('scheduled').catch((e) => console.error(e));
    }, ms);
    return;
  }

  if (istYmd(now) === BIRTHDAY_DATE) {
    console.log('Past target time on birthday date and not posted — catch-up now');
    runScheduledPost('catch-up').catch((e) => console.error(e));
  } else {
    console.log('Past birthday date and not posted — skipping (window closed)');
  }
}

client.once(Events.ClientReady, (c) => {
  console.log(`Logged in as ${c.user.tag}`);
  state = loadState();
  schedulePost();
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  if (interaction.customId !== BUTTON_ID) return;

  state = loadState();

  if (state.wishers.includes(interaction.user.id)) {
    return interaction.reply({
      content: 'You already sent a birthday wish — thanks! 🎂',
      ephemeral: true,
    });
  }

  const displayName =
    interaction.member && 'displayName' in interaction.member
      ? interaction.member.displayName
      : interaction.user.globalName || interaction.user.username;

  const wishText = pickWish(displayName, interaction.user.id);

  try {
    const birthdayUser = await client.users.fetch(BIRTHDAY_USER_ID);
    await birthdayUser.send(wishText);

    state.wishers.push(interaction.user.id);
    saveState(state);

    await interaction.reply({
      content: 'Your birthday wish was sent! 🎉',
      ephemeral: true,
    });
  } catch (err) {
    console.error('Wish DM failed:', err);
    await interaction.reply({
      content:
        'Couldn’t deliver your wish — their DMs might be closed. Try again later if they open them.',
      ephemeral: true,
    });
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;
  if (message.content.trim() !== '!testbirthday') return;

  if (!message.member?.permissions?.has(PermissionFlagsBits.Administrator)) {
    return message.reply('Only an **Administrator** can run `!testbirthday`.');
  }

  try {
    const msg = await postBirthday('!testbirthday');
    await message.reply({
      content: `Test birthday message posted: ${msg.url}`,
      allowedMentions: { repliedUser: false },
    });
  } catch (err) {
    console.error(err);
    await message.reply(`\`!testbirthday\` failed: ${err.message}`);
  }
});

client.login(DISCORD_TOKEN);

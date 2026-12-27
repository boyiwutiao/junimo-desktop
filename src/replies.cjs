'use strict';

const { states } = require('../assets/junimo/manifest.json');

// Match a whole negative expression before its positive substring.
const unhappy = /不(?:是很|太|怎么)?(?:开心|高兴|快乐|舒服|顺利)|开心不起来|心情(?:不太?好|很?[差糟])|睡不着|失眠|\b(?:unhappy|not (?:very |so )?(?:happy|well|ok|okay))\b/u;
// Drop only the declined clause so “别跳舞，抱个苹果吧” still has a request.
const declined = /(?:(?<!特)别(?!人)|(?<!要)不要|不想|不许|不用|不愿意|(?<![困累])不(?:太|是很)?(?:喜欢|爱|可爱|困|累|难过|伤心)|讨厌|\b(?:don't|do not|no|not|never|hate)\b)[^,。.!?;，；\n]*/gu;

// More specific cues take precedence over greetings and punctuation.
const rules = [
  [/拔.*萝卜|🥕/u, 'HOVER', 'turnip'],
  [/浇(?:浇|个|点)?(?:水|花)|水壶/u, 'HOVER', 'water'],
  [/干草|草堆/u, 'HOVER', 'hay'],
  [/小鸡|鸡仔|🐥|🐤/u, 'HOVER', 'chicks'],
  [/蝴蝶|🦋/u, 'SUCCESS_HEART', 'flutter'],
  [/钓鱼|钓.*靴|旧靴|垂钓|🎣/u, 'SPECIAL', 'boot'],
  [/晶球|砸石头|敲矿|紫水晶/u, 'HOVER', 'geode'],
  [/整理.*芽|捋.*芽|小芽/u, 'HOVER', 'sprout'],
  [/哈欠|呵欠|🥱|\byawn\b/u, 'SLEEP', 'yawn'],
  [/打(?:个|一)?滚|滚一滚|翻滚|\broll\b/u, 'HOVER', 'roll'],
  [/发呆|放空|发个呆|\bdaydream\b/u, 'INPUT', 'daze'],
  [/难过|伤心|心碎|难受|沮丧|低落|烦恼|好烦|焦虑|压力|委屈|孤单|孤独|害怕|想哭|哭了|生气|失败|\b(?:sad|upset|lonely|angry|stressed|anxious|scared)\b|[😔😞😣😢😭🥺😿😩😡💔🙁☹]/u, 'THINKING', 'pet'],
  [/晚安|睡觉|睡吧|想睡|打盹|[困累]了|(?:好|很|太|有点)(?:困(?!惑|难|扰|境)|累)|累死|休息|^[困累]$|\b(?:sleepy?|nap|tired|good ?night|rest)\b|[😴🥱💤]/u, 'SLEEP', 'nap'],
  [/苹果|饿了|饿不饿|吃饭|\b(?:apples?|hungry)\b|[🍎🍏]/u, 'HOVER', 'apple'],
  [/宝物|宝藏|宝石|举个宝|\b(?:treasure|gem)\b|[💎🏆🎁]/u, 'ERROR', 'treasure'],
  [/转(?:个|一)?圈|转一转|转转|旋转|\b(?:spin|twirl)\b|[🌀💫]/u, 'HOVER', 'spin'],
  [/跳(?:个|支|段)?舞|舞蹈|音乐|音符|唱歌|\b(?:dance|dancing|music|sing|song)\b|[🎶🎵🎼💃🕺♪♫]/u, 'NOTIFICATION', 'dance'],
  [/奔跑|跑(?:起|步|个|一|跑|吧)|\brun(?:ning)?\b|🏃/u, 'HOVER', 'run'],
  [/蹦|跳(?:一下|一跳|起来|高|跳)|\b(?:hop|jump)\b/u, 'HOVER', 'hop'],
  [/挥(?:挥)?手|招手|\bwave\b|👋/u, 'HOVER', 'wave'],
  [/写字|写代码|写作业|开始工作|学习|\b(?:work|study|write|code)\b|[✍📚💻]/u, 'INPUT', 'work'],
  [/摸头|摸摸|抱抱|拥抱|辛苦|谢谢|感谢|多谢|还好吗|你好吗|累不累|照顾好自己|喝水|关心|\b(?:pet|hug|thanks|thank you|take care|how are you|are you ok(?:ay)?)\b|[🤗🫂🙏]/u, 'SUCCESS_HEART', 'pet'],
  [/喜欢|爱你|想你|可爱|好萌|真棒|好棒|厉害|真乖|漂亮|\b(?:love|like you|cute|adorable|great job|good job)\b|[❤💕💗💖💓💙💚🧡💜😍🥰😘🫶👍]/u, 'SUCCESS_HEART', 'hop'],
  [/加油|打气|鼓励|坚持|冲呀|冲啊|你可以的|\b(?:keep going|you can do it|cheer up)\b|[💪🔥]/u, 'ERROR', 'run'],
  [/开心|快乐|高兴|好耶|太好了|成功|完成了|庆祝|哈哈|\b(?:happy|yay|hooray|congrats)\b|[🥳🎉🎊😀😄😆😂🤣]/u, 'HOVER', 'dance'],
  [/你好|您好|哈喽|嗨|早安|早上好|下午好|晚上好|在吗|再见|拜拜|\b(?:hi|hey|hello|bye|good (?:morning|afternoon|evening))\b|🙋/u, 'HOVER', 'wave'],
  [/困惑|疑惑|迷茫|不明白|不懂|\bconfused\b|[🤔😵]/u, 'SPECIAL', 'wave'],
  [/[?❓❔]|什么|怎么|为何|为什么|哪里|哪儿|是谁|多少|[吗呢]$|\b(?:why|what|who|how|where|when)\b/u, 'QUESTION', 'wave']
];

function replyTo(text) {
  if (typeof text !== 'string') throw new TypeError('请输入文字。');
  if (text.length > 1000 || [...text].length > 500) throw new RangeError('每条消息最多 500 个字符。');
  if (!text.trim()) throw new TypeError('请先输入想说的话。');
  const message = text.normalize('NFKC').trim().toLowerCase().replaceAll('’', "'")
    .replace(/(?:别|不要)放弃/gu, '加油');
  if (unhappy.test(message)) return {file:states.THINKING.file, action:'pet'};
  const avoid = new Set();
  const allowed = message.replace(declined, clause => {
    for (const [pattern, , action] of rules) if (pattern.test(clause)) avoid.add(action);
    return ' ';
  });
  const fallback = allowed === message ? 'HOVER' : 'SPECIAL';
  const [, state = fallback, preferred = 'wave'] = rules.find(([pattern]) => pattern.test(allowed)) || [];
  // Even a greeting should respect “你好，不要挥手”.
  const action = [preferred, 'wave', 'hop', 'pet'].find(name => !avoid.has(name)) || 'wave';
  return {file:states[state].file, action};
}

module.exports = { replyTo };

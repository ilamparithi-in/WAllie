/**
 * Utility functions for formatting and sanitizing notification text
 * across Linux desktop environments (Freedesktop D-Bus), Electron native popups,
 * and renderer history views.
 */

const HTML_ENTITY_HEX_REGEX = /&#x([0-9a-fA-F]+);/g;
const HTML_ENTITY_DEC_REGEX = /&#(\d+);/g;
const STRIP_HTML_REGEX = /<[^>]*>/g;
const WHITESPACE_COLLAPSE_REGEX = /[\r\n\t]+/g;
const MULTI_SPACE_REGEX = /\s+/g;
const SAFE_TAG_REGEX = /<\/?(b|i|u|s|strike|tt|code|br)\b[^>]*>/gi;
const SAFE_TAG_RESTORE_REGEX = /\uE000(\d+)\uE001/g;
const CODE_BLOCK_REGEX = /```([\s\S]+?)```/g;
const INLINE_CODE_REGEX = /`([^`\n]+)`/g;
const BOLD_REGEX = /(^|[\s\p{P}\p{S}])\*([^\s*](?:[\s\S]*?[^\s*])?)\*(?=[\s\p{P}\p{S}]|$)/gu;
const ITALIC_REGEX = /(^|[\s\p{P}\p{S}])_([^\s_](?:[\s\S]*?[^\s_])?)_(?=[\s\p{P}\p{S}]|$)/gu;
const STRIKE_REGEX = /(^|[\s\p{P}\p{S}])~([^\s~](?:[\s\S]*?[^\s~])?)~(?=[\s\p{P}\p{S}]|$)/gu;
const BR_TO_NEWLINE_REGEX = /<br\s*\/?>/gi;
const TOKENIZE_REGEX = /```([\s\S]+?)```|`([^`\n]+)`|(?<=^|[\s\p{P}\p{S}])\*([^\s*](?:[\s\S]*?[^\s*])?)\*(?=[\s\p{P}\p{S}]|$)|(?<=^|[\s\p{P}\p{S}])_([^\s_](?:[\s\S]*?[^\s_])?)_(?=[\s\p{P}\p{S}]|$)|(?<=^|[\s\p{P}\p{S}])~([^\s~](?:[\s\S]*?[^\s~])?)~(?=[\s\p{P}\p{S}]|$)/gu;

/**
 * Decodes all common HTML and XML entities (named, decimal, hex numeric).
 * Performs up to 2 passes to handle nested/double-escaped entities (e.g. &amp;apos;).
 */
export function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  let res = str;
  for (let pass = 0; pass < 2; pass++) {
    const prev = res;
    res = res
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#039;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(HTML_ENTITY_HEX_REGEX, (_, hex) => {
        try {
          return String.fromCodePoint(parseInt(hex, 16));
        } catch {
          return '';
        }
      })
      .replace(HTML_ENTITY_DEC_REGEX, (_, dec) => {
        try {
          return String.fromCodePoint(parseInt(dec, 10));
        } catch {
          return '';
        }
      });
    if (res === prev || !res.includes('&')) break;
  }
  return res;
}

/**
 * Strips HTML tags from text.
 */
export function stripHtmlTags(str: string): string {
  if (!str) return '';
  return str.replace(STRIP_HTML_REGEX, '');
}

/**
 * Formats a single-line summary (title) for notification daemons and native popups.
 * Under the Desktop Notifications Specification, summary is plain text.
 * Entities are decoded and HTML tags are stripped. Special characters like `'`, `"`, `&`
 * are kept unescaped so notification servers do not display literal entity codes (e.g. &apos;).
 */
export function formatNotificationSummary(title: string, maxLength = 256): string {
  if (!title) return '';
  let text = decodeHtmlEntities(title);
  text = stripHtmlTags(text);
  text = text.replace(WHITESPACE_COLLAPSE_REGEX, ' ').replace(MULTI_SPACE_REGEX, ' ').trim();
  return text.slice(0, maxLength);
}

/**
 * Formats body text for notification daemons supporting markup (KDE Plasma, Dunst, SwayNC, GNOME).
 * - Decodes any incoming HTML entities.
 * - Protects safe markup tags (b, i, u, s, strike, tt, code, br).
 * - XML-escapes text nodes (&, <, >). Notice: ' and " are left bare as they are valid in XML text nodes.
 * - Normalizes safe tags.
 * - Converts WhatsApp markdown (*bold*, _italic_, ~strike~, `code`, ```code```) to valid XML tags.
 */
export function formatNotificationBody(rawBody: string, maxLength = 4096): string {
  if (!rawBody) return '';
  let text = decodeHtmlEntities(rawBody.trim());
  if (text.length > maxLength) {
    text = text.slice(0, maxLength);
  }

  // Preserve existing safe tags if present
  const placeholders: string[] = [];
  text = text.replace(SAFE_TAG_REGEX, (match) => {
    const idx = placeholders.length;
    placeholders.push(match.toLowerCase());
    return `\uE000${idx}\uE001`;
  });

  // Escape XML special chars in user text (DO NOT escape quotes or apostrophes in text nodes)
  text = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Restore safe tags normalized
  text = text.replace(SAFE_TAG_RESTORE_REGEX, (_, idx) => {
    let tag = placeholders[parseInt(idx, 10)];
    if (tag.startsWith('<strike')) tag = '<s>';
    else if (tag.startsWith('</strike')) tag = '</s>';
    else if (tag.startsWith('<code')) tag = '<tt>';
    else if (tag.startsWith('</code')) tag = '</tt>';
    else if (tag.startsWith('<br')) tag = '<br/>';
    return tag;
  });

  // WhatsApp formatting:
  text = text.replace(CODE_BLOCK_REGEX, '<tt>$1</tt>');
  text = text.replace(INLINE_CODE_REGEX, '<tt>$1</tt>');
  text = text.replace(BOLD_REGEX, '$1<b>$2</b>');
  text = text.replace(ITALIC_REGEX, '$1<i>$2</i>');
  text = text.replace(STRIKE_REGEX, '$1<s>$2</s>');

  return text;
}

/**
 * Strips markup for notification providers that do not support markup (e.g. standard Electron native popups).
 */
export function stripNotificationMarkup(rawBody: string, maxLength = 4096): string {
  if (!rawBody) return '';
  let text = decodeHtmlEntities(rawBody.trim());
  text = text.replace(BR_TO_NEWLINE_REGEX, '\n');
  text = stripHtmlTags(text);
  if (text.length > maxLength) {
    text = text.slice(0, maxLength);
  }
  return text;
}

export interface FormattedToken {
  type: 'text' | 'bold' | 'italic' | 'strike' | 'code' | 'codeblock';
  value: string;
}

/**
 * Tokenizes text with WhatsApp formatting for clean React rendering without dangerouslySetInnerHTML.
 */
export function tokenizeFormattedText(rawText: string): FormattedToken[] {
  if (!rawText) return [];
  const text = decodeHtmlEntities(rawText);
  TOKENIZE_REGEX.lastIndex = 0;

  const tokens: FormattedToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKENIZE_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) tokens.push({ type: 'codeblock', value: match[1] });
    else if (match[2] !== undefined) tokens.push({ type: 'code', value: match[2] });
    else if (match[3] !== undefined) tokens.push({ type: 'bold', value: match[3] });
    else if (match[4] !== undefined) tokens.push({ type: 'italic', value: match[4] });
    else if (match[5] !== undefined) tokens.push({ type: 'strike', value: match[5] });
    lastIndex = TOKENIZE_REGEX.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

export interface MediaTypeDef {
  key: string;
  singular: string;
  plural: string;
  nounRegex: RegExp;
  emojis?: string[];
}

export const WHATSAPP_MEDIA_TYPES: MediaTypeDef[] = [
  {
    key: 'photo',
    singular: 'photo',
    plural: 'photos',
    emojis: ['📷', '📸', '🖼', '🖼️'],
    nounRegex: /^(?:photos?|pictures?|images?|photo\s+albums?|albums?|fotos?|im[aá]gen(?:es)?|imagens?|imagem|photos?|images?|bild(?:er)?|foto's|afbeelding(?:en)?|фото(?:графи[ия])?|صورة|صور|फ़ोटो|तस्वीर(?:ें)?|புகைப்பட(?:ம்|ங்கள்)|fotoğraf(?:lar)?|zdj[eę]ci[ae]|ảnh|รูปภาพ|写真|사진|照片|图片)$/i,
  },
  {
    key: 'video',
    singular: 'video',
    plural: 'videos',
    emojis: ['📹', '🎥', '🎬', '🎞', '🎞️'],
    nounRegex: /^(?:videos?|v[ií]deos?|vid[eé]os?|video's|видео|فيديو|वीडियो|வீடியோ(?:க்கள்)?|видео|wideo|動画|동영상|视频|影片)$/i,
  },
  {
    key: 'voice_message',
    singular: 'voice message',
    plural: 'voice messages',
    emojis: ['🎤', '🎙', '🎙️'],
    nounRegex: /^(?:voice\s+messages?|voice\s+notes?|mensajes?\s+de\s+voz|notas?\s+de\s+voz|mensagens?\s+de\s+voz|recados?\s+de\s+voz|messages?\s+vocaux?|message\s+vocal|notes?\s+vocales?|sprachnachricht(?:en)?|messagg(?:io|i)\s+vocal[ei]|gesproken\s+bericht(?:en)?|голосово(?:е|го)\s+сообщени[ея]|رسالة\s+صوتية|رسائل\s+صوتية|वॉयस\s+मैसेज|குரல்\s+செய்தி|sesli\s+mesaj(?:lar)?|wiadomo[sś][cć]\s+g[lł]osow[ae]|pesan\s+suara|tin\s+nhắn\s+thoại|ข้อความเสียง|ボイスメッセージ|음성\s*메시지|语音消息|語音訊息)$/i,
  },
  {
    key: 'audio',
    singular: 'audio',
    plural: 'audio files',
    emojis: ['🎵', '🎧', '🎶', '🔊'],
    nounRegex: /^(?:audios?|audio\s+files?|[aá]udios?|arquivos?\s+de\s+[aá]udio|fichiers?\s+audio|audiodatei(?:en)?|аудио(?:файлы?)?|صوت|ملف(?:ات)?\s+صوتي[ة]?|ऑडियो|ஆடியோ|ses\s+dosyas[ıi]|pliki?\s+audio|âm\s+thanh|เสียง|オーディオ|오디오|音频|音訊)$/i,
  },
  {
    key: 'document',
    singular: 'document',
    plural: 'documents',
    emojis: ['📄', '📑', '📎', '📁', '📝'],
    nounRegex: /^(?:documents?|files?|documentos?|archivos?|arquivos?|fichiers?|dokument(?:e)?|datei(?:en)?|documenti|file|document(?:en)?|документ(?:ы|ов)?|файл(?:ы|ов)?|مستند(?:ات)?|ملف(?:ات)?|दस्तावेज़|फ़ाइल|ஆவண(?:ம்|ங்கள்)|belge(?:ler)?|dosya(?:lar)?|dokumen|tài\s+liệu|เอกสาร|ドキュメント|ファイル|문서|파일|文档|文件)$/i,
  },
  {
    key: 'sticker',
    singular: 'sticker',
    plural: 'stickers',
    emojis: ['👾', '💟'],
    nounRegex: /^(?:stickers?|figurinhas?|autocollants?|adesivos?|aufkleber|adesiv[io]|стикер(?:ы|ов)?|ملصق(?:ات)?|स्टिकर|ஸ்டிக்கர்(?:கள்)?|çıkartma(?:lar)?|naklejk[ai]|stiker|nhãn\s+dán|สติกเกอร์|スタンプ|스티커|贴纸|貼圖)$/i,
  },
  {
    key: 'gif',
    singular: 'GIF',
    plural: 'GIFs',
    nounRegex: /^(?:gifs?|gif\s+videos?|гифк[аи]|جي\s*آي\s*إف|जीआईएफ)$/i,
  },
  {
    key: 'contact',
    singular: 'contact',
    plural: 'contacts',
    emojis: ['👤', '👥', '📇'],
    nounRegex: /^(?:contacts?|contact\s+cards?|contactos?|contatos?|kontakte?|contatt[io]|contacten|контакт(?:ы|ов)?|جهة\s+اتصال|جهات\s+اتصال|संपर्क|தொடர்பு(?:கள்)?|kişi(?:ler)?|kontakt(?:y)?|kontak|liên\s+hệ|ผู้ติดต่อ|連絡先|연락처|联系人|聯絡人)$/i,
  },
  {
    key: 'location',
    singular: 'location',
    plural: 'locations',
    emojis: ['📍', '📌', '🗺', '🗺️'],
    nounRegex: /^(?:locations?|live\s+locations?|ubicaci[oó]n(?:es)?|localiza[cç][aã]o|localisation|standort(?:e)?|posizione|locatie|геолокация|локация|موقع|स्थान|இடம்|konum|lokalizacj[ae]|lokasi|vị\s+trí|ตำแหน่งที่ตั้ง|位置情報|위치|位置)$/i,
  },
  {
    key: 'poll',
    singular: 'poll',
    plural: 'polls',
    emojis: ['📊', '📈'],
    nounRegex: /^(?:polls?|encuestas?|enquetes?|sondages?|umfragen?|sondagg[io]|peilingen?|опрос(?:ы|ов)?|استطلاع|पोल|வாக்கெடுப்பு|anket(?:ler)?|ankiet[ay]|polling|bình\s+chọn|โพล|投票|설문조사)$/i,
  },
  {
    key: 'event',
    singular: 'event',
    plural: 'events',
    emojis: ['📅', '📆'],
    nounRegex: /^(?:events?|eventos?|[eé]v[eé]nements?|ereignis(?:se)?|event[io]|evenementen?|событи[ея]|حدث|أحداث|इवेंट|நிகழ்வு|etkinlik|wydarzeni[ea]|acara|sự\s+kiện|กิจกรรม|イベント|이벤트|活动|活動)$/i,
  },
  {
    key: 'media',
    singular: 'media file',
    plural: 'media files',
    nounRegex: /^(?:media|media\s+files?|archivos?\s+multimedia|m[ií]dia|m[eé]dias?|medien|медиа(?:файлы?)?|وسائط|मीडिया|ஊடகம்|medya|สื่อ|メディア|미디어|媒体|媒體)$/i,
  },
  {
    key: 'product',
    singular: 'product',
    plural: 'products',
    emojis: ['🛍', '🛍️', '🛒'],
    nounRegex: /^(?:products?|catalogs?|productos?|produtos?|produits?|produkt(?:e)?|prodott[io]|producten|товар(?:ы|ов)?|منتج(?:ات)?|उत्पाद|தயாரிப்பு|ürün(?:ler)?|produkt(?:y)?|produk|sản\s+phẩm|สินค้า|商品|제품|产品|產品)$/i,
  },
];

const LEADING_EMOJI_REGEX = /^([\p{Extended_Pictographic}\uFE0F\u200D]+(?:\s+[\p{Extended_Pictographic}\uFE0F\u200D]+)*)\s*/u;
const TRAILING_EMOJI_REGEX = /\s*([\p{Extended_Pictographic}\uFE0F\u200D]+(?:\s+[\p{Extended_Pictographic}\uFE0F\u200D]+)*)$/u;
const DURATION_REGEX = /^(.*?)(?:\s*\(\d+:\d+\))?$/;
const COUNT_LEADING_REGEX = /^(\d+)(?:\s+(?:[张張个個枚件本通条條份]\s*)?|[张張个個枚件本通条條份]\s*)(.+)$/;
const COUNT_TRAILING_REGEX = /^(.+?)(?:\s*[:：]\s*(\d+)|\s+(\d+)\s*[张張个個枚件本通条條份개]?)$/;

/**
 * Normalizes Arabic-Indic (٠-٩), Extended Arabic-Indic (۰-۹), and Devanagari (०-९)
 * digits into ASCII 0-9 for reliable numeric count parsing across WhatsApp Web locales.
 */
function normalizeDigits(str: string): string {
  return str
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06F0))
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));
}

function findMediaTypeByEmoji(emojiStr: string): MediaTypeDef | null {
  const cleaned = emojiStr.replace(/\uFE0F/g, '').trim();
  if (!cleaned) return null;
  for (const def of WHATSAPP_MEDIA_TYPES) {
    if (!def.emojis) continue;
    for (const em of def.emojis) {
      if (cleaned.includes(em.replace(/\uFE0F/g, ''))) {
        return def;
      }
    }
  }
  return null;
}

export interface ParsedMediaLine {
  sender: string;
  mediaDef: MediaTypeDef;
  count: number;
  isExplicitCount: boolean;
  emojiPrefix: string;
}

function parseMediaBody(bodyText: string): {
  mediaDef: MediaTypeDef;
  count: number;
  isExplicitCount: boolean;
  emojiPrefix: string;
} | null {
  const trimmed = decodeHtmlEntities(bodyText || '').trim();
  if (!trimmed) return null;

  let emojiPrefix = '';
  let withoutEmoji = trimmed;

  const leadingEmojiMatch = trimmed.match(LEADING_EMOJI_REGEX);
  if (leadingEmojiMatch) {
    emojiPrefix = leadingEmojiMatch[1];
    withoutEmoji = trimmed.slice(leadingEmojiMatch[0].length).trim();
  }

  const trailingEmojiMatch = withoutEmoji.match(TRAILING_EMOJI_REGEX);
  if (trailingEmojiMatch) {
    if (!emojiPrefix) {
      emojiPrefix = trailingEmojiMatch[1];
    }
    withoutEmoji = withoutEmoji.slice(0, trailingEmojiMatch.index).trim();
  }

  if (!withoutEmoji) return null;

  const normalizedDigits = normalizeDigits(withoutEmoji);
  let count = 1;
  let isExplicitCount = false;
  let nounPart = normalizedDigits;

  const countLeadingMatch = normalizedDigits.match(COUNT_LEADING_REGEX);
  const countTrailingMatch = !countLeadingMatch ? normalizedDigits.match(COUNT_TRAILING_REGEX) : null;

  if (countLeadingMatch) {
    const parsedNum = parseInt(countLeadingMatch[1], 10);
    if (!isNaN(parsedNum) && parsedNum > 0) {
      count = parsedNum;
      isExplicitCount = true;
      nounPart = countLeadingMatch[2].trim();
    }
  } else if (countTrailingMatch) {
    const parsedNum = parseInt(countTrailingMatch[2] || countTrailingMatch[3], 10);
    if (!isNaN(parsedNum) && parsedNum > 0) {
      count = parsedNum;
      isExplicitCount = true;
      nounPart = countTrailingMatch[1].trim();
    }
  }

  const durationMatch = nounPart.match(DURATION_REGEX);
  const cleanedNoun = durationMatch ? durationMatch[1].trim() : nounPart;

  for (const def of WHATSAPP_MEDIA_TYPES) {
    if (def.nounRegex.test(cleanedNoun)) {
      return {
        mediaDef: def,
        count,
        isExplicitCount,
        emojiPrefix: emojiPrefix.trim() ? emojiPrefix.trim() + ' ' : '',
      };
    }
  }

  // Fallback: language-agnostic emoji classification for WhatsApp Web locales
  // whose media noun isn't listed in nounRegex yet (short label <= 32 chars).
  if (emojiPrefix && cleanedNoun.length <= 32) {
    const emojiDef = findMediaTypeByEmoji(emojiPrefix);
    if (emojiDef) {
      return {
        mediaDef: emojiDef,
        count,
        isExplicitCount,
        emojiPrefix: emojiPrefix.trim() ? emojiPrefix.trim() + ' ' : '',
      };
    }
  }

  return null;
}

export function parseMediaLine(line: string): ParsedMediaLine | null {
  if (!line || typeof line !== 'string') return null;
  const decoded = decodeHtmlEntities(line).trim();
  if (!decoded) return null;

  // 1. Group chat format: "Sender: Media"
  const firstColon = decoded.indexOf(':');
  if (firstColon > 0) {
    const senderCandidate = decoded.slice(0, firstColon).trim();
    const bodyCandidate = decoded.slice(firstColon + 1).trim();
    const parsed = parseMediaBody(bodyCandidate);
    if (parsed) {
      return {
        sender: senderCandidate,
        ...parsed,
      };
    }
  }

  // 2. Sender with colon in name: "User:Alias: Media"
  const lastColon = decoded.lastIndexOf(':');
  if (lastColon > 0 && lastColon !== firstColon) {
    const senderCandidate = decoded.slice(0, lastColon).trim();
    const bodyCandidate = decoded.slice(lastColon + 1).trim();
    const parsed = parseMediaBody(bodyCandidate);
    if (parsed) {
      return {
        sender: senderCandidate,
        ...parsed,
      };
    }
  }

  // 3. 1-on-1 chat format without sender prefix: "2 photos", "Photo", "📷 Photo"
  const parsedDirect = parseMediaBody(decoded);
  if (parsedDirect) {
    return {
      sender: '',
      ...parsedDirect,
    };
  }

  return null;
}

export function formatMediaLine(
  sender: string,
  mediaDef: MediaTypeDef,
  count: number,
  emojiPrefix = '',
  formatMediaLabel?: (key: string, count: number, singular: string, plural: string) => string
): string {
  const emoji = emojiPrefix.trim() ? emojiPrefix.trim() + ' ' : '';
  let content = '';

  if (formatMediaLabel) {
    content = `${emoji}${formatMediaLabel(mediaDef.key, count, mediaDef.singular, mediaDef.plural)}`;
  } else if (count <= 1) {
    const singularCap = mediaDef.singular.charAt(0).toUpperCase() + mediaDef.singular.slice(1);
    content = `${emoji}${singularCap}`;
  } else {
    content = `${emoji}${count} ${mediaDef.plural}`;
  }

  if (sender) {
    return `${sender}: ${content}`;
  }
  return content;
}

/**
 * Extracts the sender prefix and message body from a notification line.
 * e.g. "Alice: Hello world" -> { sender: "Alice", body: "Hello world" }
 * In 1-on-1 chats (no sender prefix): -> { sender: "", body: "..." }
 * Correctly strips directional Unicode controls (\u200e) and avoids false positives on URLs (http://...).
 */
export function extractSenderPrefix(line: string): { sender: string; body: string } {
  if (!line || typeof line !== 'string') return { sender: '', body: '' };
  const decoded = decodeHtmlEntities(line).trim();
  const cleanLine = decoded.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  const colonIdx = cleanLine.indexOf(':');
  if (colonIdx > 0) {
    const candidateSender = cleanLine.slice(0, colonIdx).trim();
    if (!/^(?:https?|ftp|file|mailto)$/i.test(candidateSender)) {
      const candidateBody = cleanLine.slice(colonIdx + 1).trim();
      return { sender: candidateSender, body: candidateBody };
    }
  }
  return { sender: '', body: cleanLine };
}

export function coalesceNotificationMessages(
  existingMessages: string[],
  incomingMsg: string,
  options?: {
    isEdit?: boolean;
    selfPrefix?: string;
    formatMediaLabel?: (key: string, count: number, singular: string, plural: string) => string;
  }
): string[] {
  const messages = [...existingMessages];

  // If this incoming message is an edit, update the previous line from this sender in-place
  if (options?.isEdit) {
    const incomingParsed = extractSenderPrefix(incomingMsg);
    let matchIdx = -1;
    const selfPrefixNorm = options.selfPrefix ? normalizeNotificationText(options.selfPrefix) : '';

    if (incomingParsed.sender) {
      // Group chat: search backwards for the last message from this sender
      const targetSenderNorm = normalizeNotificationText(incomingParsed.sender);
      for (let i = messages.length - 1; i >= 0; i--) {
        const existingParsed = extractSenderPrefix(messages[i]);
        if (existingParsed.sender && normalizeNotificationText(existingParsed.sender) === targetSenderNorm) {
          matchIdx = i;
          break;
        }
      }
    } else {
      // 1-on-1 chat: search backwards for the last message that is not an inline self-reply
      for (let i = messages.length - 1; i >= 0; i--) {
        const existingParsed = extractSenderPrefix(messages[i]);
        const senderNorm = normalizeNotificationText(existingParsed.sender);
        if (senderNorm !== 'you' && (!selfPrefixNorm || senderNorm !== selfPrefixNorm)) {
          matchIdx = i;
          break;
        }
      }
    }

    if (matchIdx !== -1) {
      messages[matchIdx] = incomingMsg;
      return messages;
    }

    // Fallback: if no prior message found from this sender, append as usual
    messages.push(incomingMsg);
    return messages;
  }

  const incomingMedia = parseMediaLine(incomingMsg);

  if (!incomingMedia) {
    messages.push(incomingMsg);
    return messages;
  }

  // Find the last matching media line for the same sender and same media type
  let matchIdx = -1;
  let existingMedia: ParsedMediaLine | null = null;

  for (let i = messages.length - 1; i >= 0; i--) {
    const parsed = parseMediaLine(messages[i]);
    if (
      parsed &&
      parsed.sender.trim().toLowerCase() === incomingMedia.sender.trim().toLowerCase() &&
      parsed.mediaDef.key === incomingMedia.mediaDef.key
    ) {
      matchIdx = i;
      existingMedia = parsed;
      break;
    }
  }

  if (matchIdx !== -1 && existingMedia !== null) {
    let newCount: number;
    if (incomingMedia.count > existingMedia.count) {
      // Cumulative count from WhatsApp Web (e.g. 2 photos -> 3 photos -> 4 photos)
      newCount = incomingMedia.count;
    } else if (incomingMedia.isExplicitCount) {
      // Explicit count arriving <= existing (e.g. subsequent batch arriving)
      newCount = existingMedia.count + incomingMedia.count;
    } else {
      // Single media arriving one by one without explicit count (e.g. Photo after Photo)
      newCount = existingMedia.count + 1;
    }

    const emojiPrefix = existingMedia.emojiPrefix || incomingMedia.emojiPrefix;
    const sender = incomingMedia.sender || existingMedia.sender;
    const updatedLine = formatMediaLine(
      sender,
      incomingMedia.mediaDef,
      newCount,
      emojiPrefix,
      options?.formatMediaLabel
    );

    messages[matchIdx] = updatedLine;
    return messages;
  }

  // First media message from this sender for this media type
  messages.push(incomingMsg);
  return messages;
}

/**
 * Normalizes text for notification deduplication and matching:
 * - Decodes HTML entities
 * - Strips zero-width and directional Unicode control characters
 * - Normalizes quotes and collapses consecutive whitespace
 * - Trims and lowercases
 */
export function normalizeNotificationText(str: string | null | undefined): string {
  if (!str) return '';
  return decodeHtmlEntities(str)
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/["“”„‟]/g, '"')
    .replace(/['’‘`´‚‛]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Returns a short badge string for an account (emoji if defined, otherwise account name).
 */
export function formatAccountBadge(account: { emoji?: string; name?: string }): string {
  if (account.emoji && account.emoji.trim()) {
    return account.emoji.trim();
  }
  if (account.name && account.name.trim()) {
    return account.name.trim();
  }
  return '';
}

/**
 * Formats a coalesced notification title with all receiving account badges placed before ` | `:
 * e.g. "🏢 👥 | General" or "🏢 | General"
 * If accountOrder is provided, accounts are ordered according to the configured order in state.
 */
export function formatCoalescedNotificationTitle(
  accounts: Array<{ id?: string; accountId?: string; emoji?: string; name?: string }>,
  chatTitle: string,
  accountOrder?: string[]
): string {
  const cleanTitle = decodeHtmlEntities(chatTitle || '').trim();
  if (!accounts || accounts.length === 0) {
    return cleanTitle ? `| ${cleanTitle}` : '';
  }

  // Deduplicate accounts by ID
  const uniqueAccounts: Array<{ id?: string; accountId?: string; emoji?: string; name?: string }> = [];
  const seenIds = new Set<string>();

  for (const acc of accounts) {
    const id = acc.accountId || acc.id;
    if (id) {
      if (seenIds.has(id)) continue;
      seenIds.add(id);
    }
    uniqueAccounts.push(acc);
  }

  // Sort by configured accountOrder if provided
  if (accountOrder && accountOrder.length > 0) {
    uniqueAccounts.sort((a, b) => {
      const idA = a.accountId || a.id || '';
      const idB = b.accountId || b.id || '';
      const idxA = accountOrder.indexOf(idA);
      const idxB = accountOrder.indexOf(idB);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return 0;
    });
  }

  const badges = uniqueAccounts.map(formatAccountBadge).filter(Boolean);

  if (badges.length === 0) {
    return `| ${cleanTitle}`;
  }

  return `${badges.join(' ')} | ${cleanTitle}`;
}

/**
 * Checks whether two notification payloads represent the exact same incoming message
 * based on chat title, sender & message body, and JID tags.
 */
export function isSameNotificationMessage(
  a: { title?: string; contactName?: string; body: string; tag?: string },
  b: { title?: string; contactName?: string; body: string; tag?: string }
): boolean {
  const chatA = normalizeNotificationText(a.contactName || a.title);
  const chatB = normalizeNotificationText(b.contactName || b.title);
  if (!chatA || !chatB || chatA !== chatB) {
    return false;
  }

  const bodyA = normalizeNotificationText(a.body);
  const bodyB = normalizeNotificationText(b.body);
  if (!bodyA || !bodyB || bodyA !== bodyB) {
    return false;
  }

  // If both tags are WhatsApp JIDs, verify they match
  const isJidRegex = /@(?:g\.us|c\.us|s\.whatsapp\.net|newsletter|broadcast)$/i;
  if (a.tag && b.tag && isJidRegex.test(a.tag) && isJidRegex.test(b.tag)) {
    if (a.tag.trim().toLowerCase() !== b.tag.trim().toLowerCase()) {
      return false;
    }
  }

  return true;
}

/**
 * Resolves the focused account if it is in the coalesced accounts list,
 * or falls back to the account appearing first in the configured account list.
 */
export function getFocusedOrFirstInListAccount<T extends { accountId?: string; id?: string }>(
  accounts: T[],
  activeAccountId?: string,
  accountOrder?: string[]
): T | undefined {
  if (!accounts || accounts.length === 0) return undefined;

  // 1. If currently focused account is among the coalesced accounts, choose it
  if (activeAccountId) {
    const active = accounts.find((a) => (a.accountId || a.id) === activeAccountId);
    if (active) return active;
  }

  // 2. Otherwise, pick the account that appears earliest in the configured account list
  if (accountOrder && accountOrder.length > 0) {
    for (const id of accountOrder) {
      const match = accounts.find((a) => (a.accountId || a.id) === id);
      if (match) return match;
    }
  }

  // 3. Fallback to the first account in the array
  return accounts[0];
}



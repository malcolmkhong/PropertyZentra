/**
 * [INPUT]: accepts user message text only
 * [OUTPUT]: exports ChatLanguage, detectMessageLanguage() and replyLanguageFor()
 * [POS]: reply-language detection; strips attachment markers so attached files do not decide the answer language
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Reply language of the chat assistant: the language the user writes in (English, Bahasa Melayu
 * or Chinese). The dock's language dropdown is the UI language and the fallback when a message
 * says too little to tell ("ok", "RM 500k?", a listing slug).
 */
export type ChatLanguage = "en" | "zh" | "ms";

/** Frequent words that are clearly Malay (not English). */
const MALAY_WORDS = new Set(
  ("saya anda awak kami kita mereka dia berapa berapakah yang dan untuk ini itu ada tiada tidak tak boleh apa apakah bagaimana macam mana " +
    "sila tolong dengan kepada dalam daripada pada oleh dari ke di bilik sewa jual dijual harga kawasan cari carikan senarai senaraikan " +
    "hartanah rumah adakah bila semua sahaja saja akan sudah telah belum lagi juga atau tetapi kerana sebab nak pun lah kah baru terbaru " +
    "baharu berikan tunjukkan beri mahu ingin perlu purata terima kasih hai selamat pertanyaan ejen tempahan lawatan kelulusan tukar " +
    "kemas kini minggu bulan tahun hari ialah adalah sekarang paling murah mahal banyak berbanding tentang mengenai kenapa mengapa siapa " +
    "bagi buat semak hantar balas jadual pelanggan terkini bawah atas dekat kat sini sana situ saiz luas dah tu ni boleh ke mana").split(/\s+/),
);

/** Frequent words that are clearly English (not Malay). */
const ENGLISH_WORDS = new Set(
  ("the is are was were what which who how why when where show my me please find list of and for to with can you do does in on " +
    "this that these there many much give tell any all new latest it them be from at about have has get go ahead now yes no thanks " +
    "thank i an or but not your our their price prices listing listings area areas average cheapest most each per would could should " +
    "will just also again check update create set send reply publish change add make let want need run show compare revoke delete " +
    "cancel approve open today current rate rates base named key keys did done go through who whose than more less please " +
    "great my mine we us something anything everything should been being because if then else only").split(/\s+/),
);

const HAN = /[\u3400-\u9fff\uf900-\ufaff]/g;
const LATIN_WORD = /[a-z]+(?:'[a-z]+)?/g;

/** The language a message is written in, or null when it is too short or mixed to tell. */
export function detectMessageLanguage(text: string): ChatLanguage | null {
  // an attached file says nothing about the language the user speaks
  const typed = text
    .replace(/\n\n\[Attached file:[^\]]*\]/g, "")
    .split(/\n--- attached file:/)[0] ?? text;
  const hanCount = typed.match(HAN)?.length ?? 0;
  const words = typed.toLowerCase().match(LATIN_WORD) ?? [];
  if (hanCount >= 2 && hanCount >= words.length) return "zh";
  let malay = 0;
  let english = 0;
  for (const word of words) {
    if (MALAY_WORDS.has(word)) malay++;
    else if (ENGLISH_WORDS.has(word)) english++;
  }
  // a mixed Malay / English message ("Ada condo bawah RM600k dekat Cheras? show me the list…") is
  // answered in the language it opens with (qa-genui I7)
  if (malay >= 2 && english >= 2) {
    const opening = typed.split(/[?.!\n]/).find((part) => part.trim());
    const first = opening && opening.length < typed.length ? detectMessageLanguage(opening) : null;
    if (first === "ms" || first === "en") return first;
  }
  if (malay >= 2 && malay > english) return "ms";
  if (english >= 2 && english > malay) return "en";
  if (hanCount >= 1 && words.length <= 2) return "zh";
  if (words.length <= 3 && malay === 1 && english === 0) return "ms";
  if (words.length <= 3 && english === 1 && malay === 0) return "en";
  return null;
}

/**
 * The language to answer this message in: the message's own language, else the language of the
 * user's latest earlier message that can be told, else the dock's preference.
 */
export function replyLanguageFor(message: string, earlierUserMessages: string[], preferred: ChatLanguage): ChatLanguage {
  const own = detectMessageLanguage(message);
  if (own) return own;
  for (let i = earlierUserMessages.length - 1; i >= 0; i--) {
    const earlier = detectMessageLanguage(earlierUserMessages[i]);
    if (earlier) return earlier;
  }
  return preferred;
}

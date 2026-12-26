import { isToneKey, keyOfSymbol, slotOfKey, SLOT_TONE } from './keyboard.ts';

// 輕聲記號寫在音節前（˙ㄇㄚ）時移到音節後，與鍵盤的按鍵順序一致
const LEADING_NEUTRAL_TONE = /˙([ㄅ-ㄩ]{1,3})(?![ˊˇˋ˙])/g;

/**
 * 把字串正規化成比對用的形式：注音符號轉成大千鍵位、全形轉半形、轉小寫。
 *
 * 注音符號必須在 NFKC 之前轉換：NFKC 會把輕聲記號 ˙（U+02D9）拆成
 * 「空白 + 組合用上點」，轉換後就認不出來了。
 */
export function normalizeText(text: string): string {
  let out = '';
  for (const ch of text.replace(LEADING_NEUTRAL_TONE, '$1˙')) {
    if (ch === 'ˉ') out += ' '; // 一聲記號等同空白鍵
    else out += keyOfSymbol(ch) ?? ch;
  }
  return out.normalize('NFKC').toLowerCase();
}

/**
 * 把查詢切成 token：正規化後以空白分隔。
 * 空白同時是一聲的按鍵，所以比對時會先把整串（token 以單一空白相接）當成連續的一段試一次。
 */
export function tokenize(query: string): string[] {
  const normalized = normalizeText(query).trim();
  return normalized ? normalized.split(/\s+/) : [];
}

/**
 * 模擬輸入法的組字區，算出 token 在輸入法裡實際會組出的鍵位順序。
 *
 * 輸入法的每個音節有聲母、介音、韻母三個槽位：不照順序按也會歸位，
 * 同一槽位再按一次會蓋掉前一個，連按多個聲調以最後一個為準。
 * 忘記切輸入法時，使用者仍照這個習慣按鍵，打出來的英數字串就會是亂序的。
 *
 * - 以聲調鍵結尾的片段：照槽位重排，同槽位後者覆蓋前者。
 * - 沒有聲調鍵收尾的片段（結尾、空白之前）：只有在不超過三鍵、槽位互不重複時才重排
 *   （否則無法分辨是亂序還是多個省略聲調的音節）。
 *
 * 結果與原 token 相同（本來就照順序）時回傳 null。
 */
export function imeCanonical(token: string): string | null {
  let out = '';
  let slots: (string | undefined)[] = [];
  let pending = ''; // 目前片段的原始鍵
  let collided = false;

  // 沒有聲調鍵收尾的片段：不超過三鍵且槽位互不重複時才重排
  const flushOpen = () => {
    if (!collided && pending.length <= 3) {
      out += (slots[0] ?? '') + (slots[1] ?? '') + (slots[2] ?? '');
    } else {
      out += pending;
    }
    pending = '';
    slots = [];
    collided = false;
  };

  for (let i = 0; i < token.length; i++) {
    const ch = token[i] as string;
    const slot = slotOfKey(ch);
    if (slot === SLOT_TONE) {
      if (!pending) {
        out += ch; // 前面沒有注音鍵的聲調鍵：原樣保留
        continue;
      }
      let tone = ch;
      while (isToneKey(token[i + 1])) tone = token[++i] as string;
      out += (slots[0] ?? '') + (slots[1] ?? '') + (slots[2] ?? '') + tone;
      pending = '';
      slots = [];
      collided = false;
    } else if (slot < 0) {
      flushOpen(); // 不是注音鍵（空白、中文字等）：視為音節邊界
      out += ch;
    } else {
      if (slots[slot] !== undefined) collided = true;
      slots[slot] = ch;
      pending += ch;
    }
  }
  flushOpen();
  return out === token ? null : out;
}

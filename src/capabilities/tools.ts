export interface AssistantTool {
  id: string;
  nameUz: string;
  descriptionUz: string;
  requiresConfirmation: boolean;
  configured: boolean;
  configNoteUz?: string;
}

export const ASSISTANT_TOOLS: AssistantTool[] = [
  {
    id: 'calculator',
    nameUz: 'Aniq hisoblagich',
    descriptionUz: 'Matematik ifodalarni xavfsiz tahlil qilib hisoblash.',
    requiresConfirmation: false,
    configured: true,
  },
  {
    id: 'translation',
    nameUz: 'Ko‘p tilli tarjimon',
    descriptionUz: "O'zbek, ingliz, rus va boshqa tillar o'rtasida aniq tarjima.",
    requiresConfirmation: false,
    configured: true,
  },
  {
    id: 'file_analysis',
    nameUz: 'Fayl va kod tahlili',
    descriptionUz: 'PDF, TXT, CSV, rasmlar va dasturiy kodlarni tekshirish.',
    requiresConfirmation: false,
    configured: true,
  },
  {
    id: 'device_automation',
    nameUz: 'Qurilma boshqaruvi',
    descriptionUz: 'Android va Windows agentlari orqali tasdiqlangan ekran amallari.',
    requiresConfirmation: true,
    configured: true,
  },
  {
    id: 'web_search',
    nameUz: 'Internet qidiruv',
    descriptionUz: "Tashqi qidiruv provayderi ulanganda real veb ma'lumot olish.",
    requiresConfirmation: false,
    configured: false,
    configNoteUz: "Tashqi qidiruv API kaliti sozlanmagan — natijalar to'qib chiqarilmaydi.",
  },
];

export function evaluateSafeArithmetic(expr: string): number | null {
  const cleaned = expr.replace(/\s+/g, '');
  if (!/^[0-9+\-*/().]{1,100}$/.test(cleaned)) return null;
  try {
    // Tokenized recursive descent evaluation (no eval / Function)
    let pos = 0;
    const parseExpr = (): number => {
      let left = parseTerm();
      while (pos < cleaned.length && (cleaned[pos] === '+' || cleaned[pos] === '-')) {
        const op = cleaned[pos++];
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };
    const parseTerm = (): number => {
      let left = parseFactor();
      while (pos < cleaned.length && (cleaned[pos] === '*' || cleaned[pos] === '/')) {
        const op = cleaned[pos++];
        const right = parseFactor();
        left = op === '*' ? left * right : left / right;
      }
      return left;
    };
    const parseFactor = (): number => {
      if (cleaned[pos] === '(') {
        pos++;
        const v = parseExpr();
        if (cleaned[pos] !== ')') throw new Error('Unmatched parenthesis');
        pos++;
        return v;
      }
      if (cleaned[pos] === '-') {
        pos++;
        return -parseFactor();
      }
      const start = pos;
      while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos++;
      if (start === pos) throw new Error('Expected number');
      return Number(cleaned.slice(start, pos));
    };
    const result = parseExpr();
    if (pos !== cleaned.length || !Number.isFinite(result)) return null;
    return result;
  } catch {
    return null;
  }
}

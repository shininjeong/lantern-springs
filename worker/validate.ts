// /api 입력 검사 도우미

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const MAX_BODY = 2048;

// 같은 사이트에서 온 요청인지 (POST 만)
export function checkOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  if (!origin) throw new ApiError(403, "origin_required", "이 사이트 화면에서만 보낼 수 있어요.");
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    throw new ApiError(403, "bad_origin", "이 사이트 화면에서만 보낼 수 있어요.");
  }
  if (host !== new URL(request.url).host) throw new ApiError(403, "bad_origin", "이 사이트 화면에서만 보낼 수 있어요.");
}

// JSON 본문 읽기 (2KB 이하, application/json 만)
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("Content-Type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) throw new ApiError(415, "json_only", "JSON 으로만 보낼 수 있어요.");
  const len = Number(request.headers.get("Content-Length") ?? "0");
  if (len > MAX_BODY) throw new ApiError(413, "too_large", "보낸 내용이 너무 커요.");
  const text = await request.text();
  if (text.length > MAX_BODY) throw new ApiError(413, "too_large", "보낸 내용이 너무 커요.");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ApiError(400, "bad_json", "내용 형식이 올바르지 않아요.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new ApiError(400, "bad_json", "내용 형식이 올바르지 않아요.");
  return data as Record<string, unknown>;
}

// 보이지 않는 제어 문자·방향 바꾸기 문자 금지
const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]");
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.\-]*$/u;
const LINK_RE = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|kr|io|me|co|xyz|app|dev|ly|gg|link|site|shop)\b)/i;

export function cleanText(v: unknown) {
  if (typeof v !== "string") return null;
  return v.normalize("NFC").trim().replace(/\s+/g, " ");
}

export function validName(v: unknown, min: number, max: number) {
  const s = cleanText(v);
  if (s === null || CONTROL.test(s)) throw new ApiError(400, "bad_name", "이름에 쓸 수 없는 글자가 있어요.");
  const n = [...s].length;
  if (n < min || n > max) throw new ApiError(400, "bad_name", `이름은 ${min}~${max}자로 써 주세요.`);
  if (!NAME_RE.test(s)) throw new ApiError(400, "bad_name", "이름은 글자·숫자·공백·_.- 만 쓸 수 있어요.");
  return s;
}

export function validMessage(v: unknown) {
  const s = cleanText(v);
  if (s === null || CONTROL.test(s)) throw new ApiError(400, "bad_message", "쓸 수 없는 글자가 있어요.");
  const n = [...s].length;
  if (n < 1 || n > 100) throw new ApiError(400, "bad_message", "방명록은 1~100자로 써 주세요.");
  if (LINK_RE.test(s)) throw new ApiError(400, "no_links", "방명록에는 링크를 남길 수 없어요.");
  return s;
}

export function validEnum<T extends string>(v: unknown, allowed: readonly T[], code: string): T {
  if (typeof v !== "string" || !allowed.includes(v as T)) throw new ApiError(400, code, "값이 올바르지 않아요.");
  return v as T;
}

export function validInt(v: unknown, min: number, max: number, code: string) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new ApiError(400, code, "숫자가 올바르지 않아요.");
  return v;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

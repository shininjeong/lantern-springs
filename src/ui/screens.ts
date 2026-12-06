import { api, ApiFail, type Entry, type Top } from "../api/client";
import { formatMs, type RunResult } from "../game/run";
import { isMobile } from "../lib/quality";
import { garage, SKINS, type Skin } from "../game/garage";

const NAME_KEY = "lantern-name";

// 사용자 글은 항상 textContent 로 넣음 (HTML 로 해석하지 않음)
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export interface ScreenHandlers {
  onStart: (name: string) => void;
  onSkin: (skin: Skin) => void;
}

// 타이틀 · 결과 화면 (랭킹 · 방명록 포함)
export class Screens {
  private overlay = h("div", "screen");
  private card = h("div", "card");
  private handlers: ScreenHandlers;

  constructor(handlers: ScreenHandlers) {
    this.handlers = handlers;
    this.overlay.appendChild(this.card);
    document.body.appendChild(this.overlay);
    // 화면 위 글쓰기 중에는 게임 키가 먹지 않게
    this.overlay.addEventListener("keydown", (e) => e.stopPropagation());
  }

  get visible() {
    return !this.overlay.classList.contains("hidden");
  }

  hide() {
    this.overlay.classList.add("hidden");
  }

  private show() {
    this.overlay.classList.remove("hidden");
    this.card.replaceChildren();
  }

  // ---- 타이틀 ----
  title(note?: string) {
    this.show();
    const c = this.card;
    c.append(h("div", "logo", "등불 온천 마을"), h("p", "sub", "밤마다 신령님들이 쉬러 오는 온천 마을. 인력거로 신령 다섯 분을 원하는 탕까지 빨리, 살살 모셔다 드리세요."));
    if (note) c.append(h("p", "note", note));
    const form = h("form", "start");
    const input = h("input");
    input.placeholder = "이름 (2~12자)";
    input.maxLength = 12;
    input.autocomplete = "off";
    try {
      input.value = localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      /* 무시 */
    }
    const btn = h("button", "primary", "시작");
    btn.type = "submit";
    const err = h("div", "err");
    form.append(input, btn, err);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = input.value.normalize("NFC").trim().replace(/\s+/g, " ");
      if ([...name].length < 2 || [...name].length > 12) {
        err.textContent = "이름을 2~12자로 써 주세요.";
        return;
      }
      if (!/^[\p{L}\p{N}][\p{L}\p{N} _.\-]*$/u.test(name)) {
        err.textContent = "이름은 글자·숫자·공백·_.- 만 쓸 수 있어요.";
        return;
      }
      try {
        localStorage.setItem(NAME_KEY, name);
      } catch {
        /* 무시 */
      }
      this.hide();
      this.handlers.onStart(name);
    });
    c.append(form);
    c.append(this.skinPicker());
    c.append(this.howTo());
    const tabs = this.tabs();
    c.append(tabs);
  }

  // 타고 갈 인력거 고르기 (못 받은 건 자물쇠 + 조건)
  private skinPicker() {
    const box = h("div", "skins");
    box.append(h("div", "skins-title", "타고 갈 인력거"));
    const row = h("div", "skins-row");
    const info = h("div", "skins-info");
    const draw = () => {
      row.replaceChildren();
      const cur = garage.selected;
      for (const sk of SKINS) {
        const open = garage.isUnlocked(sk.id);
        const b = h("button", `skin${sk.id === cur.id ? " on" : ""}${open ? "" : " locked"}`);
        b.type = "button";
        b.append(h("span", "icon", open ? sk.icon : "🔒"), h("span", "nm", sk.name));
        b.onclick = () => {
          if (!open) {
            info.textContent = `🔒 ${sk.name} — 받는 법: ${sk.need} · ${sk.perkText}`;
            return;
          }
          garage.select(sk.id);
          this.handlers.onSkin(sk);
          info.textContent = `${sk.icon} ${sk.name}: ${sk.perkText}`;
          draw();
        };
        row.append(b);
      }
    };
    draw();
    const locked = SKINS.filter((sk) => !garage.isUnlocked(sk.id));
    const cur = garage.selected;
    info.textContent = `${cur.icon} ${cur.name}: ${cur.perkText}` + (locked.length ? ` (🔒 인력거를 눌러 받는 법 보기)` : "");
    box.append(row, info);
    return box;
  }

  private howTo() {
    const d = h("details", "how");
    d.append(h("summary", undefined, "조작 방법"));
    const rows = isMobile
      ? [["왼쪽 조이스틱", "걷기 · 인력거 끌기"], ["오른쪽 화면 드래그", "둘러보기"], ["[타기]", "인력거 끌기·내리기·문 열기"], ["[나무통 치우기]", "끄는 중 앞 나무통 한 번에 치우기"], ["[↺]", "인력거 다시 세우기 (+5초)"]]
      : [["W A S D", "걷기 · 인력거 끌기"], ["Shift", "달리기"], ["마우스 드래그", "둘러보기"], ["E", "인력거 끌기·내리기·문 열기"], ["F", "나무통 치우기 (끄는 중) · 잡기·던지기 (걸을 때)"], ["R", "인력거 다시 세우기 (+5초)"], ["Q / M", "품질 / 소리"]];
    const t = h("table");
    for (const [k, v] of rows) {
      const tr = h("tr");
      tr.append(h("th", undefined, k), h("td", undefined, v));
      t.append(tr);
    }
    d.append(
      t,
      h("p", "small", "신령님을 태우려면 나루터에서 인력거를 멈추세요. 탕 앞 구역에서 멈추면 신령님이 내려요. 인력거에서 내려 문을 열어 주면 신령님이 들어가고, 인력거와 함께 나루터로 자동으로 돌아와요. 물에 빠지면 R(폰은 ↺)로 꺼내요."),
      h("p", "small", "신령님 머리 위 막대는 인내심이에요. 늦거나 덜컹거리면 줄어들고, 많이 남을수록 별(★)과 팁을 더 받아요."),
      h("p", "small", "떠다니는 등불 🏮을 하나 모을 때마다 기록이 1초 줄어요 (모두 15개)."),
      h("p", "small", isMobile ? "길을 막은 나무통은 인력거로 밀리지 않아요. 앞에 나무통이 있을 때 [나무통 치우기] 버튼을 누르면 한 번에 길 밖으로 치워요." : "길을 막은 나무통은 인력거로 밀리지 않아요. 앞에 나무통이 있을 때 F 를 누르면 한 번에 길 밖으로 치워요. (걸어서는 F 로 들어 던질 수도 있어요)"),
    );
    return d;
  }

  // 랭킹 / 방명록 탭
  private tabs(highlight?: string, fresh = false) {
    const wrap = h("div", "tabs");
    const bar = h("div", "tabbar");
    const body = h("div", "tabbody");
    const rankBtn = h("button", "on", "랭킹");
    const bookBtn = h("button", undefined, "방명록");
    rankBtn.type = bookBtn.type = "button";
    bar.append(rankBtn, bookBtn);
    wrap.append(bar, body);
    const showRank = () => {
      rankBtn.classList.add("on");
      bookBtn.classList.remove("on");
      void this.fillRanking(body, highlight, fresh);
    };
    const showBook = () => {
      bookBtn.classList.add("on");
      rankBtn.classList.remove("on");
      void this.fillGuestbook(body, fresh);
    };
    rankBtn.onclick = showRank;
    bookBtn.onclick = showBook;
    showRank();
    return wrap;
  }

  private async fillRanking(body: HTMLElement, highlight?: string, fresh = false) {
    body.replaceChildren(h("p", "small", "불러오는 중…"));
    try {
      const { top } = await api.leaderboard(fresh);
      body.replaceChildren(this.rankTable(top, highlight));
    } catch (e) {
      body.replaceChildren(h("p", "err", (e as Error).message));
    }
  }

  private rankTable(top: Top[], highlight?: string) {
    if (!top.length) return h("p", "small", "아직 기록이 없어요. 첫 기록의 주인공이 되어 보세요!");
    const t = h("table", "rank");
    for (const r of top) {
      const tr = h("tr", r.name === highlight ? "me" : undefined);
      tr.append(h("td", "n", `${r.rank}`), h("td", "name", r.name), h("td", "time", formatMs(r.ms)), h("td", "small", `🏮${r.lanterns}${r.stars ? ` ★${r.stars}` : ""}`));
      t.append(tr);
    }
    return t;
  }

  private async fillGuestbook(body: HTMLElement, fresh = false) {
    body.replaceChildren();
    const form = h("form", "sign");
    const msg = h("input");
    msg.placeholder = "한 줄 남기기 (100자, 링크 금지)";
    msg.maxLength = 100;
    const btn = h("button", undefined, "남기기");
    btn.type = "submit";
    const info = h("div", "err");
    form.append(msg, btn, info);
    const list = h("div", "book");
    body.append(form, list);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      let name = "";
      try {
        name = localStorage.getItem(NAME_KEY) ?? "";
      } catch {
        /* 무시 */
      }
      if (!name) name = "손님";
      btn.disabled = true;
      info.textContent = "";
      try {
        await api.sign(name, msg.value);
        msg.value = "";
        info.textContent = "고마워요! 남겼어요.";
        info.className = "ok";
        await this.fillBookList(list, true);
      } catch (err) {
        info.className = "err";
        info.textContent = err instanceof ApiFail ? err.message : "남기지 못했어요.";
      } finally {
        btn.disabled = false;
      }
    });
    await this.fillBookList(list, fresh);
  }

  private async fillBookList(list: HTMLElement, fresh: boolean) {
    list.replaceChildren(h("p", "small", "불러오는 중…"));
    try {
      const { entries } = await api.guestbook(fresh);
      list.replaceChildren(...(entries.length ? entries.map((e) => this.entry(e)) : [h("p", "small", "첫 방명록을 남겨 주세요.")]));
    } catch (e) {
      list.replaceChildren(h("p", "err", (e as Error).message));
    }
  }

  private entry(e: Entry) {
    const d = h("div", "entry");
    const when = new Date(e.at);
    d.append(h("b", undefined, e.name), h("span", undefined, e.message), h("small", undefined, `${when.getMonth() + 1}/${when.getDate()}`));
    return d;
  }

  // ---- 결과 ----
  async result(name: string, res: RunResult, fresh: Skin[], save: Promise<{ rank: number; bestMs: number; isBest: boolean }> | null, onAgain: () => void) {
    this.show();
    const c = this.card;
    const full = "★".repeat(res.stars);
    c.append(
      h("div", "logo small", "신령 다섯 분 안내 완료!"),
      h("div", "bigtime", formatMs(res.scoreMs)),
      h("p", "small", `걸린 시간 ${formatMs(res.totalMs)} · 등불 ${res.lanterns}개${res.lanterns ? ` -${res.lanterns}초` : ""}`),
      h("p", "stars", `${full} ${res.stars}/15`),
      h("p", "small", `받은 팁: 엽전 ${res.tips}냥`),
    );
    for (const sk of fresh) c.append(h("p", "unlock", `${sk.icon} 새 인력거를 받았어요! ${sk.name} — ${sk.perkText}`));
    const saved = h("p", "sub", save ? "기록 저장 중…" : "이번 판은 기록을 저장하지 못했어요.");
    c.append(saved);
    c.append(this.skinPicker()); // 다시 하기 전에 탈 인력거를 고를 수 있게
    const again = h("button", "primary", "다시 하기");
    again.onclick = () => {
      this.hide();
      onAgain();
    };
    c.append(again);
    const tabsHolder = h("div");
    c.append(tabsHolder);
    if (save) {
      try {
        const r = await save;
        saved.textContent = `${name} 님 ${r.rank}위 · 최고 기록 ${formatMs(r.bestMs)}${r.isBest ? " (새 최고 기록!)" : ""}`;
      } catch (e) {
        saved.textContent = `기록을 저장하지 못했어요: ${(e as Error).message}`;
      }
    }
    tabsHolder.append(this.tabs(name, true));
  }
}

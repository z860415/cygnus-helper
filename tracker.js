// 技能倒數與提醒。規則跟 macro/skills.py 的 SkillTracker 相同，改一邊要記得改另一邊。
// 時間一律是秒，由呼叫端傳入 now。
(function (root) {
  "use strict";

  const SKILLS = [
    { name: "反盾", period: 80, lasts: 15 },
    { name: "變豬", period: 60, lasts: 0 },
    { name: "鎖潛", period: 90, lasts: 60 },
    { name: "活屍", period: 60, lasts: 10 },
    { name: "傳送", period: 90, lasts: 0 },
    { name: "米哈逸", period: 70, lasts: 10 },
  ];
  const HOLD = 10, LIT = 30, BURST = 30, MISSED = 15;
  const HP_GATES = [[50, 3, "快到 50%，準備鎖潛活屍"], [10, 6, "快到 10%，小心回血"]];
  const byName = new Map(SKILLS.map((s) => [s.name, s]));

  class Tracker {
    constructor() {
      this.cast = new Map();
      this.seen = new Map();
      this.warned = new Map();  // 已經提醒過的是哪一次施放
      this.gates = new Set();
      this.percent = null;
      this.belowHalf = false;
    }

    mark(name, now) { this.cast.set(name, now); }

    // 這一格看到的招式（可能包含不計時的），回傳新施放的
    feed(names, now) {
      const fresh = [];
      for (const name of names) {
        if (!byName.has(name)) continue;
        if (now - (this.seen.get(name) ?? -Infinity) > HOLD
            && now - (this.cast.get(name) ?? -Infinity) > LIT) {
          this.mark(name, now);
          fresh.push(name);
        }
        this.seen.set(name, now);
      }
      return fresh;
    }

    ages(now) {
      const out = {};
      for (const [name, cast] of this.cast) {
        const age = Math.floor((now - cast) * 10) / 10;  // 捨去，不然互傳會越推越早
        if (age <= byName.get(name).period + MISSED) out[name] = age;
      }
      return out;
    }

    merge(ages, now) {
      const fresh = [];
      for (const [name, age] of Object.entries(ages)) {
        const cast = now - age, mine = this.cast.get(name);
        if (mine === undefined || cast > mine + HOLD) {
          this.mark(name, cast);
          fresh.push(name);
        } else if (mine - HOLD <= cast && cast < mine) {
          if (this.warned.get(name) === mine) this.warned.set(name, cast);
          this.mark(name, cast);
        }
      }
      return fresh;
    }

    // 還剩幾秒：沒看過是 null，過了時間停在 0
    left(name, now) {
      return this.cast.has(name) ? Math.max(0, this.cast.get(name) + byName.get(name).period - now) : null;
    }

    activeLeft(name, now) {
      return this.cast.has(name) ? Math.max(0, this.cast.get(name) + byName.get(name).lasts - now) : 0;
    }

    due(lead, now) {
      const names = SKILLS.map((s) => s.name).filter((n) => {
        const left = this.left(n, now);
        return left && left <= lead && this.warned.get(n) !== this.cast.get(n);
      });
      for (const n of names) this.warned.set(n, this.cast.get(n));
      return names;
    }

    // 現在能不能打：{level: danger|warn|info|good, text}
    window(now) {
      const reflect = ["反盾", "米哈逸"].filter((n) => this.activeLeft(n, now) > 0);
      if (reflect.length) {
        const seconds = Math.ceil(Math.max(...reflect.map((n) => this.activeLeft(n, now))));
        return { level: "danger", text: `${reflect.join("、")}中，停手 ${seconds} 秒` };
      }
      const needed = this.belowHalf ? ["反盾", "變豬", "鎖潛"] : ["反盾", "變豬"];
      const unknown = needed.filter((n) => !this.cast.has(n));
      if (unknown.length) return { level: "info", text: `等${unknown.join("、")}施放` };

      const watched = ["反盾", "變豬", "鎖潛", "傳送"].filter((n) => this.cast.has(n)
        && !(n === "傳送" && now - this.cast.get(n) > byName.get(n).period + MISSED));
      const due = watched.filter((n) => this.left(n, now) <= 0);
      if (due.length) {
        return { level: "warn", text: `隨時會${due.slice(0, 2).join("、")}${due.length > 2 ? "等" : ""}` };
      }
      const seconds = Math.min(...watched.map((n) => this.left(n, now)));
      const good = seconds >= BURST;
      return { level: good ? "good" : "info", text: `${good ? "可爆發" : "可輸出"} ${Math.ceil(seconds)} 秒` };
    }

    // 只能餵女皇的血量。快到關卡時回傳要說的話，每次跌近只說一次
    hpAlert(percent) {
      const previous = this.percent;
      this.percent = percent;
      if (previous === null || Math.abs(previous - percent) > 5) return null;
      if (percent <= 50) this.belowHalf = true;
      else if (percent > 90) this.belowHalf = false;
      for (const [gate, lead, text] of HP_GATES) {
        if (percent > gate + lead + 5) this.gates.delete(gate);
        else if (percent <= gate + lead && !this.gates.has(gate)) {
          this.gates.add(gate);
          if (percent > gate) return text;
        }
      }
      return null;
    }
  }

  const api = { SKILLS, MISSED, Tracker };
  if (typeof module !== "undefined") module.exports = api;
  else root.BossTracker = api;
})(typeof self !== "undefined" ? self : this);

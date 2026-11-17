---
record_id: 261117-global-mode
session: Claude Code(Opus 5.5),2026-11-17(接續 [[261115-update-all-global-probe]])
date: 2026-11-17
repos: [flightwake]
tests: smoke 55 節全過(單獨執行,Python 3.12 在 PATH 前,exit 0,101 個 ok);本 repo doctor 失敗 0、提醒 0;三家真 CLI 在隔離 home 跑 global install → update → uninstall 皆 exit 0
prod_changes: none(未發版、未部署;Kai 本機的 ~/.claude、~/.codex、~/.gemini 沒有被寫入)
---

# 全域模式實作完成(未發版);TRAPS 壓實回 20 條,黃燈解除

**TL;DR**:計畫 B 的全域模式從設計稿變成程式:`npx flightwake global install|update|uninstall` 依語言產生三家的 plugin 並用各家工具安裝,
repo 用 `init --global` / `update --global` 就不再放 Claude Code 與 agy 的 skill 與 hook(Codex 的 hook 照舊留在 repo)。
接著 Kai 同意壓實 TRAPS(22 → 20 條 active),STATE 的黃燈只剩這個原因,已解除。

## 關鍵發現

1. **Claude Code 不需要 marketplace**:把 plugin 資料夾放進 `<CLAUDE_CONFIG_DIR 或 ~/.claude>/skills/flightwake/`,
   Claude Code 2.1.325 就以 `flightwake@skills-dir`(scope user、enabled)載入 4 個 skill 與 Stop、PreToolUse 兩個 hook
   (`claude plugin details` 實測)。改走這條,DECISIONS 2026-11-17。
2. **Codex 的本機 marketplace 可以重複安裝來刷新**:同版號重跑 `codex plugin add` 會把新內容寫進快取;升版號會換資料夾;
   `plugin remove` + `marketplace remove` 之後 config.toml 沒有殘留(codex 0.169.0,隔離 `CODEX_HOME`)。
3. **agy 用 `HOME` 就能隔離**:`agy plugin install/uninstall` 只動 `$HOME/.gemini/config/plugins`,重複 uninstall 也是 exit 0(agy 1.5.9)。
4. **repo 端看「這台機器」涵蓋哪些平台**,沒涵蓋就照常給 repo 一份(DECISIONS 2026-11-17);全域模式下 agy 沒有 repo hook 可供偵測,
   所以標記多記 `agents=`。設計與實作差異寫在 `docs/plans/global-mode.md`「實作時的調整」。

## 交付 / Commits

f4282e3..52fb93b(bd121d7 全域模式含 smoke 55 與文件;52fb93b TRAPS 壓實)

## 驗證證據

- smoke:55 節全過(新的第 55 節:用假的 codex/agy 指令記錄參數,測產生內容、Codex 只放 skill、`update --global` 拿掉 repo 那份且
  `.codex/hooks.json` 雜湊不變、沒全域的機器補回、`--no-global`、agy plugin hook 去重、`update --all` 刷新全域、uninstall 點名 repo)。
- 真 CLI(隔離的 `HOME`/`CODEX_HOME`/`CLAUDE_CONFIG_DIR`):install 後 `claude plugin details` 列 4 skill + 2 hook、`codex plugin list` 顯示
  `flightwake@flightwake-global installed, enabled` 且快取只有 `skills/`、`agy plugin list --json` 列 4 skill + `flightwake-state-check`;
  update exit 0;uninstall 後三家都清空。
- 只用 stdin 餵過 agy 的 plugin Stop hook(repo 有自己那份 → 無輸出;沒有 → `decision: continue`);**沒有在真的 agy/Codex session 裡跑過全域 plugin**。
- `traps stats`:20 條 active、19 條有錨點。

## 未完 / 交接

- 尚未在 Kai 本機實裝:`npx flightwake global install` 會寫 `~/.claude/skills/flightwake`、`~/.codex/config.toml`(marketplace 與 plugin 兩段)
  與 agy 的 plugin 資料夾,要先問 Kai。實裝後在三家各開一個新 session,確認 skill 叫得到、Claude Code/agy 的收尾提醒只響一次。
- 未發版(CHANGELOG `[Unreleased]`:update --all 與全域模式)。
- 待 Kai 決定:`setup` 要不要推薦全域模式(目前只能用旗標開)。
- Windows 上 `codex`/`agy` 以 `shell: true` 呼叫,未驗證。

<!-- flightwake TRAPS — 坑 registry。非顯而易見、會再咬人的事實。 -->
<!-- 條目採 OKF 式慣例:frontmatter 區塊 + 內文;可用 [[名稱]] 互連。新的加最上面。 -->
<!-- 時效:條目過時(功能合併/重構後不再成立)不刪 — status 改 superseded 並指向取代者;讀的人只信 active。 -->
<!-- 證據強度:confidence 標的是「根因」的把握度,不是症狀。**不對稱門檻**——拿這條論證
     「這樣會壞」probable 就夠(錯了只是多做防護);論證「這樣是安全的」必須 confirmed
     (錯了直接打到 prod 和使用者)。 -->

# 坑 Registry

---
name: {{kebab-case-slug}}
type: trap          # trap | gotcha | constraint
status: active      # active | superseded(過時不刪,改此欄並在內文指向 [[取代條目]] 或 record;
                    #   有另一條取代它時,再加一行 `superseded_by: <那一條的名稱>`)
confidence: suspected  # confirmed(受控實驗坐實:改變因 → 症狀跟著出現/消失,至少兩次;
                       #           非因果事實則為「窮盡查證 + 指得出一手來源」)
                       # probable(多次觀察一致,但沒做對照組)
                       # suspected(單次觀察,或「當下最像的解釋」)
                       # 未標此欄 = unknown(舊條目),讀的人比照 suspected 對待
tags: [{{標籤}}]
discovered: {{YYYY-MM-DD}}
paths: []          # 選填:這個坑相關的檔案,repo 相對路徑的 glob — 例如 ["src/db/**", "*.sql"]
commands: []       # 選填:這個坑相關的指令前綴 — 例如 ["npm run migrate"]。留空即可;
                   #   裝了 Claude Code mod 時,碰到相符的檔案或指令會把這條提示給 agent(每 session 一次)
# 選填,寫法和 OKF 相同(沒有真實內容可填的就不寫):
# generated: { by: "<工具>/<模型> 或 human:<代號>", at: "YYYY-MM-DDTHH:MM:SSZ" }   這份內容誰寫的、上次實質改動的時間
# verified: [{ by: "human:<代號>", at: "YYYY-MM-DDTHH:MM:SSZ" }]   每次重新查證這條仍成立,就加一筆
# stale_after: "YYYY-MM-DD"   這天起該重新查證——只在真的知道日期時填
# sources: [{ id: "docs", resource: "https://…", title: "…" }]   這條所依據的資料;內文用 [^docs] 引用
# resource: "https://…"   這條所講的那一個外部東西(某廠商的 API、某個工具)——多數條目沒有
# check: <名稱>   .flightwake/CHECKS.md 裡用來重查這條的條目(實驗性;`npx flightwake check run <名稱>`)
---

**症狀**:{{看到什麼(錯誤訊息/怪行為)——這欄永遠是事實,錯誤訊息照貼}}
**根因**:{{一句話。confidence 標的就是這一欄的把握度}}
**解法/繞法**:{{怎麼處理。非 confirmed 時只寫「繞法」,不寫「解法」,也不得當行為準則}}
**佐證**:{{commit/record 連結;標 confirmed 必須指得出受控實驗}}

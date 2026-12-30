<!-- flightwake CHECKS — 這個 repo 登記用來檢查自己的指令(實驗性)。每一條是一行指令,`npx flightwake check run <名稱>` 不經 shell 直接啟動它。 -->
<!-- 格式與 TRAPS 相同(frontmatter + 內文);內文要有 `Computation` 標題和一個程式碼區塊。說明:docs/okf.zh-TW.md「CHECKS.md」一節。 -->
<!-- 改動這裡的指令等於改動「什麼算通過」:先跟使用者確認,並更新 `generated`。 -->

# 檢查

---
name: unit-tests
runtime: argv
status: active
discovered: 2026-12-30
tags: [test]
generated: { by: "claude-code/fable-5.2", at: "2026-12-30T14:57:37Z" }
---
格式解析、輸出程式與 `check` 指令的單元測試(Node 內建的 test runner,零依賴)。

#### Computation

```
node --test "test/unit/*.test.mjs"
```

---
name: smoke
runtime: argv
status: active
discovered: 2026-12-30
tags: [test]
generated: { by: "claude-code/fable-5.2", at: "2026-12-30T14:33:28Z" }
---
安裝、更新、移除與各指令的端到端測試。PATH 最前面要有 Python 3.11 以上(見坑 [[smoke-needs-python-311]]);要跑好幾分鐘。

#### Computation

```
bash test/smoke.sh
```

---
name: doctor
runtime: argv
status: active
discovered: 2026-12-30
tags: [install]
generated: { by: "claude-code/fable-5.2", at: "2026-12-30T14:33:28Z" }
---
本 repo 自己的安裝結構檢查(唯讀)。

#### Computation

```
node bin/cli.mjs doctor
```

---
name: mod-tests
runtime: argv
status: active
discovered: 2026-12-30
tags: [test, mod]
generated: { by: "claude-code/fable-5.2", at: "2026-12-30T14:33:28Z" }
---
Claude Code mod 的測試(需要本機有 `claude` 指令)。

#### Computation

```
claude plugin test mods/flightwake
```

---
name: mod-validate
runtime: argv
status: active
discovered: 2026-12-30
tags: [test, mod]
generated: { by: "claude-code/fable-5.2", at: "2026-12-30T14:33:28Z" }
---
Claude Code mod 的靜態檢查(需要本機有 `claude` 指令)。

#### Computation

```
claude plugin validate --strict mods/flightwake
```

---
name: system-python-lacks-tomllib
runtime: argv
status: active
discovered: 2026-12-30
tags: [trap-recheck]
expect: { exit: 1, output: "No module named 'tomllib'" }
generated: { by: "claude-code/fable-5.2", at: "2026-12-30T14:33:28Z" }
---
坑 [[smoke-needs-python-311]] 的重查:macOS 內建的 `/usr/bin/python3` 還沒有 `tomllib`。通過代表那條坑仍然成立;沒通過代表系統的 Python 已經夠新,那條坑可以標 superseded。只在 macOS 有意義。

#### Computation

```
/usr/bin/python3 -c "import tomllib"
```

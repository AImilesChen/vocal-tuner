# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-17 · Review 维持免费先行；不能仅凭启售配置显示购买卡，需先核实对应套餐的结账、权益、续费与取消均受支持。 — why: 本轮只读核对未找到站点匹配的 Stripe 测试价格，现有 Worker 的权益读取也不能证明订阅全流程可用。 (from run_8231a0eb-cfc)

## Open issues
_(none yet)_

## Lessons
- 2026-12-12 · Validate both stopped pitch traces with a licensed voiced input; do not manufacture a pitch trace for unpitched microphone frames. — why: With identical timings on Chromium, VocalSet retained two traces; Chromium’s default fake microphone produced no clear pitch on Take 2 and correctly retained only Take 1. (from run_f2b44a3b-9b9)
- 2026-12-12 · 开麦是请求权限的可用动作；开始录次才需要已连接的麦克风。 — why: 把两个动作视为同一就绪状态会让首次来访者无法授权，或让无声输入看起来已有测量。 (from run_5f5f8fa6-142-design)

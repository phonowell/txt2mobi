# AGENTS.md

## 范围

- 功能限于本地 CLI 将 TXT / Markdown 小说和漫画图片目录转为 MOBI、同步到 Kindle。使用细节见 [使用说明](readme.md)。
- 缺少 `kindlegen` 或 Kindle 挂载时返回失败。孤儿清理直接按源目录和 Kindle 内容对账。

## 修改规则

- 三步及以上的任务先建并维护 `plans/task_plan_{suffix}.md`。将 `plans/`、`temp/`、`dist/` 和 `coverage/` 留在本地。
- 用最小、成批的改动完成任务。增删或重命名时，同步相关导出、脚本、测试和文档。
- 将 `try-catch` 用在边界 I/O、外部依赖和可恢复失败。出现五处及以上非空断言时，优先调整类型，禁止批量压制 lint。
- `pnpm-workspace.yaml` 的 `allowBuilds` 改动需用户确认。规则与实际行为冲突时，以代码和命令结果为准。

## 代码与验收

- `src/index.ts` 是 CLI 入口，`src/core/` 负责配置和转换，`src/utils/` 负责文件操作与同步，`tasks/` 和 `test/` 分别存放维护脚本和测试。
- NodeNext ESM 相对导入使用 `.js` 后缀。批量修复用 `pnpm task fix-extensions`。
- 漫画与小说并行准备。通过 `runConcurrent` 将单次运行的 kindlegen 并发限制为 3，图片与编码并发限制为 5。
- Vitest 按模块边界 mock，处理器共用 mock 位于 `test/processor-test-utils.ts`。
- 源码改动后运行 `pnpm check`，与 CI 一致。用 `pnpm lint` 自动修复和格式化，按需运行 `pnpm test`、`pnpm build` 或 `pnpm coverage`。

## 输出

- 直接给出结论和证据，两项及以上用列表。状态用 `✓/✗/→`，错误格式用 `✗ {位置}:{类型}`。

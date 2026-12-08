# Changelog

## 0.2.2

- 面向用户的品牌统一为 `BetterCounter`：命令分类、设置标题、面板/状态栏、通知提示；CSV 默认文件名改为 `bettercounter-*.csv`。仅保留对 JetBrains 原插件 Statistic 的引用。
- 默认排除更多常见目录：`vendor`、`.venv`、`coverage`、`.next`、`.nuxt`、`.gradle`、`.dart_tool`、`Pods`、`.terraform` 等，减少无关文件导致的统计偏差。
- 默认排除字体、音视频、压缩包、文档、编译产物等二进制扩展名（如 `ttf`、`woff2`、`mp3`、`pdf`、`dll`、`wasm`），避免二进制文件被当作文本读取而虚增行数。

## 0.2.1

- 扩展显示名改为 `BetterCounter`，Publisher 改为 `fireinrain`。
- 重新打包发布最终版图标：阶梯柱状图 + 向右上方的闪电箭头。

## 0.2.0

完全按 JetBrains Statistic 5.4.1 的反编译源码重写：

- 改为**按扩展名分组**，与原始插件一致（不再按 VS Code 语言分组）。
- Overview 表恢复原始 11 列：`Extension / Count / Size SUM / Size MIN / Size MAX / Size AVG / Lines / Lines MIN / Lines MAX / Lines AVG / Lines CODE`，并固定 `Total:` 汇总行。
- 为 `separateTabsFileTypes` 中的扩展名生成独立 Tab，列与原始文件类型表一致（8 列，含代码/注释/空行百分比）。
- 计数算法改为原始 `getLOCBean` 的逐行、语言无关实现：空行、`//`/`#`、`/* */`、`"""`、`'''`、`<!-- -->`，不解析字符串字面量。
- 恢复原始默认设置：排除扩展名、独立 Tab 扩展名、超大文件 50 MiB、单行 1 MiB，以及 `.idea`/`node_modules`/`__pycache__`/`.git`/`.svn`/`target`/生成文件等过滤项。
- CSV 表头与 `Total Statistics:` 汇总块与原始导出格式一致。
- 面板新增 `Refresh on selection`；双击 Overview 行切换 Tab 或选择该扩展名的文件。
- 状态栏改为显示总行数，可在设置中关闭。
- 配置键从 0.1.0 的 glob/语言模型迁移到原始插件的设置模型。
- 新增 GitHub Actions 自动发版工作流（推送 `v*` tag 时构建、打包并创建 GitHub Release；市场发布仍由本地手动完成）。
- 新增扩展图标（`icon.png`，128×128）：阶梯柱状图 + 向右上方的闪电箭头，源文件为 `media/icon.svg`。
- README 新增 VS Code Marketplace 发布说明。

## 0.1.0

- Initial release.
- Statistics per file type, folder and file.
- Code / comment / blank line classification with a language-aware lexer.
- Include / exclude globs, `.gitignore` and VS Code exclude support.
- Sortable, filterable webview with summary cards and distribution bars.
- CSV export.
- Status bar integration.
- Current file statistics command.

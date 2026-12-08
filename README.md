# BetterCounter

在 VS Code 中统计工作区的文件数量、大小和行数：按文件扩展名汇总文件数、总大小、总行数、代码行、注释行与空行，并支持导出 CSV。

![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.85-blue)

## 功能

- **Overview 总览**：按扩展名汇总文件数、大小（SUM / MIN / MAX / AVG）和行数（Lines / MIN / MAX / AVG / CODE），末尾固定 `Total:` 汇总行。
- **独立文件类型页签**：可为指定扩展名生成单独页签，查看每个文件的代码行、注释行、空行及各自占比。
- **排序**：点击任意表头排序，再次点击切换升降序。
- **快速打开**：双击 Overview 行切换到该类型的页签或文件列表；双击文件行直接打开文件。
- **CSV 导出**：导出 Overview 表格和 `Total Statistics:` 汇总。
- **状态栏**：显示总行数，点击即可打开面板（可在设置中关闭）。
- **大文件保护**：超过大小限制的文件仍计入文件数和大小，但不读取行数，并在表格中以浅红删除线标记。
- **灵活过滤**：按扩展名、目录名或目录路径排除，也可只统计指定扩展名；默认跳过 `node_modules`、`.git`、`.idea`、`target`、构建产物、依赖目录、缓存目录（`vendor`、`.venv`、`coverage`、`.next`、`.gradle` 等）等常见目录，避免把无关文件算进统计。

## 使用

通过命令面板（`Cmd/Ctrl+Shift+P`）运行：

| 命令 | 说明 |
| --- | --- |
| `BetterCounter: Show Statistics` | 打开统计面板 |
| `BetterCounter: Refresh` | 重新扫描工作区 |
| `BetterCounter: Export Statistics to CSV` | 导出 CSV |
| `BetterCounter: Refresh on Selection / Current File` | 统计当前文件；有选区时只统计选中内容 |
| `BetterCounter: Settings` | 打开设置 |

也可以点击状态栏右侧的总行数打开面板，或在编辑器右键菜单中选择「Refresh on Selection / Current File」。

## 设置

所有设置位于 `betterCounter` 配置节，在设置中搜索 `betterCounter` 即可。常用项：

| 设置 | 默认值 | 说明 |
| --- | --- | --- |
| `betterCounter.excludedFileTypes` | 常见二进制、压缩包和生成文件扩展名 | 不统计的扩展名 |
| `betterCounter.includedFileTypes` | `[]` | 非空时只统计这些扩展名，优先于排除列表 |
| `betterCounter.separateTabsFileTypes` | `java;xml;css;html;js;...` | 生成独立页签的扩展名 |
| `betterCounter.excludedDirectoryNames` | 常见依赖、构建、缓存和 IDE 目录 | 按目录名排除，支持 `*` 通配 |
| `betterCounter.excludedDirectories` | `[]` | 按路径排除（相对工作区或绝对路径） |
| `betterCounter.excludeCompilerOutput` | `true` | 排除 `out`、`bin`、`obj`、`build`、`dist` |
| `betterCounter.excludeNPMDirectory` | `true` | 排除 `node_modules` |
| `betterCounter.maxFileSizeMB` | `50` | 超过该大小的文件不读取行数；`0` 表示不限制 |
| `betterCounter.maxLineLengthMB` | `1` | 单行最大读取长度；`0` 表示不限制 |
| `betterCounter.activateWhenOpenProject` | `false` | 打开项目时自动显示面板 |
| `betterCounter.showStatusBar` | `true` | 显示状态栏行数 |

扩展名列表既可以直接填写数组，也接受分号分隔字符串（如 `java;js;ts`）。目录名列表默认包含 `vendor`、`.venv`、`coverage`、`.next`、`.nuxt`、`.gradle`、`.dart_tool`、`Pods`、`.terraform` 等；其余过滤项（`.git`、`.svn`、`__pycache__`、`target`、`package.json`、`R.java`、`*.min.js`、`*.min.css` 等）可在设置中查看和调整。

## 计数说明

- 按行统计，与语言无关，不解析字符串字面量。
- 空行计为空白行；以 `//`、`#` 开头或位于 `/* */`、`"""`、`'''`、`<!-- -->` 块中的行计为注释行；其余计为代码行。
- 支持 LF、CRLF 和单独 CR；文件末尾换行不会多算一行，空文件为 0 行。
- 按扩展名分组（小写）；`Dockerfile`、`Makefile` 等已知无扩展名文件按文件名分组。

## License

MIT

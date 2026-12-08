# BetterCounter for VS Code

把 JetBrains **Statistic** 插件（Tomas Topinka，v5.4.1）搬到 VS Code 的移植版。实现参考了插件的反编译源码：数据模型、表格列、默认设置、扩展名分组方式、逐行计数算法和 CSV 导出格式都尽量与原始实现保持一致。

![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.85-blue)

## 功能

- **Overview 表**：按文件扩展名汇总，列为
  `Extension / Count / Size SUM / Size MIN / Size MAX / Size AVG / Lines / Lines MIN / Lines MAX / Lines AVG / Lines CODE`。
- **每扩展名一个 Tab**：`separateTabsFileTypes` 中且确实存在的扩展名会得到独立页签，列为
  `Source File / Total Lines / Source Code Lines / Source Code Lines [%] / Comment Lines / Comment Lines [%] / Blank Lines / Blank Lines [%]`。
- **`Total:` 汇总行**：固定在每个表格末尾，排序时也不会移动。
- **Size 列**：与原始实现一致，界面显示整数 kB（`bytes / 1000` 截断）；CSV 中保留两位小数。
- **超大文件标记**：超过 `maxFileSizeMB` 的文件仍计入文件数量和大小，但不读取行数（LOC 为 0），行显示为浅红并带删除线。
- **排序**：点击任意表头排序，再次点击切换升降序。
- **打开文件**：双击 Overview 行——如果该扩展名有独立 Tab 就切换过去，否则弹出该扩展名下的文件列表；双击文件行直接打开文件。
- **工具栏**：Refresh / Export CSV / Refresh on selection / Settings。
- **CSV 导出**：与原始插件相同的表头、每扩展名一行，以及 `Total Statistics:` 汇总块。
- **状态栏**：显示总行数，点击打开面板（可在设置中关闭）。

## 安装 / 开发

```bash
npm install
npm run compile

# 打包 .vsix
npm run package

# 安装
code --install-extension better-counter-0.2.0.vsix
```

开发调试：用 VS Code 打开本目录，按 `F5` 启动 Extension Development Host，然后在命令面板运行 `BetterCounter: Show Statistics`。

## 使用

命令面板（`Cmd/Ctrl+Shift+P`）：

| 命令 | 说明 |
| --- | --- |
| `BetterCounter: Show Statistics` | 打开统计面板 |
| `BetterCounter: Refresh` | 重新扫描工作区 |
| `BetterCounter: Export Statistics to CSV` | 导出 CSV |
| `BetterCounter: Refresh on Selection / Current File` | 统计当前文件；有选区时只统计选中内容 |
| `BetterCounter: Settings` | 打开 BetterCounter 设置 |

也可以点击状态栏右侧的行数打开面板。

## 设置

所有设置都位于 `betterCounter` 配置节下（设置界面搜索 `BetterCounter` 即可）。

| 设置 | 默认值 | 说明 |
| --- | --- | --- |
| `betterCounter.excludedFileTypes` | `class;svn-base;svn-work;Extra;gif;png;jpg;jpeg;bmp;tga;tiff;ear;war;zip;jar;iml;iws;ipr;bz2;gz;pyc;ds_store` | 不统计的扩展名（原始默认值） |
| `betterCounter.includedFileTypes` | `[]` | 非空时只统计这些扩展名，优先于排除列表 |
| `betterCounter.separateTabsFileTypes` | `java;xml;css;html;js;properties;jsp;txt;php;php4;php5;phtml;inc;py;vue;kt` | 需要生成独立 Tab 的扩展名 |
| `betterCounter.excludedDirectoryNames` | 常见依赖、构建、缓存和 IDE 目录 | 按目录名排除，支持 `*` 通配，如 `generated*` |
| `betterCounter.excludedDirectories` | `[]` | 按路径排除（相对工作区或绝对路径） |
| `betterCounter.excludeCompilerOutput` | `true` | 排除编译/构建输出目录 |
| `betterCounter.excludeIdea9ArtifactDirectory` | `true` | 排除 `.idea` |
| `betterCounter.excludeNPMDirectory` | `true` | 排除 `node_modules` |
| `betterCounter.excludePackageJsonPackage` | `true` | 排除 `package.json` / `package-lock.json` |
| `betterCounter.excludePyCacheDirectory` | `true` | 排除 `__pycache__` |
| `betterCounter.excludeGitArtifactDirectory` | `true` | 排除 `.git` |
| `betterCounter.excludeSubversionArtifactDirectory` | `true` | 排除 `.svn` |
| `betterCounter.excludeAndroidRJavaFile` | `true` | 排除生成的 `R.java` |
| `betterCounter.excludeMinifiedJavascript` | `true` | 排除 `*.min.js` |
| `betterCounter.excludeMinifiedStyleSheet` | `true` | 排除 `*.min.css` |
| `betterCounter.excludeDotArtifactDirectory` | `false` | 排除所有以 `.` 开头的目录 |
| `betterCounter.excludeTargetDirectories` | `true` | 排除 `target` |
| `betterCounter.activateWhenOpenProject` | `false` | 打开项目时自动显示面板 |
| `betterCounter.maxFileSizeMB` | `50` | 超过该大小的文件不读取行数；`0` 表示不限制 |
| `betterCounter.maxLineLengthMB` | `1` | 单行最大读取长度；`0` 表示不限制 |
| `betterCounter.showStatusBar` | `true` | 显示状态栏行数 |

扩展名列表既可以直接填写数组，也接受原始插件那种分号分隔字符串（如 `java;js;ts`）。

## 计数规则

计数是对原始 `StatisticCalculationService.getLOCBean` 的忠实移植，**按行、与语言无关**，不解析字符串字面量。对每一行（先按 `maxLineLength` 截断，再 `trim`）：

1. 空行 → **Blank**。
2. 以 `//` 或 `#` 开头 → **Comment**。
3. 如果正处于块注释中 → **Comment**；若该行包含 `*/`、`"""`、`'''` 或 `-->` 则结束块注释。
4. 整行正好是 `"""` 或 `'''` → **Comment**，并进入块注释。
5. 同一行内成对的 `/* ... */`、`""" ... """`、`<!-- ... -->` → **Comment**。
6. 以 `/*`、`"""`、`<!--` 开头的多行注释 → **Comment**，并进入块注释。
7. 其余 → **Code**。

行分隔符支持 LF、CRLF 和单独的 CR；文件末尾的换行不会多算一行；空文件为 0 行。``const url = "http://x";`` 这种行会算作代码行，因为原始算法只看行首标记，不解析字符串。

## 扩展名与文件过滤

- 分组键是最后一个 `.` 后面的扩展名（小写），例如 `.ts` → `ts`。
- 没有点、但文件名（小写）属于 `dockerfile`、`makefile`、`jenkinsfile`、`vagrantfile` 等已知列表时，按文件名分组。
- `.DS_Store` 的扩展名是 `ds_store`，默认被排除。
- 生成文件 `*.g.dart`、`*.freezed.dart`、`*gr.dart`、`R.java`、`package.json`、`package-lock.json`、`*.min.js`、`*.min.css` 默认排除。
- 目录排除默认包含 `node_modules`、`.git`、`.svn`、`.idea`、`__pycache__`、`target`，以及编译器输出近似目录 `out`、`bin`、`obj`、`build`、`dist`。
- `excludedDirectoryNames` 还默认包含常见依赖、构建、缓存与 IDE 目录：`vendor`、`bower_components`、`.venv`、`venv`、`coverage`、`.next`、`.nuxt`、`.svelte-kit`、`.turbo`、`.gradle`、`.dart_tool`、`Pods`、`DerivedData`、`.terraform`、`tmp` 等。

## 与 JetBrains 原版的差异

- 原版是 IDE 工具窗口；这里是 VS Code 编辑器面板。
- 原版按 IDE 模块/内容根计算输出目录；VS Code 没有模块概念，因此 `excludeCompilerOutput` 近似为常见构建目录。
- 原版部分目录排除只作用于项目根目录；这里对任意深度生效（更符合 VS Code 工作区习惯）。
- 原版没有状态栏；这里额外提供可关闭的状态栏行数。
- Overview 的 `Total:` 行聚合方式与原始实现一致（各行的 MIN/MAX/AVG 也直接相加）；`Lines CODE` 为各扩展名代码行之和。

## 发布

### 一次性准备

1. **注册并创建 publisher**：登录 <https://marketplace.visualstudio.com/manage>，用 Microsoft 账号创建 publisher，记下 Publisher ID。
2. **填写清单**：仓库地址已配置为 `https://github.com/fireinrain/better-counter`，只需把 `package.json` 的 `publisher` 从占位值 `better-counter` 改成你的 Publisher ID：

   ```json
   {
     "publisher": "your-publisher-id"
   }
   ```

   市场页展示的简介来自 `README.md`，更新日志来自 `CHANGELOG.md`，许可证来自 `LICENSE`，请保持它们最新。
3. **创建 PAT（仅本地发布到市场时需要）**：进入 Azure DevOps → 右上角用户设置 → *Personal access tokens* → *New Token*：
   - Organization 选择 **All accessible organizations**；
   - Scopes 勾选 **Marketplace → Manage**；
   - 复制生成的 token（只显示一次）。

### 本地发布

```bash
# 登录（粘贴上面的 PAT）
npx vsce login your-publisher-id

# 打包并检查产物
npm run package

# 发布
npx vsce publish

# 也可以直接升版本并发布：patch / minor / major
npx vsce publish patch
```

不想用 `vsce login` 时，可用 `npx vsce publish -p <PAT>`。`vsce publish` 会把 `package.json` 的当前版本发到市场；发布后请打同名 tag（如 `v0.2.0`）并推送。

### 用 GitHub Actions 自动发版

仓库已包含 [`.github/workflows/release.yml`](.github/workflows/release.yml)。它**只负责构建、打包并生成 GitHub Release，不会发布到 VS Code 市场**；市场发布由你在本地手动完成。

- 推送 `v*` tag（如 `v0.2.0`）时自动执行：`npm ci` → 校验 tag 与 `package.json` 版本一致 → 编译 → 打包 `.vsix` → 上传构建产物 → 创建 GitHub Release 并附带 `.vsix`；
- 也可以在 Actions 页面手动触发 *Release* workflow 进行构建（手动触发不会创建 Release）。

触发自动发版：

1. 修改版本后提交：

   ```bash
   npm version patch --no-git-tag-version   # 或手动修改 package.json
   git add package.json package-lock.json
   git commit -m "chore: release v0.2.1"
   ```

2. 打 tag 并推送：

   ```bash
   git tag v0.2.1
   git push origin main --tags
   ```

   注意 tag 必须与 `package.json` 的 `version` 完全一致，否则 workflow 会直接失败。

3. 需要发布到市场时，在本地用 GitHub Release 里的 `.vsix` 或自行重新打包：

   ```bash
   npx vsce publish --packagePath better-counter-0.2.1.vsix
   ```

### 发布检查清单

- [ ] `package.json` 的 `publisher`、`version` 已更新，且 `repository` 正确
- [ ] `README.md`、`CHANGELOG.md`、`LICENSE` 为最新内容
- [ ] `npm run compile` 通过，`npm run package` 能生成 `.vsix`
- [ ] 本地安装 `.vsix` 验证功能正常
- [ ] tag（`vX.Y.Z`）与 `package.json` 版本一致
- [ ] 市场发布由本地执行，且 `vsce login` 或 `-p <PAT>` 可用

## License

MIT

# txt2mobi

在本地将 TXT、Markdown 小说和漫画图片目录转换为 MOBI，再同步到 Kindle。

## 快速开始

在仓库根目录操作。准备 Node.js 24 或更高版本、pnpm 和可运行的 `kindlegen`，挂载 Kindle 并确认能访问它的 `documents` 目录。按下文修改 `config.yaml`，然后运行以下命令。

```bash
pnpm install
pnpm start
```

## 配置

| 字段 | 用途 |
| --- | --- |
| `basic.kindlegen` | `kindlegen` 可执行文件路径 |
| `basic.documents` | Kindle 的 `documents` 路径 |
| `novel.storage` | 小说目录。将 `.txt` 或 `.md` 文件直接放在该目录下 |
| `novel.fileSize` | 分卷目标字数。Markdown 按完整块切分，超长块独占一卷 |
| `manga.storage` | 漫画目录。每个子目录对应一本漫画，内含 `.jpg`、`.jpeg` 或 `.png` |
| `manga.maxWidth` | 漫画图片的最大宽度，以像素计 |
| `manga.quality` | 漫画转为 JPEG 时的压缩质量 |

路径可以直接填写，也可以按平台填写，例如 `macos` 和 `windows`。CLI 从当前工作目录读取 `config.yaml`。

## 转换与同步

- 程序会规范化漫画目录名和小说文件名，去除保留字符后合并连续空白。小说只在内存中解码，保留源文件内容。优先读取 UTF-8，支持带 BOM 的 UTF-16，其余按 GB18030（含 GBK、GB2312）读取。解码失败会报错并跳过本轮清理。其他编码可能被误读，建议先转为 UTF-8。
- TXT 中的 `![说明](路径)` 按原文保留。需要嵌入插图时请使用 Markdown。
- Markdown 保留标题、强调、列表、引用、表格和代码块。相对路径引用的本地 PNG / JPEG 可嵌入，远程或缺失的插图显示替代文字。漫画目录名中的点会保留，例如 `Vol.1` 输出为 `Vol.1.mobi`。图片扩展名不区分大小写。漫画图片会按需旋转、缩放，再灰度化。
- 程序在 Kindle 的 `documents/.txt2mobi.json` 保存同步清单。每卷按排版后的正文和插图判断变化，漫画按顺序读取图片内容，并比较宽度和质量设置。只转换新增、变更、缺失或为空的卷，完整复制后才替换目标文件。
- **首次升级**时，旧版生成的非空 MOBI 和外部书籍都没有清单记录。同名时程序报错并保留原件。请先将冲突的 MOBI 备份到设备外再重跑，保留原有 `.sdr`。丢失清单时同样处理。多个源同名时，请修改源名称。
- 仅在转换无错误且两个源目录都可读时清理。空目录仍参与对账。漫画目录或小说文件的软链接暂时失效时，保留对应的漫画或小说分卷。只删除清单中本轮不再需要、内容与上次输出一致的 MOBI，包括缩卷后多出的分卷。保留所有 `.sdr` 和未登记的旧版 MOBI。漫画目录按完整名称匹配，`Book-02.extra` 不会阻止清理已缩卷的 `Book-02.mobi`。覆盖前也会核对原件，设备上被修改的非空文件不会被覆盖。
- 终端汇总已同步（含更新）、已存在和清理数量。命令遇到错误会给出诊断并返回退出码 `1`。

## 维护

单次运行最多同时执行 3 个 `kindlegen` 进程，漫画图片、Markdown 插图和小说分卷准备共用 5 个并发名额。

运行 `pnpm check` 检查代码、测试并构建。运行 `pnpm task` 可选择补全相对路径的导入后缀、格式化、统一换行符或升级未锁定版本的依赖。前两项默认处理 `src/`，也可指定文件，例如 `pnpm task fix-extensions test/file.clean.test.ts`。

## 项目链接

- [维护规则](AGENTS.md)
- [MIT 许可证](license.md)
- [问题反馈](https://github.com/phonowell/txt2mobi/issues)

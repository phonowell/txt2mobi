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

- 程序会规范化漫画目录名和小说文件名，并在需要时将小说源文件转为 UTF-8。可回退到 GB18030、GBK 和 GB2312。
- Markdown 保留标题、强调、列表、引用、表格和代码块。相对路径引用的本地 PNG / JPEG 可嵌入，远程或缺失的插图显示替代文字。漫画目录名中的点会保留，例如 `Vol.1` 输出为 `Vol.1.mobi`。图片扩展名不区分大小写。漫画图片会按需旋转、缩放，再灰度化。
- 完整复制后才会发布最终的 MOBI。重跑会跳过已存在的非空 MOBI，重新转换缺失或为空的分卷。输出同名时会报告涉及的源文件，修改其中一个源名称后可重跑。
- 转换无错误时会对账并**删除** Kindle 上没有对应源文件的 `.mobi`，以及没有对应 MOBI 的 `.sdr`。任一源目录缺失时跳过清理，仍可转换其余来源。空目录会参与对账。为保留旧版阅读记录，带点的漫画目录也会保留去掉最后一段点号后缀的旧书及其 `.sdr`，例如 `Vol.1` 对应的旧书 `Vol.mobi`。
- 终端汇总新增、已存在和清理数量。命令遇到错误会给出诊断并返回退出码 `1`。

## 维护

运行 `pnpm check` 检查代码、测试并构建。运行 `pnpm task` 可选择补全导入后缀、格式化、统一换行符或升级未锁定版本的依赖。前两项默认处理 `src/`，也可指定文件，例如 `pnpm task fix-extensions test/file.clean.test.ts`。

## 项目链接

- [维护规则](AGENTS.md)
- [MIT 许可证](license.md)
- [问题反馈](https://github.com/phonowell/txt2mobi/issues)

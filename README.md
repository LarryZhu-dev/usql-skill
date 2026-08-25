# use-usql

一个用于 Codex 的 PostgreSQL skill，通过 [usql](https://github.com/xo/usql) CLI 管理服务器 profile、发现数据库并执行 SQL。

本 skill 提供 Node.js 交互式 profile 管理器、依赖准备、连接测试、数据库发现和非交互式 SQL 执行。密码保存在操作系统密钥库中，不写入 profile 文件、命令参数、SQL 文件或日志。

[English version](README.en.md)

## 面向 AI 的安装提示词

将下面的提示词发送给 Codex 或其他 AI，让它在当前机器安装并初始化本 skill：

```text
请安装并初始化 GitHub 仓库 git@github.com:LarryZhu-dev/usql-skill.git 中的 use-usql skill。

要求：
1. 先判断当前操作系统和 Node.js 版本；缺少 Node.js 或版本不满足时，运行 skill 自带的平台安装脚本。
2. 检测 usql 是否已安装；如果没有，运行对应平台的安装器。安装器必须使用仓库内固定版本和 SHA-256 校验，不要从不明来源下载。
3. 安装 skill 的锁定 Node 依赖，然后启动平台配置向导。
4. 不要在聊天中询问、回显或记录数据库密码；密码只能由我在独立的终端向导中输入，并保存到操作系统密钥库。
5. 向导中 profile 只配置服务器和账号，不要求填写数据库名。配置完成后，如果我没有指定数据库，先发现该 profile 可访问的数据库，再让我选择或根据我的明确要求执行 SQL。
6. 不要把 profiles.json、node_modules、临时配置或任何凭据加入项目或 Git 提交。

请先执行安装和依赖检查；只有在准备成功后再打开可见的交互式向导，并告诉我向导所在窗口。
```

## 功能

- 创建、编辑和删除 PostgreSQL 服务器 profile，编辑完成后立即原子保存。
- 使用方向键选择 profile 和操作，按 `Esc` 返回。
- 重置密码时输入两次隐藏密码。
- 连接测试显示可取消的加载状态，并用颜色显示成功或失败。
- profile 不要求数据库名，适用于一个服务器包含多个数据库的场景。
- 通过 `--database` 为每次操作选择数据库，不回写 profile。

## 环境要求

- Node.js 20.17+、22.13+、23.5+ 或 24+
- Windows 或 Linux
- 首次安装 Node.js、usql 或 Node 依赖时需要网络访问

启动器会在检测不到 `usql` 时运行平台安装器，下载固定版本并校验 SHA-256 后再安装。Node 依赖从 `scripts/tui/package-lock.json` 安装。

## 安装并打开向导

将本仓库安装到 Codex skills 目录后，使用对应平台启动器。

### Windows

```powershell
& "$env:USERPROFILE\.codex\skills\use-usql\scripts\launch-setup-default.ps1"
```

启动器优先使用 PowerShell 7，不可用时回退到 Windows PowerShell。检测不到 `usql` 时会先运行 `install-windows.ps1`。

### Linux

```bash
~/.codex/skills/use-usql/scripts/launch-setup-linux.sh
```

检测不到 `usql` 时会先运行 `install-linux.sh`，然后打开 profile 管理器。密码只应在向导中输入，不要发送到聊天中。

## 数据库发现与查询

用户没有指定数据库时，先发现 profile 可访问的数据库：

```bash
node scripts/use-usql.mjs database list --profile dev
```

对明确指定的数据库执行查询：

```bash
node scripts/use-usql.mjs run \
  --profile dev \
  --database orders \
  --command "select 1"

node scripts/use-usql.mjs run \
  --profile dev \
  --database orders \
  --file query.sql
```

`--database` 只对当前操作生效，不会写回 profile。交互式 `usql` 会话默认不支持，以避免未过滤的终端流暴露连接信息。

## Profile 与密码存储

默认 profile 文件位置：

- Windows：`%APPDATA%\\use-usql\\profiles.json`
- Linux：`$XDG_CONFIG_HOME/use-usql/profiles.json`，未设置时为 `~/.config/use-usql/profiles.json`

可以用 `USE_USQL_PROFILES` 指定其他 profile 文件路径。JSON 只保存连接元数据；密码保存在操作系统密钥库的 `codex-usql` 服务下。credential 引用是内部映射，TUI 不会显示其名称。

## 安全注意事项

- 不要把数据库密码粘贴到 Codex 聊天中。
- 不要把密码放入 DSN、profile JSON、命令参数、SQL 文件或日志。
- Broker 会创建仅限当前用户访问的短生命周期 usql 配置，并在操作结束后删除。
- 同一操作系统用户下运行的 TUI 和 Broker 不是强隔离边界；生产环境请使用最小权限数据库账号。

## 目录结构

```text
SKILL.md                         Codex skill 指令
agents/openai.yaml               skill UI 元数据
scripts/tui/manager.mjs          交互式 profile 管理器
scripts/tui/broker.mjs           密钥库、DSN 和 usql Broker
scripts/use-usql.mjs             非交互式入口
scripts/launch-setup-*.sh|ps1    平台启动器
scripts/install-*.sh|ps1         Node.js 和 usql 安装准备
references/                      profile 与凭据说明
```

## 许可证

本仓库包含 usql 集成代码。usql CLI 本身请参阅上游 [许可证](https://github.com/xo/usql/blob/master/LICENSE)。

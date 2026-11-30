# 项目 Skills

这里存放 `/skills` 页面加载的项目级 skill。每个 skill 是一个目录，入口固定为 `SKILL.md`；正文作为 system prompt，`references/` 下的 Markdown 由用户在页面上勾选后追加到 system prompt。

浏览器只发文本，不执行 `scripts/`，也不提供搜索、子代理、文件写入或网络工具。

## 已安装

| 目录 | 来源 | 安装 commit | 许可 | 说明 |
| --- | --- | --- | --- | --- |
| `shendeng/` | <https://github.com/txga01Lwz/shendeng> | `08e41a08e86855d8d6ac68352c26bc88cbf20dde` | CC-BY-NC-4.0 | 神灯 · 东方心理学解题；非商用，保留署名 |
| `book-distiller/` | <https://github.com/AINoSleep/book-distiller-skill> | `51533aec5305ef3a82d427759d00b043ab04356a` | MIT | 炼金书 · 书籍蒸馏术；保留 `scripts/`、`examples/`，但不执行 |

安装日期：2026-11-30。两个目录都是浅克隆后去掉 `.git` 拷入的，外层仓库不会把它们当成 submodule。

## 目录约定

```
skills/
  README.md
  <skill-id>/
    SKILL.md
    references/**/*.md     # 可选
    scripts/               # 可选，只保留，不执行
    examples/              # 可选，加载器忽略
```

- 加载器只匹配 `skills/*/SKILL.md`，只认一层目录。
- `book-distiller/examples/influence-framework/SKILL.md` 是示例产物，不会出现在技能列表。
- `references/**/*.md` 按需加载，不进入首屏 bundle。
- 以 `_` 或 `.` 开头的目录不会被当作 skill（当前加载器用一层 glob，本身也不会匹配）。

## SKILL.md 格式

标准字段按原仓库读取：

```yaml
---
name: skill-id
description: 列表里展示的说明
license: MIT
metadata:
  displayName: 展示名称
---
正文，作为 system prompt。
```

项目额外支持以下可选字段：

| 字段 | 说明 |
| --- | --- |
| `inputs` | 参数表单：`key` / `label` / `type`（`text` / `textarea` / `number`）/ `required` / `placeholder` / `default` |
| `user` | user message 模板，支持 `{{变量}}` |
| `model` | 覆盖 `VITE_TEXT_MODEL` |
| `temperature` | 默认 0.7 |
| `maxTokens` | 默认 4096 |

规则：

- 有 `user` 模板时，表单按 `inputs` 渲染，user message 由模板生成。
- 有 `inputs` 但没有 `user` 时，user message 是各字段的“标签：值”列表。
- 两者都没有时，页面给一个必填的“任务 / 输入”多行框，内容直接作为 user message。
- `SKILL.md` 里提到“按需加载 references”时，纯文本端点无法自己读文件，需要用户在页面上勾选对应 reference。

## 更新

这两个目录没有保留 `.git`。更新时重新浅克隆到临时目录，核对 diff 后覆盖对应目录，并同步更新上面的 commit：

```bash
git clone --depth 1 <repo-url> /tmp/<skill-id>
rsync -a --exclude='.git' /tmp/<skill-id>/ skills/<skill-id>/
rm -rf /tmp/<skill-id>
```

## 许可

- `shendeng/`：CC-BY-NC-4.0，非商用，保留作者署名与许可文件。
- `book-distiller/`：MIT，保留许可文件。

项目本身的 MIT 许可不改变这两个目录各自的许可。

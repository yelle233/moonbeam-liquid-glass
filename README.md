# 液态玻璃 · Liquid Glass（MoonBeam 插件）

灵感源自 **Apple Liquid Glass** 光学材质语言的 MoonBeam（月光）外观主题插件（SDK v2），全面覆盖桌面端（Windows / macOS / Linux）与 Android 移动端。

## 核心特性

- **光学液态玻璃系统**：为顶栏、书架浮动侧栏、筛选胶囊、阅读器抽屉与悬浮窗、划词浮窗、模态框、移动端底栏与底部表单注入多层高光折边、饱和磨砂与空气感阴影。
- **4 套光学玻璃材质**：
  - **自适应微光（Adaptive）**：自动贴合 MoonBeam 当前 5 套纸张预设与任意强调色，浅/深色双模自适应。
  - **清透水晶（Crystal）**：高饱和通透折射玻璃，边界高光更锐利。
  - **冰川晴蓝（Glacier）**：冷冽清澄的苹果天青雾感。
  - **黑曜烟晶（Obsidian）**：低反光深邃烟熏晶体质感。
- **阅读清晰度优先**：正文阅读纸面默认保持高对比纯纸面以确保护眼可读性；同时可在设置面板或快捷命令中随时开启「阅读纸面轻度透光」。
- **壁纸插件友好**：自动识别官方 `moonbeam-custom-backgrounds` 插件（`data-mbbg-shelf` / `data-mbbg-reader`），存在自定义壁纸时自动让出底层画布，令壁纸透出柔和液态玻璃质感。
- **完整无障碍与跨端优化**：
  - 原生响应系统 `prefers-reduced-transparency: reduce` 与 `prefers-reduced-motion: reduce`，并在设置面板内置「减弱透明模式」开关。
  - Android 端自动限制磨砂半径上限并关闭悬停光斑计算，兼顾流畅度与安全区边距。
- **无痕卸载**：停用或卸载插件时自动清理全部 `data-mblg*` 属性、`--mblg-*` CSS 变量与事件监听，不污染宿主状态。

## 文件结构

```text
moonbeam-liquid-glass/
├── manifest.json         # SDK v2 清单（最小权限：ui:styles, ui:panel, ui:commands）
├── main.js               # 光学参数运行时、设置面板、快捷命令与完整卸载清理
├── styles.css            # 桌面端 + 移动端自适应液态玻璃样式表
├── cover.webp            # 16:9 封面图（1280×720，≤ 512 KiB）
├── preview.html          # 独立可交互 MoonBeam 主题模拟器（仅用于本地调试预览）
└── scripts/
    ├── validate.mjs      # 清单、权限、CSS 作用域与生命周期自动化校验
    └── build-zip.mjs     # 打包标准 MoonBeam 安装包 dist/moonbeam-liquid-glass-v1.0.0.zip
```

## 本地校验与打包

```bash
node scripts/validate.mjs
node scripts/build-zip.mjs
```

打包完成后会生成 `dist/moonbeam-liquid-glass-v1.0.0.zip`（仅包含插件运行时所需的 `manifest.json`、`main.js`、`styles.css`、`cover.webp`）。

## 在 MoonBeam 中安装

1. 打开 MoonBeam → **设置 → 插件 → 本地安装 ZIP 插件**。
2. 选择 `dist/moonbeam-liquid-glass-v1.0.0.zip` 导入并启用。
3. 点击插件卡片右侧齿轮图标打开 **「液态玻璃外观」** 面板，即可实时预览并调节材质、模糊半径、通透度、边缘高光与无障碍选项。

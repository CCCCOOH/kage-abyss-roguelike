# 影渊咒印 · KAGE ABYSS

一款风格高度统一的俯视角像素动作肉鸽（Roguelike）弹幕游戏，基于 **Vite + TypeScript + HTML5 Canvas** 构建。**全部美术、UI、字体、音效与配乐均源自 itch.io 免费资源包，零代码合成音效。**

---

## 实机演示截图

### 标题界面（3 名可选角色 · 3 档难度 · 新手引导开关）
![标题界面](docs/screenshots/01_title.png)

### 忍宗师父 NPC 实战新手引导（RPG 对话框 + 高清悬浮按键提示）
![新手引导实机演示](docs/screenshots/02_tutorial_master.png)

### 激战房间（360° 射击 · 居合弹反 · 影步闪避 · 封闭铁门）
![激战房间实机演示](docs/screenshots/03_combat.png)

### 隐秘库探索（动态小地图 · 金币与灵能护盾补给）
![隐秘库实机演示](docs/screenshots/04_special.png)

### 构筑面板（实时属性 · 忍法共鸣 · 遗物图鉴）
![构筑面板实机演示](docs/screenshots/05_build_modal.png)

---

## 核心特色

- **360° 双模式战斗 & 爽快手感**
  - `WASD` 移动 + `鼠标左键` 360° 自由射击（保留 `↑↓←→` 经典四向射击）
  - `Space` / `Shift` / `右键` **影步闪避**：无敌帧 + 残影，**穿过敌弹触发“完美闪避”慢动作与暴击加成**
  - `F` **居合弹反**：可将敌人弹幕以高伤暴击反弹回去，并可劈碎罐箱
  - `E` / `Q` **主动秘宝技**：雷鸣卷轴 / 碎时沙漏 / 绯炎爆阵 / 神露葫芦
  - `B` **忍爆弹**：爆破清群、炸碎罐箱、留下持久焦痕
- **3 名特色角色**
  - **疾风忍 · 影**：高机动，影步闪避留下自动射击的影分身
  - **绯刃侍 · 雷**：自带护盾与 1 次穿透，强化居合弹反
  - **狐火巫 · 灵**：灵弹自带追踪弧线，配备碎时沙漏掌控节奏
- **循序渐进的随机地牢**
  - 3 大风格化主题层：**幽暗古寺** → **绯红地牢** → **寒霜深渊**，通关后可继续进入**无尽渊狱**
  - 按房间深度（BFS 步数）与楼层递进缩放敌人强度，前哨房间零精英、无突袭增援，深入后逐步解锁精英与第二波增援
  - 特殊房间：**秘宝殿 (`★`)** 三选一圣物、**行商阁 (`$`)** 金币采购、**血月坛 (`†`)** 献祭生命上限换禁忌 S 级遗物、**隐秘库 (`?`)** 丰厚宝藏
  - **4 位多阶段首领**：巨竹魔神、绯红天狗·修罗、霜渊妖灵·极夜、独眼修罗王
- **26 件遗物 & 6 套忍法共鸣**
  - 支持多重射击、墙壁折镜反弹、穿透障碍、狐火追踪、月牙回旋、鬼火爆炸、连锁闪电、冰缓/灼烧/剧毒、环绕灵镖、击杀爆镖、影步爆雷等叠加效果
  - 同时凑齐特定组合即可觉醒共鸣：**雷狐天罚、万花镜刃、冰爆炼狱、碎星狂岚、修罗收割、风暴剑舞**
- **正统 RPG 新手引导**
  - 起点房间站有「忍宗师父」NPC，通过像素头像 RPG 对话框 + 屏幕空间高清按键气泡引导你打碎罐箱、施展影步、现场弹反金色练习灵弹（零伤害），完成后奖励护盾与金币；也可随时穿过发光门跳过教学。
- **100% 真实音频采样（零合成）**
  - 通过 Web Audio `AudioBuffer` 播放真实 `.wav` / `.ogg` 文件，带轻微音高与音量随机抖动，代码中**零 `OscillatorNode` / 零程序合成波形**。

---

## 操作说明

| 按键 | 功能 |
| --- | --- |
| `WASD` | 移动 |
| `鼠标左键` / `↑↓←→` | 射击 |
| `Space` / `Shift` / `右键` | 影步闪避（穿弹触发完美闪避） |
| `F` | 居合弹反（反弹敌弹 / 劈罐） |
| `E` / `Q` | 释放主动秘宝技 |
| `B` | 放置忍爆弹 |
| `Tab` / `Esc` | 暂停 / 查看当前构筑 |
| `M` | 静音开关 |

---

## 本地运行

```bash
npm install
npm run dev
```

打开浏览器访问 `http://localhost:5173/` 即可游玩。

构建生产版本：

```bash
npm run build
npm run preview
```

---

## 目录结构

```text
├── index.html              # 页面入口与 HUD / RPG 对话框 DOM
├── src/
│   ├── main.ts             # 启动入口、UI 绑定、角色与难度选择
│   ├── style.css           # 统一暗金像素风样式
│   └── game/
│       ├── types.ts        # 类型定义
│       ├── data.ts         # 角色、遗物、共鸣、怪物、首领、难度与主题层配置
│       ├── dungeon.ts      # 随机地牢与 BFS 渐进深度生成
│       ├── engine.ts       # 核心战斗模拟、AI、弹反、新手引导状态机
│       ├── renderer.ts     # 像素渲染、房间缓存、光照、小地图与高清提示气泡
│       ├── audio.ts        # 纯真实文件 Web Audio 音频管理器
│       └── assets.ts       # 图像资源预加载
├── public/assets/          # 精选自 itch.io 的美术、UI、字体、音效与配乐
└── docs/screenshots/       # README 实机演示截图
```

---

## 素材致谢（itch.io）

- **美术、UI、字体**：[Ninja Adventure - Asset Pack](https://pixel-boy.itch.io/ninja-adventure-asset-pack) by pixel-boy (CC0)
- **音效采样**：[Minifantasy - Dungeon Audio Pack](https://leohpaz.itch.io/minifantasy-dungeon-sfx-pack) & [RPG Essentials SFX - Free!](https://leohpaz.itch.io/rpg-essentials-sfx-free) by Leohpaz
- **背景配乐**：[Pink Bloom Synthwave Music Pack](https://davidkbd.itch.io/pink-bloom-synthwave-music-pack) by DavidKBD & [FREE Music Loop Bundle](https://tallbeard.itch.io/music-loop-bundle) by Tallbeard Studios

> 如需替换为本地自定义音乐（如自行购买的 OST），直接覆盖 `public/assets/audio/music/` 下的同名 `.ogg` 文件即可。

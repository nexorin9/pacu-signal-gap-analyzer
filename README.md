# PACU床头监护断点检测与信息瓶颈量化系统

## 项目简介

本系统对接手术室末段监护数据与PACU入室护理记录，检测全身麻醉患者从手术室转运到PACU过程中的信息断点（监护高频趋势线消失、护理记录只保留离散值），用SPC（统计过程控制）量化信息瓶颈严重程度，输出交接改进建议和CLI告警报告与Web可视化看板。

## 核心功能

- **信号断点检测**：识别监护趋势突然变为常数的时间点
- **SPC告警引擎**：基于EWMA控制图的多指标联合监控
- **信息瓶颈量化**：0-10分制量化转运过程中的信息丢失严重程度
- **CLI告警报告**：彩色输出的命令行分析工具
- **Web可视化看板**：实时展示患者状态、断点时间线和告警面板

## 技术架构

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   手术室监护    │ ──▶ │  数据适配层    │ ──▶ │  信号处理层     │
│   高频数据     │     │  JSON适配器    │     │  CUSUM/Page-H. │
└─────────────────┘     └─────────────────┘     └────────┬────────┘
                                                         │
┌─────────────────┐     ┌─────────────────┐     ┌────────▼────────┐
│   Web可视化     │ ◀── │   API服务       │ ◀── │  SPC告警引擎   │
│   实时看板     │     │  Express+WS     │     │  EWMA控制图    │
└─────────────────┘     └─────────────────┘     └─────────────────┘
```

## 安装

### Python依赖

```bash
pip install -r requirements.txt
```

### Node.js依赖

```bash
npm install
```

## 使用示例

### CLI分析单个患者

```bash
python src/python/cli.py analyze --patient P001
```

### 批量分析

```bash
python src/python/cli.py batch
```

### 导出报告

```bash
python src/python/cli.py export --format csv
```

### 启动Web服务

```bash
npm start
```

服务启动后访问：http://localhost:3000/index.html

### Web界面功能模块

| 模块 | 说明 |
|------|------|
| 患者列表 | 显示所有已分析患者，支持按严重程度筛选 |
| 监护信号图 | 展示手术室末段高频监护数据（心率、血压、SpO2、EtCO2），标注断点位置 |
| SPC控制图 | EWMA控制图可视化，含上下控制限和超限点标记 |
| 断点时间线 | 时间轴形式展示各断点位置及严重程度评分 |
| 告警面板 | 实时显示SPC告警，按严重程度着色，支持WebSocket推送 |

### WebSocket实时推送

启用WebSocket后，新的SPC告警会自动推送到前端看板，无需刷新页面。

```javascript
// 前端连接示例
const ws = new WebSocket('ws://localhost:3000/ws');
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.type === 'alert') {
    console.log('新告警:', msg.payload);
  }
};
```

## 目录结构

```
pacu-signal-gap-analyzer/
├── data/                    # 数据目录
│   ├── or_signal.json      # 手术室监护数据
│   └── pacu_record.json     # PACU入室记录
├── src/
│   ├── python/             # Python分析引擎
│   └── ts/                 # TypeScript API服务
├── README.md
└── requirements.txt
```

## 项目相关

- 技术栈：Python + TypeScript/Node.js
- 适用场景：手术室PACU转运质控、护理交接管理、信息瓶颈分析

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |

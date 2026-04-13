# PACU Bedside Monitor Signal Gap Detection and Information Bottleneck Quantification System

## Project Overview

This system interfaces operating room terminal monitor data with PACU admission nursing records, detecting information breakpoints during the transfer of general anesthesia patients from the OR to PACU (where high-frequency monitoring trend lines disappear and nursing records retain only discrete values). It uses SPC (Statistical Process Control) to quantify the severity of information bottlenecks, outputting handover improvement suggestions along with CLI alert reports and a web-based visualization dashboard.

## Core Features

- **Signal Breakpoint Detection**: Identifies time points where monitoring trends suddenly become constant values
- **SPC Alert Engine**: Multi-index joint monitoring based on EWMA control charts
- **Information Bottleneck Quantification**: 0-10 score quantifying the severity of information loss during transfer
- **CLI Alert Reports**: Colorful command-line analysis tool
- **Web Visualization Dashboard**: Real-time display of patient status, breakpoint timelines, and alert panels

## Technical Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   OR Monitor    │ ──▶ │  Data Adapter   │ ──▶ │ Signal Processing│
│   High-Freq Data│     │  JSON Adapter   │     │  CUSUM/Page-H. │
└─────────────────┘     └─────────────────┘     └────────┬────────┘
                                                         │
┌─────────────────┐     ┌─────────────────┐     ┌────────▼────────┐
│   Web Dashboard │ ◀── │   API Service   │ ◀── │  SPC Alert Engine│
│   Real-time     │     │  Express+WS    │     │  EWMA Control   │
└─────────────────┘     └─────────────────┘     └─────────────────┘
```

## Installation

### Python Dependencies

```bash
pip install -r requirements.txt
```

### Node.js Dependencies

```bash
npm install
```

## Usage Examples

### CLI: Analyze Single Patient

```bash
python src/python/cli.py analyze --patient P001
```

### Batch Analysis

```bash
python src/python/cli.py batch
```

### Export Report

```bash
python src/python/cli.py export --format csv
```

### Start Web Service

```bash
npm start
```

After starting, access: http://localhost:3000/index.html

### Web Interface Modules

| Module | Description |
|--------|-------------|
| Patient List | Displays all analyzed patients, supports filtering by severity |
| Monitor Signal Chart | Shows OR terminal high-frequency monitoring data (HR, BP, SpO2, EtCO2), marks breakpoint locations |
| SPC Control Chart | EWMA control chart visualization with upper/lower control limits and out-of-limit markers |
| Breakpoint Timeline | Timeline view of all breakpoints and severity scores |
| Alert Panel | Real-time SPC alerts, color-coded by severity, supports WebSocket push |

### WebSocket Real-time Push

When WebSocket is enabled, new SPC alerts are automatically pushed to the frontend dashboard without page refresh.

```javascript
// Frontend connection example
const ws = new WebSocket('ws://localhost:3000/ws');
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.type === 'alert') {
    console.log('New alert:', msg.payload);
  }
};
```

## Directory Structure

```
pacu-signal-gap-analyzer/
├── data/                    # Data directory
│   ├── or_signal.json      # Operating room monitor data
│   └── pacu_record.json     # PACU admission records
├── src/
│   ├── python/             # Python analysis engine
│   └── ts/                 # TypeScript API service
├── README.md
└── requirements.txt
```

## Project Details

- Tech Stack: Python + TypeScript/Node.js
- Applicable Scenarios: OR to PACU transfer quality control, nursing handover management, information bottleneck analysis

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |

/**
 * PACU Signal Gap Analyzer - 批量生成50个患者模拟数据
 * 用于多患者并发分析验证
 */

const fs = require('fs');
const path = require('path');

// 项目根目录
const projectRoot = path.resolve(__dirname, '..');
const dataDir = path.join(projectRoot, 'data', 'patients');

// 场景配置（加权分布：正常40%，轻度25%，中度15%，重度12%，极端8%）
const SCENARIOS = ['normal', 'normal', 'normal', 'normal',  // 40% normal
                   'mild', 'mild', 'mild',                   // 25% mild (actually 30% so adjust)
                   'moderate', 'moderate',                   // 15% moderate
                   'severe', 'severe',                       // 12% severe
                   'extreme'];                                // 8% extreme

const SCENARIO_WEIGHTS = {
  normal: 0.40,
  mild: 0.25,
  moderate: 0.15,
  severe: 0.12,
  extreme: 0.08
};

const SURGERY_TYPES = [
  '腹腔镜胆囊切除术', '腹腔镜阑尾切除术', '乳腺改良根治术',
  '甲状腺全切除术', '结肠癌根治术', '胃癌根治术',
  '直肠癌根治术', '前列腺癌根治术', '子宫全切除术', '肺癌根治术'
];

const ANESTHESIA_TYPES = [
  '全凭静脉麻醉（TIVA）', '静吸复合麻醉',
  '硬膜外麻醉+全麻复合', '全身麻醉+神经阻滞', '支气管麻醉'
];

// ============ 辅助函数 ============

function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}

function randomInt(min, max) {
  return Math.floor(randomBetween(min, max + 1));
}

function choice(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateBaseValues() {
  return {
    heart_rate: randomBetween(65, 95),
    systolic_bp: randomBetween(100, 140),
    diastolic_bp: randomBetween(60, 90),
    spo2: randomBetween(96, 100),
    etco2: randomBetween(35, 45),
    resp_rate: randomBetween(12, 20),
    temp: randomBetween(36.2, 37.0)
  };
}

function addNoise(value, noiseLevel = 0.02) {
  return value * (1 + randomBetween(-noiseLevel, noiseLevel));
}

function getGapPoints(scenario) {
  const scenarios = {
    normal: [],
    mild: [{ start: 900, end: 930 }],
    moderate: [
      { start: 600, end: 640 },
      { start: 1200, end: 1260 }
    ],
    severe: [
      { start: 300, end: 360 },
      { start: 720, end: 780 },
      { start: 1080, end: 1140 },
      { start: 1440, end: 1500 },
      { start: 1620, end: 1680 }
    ],
    extreme: [
      { start: 180, end: 300 },
      { start: 480, end: 600 },
      { start: 720, end: 840 },
      { start: 960, end: 1080 },
      { start: 1200, end: 1320 },
      { start: 1440, end: 1560 }
    ]
  };
  return scenarios[scenario] || [];
}

function isInGapZone(sequence, gapPoints) {
  return gapPoints.some(gap => gap.start <= sequence && sequence <= gap.end);
}

function generateGapPoint(currentValues) {
  const gapValues = {};
  for (const key of Object.keys(currentValues)) {
    if (key === 'spo2') {
      gapValues[key] = Math.random() > 0.5 ? currentValues[key] : randomBetween(85, 95);
    } else if (key === 'heart_rate') {
      gapValues[key] = Math.random() > 0.5 ? currentValues[key] : currentValues[key] * randomBetween(0.7, 0.9);
    } else if (key === 'etco2') {
      gapValues[key] = Math.random() > 0.5 ? currentValues[key] : currentValues[key] * randomBetween(0.5, 0.8);
    } else {
      gapValues[key] = currentValues[key];
    }
  }
  return gapValues;
}

function selectScenario() {
  const r = Math.random();
  let cumulative = 0;
  for (const [scenario, weight] of Object.entries(SCENARIO_WEIGHTS)) {
    cumulative += weight;
    if (r <= cumulative) return scenario;
  }
  return 'normal';
}

// ============ 数据生成器 ============

function generateORSignal(patientId, scenario) {
  const surgeryType = choice(SURGERY_TYPES);
  const anesthesiaType = choice(ANESTHESIA_TYPES);
  const startTime = new Date(Date.now() - 35 * 60 * 1000);
  const duration = 30 * 60;

  const baseValues = generateBaseValues();
  const gapPoints = getGapPoints(scenario);
  const records = [];

  for (let i = 0; i < duration; i++) {
    const timestamp = new Date(startTime.getTime() + i * 1000);
    const inGap = isInGapZone(i, gapPoints);

    const record = {
      timestamp: timestamp.toISOString(),
      patient_id: patientId,
      surgery_type: surgeryType,
      anesthesia_type: anesthesiaType,
      sequence: i
    };

    if (inGap) {
      const gapValues = generateGapPoint(baseValues);
      for (const key of Object.keys(baseValues)) {
        record[key] = Math.round(addNoise(gapValues[key], 0.005) * 100) / 100;
      }
    } else {
      for (const key of Object.keys(baseValues)) {
        let noiseLevel = 0.02;
        if (key === 'spo2') noiseLevel = 0.01;
        if (key === 'heart_rate') noiseLevel = 0.03;
        record[key] = Math.round(addNoise(baseValues[key], noiseLevel) * 100) / 100;
      }
    }

    records.push(record);
  }

  return {
    patient_id: patientId,
    surgery_type: surgeryType,
    anesthesia_type: anesthesiaType,
    scenario,
    start_time: startTime.toISOString(),
    duration_seconds: duration,
    sampling_rate_hz: 1,
    data_points: records.length,
    records
  };
}

function generatePACURecord(patientId, scenario) {
  const pacuAdmissionTime = new Date();

  const generatePainScore = () => randomInt(0, 6);

  const generateCriticalValues = () => ({
    heart_rate: Math.round(randomBetween(65, 100)),
    systolic_bp: Math.round(randomBetween(100, 150)),
    diastolic_bp: Math.round(randomBetween(60, 95)),
    spo2: Math.round(randomBetween(92, 100) * 10) / 10,
    resp_rate: Math.round(randomBetween(12, 22)),
    temp: Math.round(randomBetween(36.0, 37.2) * 10) / 10,
    etco2: Math.random() > 0.3 ? Math.round(randomBetween(32, 48)) : null
  });

  const generateConsciousnessLevel = () => {
    const levels = ['清醒', '嗜睡', '朦胧', '浅昏迷', '深昏迷'];
    const weights = [0.5, 0.25, 0.15, 0.07, 0.03];
    let r = Math.random();
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) return levels[i];
    }
    return levels[0];
  };

  const generateAirwayStatus = () => ({
    type: choice(['气管插管', '喉罩', '面罩', '鼻导管', '自主呼吸']),
    position: choice(['居中', '左偏', '右偏']),
    secretion: choice(['无', '少量', '中等', '大量']),
    异常描述: ''
  });

  const generateSkinStatus = () => ({
    color: choice(['正常', '苍白', '潮红', '发绀', '黄疸']),
    temperature: choice(['温暖', '冰凉', '发热']),
    integrity: choice(['完整', '破损', '压疮']),
    异常描述: ''
  });

  const generateIVAccess = () => {
    const numLines = randomInt(1, 3);
    const lines = [];
    for (let i = 0; i < numLines; i++) {
      lines.push({
        位置: choice(['左上肢', '右上肢', '左下肢', '右下肢', '颈静脉']),
        类型: choice(['留置针', '中心静脉', 'PICC']),
        通畅度: choice(['通畅', '欠通畅', '阻塞']),
        液体: choice(['乳酸钠林格', '生理盐水', '羟乙基淀粉', '葡萄糖'])
      });
    }
    return lines;
  };

  const generateDrains = () => {
    const drainTypes = ['腹腔引流', '盆腔引流', '切口引流', '导尿', '胃管', '胸腔引流'];
    const numDrains = randomInt(0, 4);
    const drains = [];
    for (let i = 0; i < Math.min(numDrains, drainTypes.length); i++) {
      drains.push({
        类型: drainTypes[i],
        位置: `部位${randomInt(1, 5)}`,
        通畅度: choice(['通畅', '欠通畅', '阻塞']),
        引流量: Math.random() > 0.3 ? Math.round(randomBetween(0, 200)) : 0
      });
    }
    return drains;
  };

  const generateNursingNotes = () => {
    const notes = [
      '患者神志清醒，配合良好',
      '生命体征平稳',
      '术后镇痛效果满意',
      '引流管通畅',
      '皮肤完整无压疮',
      '静脉通路通畅',
      '遵医嘱给予抗感染治疗',
      '持续心电监护'
    ];

    if (scenario === 'mild') {
      notes.push('转运过程中有轻微SpO2波动，已自行恢复');
    } else if (scenario === 'moderate') {
      notes.push('转运过程中发现监护信号中断约5分钟，已记录');
      notes.push('患者入室时SpO2偏低，已给予面罩吸氧');
    } else if (scenario === 'severe') {
      notes.push('转运延迟约15分钟');
      notes.push('入室时SpO2明显下降，持续低流量吸氧');
      notes.push('监护数据有多处缺失，已在护理记录中标注时间点');
    } else if (scenario === 'extreme') {
      notes.push('转运过程多次中断');
      notes.push('入室时意识状态较差，持续监测');
      notes.push('监护信号严重缺失，数据完整性存疑');
    }
    return notes;
  };

  const generateComplications = () => {
    const complications = [];
    if (['mild', 'moderate', 'severe', 'extreme'].includes(scenario)) {
      complications.push('术后恶心呕吐风险');
    }
    if (['moderate', 'severe', 'extreme'].includes(scenario)) {
      complications.push('低氧血症');
    }
    if (['severe', 'extreme'].includes(scenario)) {
      complications.push('转运相关不良事件');
    }
    if (scenario === 'extreme') {
      complications.push('数据记录不完整');
    }
    return complications;
  };

  const getTransportNotes = () => ({
    normal: '转运顺利，生命体征平稳',
    mild: '转运过程平稳，有轻微颠簸',
    moderate: '转运过程中监护信号曾短暂中断',
    severe: '转运延迟，监护信号多次中断',
    extreme: '转运严重延迟，监护数据大量缺失'
  })[scenario] || '';

  const getSignalCompleteness = () => ({
    normal: 0.99,
    mild: 0.95,
    moderate: 0.85,
    severe: 0.70,
    extreme: 0.50
  })[scenario] || 1.0;

  const getMissingIntervals = () => ({
    normal: [],
    mild: [{ start: 15, end: 15.5 }],
    moderate: [
      { start: 10, end: 10.7 },
      { start: 20, end: 21 }
    ],
    severe: [
      { start: 5, end: 6 },
      { start: 12, end: 13 },
      { start: 18, end: 19 },
      { start: 24, end: 25 },
      { start: 27, end: 28 }
    ],
    extreme: [
      { start: 3, end: 5 },
      { start: 8, end: 10 },
      { start: 12, end: 14 },
      { start: 16, end: 18 },
      { start: 20, end: 22 },
      { start: 24, end: 26 }
    ]
  })[scenario] || [];

  const getQualityIssues = () => ({
    normal: [],
    mild: ['信号有轻微噪声'],
    moderate: ['信号有中断', '部分数值异常'],
    severe: ['信号多次中断', '数值异常较多', '时间戳不连续'],
    extreme: ['信号严重缺失', '数据完整性差', '无法追溯']
  })[scenario] || [];

  const transportDuration = randomInt(3, 25);

  return {
    patient_id: patientId,
    pacu_admission_time: pacuAdmissionTime.toISOString(),
    scenario,
    admission_assessment: {
      pain_score: generatePainScore(),
      critical_values: generateCriticalValues(),
      consciousness: generateConsciousnessLevel(),
      airway: generateAirwayStatus(),
      skin: generateSkinStatus(),
      iv_access: generateIVAccess(),
      drains: generateDrains()
    },
    nursing_notes: generateNursingNotes(),
    complications: generateComplications(),
    transport_info: {
      from_or_time: new Date(pacuAdmissionTime.getTime() - transportDuration * 60 * 1000).toISOString(),
      to_pacu_time: pacuAdmissionTime.toISOString(),
      transport_duration_minutes: transportDuration,
      transport_personnel: choice(['护士A+医生B', '护士C+护工D', '护士E+医生F']),
      transport_equipment: ['监护仪', '氧气枕', '输液泵'],
      transport_notes: getTransportNotes()
    },
    data_quality: {
      or_signal_completeness: getSignalCompleteness(),
      manual_record_count: randomInt(3, 8),
      missing_intervals: getMissingIntervals(),
      quality_issues: getQualityIssues()
    }
  };
}

// ============ 主函数 ============

function main() {
  const count = parseInt(process.argv[2]) || 50;
  console.log(`PACU Signal Gap Analyzer - 批量数据生成 (${count}个患者)`);
  console.log('='.repeat(50));

  // 确保 data/patients/ 目录存在
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
    console.log(`创建目录: ${dataDir}`);
  }

  // 生成 count 个患者数据
  const startTime = Date.now();
  for (let i = 1; i <= count; i++) {
    const patientId = `P${String(i).padStart(3, '0')}`;
    const scenario = selectScenario();

    if (i % 10 === 0) {
      console.log(`生成中... ${i}/${count}`);
    }

    // 生成手术室监护数据
    const orSignal = generateORSignal(patientId, scenario);
    const orFilePath = path.join(dataDir, `or_signal_${patientId}.json`);
    fs.writeFileSync(orFilePath, JSON.stringify(orSignal, null, 2), 'utf-8');

    // 生成 PACU 护理记录
    const pacuRecord = generatePACURecord(patientId, scenario);
    const pacuFilePath = path.join(dataDir, `pacu_record_${patientId}.json`);
    fs.writeFileSync(pacuFilePath, JSON.stringify(pacuRecord, null, 2), 'utf-8');
  }

  const duration = ((Date.now() - startTime) / 1000).toFixed(2);

  console.log('='.repeat(50));
  console.log(`数据生成完成！`);
  console.log(`生成患者数: ${count}`);
  console.log(`耗时: ${duration}秒`);
  console.log(`输出目录: ${dataDir}`);

  // 统计场景分布
  const scenarioCount = {};
  for (let i = 1; i <= count; i++) {
    const patientId = `P${String(i).padStart(3, '0')}`;
    const orFilePath = path.join(dataDir, `or_signal_${patientId}.json`);
    try {
      const data = JSON.parse(fs.readFileSync(orFilePath, 'utf-8'));
      scenarioCount[data.scenario] = (scenarioCount[data.scenario] || 0) + 1;
    } catch (e) {
      // ignore
    }
  }
  console.log('\n场景分布:');
  for (const [scenario, cnt] of Object.entries(scenarioCount)) {
    console.log(`  ${scenario}: ${cnt} (${((cnt / count) * 100).toFixed(1)}%)`);
  }
}

main();
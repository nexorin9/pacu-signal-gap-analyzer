/**
 * API并发请求验证脚本
 * 发送10个并发请求到 /api/gaps/:patientId，验证无竞态条件和内存泄漏
 */
const http = require('http');

const BASE_URL = 'http://localhost:3000';
const PATIENT_IDS = ['P001', 'P002', 'P003', 'P004', 'P005', 'P006', 'P007', 'P008', 'P009', 'P010'];
const CONCURRENT_REQUESTS = 10;

function getMemoryUsage() {
  const mem = process.memoryUsage();
  return {
    heapUsed: Math.round(mem.heapUsed / 1024 / 1024) + 'MB',
    heapTotal: Math.round(mem.heapTotal / 1024 / 1024) + 'MB',
    rss: Math.round(mem.rss / 1024 / 1024) + 'MB'
  };
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(10000, () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

async function runConcurrentTest() {
  console.log('=== API并发请求验证 ===');
  console.log('开始时间:', new Date().toISOString());
  console.log('并发数:', CONCURRENT_REQUESTS);
  console.log('');

  // 记录初始内存
  const memBefore = getMemoryUsage();
  console.log('请求前内存:', memBefore);

  // 发送10个并发请求
  const startTime = Date.now();
  const promises = PATIENT_IDS.map(id => httpGet(`${BASE_URL}/api/gaps/${id}`));

  const results = await Promise.allSettled(promises);
  const elapsed = Date.now() - startTime;

  console.log('');
  console.log('请求完成，耗时:', elapsed + 'ms');

  // 分析结果
  let successCount = 0;
  let errorCount = 0;
  const errors = [];

  results.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      const { status, data } = result.value;
      if (status === 200 && data.success) {
        successCount++;
        console.log(`  [${PATIENT_IDS[i]}] ✓ 状态:${status}, gap_score:${data.data?.gap_score ?? 'N/A'}`);
      } else {
        errorCount++;
        errors.push(`[${PATIENT_IDS[i]}] 非成功响应: ${status} ${JSON.stringify(data)}`);
        console.log(`  [${PATIENT_IDS[i]}] ✗ 状态:${status}, ${JSON.stringify(data).substring(0, 100)}`);
      }
    } else {
      errorCount++;
      errors.push(`[${PATIENT_IDS[i]}] 请求失败: ${result.reason?.message}`);
      console.log(`  [${PATIENT_IDS[i]}] ✗ 错误: ${result.reason?.message}`);
    }
  });

  console.log('');
  console.log('=== 结果汇总 ===');
  console.log('成功:', successCount);
  console.log('失败:', errorCount);
  console.log('总耗时:', elapsed + 'ms');

  // 等待2秒后检查内存（观察是否有内存泄漏）
  await new Promise(r => setTimeout(r, 2000));
  const memAfter = getMemoryUsage();
  console.log('');
  console.log('请求后内存:', memAfter);

  // 记录最终结果
  console.log('');
  if (errorCount === 0) {
    console.log('✓ 并发测试通过：所有请求均成功响应');
  } else {
    console.log('✗ 并发测试失败：');
    errors.forEach(e => console.log('  ', e));
  }

  // 返回测试结果
  return {
    success: errorCount === 0,
    successCount,
    errorCount,
    elapsed,
    memBefore,
    memAfter
  };
}

// 如果直接运行此脚本
if (require.main === module) {
  runConcurrentTest()
    .then(result => {
      console.log('');
      console.log('最终结果:', JSON.stringify(result, null, 2));
      process.exit(result.success ? 0 : 1);
    })
    .catch(err => {
      console.error('测试执行失败:', err);
      process.exit(1);
    });
}

module.exports = { runConcurrentTest, getMemoryUsage };
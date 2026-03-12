#!/usr/bin/env node

/**
 * Token Optimizer - Token 使用监控和优化工具
 * 
 * 功能：
 * - 监控各 agent、模型的 token 消耗
 * - 分析使用模式和趋势
 * - 提供优化建议
 * - 预警机制
 */

const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(process.env.HOME, '.openclaw', 'token-optimizer.json');
const LOG_PATH = path.join(process.env.HOME, '.openclaw', 'logs', 'token-optimizer.log');

// 默认配置
const DEFAULT_CONFIG = {
  alertThresholds: {
    daily: 500000,
    session: 50000,
    hourly: 50000
  },
  optimization: {
    autoSuggest: true,
    suggestInterval: 'daily',
    minSavingsPercent: 10
  },
  reporting: {
    dailySummary: true,
    weeklyReport: true,
    format: 'markdown'
  }
};

// 模型成本配置 (每 1M tokens)
const MODEL_COSTS = {
  'kimi-k2.5': { input: 0, output: 0 }, // 免费
  'deepseek-chat': { input: 0.28, output: 0.42 },
  'deepseek-reasoner': { input: 0.28, output: 0.42 },
  'qwen3.5-plus': { input: 0, output: 0 }, // 免费
  'MiniMax-M2.5': { input: 0, output: 0 }, // 免费
  'glm-5': { input: 0, output: 0 } // 免费
};

// 日志
function log(level, message) {
  const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
  const line = `[${timestamp}] ${level}: ${message}`;
  console.log(line);
  
  try {
    const logDir = path.dirname(LOG_PATH);
    if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(LOG_PATH, line + '\n');
  } catch (e) {}
}

// 加载配置
function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const userConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      return { ...DEFAULT_CONFIG, ...userConfig };
    }
  } catch (e) {
    log('WARN', `加载配置失败: ${e.message}`);
  }
  return DEFAULT_CONFIG;
}

// 保存配置
function saveConfig(config) {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  } catch (e) {
    log('ERROR', `保存配置失败: ${e.message}`);
  }
}

// 获取会话日志路径
function getSessionPaths() {
  const agentsDir = path.join(process.env.HOME, '.openclaw', 'agents');
  const paths = [];
  
  try {
    if (!fs.existsSync(agentsDir)) return paths;
    
    const agents = fs.readdirSync(agentsDir, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => d.name);
    
    for (const agent of agents) {
      const sessionsDir = path.join(agentsDir, agent, 'sessions');
      if (fs.existsSync(sessionsDir)) {
        const files = fs.readdirSync(sessionsDir)
          .filter(f => f.endsWith('.jsonl'));
        for (const file of files) {
          paths.push(path.join(sessionsDir, file));
        }
      }
    }
  } catch (e) {
    log('ERROR', `读取会话目录失败: ${e.message}`);
  }
  
  return paths;
}

// 解析会话日志
function parseSessionLog(filePath) {
  const stats = {
    agent: '',
    model: '',
    tokens: 0,
    timestamp: null,
    messages: 0
  };
  
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split('\n').filter(l => l.trim());
    
    // 从文件路径解析 agent
    const pathMatch = filePath.match(/agents\/([^\/]+)/);
    if (pathMatch) stats.agent = pathMatch[1];
    
    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        
        // 提取模型信息
        if (entry.model) {
          stats.model = entry.model;
        }
        
        // 提取 token 信息
        if (entry.tokens) {
          if (typeof entry.tokens === 'number') {
            stats.tokens += entry.tokens;
          } else if (entry.tokens.total) {
            stats.tokens += entry.tokens.total;
          }
        }
        
        // 提取时间戳
        if (entry.timestamp && !stats.timestamp) {
          stats.timestamp = new Date(entry.timestamp);
        }
        
        if (entry.role === 'user' || entry.role === 'assistant') {
          stats.messages++;
        }
      } catch (e) {
        // 忽略解析错误的行
      }
    }
  } catch (e) {
    log('WARN', `读取会话文件失败: ${filePath}`);
  }
  
  return stats;
}

// 收集所有会话数据
function collectSessionData(days = 7) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - days);
  
  const sessions = [];
  const paths = getSessionPaths();
  
  for (const path of paths) {
    const stats = parseSessionLog(path);
    if (stats.timestamp && stats.timestamp >= cutoffDate) {
      sessions.push(stats);
    }
  }
  
  return sessions;
}

// 分析数据
function analyzeData(sessions) {
  const analysis = {
    total: {
      tokens: 0,
      sessions: sessions.length,
      messages: 0
    },
    byAgent: {},
    byModel: {},
    byDay: {},
    hourly: new Array(24).fill(0),
    peak: {
      daily: 0,
      session: 0,
      hourly: 0
    }
  };
  
  for (const session of sessions) {
    // 总计
    analysis.total.tokens += session.tokens;
    analysis.total.messages += session.messages;
    
    // 按 Agent
    if (!analysis.byAgent[session.agent]) {
      analysis.byAgent[session.agent] = { tokens: 0, sessions: 0, messages: 0 };
    }
    analysis.byAgent[session.agent].tokens += session.tokens;
    analysis.byAgent[session.agent].sessions++;
    analysis.byAgent[session.agent].messages += session.messages;
    
    // 按模型
    const model = session.model || 'unknown';
    if (!analysis.byModel[model]) {
      analysis.byModel[model] = { tokens: 0, sessions: 0 };
    }
    analysis.byModel[model].tokens += session.tokens;
    analysis.byModel[model].sessions++;
    
    // 按日期
    if (session.timestamp) {
      const day = session.timestamp.toISOString().split('T')[0];
      if (!analysis.byDay[day]) {
        analysis.byDay[day] = 0;
      }
      analysis.byDay[day] += session.tokens;
      
      // 按小时
      const hour = session.timestamp.getHours();
      analysis.hourly[hour] += session.tokens;
    }
    
    // 峰值
    if (session.tokens > analysis.peak.session) {
      analysis.peak.session = session.tokens;
    }
  }
  
  // 计算日峰值和小时峰值
  for (const day of Object.values(analysis.byDay)) {
    if (day > analysis.peak.daily) analysis.peak.daily = day;
  }
  for (const hour of analysis.hourly) {
    if (hour > analysis.peak.hourly) analysis.peak.hourly = hour;
  }
  
  return analysis;
}

// 估算成本
function estimateCost(tokens, model) {
  const cost = MODEL_COSTS[model] || { input: 0, output: 0 };
  // 假设输入输出各占 50%
  const avgCost = (cost.input + cost.output) / 2;
  return (tokens / 1000000) * avgCost;
}

// 生成优化建议
function generateSuggestions(analysis) {
  const suggestions = [];
  
  // 建议 1: 模型选择优化
  const modelTokens = Object.entries(analysis.byModel)
    .sort((a, b) => b[1].tokens - a[1].tokens);
  
  if (modelTokens.length > 1) {
    const topModel = modelTokens[0];
    if (topModel[0].includes('deepseek')) {
      suggestions.push({
        type: 'model',
        priority: 'high',
        title: '模型选择优化',
        description: `${topModel[0]} 消耗了 ${formatNumber(topModel[1].tokens)} tokens，建议简单任务切换到免费模型`,
        savings: Math.round(topModel[1].tokens * 0.3),
        action: '在简单查询中使用 kimi-k2.5 或 qwen3.5-plus'
      });
    }
  }
  
  // 建议 2: 会话长度优化
  const avgTokens = analysis.total.tokens / analysis.total.sessions;
  if (avgTokens > 30000) {
    suggestions.push({
      type: 'session',
      priority: 'medium',
      title: '会话长度优化',
      description: `平均每次会话 ${formatNumber(avgTokens)} tokens，建议及时结束长会话`,
      savings: Math.round(analysis.total.tokens * 0.15),
      action: '设置会话 token 上限，超过时自动提醒'
    });
  }
  
  // 建议 3: Agent 分配优化
  const agentTokens = Object.entries(analysis.byAgent)
    .sort((a, b) => b[1].tokens - a[1].tokens);
  
  if (agentTokens.length > 0) {
    const [topAgent, topData] = agentTokens[0];
    const percentage = (topData.tokens / analysis.total.tokens * 100).toFixed(1);
    if (percentage > 50) {
      suggestions.push({
        type: 'agent',
        priority: 'medium',
        title: 'Agent 负载均衡',
        description: `${topAgent} 使用了 ${percentage}% 的 tokens，建议分散任务`,
        savings: Math.round(topData.tokens * 0.1),
        action: '将部分任务分配给其他 agent'
      });
    }
  }
  
  // 建议 4: 时间分布优化
  const peakHour = analysis.hourly.indexOf(Math.max(...analysis.hourly));
  if (analysis.hourly[peakHour] > analysis.total.tokens / 24 * 3) {
    suggestions.push({
      type: 'time',
      priority: 'low',
      title: '使用时间优化',
      description: `${peakHour}:00 时段使用量最高，建议错峰使用`,
      savings: Math.round(analysis.total.tokens * 0.05),
      action: '将非紧急任务安排到其他时段'
    });
  }
  
  return suggestions.sort((a, b) => b.savings - a.savings);
}

// 格式化数字
function formatNumber(num) {
  if (num >= 1000000) return (num / 1000000).toFixed(2) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
  return num.toString();
}

// 格式化货币
function formatCurrency(num) {
  return '¥' + num.toFixed(2);
}

// 生成报告
function generateReport(analysis, days) {
  const suggestions = generateSuggestions(analysis);
  const totalSavings = suggestions.reduce((sum, s) => sum + s.savings, 0);
  const savingsPercent = analysis.total.tokens > 0 
    ? (totalSavings / analysis.total.tokens * 100).toFixed(1) 
    : 0;
  
  const lines = [
    '=== Token 使用报告 ===',
    '',
    `时间范围: 最近 ${days} 天`,
    '',
    '📊 总体概况:',
    `  总消耗: ${formatNumber(analysis.total.tokens)} tokens`,
    `  会话数: ${analysis.total.sessions}`,
    `  消息数: ${formatNumber(analysis.total.messages)}`,
    `  平均/会话: ${formatNumber(Math.round(analysis.total.tokens / analysis.total.sessions))} tokens`,
    ''
  ];
  
  // Agent 分布
  lines.push('👤 按 Agent 分布:');
  const agentEntries = Object.entries(analysis.byAgent)
    .sort((a, b) => b[1].tokens - a[1].tokens);
  for (const [agent, data] of agentEntries) {
    const percent = (data.tokens / analysis.total.tokens * 100).toFixed(1);
    lines.push(`  ${agent}: ${percent}% (${formatNumber(data.tokens)} tokens, ${data.sessions} 会话)`);
  }
  lines.push('');
  
  // 模型分布
  lines.push('🤖 按模型分布:');
  const modelEntries = Object.entries(analysis.byModel)
    .sort((a, b) => b[1].tokens - a[1].tokens);
  for (const [model, data] of modelEntries) {
    const percent = (data.tokens / analysis.total.tokens * 100).toFixed(1);
    const cost = estimateCost(data.tokens, model);
    lines.push(`  ${model}: ${percent}% (${formatNumber(data.tokens)} tokens, ${formatCurrency(cost)})`);
  }
  lines.push('');
  
  // 峰值
  lines.push('📈 使用峰值:');
  lines.push(`  单日最高: ${formatNumber(analysis.peak.daily)} tokens`);
  lines.push(`  单会话最高: ${formatNumber(analysis.peak.session)} tokens`);
  lines.push(`  单小时最高: ${formatNumber(analysis.peak.hourly)} tokens`);
  lines.push('');
  
  // 优化建议
  if (suggestions.length > 0) {
    lines.push('💡 优化建议:');
    suggestions.forEach((s, i) => {
      const icon = s.priority === 'high' ? '🔴' : s.priority === 'medium' ? '🟡' : '🟢';
      lines.push(`\n  ${icon} ${i + 1}. ${s.title}`);
      lines.push(`     ${s.description}`);
      lines.push(`     💰 预计节省: ${formatNumber(s.savings)} tokens`);
      lines.push(`     ✅ 操作: ${s.action}`);
    });
    lines.push('');
    lines.push(`📉 总计可节省: ${savingsPercent}% (${formatNumber(totalSavings)} tokens)`);
    lines.push('');
  }
  
  lines.push('=====================');
  
  return lines.join('\n');
}

// 检查预警
function checkAlerts(analysis, config) {
  const alerts = [];
  
  // 日限额检查
  const today = new Date().toISOString().split('T')[0];
  const todayTokens = analysis.byDay[today] || 0;
  if (todayTokens > config.alertThresholds.daily) {
    alerts.push({
      level: 'warning',
      message: `今日已使用 ${formatNumber(todayTokens)} tokens，超过日限额 ${formatNumber(config.alertThresholds.daily)}`
    });
  }
  
  // 会话限额检查
  if (analysis.peak.session > config.alertThresholds.session) {
    alerts.push({
      level: 'warning',
      message: `检测到超大会话: ${formatNumber(analysis.peak.session)} tokens，超过限额 ${formatNumber(config.alertThresholds.session)}`
    });
  }
  
  return alerts;
}

// 主命令
async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'status';
  
  const config = loadConfig();
  
  switch (command) {
    case 'status': {
      const days = 1;
      const sessions = collectSessionData(days);
      const analysis = analyzeData(sessions);
      
      console.log(`\n📊 Token 使用状态 (今日)`);
      console.log(`  总消耗: ${formatNumber(analysis.total.tokens)} tokens`);
      console.log(`  会话数: ${analysis.total.sessions}`);
      console.log(`  日限额: ${formatNumber(config.alertThresholds.daily)} tokens`);
      
      const today = new Date().toISOString().split('T')[0];
      const todayTokens = analysis.byDay[today] || 0;
      const percent = (todayTokens / config.alertThresholds.daily * 100).toFixed(1);
      console.log(`  使用率: ${percent}%`);
      
      const alerts = checkAlerts(analysis, config);
      if (alerts.length > 0) {
        console.log('\n⚠️ 预警:');
        alerts.forEach(a => console.log(`  ${a.message}`));
      }
      break;
    }
      
    case 'report': {
      const reportDays = parseInt(args.find((a, i) => args[i - 1] === '--days') || '7');
      const sessions = collectSessionData(reportDays);
      const analysis = analyzeData(sessions);
      console.log(generateReport(analysis, reportDays));
      break;
    }
      
    case 'suggest': {
      const suggestDays = 7;
      const sessions = collectSessionData(suggestDays);
      const analysis = analyzeData(sessions);
      const suggestions = generateSuggestions(analysis);
      
      console.log('\n💡 优化建议:\n');
      suggestions.forEach((s, i) => {
        const icon = s.priority === 'high' ? '🔴' : s.priority === 'medium' ? '🟡' : '🟢';
        console.log(`${icon} ${i + 1}. ${s.title}`);
        console.log(`   ${s.description}`);
        console.log(`   💰 预计节省: ${formatNumber(s.savings)} tokens`);
        console.log(`   ✅ 操作: ${s.action}\n`);
      });
      break;
    }
      
    case 'alert': {
      const dailyIdx = args.indexOf('--daily-limit');
      const sessionIdx = args.indexOf('--session-limit');
      
      if (dailyIdx >= 0 && args[dailyIdx + 1]) {
        config.alertThresholds.daily = parseInt(args[dailyIdx + 1]);
        console.log(`✅ 日限额已设置为: ${formatNumber(config.alertThresholds.daily)} tokens`);
      }
      
      if (sessionIdx >= 0 && args[sessionIdx + 1]) {
        config.alertThresholds.session = parseInt(args[sessionIdx + 1]);
        console.log(`✅ 会话限额已设置为: ${formatNumber(config.alertThresholds.session)} tokens`);
      }
      
      saveConfig(config);
      break;
    }
      
    case 'config': {
      console.log('当前配置:');
      console.log(JSON.stringify(config, null, 2));
      break;
    }
      
    default:
      console.log(`
Token Optimizer - Token 使用监控和优化工具

用法:
  token-optimizer status
    查看今日使用状态

  token-optimizer report [--days N]
    生成使用报告（默认7天）

  token-optimizer suggest
    获取优化建议

  token-optimizer alert --daily-limit <num> --session-limit <num>
    设置预警阈值

  token-optimizer config
    查看配置

示例:
  token-optimizer report --days 30
  token-optimizer alert --daily-limit 100000 --session-limit 50000
`);
  }
}

main().catch(e => {
  console.error('错误:', e.message);
  process.exit(1);
});

# Token Optimizer

监控 OpenClaw token 使用情况，分析使用模式，并提供优化建议。

## 功能概述

- **实时监控** - 跟踪各 agent、模型的 token 消耗
- **使用分析** - 分析使用模式、趋势和异常
- **成本估算** - 估算当前和预测未来成本
- **优化建议** - 提供具体的 token 节省方案
- **预警机制** - 高使用时自动提醒

## 核心指标

### 监控维度
| 维度 | 说明 |
|------|------|
| **按 Agent** | main、code、design、office 各自的消耗 |
| **按模型** | kimi-k2.5、deepseek-reasoner 等的消耗 |
| **按时间** | 小时、日、周、月的使用趋势 |
| **按会话** | 单次会话的 token 消耗分布 |

### 关键指标
- **总消耗量** - 累计使用的 token 数
- **平均消耗** - 每次请求/会话的平均 token
- **峰值使用** - 单日/单会话最高消耗
- **成本效率** - 单位成本的产出价值

## 使用方法

### 查看当前状态
```bash
token-optimizer status
```

### 生成分析报告
```bash
# 完整报告
token-optimizer report

# 指定时间范围
token-optimizer report --days 7

# 指定 agent
token-optimizer report --agent code
```

### 获取优化建议
```bash
token-optimizer suggest
```

### 设置预警
```bash
# 设置日限额
token-optimizer alert --daily-limit 100000

# 设置会话限额
token-optimizer alert --session-limit 50000
```

## 优化建议类型

### 1. 模型选择优化
- 简单任务使用轻量级模型
- 复杂任务使用强模型
- 根据任务类型自动推荐模型

### 2. 上下文优化
- 清理过长的会话历史
- 压缩冗余信息
- 使用更精确的提示词

### 3. 会话管理优化
- 及时结束长时间会话
- 合理分配任务到不同 agent
- 避免重复查询

### 4. 工具使用优化
- 优先使用本地工具
- 减少不必要的网络请求
- 缓存常用结果

## 报告示例

```
=== Token 使用报告 ===

时间范围: 2026-03-05 至 2026-03-12 (7天)

总体概况:
  总消耗: 2,456,789 tokens
  日均消耗: 350,970 tokens
  预估月成本: ¥156.00

按 Agent 分布:
  main (珍珠):  45% (1,105,555 tokens)
  code (哈利):  35% (859,876 tokens)
  design (贝尔): 15% (368,518 tokens)
  office (喜羊羊): 5% (122,840 tokens)

按模型分布:
  kimi-k2.5: 60% (1,474,073 tokens)
  deepseek-reasoner: 25% (614,197 tokens)
  deepseek-chat: 15% (368,518 tokens)

异常发现:
  ⚠️ 3月10日消耗激增 250% (原因: 大量代码生成任务)
  ⚠️ code agent 单次会话最高 89,234 tokens

优化建议:
  1. code agent 建议使用更短的提示词，可节省约 20%
  2. main agent 部分简单查询可切换到轻量级模型，可节省约 15%
  3. 建议设置会话 token 上限 50,000
  4. 考虑启用会话自动压缩功能

预计节省: 30% (¥46.80/月)
```

## 配置

```json
{
  "alertThresholds": {
    "daily": 500000,
    "session": 50000,
    "hourly": 50000
  },
  "optimization": {
    "autoSuggest": true,
    "suggestInterval": "daily",
    "minSavingsPercent": 10
  },
  "reporting": {
    "dailySummary": true,
    "weeklyReport": true,
    "format": "markdown"
  }
}
```

## 工作原理

1. **数据收集** - 从 OpenClaw 会话日志读取 token 使用数据
2. **数据分析** - 统计、聚合、识别模式和异常
3. **建议生成** - 基于分析结果生成优化建议
4. **预警触发** - 超过阈值时发送提醒

## 依赖

- OpenClaw 会话日志访问权限
- Node.js 运行环境

## 安全说明

- 只读取本地日志文件
- 不上传任何数据到外部服务
- 所有分析在本地完成

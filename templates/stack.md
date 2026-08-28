---
type: stack
description: 交换机堆叠配置 —— 堆叠成员 ID、优先级（适用于 S5700 系列）
parameters:
  member_id: { type: number, required: true, description: "本设备堆叠成员 ID (0-8)" }
  member_priority: { type: number, required: false, default: 100, description: "堆叠优先级" }
  domain_id: { type: number, required: false, default: 10, description: "堆叠域 ID" }
---

stack
 stack-member {{member_id}} priority {{member_priority}}
 stack-domain {{domain_id}}
 quit

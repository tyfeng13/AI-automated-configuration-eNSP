---
type: vrrp
description: VRRP 虚拟路由冗余配置 —— 虚拟 IP、优先级、抢占延迟、上行跟踪（适用于 S5700/S3700）
parameters:
  interface: { type: string, required: true, description: "VRRP 所在接口，如 'Vlanif10'" }
  vrid: { type: number, required: true, description: "VRRP 虚拟路由器 ID (1-255)" }
  virtual_ip: { type: string, required: true, description: "虚拟网关 IP" }
  priority: { type: number, required: false, default: 100, description: "优先级 (0-255，越大越优先)" }
  preempt_delay: { type: number, required: false, description: "抢占延迟秒数（不填则默认抢占无延迟）" }
  preempt_disable: { type: boolean, required: false, default: false, description: "设为 true 禁用抢占" }
  track_interface: { type: string, required: false, description: "上行跟踪接口，如 'Vlanif100'" }
  track_reduce: { type: number, required: false, default: 20, description: "上行故障时优先级降低值" }
---

interface {{interface}}
 vrrp vrid {{vrid}} virtual-ip {{virtual_ip}}
 vrrp vrid {{vrid}} priority {{priority}}
{{#if preempt_delay}} vrrp vrid {{vrid}} preempt-mode timer delay {{preempt_delay}}{{/if}}
{{#if preempt_disable}} vrrp vrid {{vrid}} preempt-mode disable{{/if}}
{{#if track_interface}} vrrp vrid {{vrid}} track interface {{track_interface}} reduced {{track_reduce}}{{/if}}
 quit

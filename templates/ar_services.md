---
type: ar_services
description: AR2220 服务配置 — NQA 链路检测 / SNMP 管理 / NAT ALG（基于 V200R003C00 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["nqa", "snmp", "nat-alg"], description: "配置类型" }
  # NQA
  nqa_admin: { type: string, required: false, default: "admin", description: "NQA: 测试管理员名" }
  nqa_tag: { type: string, required: false, default: "test", description: "NQA: 测试标签" }
  nqa_type: { type: string, required: false, default: "icmp", enum: ["icmp", "tcp", "udp", "jitter"], description: "NQA: 测试类型" }
  nqa_destination: { type: string, required: false, description: "NQA: 目标 IP" }
  nqa_source: { type: string, required: false, description: "NQA: 源 IP" }
  nqa_source_interface: { type: string, required: false, description: "NQA: 源接口" }
  nqa_frequency: { type: number, required: false, default: 10, description: "NQA: 测试频率（秒）" }
  nqa_probe_count: { type: number, required: false, default: 3, description: "NQA: 探针次数" }
  nqa_timeout: { type: number, required: false, default: 5, description: "NQA: 超时（秒）" }
  nqa_reaction: { type: string, required: false, description: "NQA: 阈值联动（预格式化），如 'reaction 1 checked-element probe-fail threshold-type consecutive 3 action-type trigger-only'" }
  track_nqa: { type: string, required: false, description: "NQA: Track 与静态路由联动（预格式化），如 'track 1 nqa admin test reaction 1\\n ip route-static 0.0.0.0 0.0.0.0 10.0.0.1 track 1'" }
  # SNMP
  snmp_contact: { type: string, required: false, default: "admin@example.com", description: "SNMP: 联系人" }
  snmp_location: { type: string, required: false, description: "SNMP: 位置" }
  snmp_version: { type: string, required: false, default: "v2c", enum: ["v2c", "v3"], description: "SNMP: 版本" }
  ro_community: { type: string, required: false, default: "public", description: "SNMP: 只读团体名" }
  rw_community: { type: string, required: false, default: "private", description: "SNMP: 读写团体名" }
  snmp_acl: { type: number, required: false, description: "SNMP: 团体 ACL 绑定" }
  trap_target: { type: string, required: false, description: "SNMP: Trap 目标 IP" }
  trap_port: { type: number, required: false, default: 162, description: "SNMP: Trap 端口" }
  trap_source: { type: string, required: false, description: "SNMP: Trap 源接口" }
  # NAT ALG
  alg_configs: { type: string, required: false, default: "nat alg all enable", description: "NAT ALG: ALG 协议命令（预格式化），如 'nat alg sip enable\\n nat alg ftp enable\\n nat alg dns enable'" }
---
{{#eq config_type "nqa"}}
nqa test-instance {{nqa_admin}} {{nqa_tag}}
 test-type {{nqa_type}}
{{#if nqa_destination}} destination-address {{nqa_destination}}{{/if}}
{{#if nqa_source}} source-address {{nqa_source}}{{/if}}
{{#if nqa_source_interface}} source-interface {{nqa_source_interface}}{{/if}}
 frequency {{nqa_frequency}}
 probe-count {{nqa_probe_count}}
 timeout {{nqa_timeout}}
{{#if nqa_reaction}}{{nqa_reaction}}{{/if}}
 quit

nqa schedule {{nqa_admin}} {{nqa_tag}} start-time now lifetime forever

{{#if track_nqa}}{{track_nqa}}{{/if}}
{{/eq}}

{{#eq config_type "snmp"}}
snmp-agent
snmp-agent sys-info contact {{snmp_contact}}
{{#if snmp_location}}snmp-agent sys-info location {{snmp_location}}{{/if}}
snmp-agent sys-info version {{snmp_version}}
snmp-agent community read {{ro_community}}{{#if snmp_acl}} acl {{snmp_acl}}{{/if}}
snmp-agent community write {{rw_community}}{{#if snmp_acl}} acl {{snmp_acl}}{{/if}}
{{#if trap_target}}
snmp-agent trap enable
{{#if trap_source}}snmp-agent trap source {{trap_source}}{{/if}}
snmp-agent target-host trap address udp-domain {{trap_target}} udp-port {{trap_port}} params securityname {{ro_community}}
{{/if}}
{{/eq}}

{{#eq config_type "nat-alg"}}
{{alg_configs}}
{{/eq}}

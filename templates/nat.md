---
type: nat
description: NAT 配置 —— Easy-IP（源 NAT）/ NAT Server（目的 NAT）/ NAT 地址池（适用于 AR 路由器）
parameters:
  config_type: { type: string, required: true, enum: ["easyip", "server", "pool"], description: "NAT 类型" }
  acl_number: { type: number, required: false, description: "Easy-IP: ACL 编号（匹配内网段）" }
  outbound_interface: { type: string, required: false, description: "Easy-IP: 出接口，如 'GigabitEthernet0/0/1'" }
  global_address: { type: string, required: false, description: "Server: 公网 IP" }
  inside_address: { type: string, required: false, description: "Server: 内网服务器 IP" }
  protocol: { type: string, required: false, default: "tcp", enum: ["tcp", "udp"], description: "Server: 协议类型" }
  global_port: { type: number, required: false, description: "Server: 公网端口" }
  inside_port: { type: number, required: false, description: "Server: 内网端口" }
  pool_index: { type: number, required: false, description: "地址池索引号 (0-31)" }
  pool_start: { type: string, required: false, description: "地址池起始 IP" }
  pool_end: { type: string, required: false, description: "地址池结束 IP" }
---

{{#eq config_type "easyip"}}
interface {{outbound_interface}}
 nat outbound {{acl_number}}
 quit
{{/eq}}

{{#eq config_type "server"}}
interface {{outbound_interface}}
 nat server protocol {{protocol}} global {{global_address}}{{#if global_port}} {{global_port}}{{/if}} inside {{inside_address}}{{#if inside_port}} {{inside_port}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "pool"}}
nat address-group {{pool_index}}
 section 0 {{pool_start}} {{pool_end}}
 quit

interface {{outbound_interface}}
 nat outbound {{acl_number}} address-group {{pool_index}}
 quit
{{/eq}}

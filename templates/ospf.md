---
type: ospf
description: OSPF 基本配置 —— Router-ID、区域、网段宣告（适用于 S5700/S3700/AR）
parameters:
  process_id: { type: number, required: false, default: 1, description: "OSPF 进程号" }
  router_id: { type: string, required: true, description: "Router-ID" }
  area_id: { type: string, required: false, default: "0.0.0.0", description: "区域 ID" }
  networks: { type: string, required: false, description: "宣告网段（预格式化多条命令），如 'network 10.23.10.0 0.0.0.255\\n network 10.23.20.0 0.0.0.255'" }
  passive_interfaces: { type: string, required: false, description: "静默接口（预格式化），如 'silent-interface Vlanif10\\n silent-interface Vlanif20'" }
  reference_bandwidth: { type: number, required: false, description: "参考带宽 Mbps（千兆建议 10000）" }
  import_routes: { type: string, required: false, description: "引入路由（预格式化），如 'import-route static\\n import-route direct'" }
  vlink_peers: { type: string, required: false, description: "虚链路（预格式化），如 'vlink-peer 1.1.1.2'" }
---

ospf {{process_id}} router-id {{router_id}}
 area {{area_id}}
{{#if networks}}{{networks}}{{/if}}
{{#if passive_interfaces}}{{passive_interfaces}}{{/if}}
{{#if vlink_peers}}{{vlink_peers}}{{/if}}
 quit
{{#if reference_bandwidth}} bandwidth-reference {{reference_bandwidth}}{{/if}}
{{#if import_routes}}{{import_routes}}{{/if}}
 quit

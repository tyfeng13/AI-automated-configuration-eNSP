---
type: bgp
description: BGP 基本配置 —— AS 号、Router-ID、对等体、宣告网段（适用于 AR / USG）
parameters:
  as_number: { type: number, required: true, description: "本地 AS 号" }
  router_id: { type: string, required: true, description: "Router-ID" }
  peer_configs: { type: string, required: false, description: "对等体配置（预格式化），含 as-number、ebgp-max-hop、next-hop-local 等，如 'peer 10.0.12.2 as-number 65001\\n peer 10.0.12.2 ebgp-max-hop 2'" }
  networks: { type: string, required: false, description: "宣告网段（预格式化），如 'network 10.23.0.0 255.255.0.0\\n network 172.16.0.0 255.255.0.0'" }
  additional_configs: { type: string, required: false, description: "其他 BGP 配置（预格式化）" }
---

bgp {{as_number}}
 router-id {{router_id}}
{{#if peer_configs}}{{peer_configs}}{{/if}}
{{#if networks}}{{networks}}{{/if}}
{{#if additional_configs}}{{additional_configs}}{{/if}}
 quit

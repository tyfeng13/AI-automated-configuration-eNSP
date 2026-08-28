---
type: aaa
description: AAA / 802.1X 认证配置 —— RADIUS 服务器、认证方案、802.1X 启用（适用于 S5700/AC6005）
parameters:
  radius_template: { type: string, required: true, description: "RADIUS 服务器模板名称" }
  radius_ip: { type: string, required: true, description: "RADIUS 服务器 IP" }
  radius_key: { type: string, required: true, description: "RADIUS 共享密钥" }
  radius_port: { type: number, required: false, default: 1812, description: "RADIUS 认证端口" }
  acct_port: { type: number, required: false, default: 1813, description: "RADIUS 计费端口" }
  domain_name: { type: string, required: false, default: "huawei.com", description: "认证域" }
  enable_8021x: { type: boolean, required: false, default: true, description: "是否启用 802.1X" }
  auth_method: { type: string, required: false, default: "radius", enum: ["radius", "local", "hwtacacs"], description: "认证方式" }
---

radius-server template {{radius_template}}
 radius-server shared-key {{radius_key}}
 radius-server authentication {{radius_ip}} {{radius_port}}
 radius-server accounting {{radius_ip}} {{acct_port}}
 quit

aaa
 authentication-scheme default
 authentication-mode {{auth_method}}
 quit
 accounting-scheme default
 accounting-mode radius
 quit
 domain {{domain_name}}
  authentication-scheme default
  accounting-scheme default
  radius-server {{radius_template}}
  quit
 quit

{{#if enable_8021x}}
dot1x enable
dot1x authentication-method eap
dot1x radius-server {{radius_template}}
{{/if}}

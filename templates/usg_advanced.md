---
type: usg_advanced
description: USG6000V1 安全增强 — 防攻击 / 黑名单 / 会话管理 / IP-Link / NAT ALG / NAT 回环（基于 V500R005C10 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["defend", "blacklist", "session", "ip-link", "nat-alg", "nat-hairpin"], description: "配置类型" }
  # Firewall Defend
  defend_configs: { type: string, required: false, description: "defend: 防攻击命令（预格式化），如 'firewall defend land enable\\n firewall defend smurf enable\\n firewall defend fraggle enable\\n firewall defend port-scan enable\\n firewall defend port-scan max-port 10000'" }
  # Blacklist
  blacklist_ip: { type: string, required: false, description: "blacklist: 黑名单 IP" }
  blacklist_timeout: { type: number, required: false, description: "blacklist: 超时时间（分钟），不填为永久" }
  blacklist_configs: { type: string, required: false, description: "blacklist: 批量黑名单（预格式化），如 'firewall blacklist source 10.10.10.1\\n firewall blacklist source 10.10.10.2 timeout 60'" }
  # Session Aging
  session_tcp: { type: number, required: false, default: 1800, description: "session: TCP 会话超时（秒）" }
  session_udp: { type: number, required: false, default: 120, description: "session: UDP 会话超时（秒）" }
  session_icmp: { type: number, required: false, default: 20, description: "session: ICMP 会话超时（秒）" }
  session_syn: { type: number, required: false, default: 60, description: "session: TCP SYN 超时（秒）" }
  session_fin: { type: number, required: false, default: 10, description: "session: TCP FIN 超时（秒）" }
  # IP-Link
  link_id: { type: number, required: false, default: 1, description: "ip-link: 检测链路 ID" }
  link_destination: { type: string, required: false, description: "ip-link: 检测目标 IP（如运营商的网关）" }
  link_interface: { type: string, required: false, description: "ip-link: 源接口，如 GigabitEthernet1/0/0" }
  link_mode: { type: string, required: false, default: "icmp", enum: ["icmp", "tcp", "arp"], description: "ip-link: 检测模式" }
  link_interval: { type: number, required: false, default: 5, description: "ip-link: 检测间隔（秒）" }
  link_retry: { type: number, required: false, default: 3, description: "ip-link: 重试次数" }
  link_route: { type: string, required: false, description: "ip-link: 关联的默认路由（预格式化），如 'ip route-static 0.0.0.0 0.0.0.0 10.0.0.1 track ip-link 1'" }
  # NAT ALG
  alg_configs: { type: string, required: false, default: "nat alg all enable", description: "nat-alg: ALG 协议命令（预格式化），如 'nat alg sip enable\\n nat alg ftp enable\\n nat alg dns enable'" }
  # NAT Hairpin
  hairpin_zone: { type: string, required: false, default: "trust", description: "nat-hairpin: 需要回环的区域" }
---
{{#eq config_type "defend"}}
{{#if defend_configs}}{{defend_configs}}{{/if}}
{{/eq}}

{{#eq config_type "blacklist"}}
{{#if blacklist_ip}}firewall blacklist source {{blacklist_ip}}{{#if blacklist_timeout}} timeout {{blacklist_timeout}}{{/if}}{{/if}}
{{#if blacklist_configs}}{{blacklist_configs}}{{/if}}
{{/eq}}

{{#eq config_type "session"}}
firewall session aging-time tcp {{session_tcp}}
firewall session aging-time udp {{session_udp}}
firewall session aging-time icmp {{session_icmp}}
firewall session aging-time tcp-syn {{session_syn}}
firewall session aging-time tcp-fin {{session_fin}}
{{/eq}}

{{#eq config_type "ip-link"}}
ip-link {{link_id}}
 destination {{link_destination}} interface {{link_interface}} mode {{link_mode}}
 interval {{link_interval}}
 retry {{link_retry}}
 quit

ip-link check enable

{{#if link_route}}{{link_route}}{{/if}}
{{/eq}}

{{#eq config_type "nat-alg"}}
{{alg_configs}}
{{/eq}}

{{#eq config_type "nat-hairpin"}}
firewall zone {{hairpin_zone}}
 nat hairpin enable
 quit
{{/eq}}

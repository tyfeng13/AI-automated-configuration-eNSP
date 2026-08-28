---
type: fw_security
description: USG6000V1 安全策略配置 — 安全区域、域间策略、NAT 策略（基于 V500R005C10 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["zone", "policy", "nat-policy"], description: "配置类型" }
  # Zone
  zone_name: { type: string, required: false, description: "安全区域名称，如 trust/untrust/dmz/local" }
  zone_priority: { type: number, required: false, description: "区域优先级（Local=100, Trust=85, DMZ=50, Untrust=5）" }
  zone_interfaces: { type: string, required: false, description: "加入接口命令（预格式化），如 'add interface GigabitEthernet1/0/0\\n add interface GigabitEthernet1/0/1'" }
  zone_statistics: { type: boolean, required: false, default: false, description: "启用会话统计" }
  zone_description: { type: string, required: false, description: "区域描述" }
  # Security Policy
  policy_name: { type: string, required: false, description: "规则名称" }
  source_zone: { type: string, required: false, description: "源区域" }
  dest_zone: { type: string, required: false, description: "目标区域" }
  source_ip_commands: { type: string, required: false, description: "源 IP 条件（预格式化），如 'source-address 10.23.10.0 mask 255.255.255.0'" }
  dest_ip_commands: { type: string, required: false, description: "目标 IP 条件（预格式化）" }
  service_commands: { type: string, required: false, description: "服务条件（预格式化），如 'service http\\n service dns'" }
  action: { type: string, required: false, default: "permit", enum: ["permit", "deny"], description: "策略动作" }
  application: { type: string, required: false, description: "应用过滤" }
  user_name: { type: string, required: false, description: "用户" }
  profile_commands: { type: string, required: false, description: "安全配置文件（预格式化），如 'profile AV default\\n profile IPS default'" }
  # NAT Policy
  nat_source_zone: { type: string, required: false, description: "NAT 源区域" }
  nat_dest_zone: { type: string, required: false, description: "NAT 目标区域" }
  nat_source_commands: { type: string, required: false, description: "NAT 源地址条件（预格式化）" }
  nat_dest_commands: { type: string, required: false, description: "NAT 目标地址条件（预格式化）" }
  nat_service_commands: { type: string, required: false, description: "NAT 服务条件（预格式化）" }
  nat_action: { type: string, required: false, default: "easy-ip", enum: ["easy-ip", "address-group", "destination-nat"], description: "NAT 动作类型" }
  nat_address_group: { type: string, required: false, description: "地址池名称（nat_action=address-group 时必填）" }
  nat_server_config: { type: string, required: false, description: "目标 NAT 命令（nat_action=destination-nat 时必填，预格式化），如 'action destination-nat static address-to-address 10.0.0.1 203.0.113.1'" }
---
{{#eq config_type "zone"}}
firewall zone {{zone_name}}
{{#if zone_priority}} priority {{zone_priority}}{{/if}}
{{#if zone_description}} description {{zone_description}}{{/if}}
{{#if zone_interfaces}}{{zone_interfaces}}{{/if}}
{{#if zone_statistics}} statistics enable{{/if}}
 quit
{{/eq}}

{{#eq config_type "policy"}}
security-policy
 rule name {{policy_name}}
{{#if source_zone}}  source-zone {{source_zone}}{{/if}}
{{#if dest_zone}}  destination-zone {{dest_zone}}{{/if}}
{{#if source_ip_commands}}{{source_ip_commands}}{{/if}}
{{#if dest_ip_commands}}{{dest_ip_commands}}{{/if}}
{{#if service_commands}}{{service_commands}}{{/if}}
{{#if application}}  application {{application}}{{/if}}
{{#if user_name}}  user {{user_name}}{{/if}}
{{#if profile_commands}}{{profile_commands}}{{/if}}
  action {{action}}
 quit
{{/eq}}

{{#eq config_type "nat-policy"}}
nat-policy
 rule name {{policy_name}}
{{#if nat_source_zone}}  source-zone {{nat_source_zone}}{{/if}}
{{#if nat_dest_zone}}  destination-zone {{nat_dest_zone}}{{/if}}
{{#if nat_source_commands}}{{nat_source_commands}}{{/if}}
{{#if nat_dest_commands}}{{nat_dest_commands}}{{/if}}
{{#if nat_service_commands}}{{nat_service_commands}}{{/if}}
{{#eq nat_action "easy-ip"}}  action source-nat easy-ip{{/eq}}
{{#eq nat_action "address-group"}}  action source-nat address-group {{nat_address_group}}{{/eq}}
{{#eq nat_action "destination-nat"}}{{nat_server_config}}{{/eq}}
 quit
{{/eq}}

---
type: usg_enterprise
description: USG6000V1 企业级特性 — 用户认证(AD/LDAP/RADIUS) / SNMP 管理 / L2TP VPN / SSL VPN（基于 V500R005C10 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["user-auth", "ldap", "snmp", "l2tp", "ssl-vpn"], description: "配置类型" }
  # User Authentication (RADIUS)
  auth_server_name: { type: string, required: false, default: "radius1", description: "user-auth: RADIUS 服务器模板名" }
  auth_server_ip: { type: string, required: false, description: "user-auth: RADIUS 服务器 IP" }
  auth_server_port: { type: number, required: false, default: 1812, description: "user-auth: RADIUS 认证端口" }
  auth_shared_key: { type: string, required: false, description: "user-auth: 共享密钥" }
  auth_acct_port: { type: number, required: false, default: 1813, description: "user-auth: RADIUS 计费端口" }
  auth_scheme: { type: string, required: false, default: "default", description: "user-auth: 认证方案名" }
  auth_domain: { type: string, required: false, default: "huawei.com", description: "user-auth: 认证域" }
  # LDAP
  ldap_server_name: { type: string, required: false, default: "ldap1", description: "ldap: LDAP 服务器模板名" }
  ldap_server_ip: { type: string, required: false, description: "ldap: LDAP 服务器 IP" }
  ldap_server_port: { type: number, required: false, default: 389, description: "ldap: LDAP 端口" }
  ldap_admin_dn: { type: string, required: false, description: "ldap: 管理员 DN" }
  ldap_admin_password: { type: string, required: false, description: "ldap: 管理员密码" }
  ldap_base_dn: { type: string, required: false, description: "ldap: Base DN，如 'dc=example,dc=com'" }
  ldap_user_filter: { type: string, required: false, default: "(&(objectClass=user)(objectCategory=person))", description: "ldap: 用户过滤条件" }
  # SNMP
  snmp_contact: { type: string, required: false, default: "admin@example.com", description: "SNMP: 联系人" }
  snmp_location: { type: string, required: false, description: "SNMP: 位置" }
  ro_community: { type: string, required: false, default: "public", description: "SNMP: 只读团体名" }
  rw_community: { type: string, required: false, default: "private", description: "SNMP: 读写团体名" }
  snmp_acl: { type: number, required: false, description: "SNMP: ACL" }
  trap_target: { type: string, required: false, description: "SNMP: Trap 目标 NMS IP" }
  trap_source: { type: string, required: false, description: "SNMP: Trap 源接口" }
  # L2TP VPN
  l2tp_pool_name: { type: string, required: false, default: "l2tp_pool", description: "l2tp: 地址池名" }
  l2tp_pool_network: { type: string, required: false, description: "l2tp: 地址池网段" }
  l2tp_pool_mask: { type: string, required: false, description: "l2tp: 地址池掩码" }
  l2tp_gateway: { type: string, required: false, description: "l2tp: 地址池网关" }
  l2tp_primary_dns: { type: string, required: false, description: "l2tp: 主 DNS" }
  l2tp_vt_id: { type: number, required: false, default: 0, description: "l2tp: Virtual-Template 编号" }
  l2tp_vt_ip: { type: string, required: false, description: "l2tp: Virtual-Template IP 掩码" }
  l2tp_user: { type: string, required: false, description: "l2tp: 用户名" }
  l2tp_password: { type: string, required: false, description: "l2tp: 密码" }
  l2tp_auth_mode: { type: string, required: false, default: "chap", enum: ["pap", "chap"], description: "l2tp: 认证方式" }
  l2tp_group_id: { type: number, required: false, default: 1, description: "l2tp: 组号" }
  # SSL VPN
  ssl_vpn_interface: { type: string, required: false, description: "ssl-vpn: 绑定接口" }
  ssl_vpn_port: { type: number, required: false, default: 443, description: "ssl-vpn: 监听端口" }
  ssl_vpn_user: { type: string, required: false, description: "ssl-vpn: 用户名" }
  ssl_vpn_password: { type: string, required: false, description: "ssl-vpn: 密码" }
  ssl_vpn_group: { type: string, required: false, description: "ssl-vpn: 组名" }
  ssl_vpn_pool: { type: string, required: false, description: "ssl-vpn: 地址池名" }
  ssl_vpn_pool_network: { type: string, required: false, description: "ssl-vpn: 地址池网段" }
  ssl_vpn_pool_mask: { type: string, required: false, description: "ssl-vpn: 地址池掩码" }
  ssl_vpn_resource: { type: string, required: false, description: "ssl-vpn: 资源名" }
  ssl_vpn_url: { type: string, required: false, description: "ssl-vpn: 资源 URL" }
  ssl_vpn_commands: { type: string, required: false, description: "ssl-vpn: 其他 SSL VPN 命令（预格式化）" }
---
{{#eq config_type "user-auth"}}
user-manage
 auth-server {{auth_server_name}}
  radius-server template {{auth_server_name}}
  quit
 quit

radius-server template {{auth_server_name}}
 radius-server shared-key {{auth_shared_key}}
 radius-server authentication {{auth_server_ip}} {{auth_server_port}}
 radius-server accounting {{auth_server_ip}} {{auth_acct_port}}
 quit

aaa
 authentication-scheme {{auth_scheme}}
  authentication-mode radius
  quit
 domain {{auth_domain}}
  authentication-scheme {{auth_scheme}}
  radius-server {{auth_server_name}}
  quit
 quit
{{/eq}}

{{#eq config_type "ldap"}}
user-manage
 auth-server {{ldap_server_name}}
  ldap-server ip {{ldap_server_ip}} port {{ldap_server_port}}
  ldap-server authentication {{ldap_admin_dn}} {{ldap_admin_password}}
  ldap-server base-dn {{ldap_base_dn}}
  ldap-server user-filter {{ldap_user_filter}}
  quit
 quit
{{/eq}}

{{#eq config_type "snmp"}}
snmp-agent
snmp-agent sys-info contact {{snmp_contact}}
{{#if snmp_location}}snmp-agent sys-info location {{snmp_location}}{{/if}}
snmp-agent sys-info version v2c v3
snmp-agent community read {{ro_community}}{{#if snmp_acl}} acl {{snmp_acl}}{{/if}}
snmp-agent community write {{rw_community}}{{#if snmp_acl}} acl {{snmp_acl}}{{/if}}
{{#if trap_target}}
snmp-agent trap enable
{{#if trap_source}}snmp-agent trap source {{trap_source}}{{/if}}
snmp-agent target-host trap address udp-domain {{trap_target}} params securityname {{ro_community}}
{{/if}}
{{/eq}}

{{#eq config_type "l2tp"}}
ip pool {{l2tp_pool_name}}
 network {{l2tp_pool_network}} mask {{l2tp_pool_mask}}
 gateway-list {{l2tp_gateway}}
{{#if l2tp_primary_dns}} dns-list {{l2tp_primary_dns}}{{/if}}
 quit

aaa
 local-user {{l2tp_user}} password cipher {{l2tp_password}}
 local-user {{l2tp_user}} service-type ppp
 quit

interface Virtual-Template {{l2tp_vt_id}}
 ip address {{l2tp_vt_ip}}
 ppp authentication-mode {{l2tp_auth_mode}}
 remote address pool {{l2tp_pool_name}}
 quit

l2tp enable
l2tp-group {{l2tp_group_id}}
 allow l2tp virtual-template {{l2tp_vt_id}}
 tunnel authentication
 tunnel password cipher {{l2tp_password}}
 quit
{{/eq}}

{{#eq config_type "ssl-vpn"}}
ssl-vpn server enable
ssl-vpn interface {{ssl_vpn_interface}} port {{ssl_vpn_port}}

ip pool ssl_pool
 network {{ssl_vpn_pool_network}} mask {{ssl_vpn_pool_mask}}
 quit

ssl-vpn user {{ssl_vpn_user}} password {{ssl_vpn_password}}
ssl-vpn group {{ssl_vpn_group}}
 ssl-vpn user {{ssl_vpn_user}}
 ssl-vpn resource {{ssl_vpn_resource}}
  ssl-vpn url {{ssl_vpn_url}}
  quit
 quit

{{#if ssl_vpn_commands}}{{ssl_vpn_commands}}{{/if}}
{{/eq}}
